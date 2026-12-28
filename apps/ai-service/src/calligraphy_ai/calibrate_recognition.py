"""Select a shape threshold on validation data, then measure a reserved test set."""

import argparse
import json
from pathlib import Path
from typing import Annotated

from pydantic import Field

from calligraphy_ai.evaluate_recognition import Dataset, Digest, Record, Run, Version
from calligraphy_ai.reference_matcher import ReferenceSet
from calligraphy_ai.run_recognition import run_local

Rate = Annotated[float, Field(ge=0, le=1)]


class Policy(Record):
    thresholds: list[Rate] = Field(min_length=1, max_length=101)
    minimum_coverage: float = Field(gt=0, le=1)
    minimum_top5_when_shown: float = Field(gt=0, le=1)
    maximum_unknown_acceptance: Rate | None = Field(default=None, lt=1)


class SplitGroups(Record):
    groups: dict[Digest, list[Version]] = Field(min_length=1)

    def check(self, *splits: list[str]) -> None:
        used: set[str] = set()
        seen: set[str] = set()
        for split in splits:
            current: set[str] = set()
            for digest in split:
                groups = self.groups.get(digest)
                if not groups or digest in seen or used.intersection(groups):
                    raise ValueError("Missing or overlapping split group")
                current.update(groups)
                seen.add(digest)
            used.update(current)
        if seen != self.groups.keys():
            raise ValueError("Unexpected split group")


class Point(Record):
    threshold: Rate
    shown: int
    hits: int
    coverage: Rate
    top5_when_shown: Rate | None
    unknown_total: int = Field(ge=0)
    unknown_shown: int = Field(ge=0)
    unknown_acceptance: Rate | None
    meets_policy: bool

    def checks_unknowns(self, policy: Policy) -> bool:
        limit = policy.maximum_unknown_acceptance
        return (
            limit is not None
            and self.unknown_total > 0
            and self.unknown_shown <= self.shown - self.hits
            and self.unknown_acceptance == self.unknown_shown / self.unknown_total
            and self.unknown_acceptance <= limit
        )


def curve(
    dataset: Dataset, run: Run, policy: Policy, thresholds: list[float], vocabulary: set[str]
) -> list[Point]:
    labels = {s.sha256: s.character for s in dataset.samples}
    scores = [
        (
            p.candidates[0].confidence if p.candidates else -1.0,
            next((c.confidence for c in p.candidates if c.character == labels[p.sha256]), -1.0),
            labels[p.sha256] not in vocabulary,
        )
        for p in run.predictions
    ]
    unknown_total = sum(unknown for _, _, unknown in scores)
    points = []
    for threshold in sorted(set(thresholds)):
        shown = sum(top >= threshold for top, _, _ in scores)
        hits = sum(truth >= threshold for _, truth, _ in scores)
        unknown_shown = sum(unknown and top >= threshold for top, _, unknown in scores)
        coverage = shown / len(labels)
        precision = hits / shown if shown else None
        points.append(
            Point(
                threshold=threshold,
                shown=shown,
                hits=hits,
                coverage=coverage,
                unknown_total=unknown_total,
                unknown_shown=unknown_shown,
                unknown_acceptance=unknown_shown / unknown_total if unknown_total else None,
                top5_when_shown=precision,
                meets_policy=coverage >= policy.minimum_coverage
                and precision is not None
                and precision >= policy.minimum_top5_when_shown,
            )
        )
        if policy.maximum_unknown_acceptance is not None and not points[-1].checks_unknowns(policy):
            points[-1].meets_policy = False
    return points


def calibrate(
    validation: Dataset,
    test: Dataset,
    bank: ReferenceSet,
    images: Path,
    policy: Policy,
    groups: SplitGroups,
) -> dict[str, object]:
    groups.check(
        [s.sha256 for s in validation.samples],
        [s.sha256 for s in test.samples],
        [r.sha256 for r in bank.references],
    )
    # Lower thresholds cannot reorder candidates. Score once without censoring the grid.
    pixel_sources: dict[bytes, str] = {}
    raw, _ = run_local(
        validation,
        images,
        bank.model_copy(update={"minimum_similarity": 0.0}),
        pixel_sources=pixel_sources,
    )
    vocabulary = {row.character for row in bank.references}
    points = curve(validation, raw, policy, policy.thresholds, vocabulary)
    report: dict[str, object] = {
        "policy": policy.model_dump(),
        "validation_sha256": validation.fingerprint(),
        "test_sha256": test.fingerprint(),
        "unfiltered_model_version": raw.model_version,
        "validation_curve": [p.model_dump() for p in points],
        "status": "NO_ELIGIBLE_THRESHOLD",
    }
    best = max(
        (p for p in points if p.meets_policy),
        key=lambda p: (p.hits, -p.shown, p.threshold),
        default=None,
    )
    if best is None:
        return report
    frozen = bank.model_copy(update={"minimum_similarity": best.threshold})
    held_out, metrics = run_local(test, images, frozen, pixel_sources=pixel_sources)
    result = curve(test, held_out, policy, [best.threshold], vocabulary)[0]
    report.update(
        selected=best.model_dump(),
        test=metrics,
        test_point=result.model_dump(),
        status="TEST_MET_POLICY" if result.meets_policy else "TEST_MISSED_POLICY",
    )
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("validation", "test", "references", "images", "policy", "groups"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    try:
        report = calibrate(
            Dataset.model_validate_json(args.validation.read_bytes()),
            Dataset.model_validate_json(args.test.read_bytes()),
            ReferenceSet.model_validate_json(args.references.read_bytes()),
            args.images,
            Policy.model_validate_json(args.policy.read_bytes()),
            SplitGroups.model_validate_json(args.groups.read_bytes()),
        )
    except (OSError, ValueError, RuntimeError):
        parser.error("Check policy, manifests, split isolation and authorized image files")
    print(json.dumps(report, sort_keys=True, indent=2))
    if report["status"] != "TEST_MET_POLICY":
        raise SystemExit(1)


if __name__ == "__main__":
    main()
