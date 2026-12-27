"""Pair two fixed-set recognition exports; never approve or activate a model."""

import argparse
import json
from pathlib import Path

from calligraphy_ai.evaluate_recognition import Dataset, Run, aligned_ranks, metrics


def paired(before: list[int], after: list[int]) -> dict[str, object]:
    changes = {}
    for name, limit in (("coverage", 6), ("top_1", 1), ("top_3", 3), ("top_5", 5)):
        # Rank 6 means candidates were shown but none was correct.
        gains = losses = 0
        for old, new in zip(before, after, strict=True):
            previous = 0 < old <= limit
            current = 0 < new <= limit
            gains += current and not previous
            losses += previous and not current
        changes[name] = {"gained": gains, "lost": losses}
    return {
        "baseline": metrics(before),
        "candidate": metrics(after),
        "changes": changes,
        "regressions": [k for k, v in changes.items() if v["lost"] > v["gained"]],
    }


def compare(dataset: Dataset, baseline: Run, candidate: Run) -> dict[str, object]:
    if baseline.model_version == candidate.model_version:
        raise ValueError("Distinct model versions required")
    old = aligned_ranks(dataset, baseline)
    new = aligned_ranks(dataset, candidate)
    groups: dict[str, list[str]] = {}
    for sample in dataset.samples:
        groups.setdefault(sample.cohort, []).append(sample.sha256)
    overall = paired(list(old.values()), [new[key] for key in old])
    cohorts = {
        name: paired([old[key] for key in keys], [new[key] for key in keys])
        for name, keys in groups.items()
    }
    if not any(new.values()):
        status = "NO_PREDICTIONS"
    elif not any(old.values()):
        status = "NO_BASELINE"
    elif overall["regressions"] or any(row["regressions"] for row in cohorts.values()):
        status = "REGRESSION"
    elif any(
        not any(new[key] for key in keys) or not any(old[key] for key in keys)
        for keys in groups.values()
    ):
        status = "INCOMPLETE_COHORT"
    else:
        status = "REVIEW_REQUIRED"
    return {
        "dataset_sha256": dataset.fingerprint(),
        "baseline_version": baseline.model_version,
        "candidate_version": candidate.model_version,
        "overall": overall,
        "cohorts": cohorts,
        "status": status,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("dataset", "baseline", "candidate"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    try:
        report = compare(
            Dataset.model_validate_json(args.dataset.read_bytes()),
            Run.model_validate_json(args.baseline.read_bytes()),
            Run.model_validate_json(args.candidate.read_bytes()),
        )
    except (OSError, ValueError):
        parser.error("Check authorization, dataset alignment and distinct model versions")
    print(json.dumps(report, sort_keys=True, indent=2))
    if report["status"] != "REVIEW_REQUIRED":
        raise SystemExit(1)


if __name__ == "__main__":
    main()
