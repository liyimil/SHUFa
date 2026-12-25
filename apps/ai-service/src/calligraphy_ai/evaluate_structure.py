"""Evaluate production geometry against reviewed pixel annotations, offline."""

import argparse
import json
from dataclasses import asdict, dataclass
from math import hypot
from pathlib import Path
from statistics import fmean
from typing import Self

from pydantic import Field, model_validator

from calligraphy_ai.evaluate_recognition import FixedSet, Record, ReviewedSample
from calligraphy_ai.reference_matcher import read_image
from calligraphy_ai.structure import (
    CANVAS_SIZE,
    MEASUREMENT_VERSION,
    MIN_STRUCTURE_CONFIDENCE,
    NORMALIZATION_VERSION,
    RULE_VERSION,
    StructureMetrics,
    measure_structure,
)


class Geometry(Record):
    left: int = Field(ge=0)
    top: int = Field(ge=0)
    width: int = Field(gt=0)
    height: int = Field(gt=0)
    centroid_x: float
    centroid_y: float

    @model_validator(mode="after")
    def check_bounds(self) -> Self:
        if not (
            self.left <= self.centroid_x <= self.left + self.width - 1 < CANVAS_SIZE
            and self.top <= self.centroid_y <= self.top + self.height - 1 < CANVAS_SIZE
        ):
            raise ValueError("Invalid reference geometry")
        return self


class Sample(ReviewedSample):
    expected: Geometry | None


class Dataset(FixedSet[Sample]):
    pass


@dataclass(frozen=True)
class Errors:
    bbox_iou: float
    centroid_distance: float
    aspect_abs_error: float


def compare(ref: Geometry, result: StructureMetrics) -> Errors:
    x, y = ref.left / CANVAS_SIZE, ref.top / CANVAS_SIZE
    w, h = ref.width / CANVAS_SIZE, ref.height / CANVAS_SIZE
    a, b = result.bbox_left_ratio, result.bbox_top_ratio
    u, v = result.bbox_width_ratio, result.bbox_height_ratio
    overlap = max(0, min(x + w, a + u) - max(x, a)) * max(0, min(y + h, b + v) - max(y, b))
    return Errors(
        bbox_iou=overlap / (w * h + u * v - overlap),
        centroid_distance=hypot(
            result.centroid_x - ref.centroid_x / (CANVAS_SIZE - 1),
            result.centroid_y - ref.centroid_y / (CANVAS_SIZE - 1),
        ),
        aspect_abs_error=abs(result.ink_aspect_ratio - ref.width / ref.height),
    )


@dataclass(frozen=True)
class Outcome:
    expected: bool
    accepted: bool
    errors: Errors | None


def summarize(rows: list[Outcome]) -> dict[str, float | int | None]:
    scores = [row.errors for row in rows if row.errors is not None]
    eligible = sum(row.expected for row in rows)
    return {
        "total": len(rows),
        "eligible": eligible,
        "scored": len(scores),
        "coverage": len(scores) / eligible if eligible else None,
        "false_rejects": eligible - len(scores),
        "false_accepts": sum(row.accepted and not row.expected for row in rows),
        "mean_bbox_iou": fmean(s.bbox_iou for s in scores) if scores else None,
        "mean_centroid_distance": fmean(s.centroid_distance for s in scores) if scores else None,
        "aspect_mae": fmean(s.aspect_abs_error for s in scores) if scores else None,
    }


def evaluate(dataset: Dataset, images: Path) -> dict[str, object]:
    if len({s.sha256 for s in dataset.samples}) != len(dataset.samples):
        raise ValueError("Duplicate image")
    rows: list[Outcome] = []
    groups: dict[str, list[Outcome]] = {}
    for sample in sorted(dataset.samples, key=lambda s: s.sha256):
        result = measure_structure(read_image(images, sample.sha256))
        accepted = result.confidence >= MIN_STRUCTURE_CONFIDENCE
        ref = sample.expected
        errors = compare(ref, result) if accepted and ref is not None else None
        row = Outcome(ref is not None, accepted, errors)
        rows.append(row)
        groups.setdefault(sample.cohort, []).append(row)
    overall = summarize(rows)
    return {
        "dataset_sha256": dataset.fingerprint(),
        "normalization_version": NORMALIZATION_VERSION,
        "measurement_version": MEASUREMENT_VERSION,
        "rule_version": RULE_VERSION,
        "minimum_confidence": MIN_STRUCTURE_CONFIDENCE,
        "status": "SCORED" if overall["scored"] else "NO_MEASUREMENTS",
        "overall": overall,
        "cohorts": {name: summarize(group) for name, group in groups.items()},
        "samples_by_digest_order": [asdict(row) for row in rows],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path)
    parser.add_argument("images", type=Path)
    args = parser.parse_args()
    try:
        report = evaluate(Dataset.model_validate_json(args.dataset.read_bytes()), args.images)
    except (OSError, ValueError):
        parser.error("Check authorization, schema, image contents and digests")
    print(json.dumps(report, sort_keys=True, indent=2))
    if report["status"] != "SCORED":
        raise SystemExit(1)


if __name__ == "__main__":
    main()
