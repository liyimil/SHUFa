"""Serial CPU benchmark of the shape matcher, run in a fresh process."""

import argparse
import json
from pathlib import Path
from time import perf_counter_ns

from calligraphy_ai.benchmark_metrics import summarize, validate_options
from calligraphy_ai.evaluate_recognition import Dataset
from calligraphy_ai.reference_matcher import ReferenceMatcher, ReferenceSet, read_image


def benchmark(
    dataset: Dataset, images: Path, bank: ReferenceSet, rounds: int, hourly_cny: float | None
) -> dict[str, object]:
    validate_options(rounds, hourly_cny)
    digests = sorted(row.sha256 for row in dataset.samples)
    if not digests or len(set(digests)) != len(digests):
        raise ValueError("Invalid samples")
    matcher = ReferenceMatcher(bank, images, set(digests))
    # One untimed pass verifies split isolation, including re-encoded duplicates.
    available = 0
    for digest in digests:
        available += bool(matcher.predict(read_image(images, digest)))
    if not available:
        raise ValueError("No predictions")
    timings: list[int] = []
    for _ in range(rounds):
        for digest in digests:
            data = read_image(images, digest)
            start = perf_counter_ns()
            matcher.infer(data)
            timings.append(perf_counter_ns() - start)
    return {
        "scope": "cpu_serial_warm_shape_infer",
        "model_version": matcher.version,
        "dataset_sha256": dataset.fingerprint(),
        "references": len(bank.references),
        "samples": len(digests),
        "samples_with_candidates": available,
        **summarize(timings, hourly_cny),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path)
    parser.add_argument("images", type=Path)
    parser.add_argument("references", type=Path)
    parser.add_argument("--rounds", type=int, default=5)
    parser.add_argument("--hourly-cny", type=float)
    args = parser.parse_args()
    try:
        report = benchmark(
            Dataset.model_validate_json(args.dataset.read_bytes()),
            args.images,
            ReferenceSet.model_validate_json(args.references.read_bytes()),
            args.rounds,
            args.hourly_cny,
        )
    except (OSError, ValueError, RuntimeError):
        parser.error("Check manifests, samples, nonempty predictions, rate and rounds")
    print(json.dumps(report, sort_keys=True, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
