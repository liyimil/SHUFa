"""Compare the current geometry advice with independent teacher rankings offline."""

import argparse
import json
from collections import Counter
from itertools import combinations
from pathlib import Path
from typing import Literal, Self

from pydantic import Field, model_validator

from calligraphy_ai.evaluate_recognition import (
    Digest,
    FixedSet,
    Han,
    Record,
    ReviewedSample,
    Version,
)
from calligraphy_ai.reference_matcher import read_image
from calligraphy_ai.structure import (
    MEASUREMENT_VERSION,
    MODEL_VERSION,
    NORMALIZATION_VERSION,
    RULE_VERSION,
    StructureComparison,
    compare_structure,
)

Action = Literal["LEFT", "RIGHT", "UP", "DOWN", "NARROW", "WIDEN"]

# Pin the actual displayed instruction, not just the underlying measurement sign.
TEMPLATES: dict[tuple[str, str, str], Action] = {
    ("CENTER_X", "整体重心相对范字偏右。", "下一遍把主要笔画整体向左收一点。"): "LEFT",
    ("CENTER_X", "整体重心相对范字偏左。", "下一遍把主要笔画整体向右移一点。"): "RIGHT",
    ("CENTER_Y", "整体重心相对范字偏下。", "下一遍适当抬高下部笔画。"): "UP",
    ("CENTER_Y", "整体重心相对范字偏上。", "下一遍让下部笔画更舒展。"): "DOWN",
    ("PROPORTION", "整体比例相对范字偏宽。", "下一遍收紧横向间距，保留纵向伸展。"): "NARROW",
    ("PROPORTION", "整体比例相对范字偏窄。", "下一遍适当放开横向笔画。"): "WIDEN",
}
AXES = {action: key[0] for key, action in TEMPLATES.items()}


class Review(Record):
    reviewer: Version
    actions: list[Action] | None = Field(max_length=3)

    @model_validator(mode="after")
    def distinct_axes(self) -> Self:
        if self.actions and len({AXES[a] for a in self.actions}) != len(self.actions):
            raise ValueError("Only one instruction per axis")
        return self


class Pair(ReviewedSample):
    character: Han
    master_sha256: Digest
    master_evaluation_authorized: bool
    reviews: list[Review] = Field(min_length=2)

    @model_validator(mode="after")
    def check_pair(self) -> Self:
        if not self.master_evaluation_authorized or self.sha256 == self.master_sha256:
            raise ValueError("Invalid reference")
        if len({r.reviewer for r in self.reviews}) != len(self.reviews):
            raise ValueError("Repeated reviewer")
        self.reviews.sort(key=lambda r: r.reviewer)
        return self


class Dataset(FixedSet[Pair]):
    @model_validator(mode="after")
    def unique_practices(self) -> Self:
        if len({p.sha256 for p in self.samples}) != len(self.samples):
            raise ValueError("Assign one fixed reference per practice")
        return self


def decode(result: StructureComparison) -> list[Action] | None:
    if result.status == "LOW_CONFIDENCE":
        if result.suggestions:
            raise ValueError("Unsafe advice")
        return None
    actions: list[Action] = []
    for item in result.suggestions:
        action = TEMPLATES.get((item.code, item.phenomenon, item.action))
        if not action or not item.evidence.strip() or any(AXES[a] == item.code for a in actions):
            raise ValueError("Unsupported advice")
        actions.append(action)
    return actions


def score(pair: Pair, actual: list[Action] | None) -> Counter[str]:
    votes = [r.actions for r in pair.reviews]
    counts = Counter(total=1, abstained=int(actual is None))
    for a, b in combinations(votes, 2):
        counts["teacher_pairs"] += 1
        counts["teacher_matches"] += int(a == b)
    if counts["teacher_pairs"] != counts["teacher_matches"]:
        counts["disputed"] += 1
        return counts
    expected = votes[0]
    counts["consensus"] += 1
    counts["exact"] += int(expected == actual)
    counts["required_abstentions"] += int(expected is None)
    counts["missed_abstentions"] += int(expected is None and actual is not None)
    counts["false_abstentions"] += int(expected is not None and actual is None)
    counts["expected_actions"] += len(expected or [])
    counts["given_actions"] += len(actual or [])
    counts["matched_actions"] += len(set(expected or []) & set(actual or []))
    for action in expected or []:
        counts[f"expected_{action}"] += 1
        counts[f"matched_{action}"] += int(action in (actual or []))
        counts[f"reversed_{action}"] += int(
            any(AXES[a] == AXES[action] and a != action for a in actual or [])
        )
    for action in actual or []:
        counts[f"given_{action}"] += 1
    if expected:
        counts["priority_cases"] += 1
        counts["first_matches"] += int(actual is not None and actual[:1] == expected[:1])
    return counts


def summary(c: Counter[str]) -> dict[str, object]:
    def ratio(num: str, den: str) -> float | None:
        return c[num] / c[den] if c[den] else None

    return {
        "total": c["total"],
        "abstained": c["abstained"],
        "teacher_pair_agreement": ratio("teacher_matches", "teacher_pairs"),
        "disputed": c["disputed"],
        "consensus": c["consensus"],
        "ordered_exact_match": ratio("exact", "consensus"),
        "first_action_match": ratio("first_matches", "priority_cases"),
        "expected_actions": c["expected_actions"],
        "given_actions": c["given_actions"],
        "matched_actions": c["matched_actions"],
        "action_precision": ratio("matched_actions", "given_actions"),
        "action_recall": ratio("matched_actions", "expected_actions"),
        "by_action": {
            action: {
                "expected": c[f"expected_{action}"],
                "given": c[f"given_{action}"],
                "matched": c[f"matched_{action}"],
                "reversed": c[f"reversed_{action}"],
            }
            for action in AXES
        },
        "required_abstentions": c["required_abstentions"],
        "missed_abstentions": c["missed_abstentions"],
        "false_abstentions": c["false_abstentions"],
    }


def evaluate(dataset: Dataset, images: Path) -> dict[str, object]:
    overall: Counter[str] = Counter()
    groups: dict[str, Counter[str]] = {}
    differences = []
    for index, pair in enumerate(sorted(dataset.samples, key=lambda s: s.sha256)):
        result = compare_structure(
            read_image(images, pair.sha256), read_image(images, pair.master_sha256)
        )
        actual = decode(result)
        counts = score(pair, actual)
        overall.update(counts)
        groups.setdefault(pair.cohort, Counter()).update(counts)
        if not counts["exact"]:
            differences.append(
                {"index": index, "disputed": bool(counts["disputed"]), "actual": actual}
            )
    return {
        "status": "SCORED" if overall["consensus"] else "NO_CONSENSUS",
        "dataset_sha256": dataset.fingerprint(),
        "normalization_version": NORMALIZATION_VERSION,
        "measurement_version": MEASUREMENT_VERSION,
        "rule_version": RULE_VERSION,
        "model_version": MODEL_VERSION,
        "overall": summary(overall),
        "cohorts": {name: summary(group) for name, group in groups.items()},
        "differences": differences,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path)
    parser.add_argument("images", type=Path)
    args = parser.parse_args()
    try:
        report = evaluate(Dataset.model_validate_json(args.dataset.read_bytes()), args.images)
    except (OSError, ValueError):
        parser.error("Check authorization, reviews, images and advice templates")
    print(json.dumps(report, sort_keys=True, indent=2))
    if report["status"] != "SCORED":
        raise SystemExit(1)


if __name__ == "__main__":
    main()
