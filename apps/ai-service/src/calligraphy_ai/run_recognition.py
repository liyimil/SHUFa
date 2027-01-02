"""Run the installed recognizer on hash-addressed, locally authorized evaluation images."""

import argparse
import json
import math
from pathlib import Path
from time import perf_counter

from calligraphy_ai.evaluate_recognition import Dataset, Prediction, Run, evaluate
from calligraphy_ai.recognition import recognize_glyph
from calligraphy_ai.reference_matcher import ReferenceMatcher, ReferenceSet, read_image


def run_local(
    dataset: Dataset,
    images: Path,
    references: ReferenceSet | None = None,
    *,
    pixel_sources: dict[bytes, str] | None = None,
) -> tuple[Run, dict[str, object]]:
    digests = sorted(sample.sha256 for sample in dataset.samples)
    if len(set(digests)) != len(digests):
        raise ValueError("Duplicate input")
    predictions: list[Prediction] = []
    model_version: str | None = None
    durations: list[float] = []
    matcher = (
        ReferenceMatcher(references, images, set(digests), pixel_sources) if references else None
    )
    for digest in digests:
        image = read_image(images, digest)
        start = perf_counter()
        if matcher is not None:
            candidates = matcher.predict(image)
            durations.append(perf_counter() - start)
            model_version = matcher.version
            predictions.append(
                Prediction(
                    sha256=digest,
                    status="AVAILABLE" if candidates else "DEGRADED",
                    candidates=candidates,
                )
            )
            continue
        result = recognize_glyph(image)
        durations.append(perf_counter() - start)
        if model_version is not None and model_version != result.model_version:
            raise ValueError("Mixed model versions")
        model_version = result.model_version
        predictions.append(
            Prediction.model_validate(
                {
                    "sha256": digest,
                    "status": result.status,
                    "candidates": [item.model_dump() for item in result.candidates],
                }
            )
        )
    if model_version is None:
        raise ValueError("Empty dataset")
    run = Run(
        dataset_sha256=dataset.fingerprint(), model_version=model_version, predictions=predictions
    )
    report = evaluate(dataset, run)
    # Validation-only calls are not model inference benchmarks.
    if report["status"] == "SCORED":
        durations.sort()
        report["serial_call_timing"] = {
            "p50_ms": 1000 * durations[math.ceil(len(durations) * 0.5) - 1],
            "p95_ms": 1000 * durations[math.ceil(len(durations) * 0.95) - 1],
            "samples_per_second": len(durations) / sum(durations),
        }
    return run, report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path)
    parser.add_argument("images", type=Path)
    parser.add_argument("predictions", type=Path)
    parser.add_argument("--references", type=Path, help="Offline shape reference manifest")
    args = parser.parse_args()
    try:
        dataset = Dataset.model_validate_json(args.dataset.read_bytes())
        references = (
            ReferenceSet.model_validate_json(args.references.read_bytes())
            if args.references
            else None
        )
        run, report = run_local(dataset, args.images, references)
        with args.predictions.open("x", encoding="utf-8") as output:
            output.write(run.model_dump_json())
    except (OSError, ValueError, RuntimeError):
        parser.error("Check manifest, image digests, recognizer and unused output path")
    print(json.dumps(report, sort_keys=True, indent=2))
    if report["status"] != "SCORED":
        raise SystemExit(1)


if __name__ == "__main__":
    main()
