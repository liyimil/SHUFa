"""Score an authorized fixed recognition set against a separate prediction export."""

import argparse
import hashlib
import json
import unicodedata
from pathlib import Path
from typing import Annotated, Literal, Self

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, ValidationError, model_validator


def normalized(value: str) -> str:
    if not unicodedata.is_normalized("NFC", value):
        raise ValueError("Non-canonical character")
    return value


Han = Annotated[str, Field(pattern=r"^\p{Script=Han}$"), AfterValidator(normalized)]
Digest = Annotated[str, Field(pattern="^[0-9a-f]{64}$")]
Version = Annotated[str, Field(pattern="^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$")]


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class ReviewedSample(Record):
    sha256: Digest
    cohort: Version
    evaluation_authorized: bool
    reviewed: bool

    @model_validator(mode="after")
    def check_release(self) -> Self:
        if not self.evaluation_authorized or not self.reviewed:
            raise ValueError("Missing authorization or review")
        return self


class Label(ReviewedSample):
    character: Han


class FixedSet[T: ReviewedSample](Record):
    version: Version
    samples: list[T] = Field(min_length=1)

    def fingerprint(self) -> str:
        rows = sorted(self.samples, key=lambda sample: sample.sha256)
        payload = {"version": self.version, "samples": [row.model_dump() for row in rows]}
        return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


class Dataset(FixedSet[Label]):
    pass


class Candidate(Record):
    character: Han
    confidence: float = Field(ge=0, le=1)


class Prediction(Record):
    sha256: Digest
    status: Literal["AVAILABLE", "DEGRADED", "UNAVAILABLE"]
    candidates: list[Candidate] = Field(max_length=5)

    @model_validator(mode="after")
    def check_ranking(self) -> Self:
        if bool(self.candidates) != (self.status == "AVAILABLE"):
            raise ValueError("Inconsistent status")
        if len({c.character for c in self.candidates}) != len(self.candidates):
            raise ValueError("Duplicate candidate")
        scores = [c.confidence for c in self.candidates]
        if scores != sorted(scores, reverse=True):
            raise ValueError("Invalid ranking")
        return self


class Run(Record):
    dataset_sha256: Digest
    model_version: Version
    predictions: list[Prediction] = Field(min_length=1)


def metrics(ranks: list[int]) -> dict[str, int | float | None]:
    available = sum(rank > 0 for rank in ranks)
    rates = {
        f"top_{k}": sum(0 < rank <= k for rank in ranks) / len(ranks) if available else None
        for k in (1, 3, 5)
    }
    return {"total": len(ranks), "coverage": available / len(ranks), **rates}


def aligned_ranks(dataset: Dataset, run: Run) -> dict[str, int]:
    if dataset.fingerprint() != run.dataset_sha256:
        raise ValueError("Dataset mismatch")
    labels = {s.sha256: s for s in dataset.samples}
    predictions = {p.sha256: p for p in run.predictions}
    if (
        len(labels) != len(dataset.samples)
        or len(predictions) != len(run.predictions)
        or labels.keys() != predictions.keys()
    ):
        raise ValueError("Duplicate, missing or unexpected sample")
    aligned: dict[str, int] = {}
    for digest in sorted(labels):
        label, prediction = labels[digest], predictions[digest]
        if prediction.candidates and run.model_version == "degraded-v1":
            raise ValueError("Degraded service cannot produce candidates")
        # 0 = no prediction, 6 = candidates returned but truth absent.
        aligned[digest] = next(
            (i for i, c in enumerate(prediction.candidates, 1) if c.character == label.character),
            6 if prediction.candidates else 0,
        )
    return aligned


def evaluate(dataset: Dataset, run: Run) -> dict[str, object]:
    aligned = aligned_ranks(dataset, run)
    ranks = list(aligned.values())
    labels = {s.sha256: s for s in dataset.samples}
    predictions = {p.sha256: p for p in run.predictions}
    cohorts: dict[str, list[int]] = {}
    errors: list[dict[str, object]] = []
    for index, (digest, rank) in enumerate(aligned.items()):
        prediction = predictions[digest]
        cohorts.setdefault(labels[digest].cohort, []).append(rank)
        if rank != 1:
            errors.append(
                {
                    "index": index,
                    "status": prediction.status,
                    "rank": rank if 0 < rank <= 5 else None,
                    "top_confidence": prediction.candidates[0].confidence
                    if prediction.candidates
                    else None,
                }
            )
    return {
        "dataset_sha256": run.dataset_sha256,
        "model_version": run.model_version,
        "score_kind": "cosine_similarity"
        if run.model_version.startswith("shape-v1-")
        else "model_score",
        "status": "SCORED" if any(ranks) else "NO_PREDICTIONS",
        "overall": metrics(ranks),
        "cohorts": {name: metrics(values) for name, values in cohorts.items()},
        "errors": errors,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path)
    parser.add_argument("run", nargs="?", type=Path)
    args = parser.parse_args()
    try:
        dataset = Dataset.model_validate_json(args.dataset.read_bytes())
        if len({s.sha256 for s in dataset.samples}) != len(dataset.samples):
            raise ValueError("Duplicate sample")
        if args.run is None:
            print(dataset.fingerprint())
            return
        report = evaluate(dataset, Run.model_validate_json(args.run.read_bytes()))
    except (OSError, ValidationError, ValueError):
        parser.error("Invalid input: check authorization, schema, fingerprint and sample alignment")
    print(json.dumps(report, sort_keys=True, indent=2))
    if report["status"] != "SCORED":
        raise SystemExit(1)


if __name__ == "__main__":
    main()
