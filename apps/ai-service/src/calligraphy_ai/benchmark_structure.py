"""Measure warm CPU comparisons on an authorized advice evaluation dataset."""

import argparse
import json
from pathlib import Path
from time import perf_counter_ns

from calligraphy_ai.benchmark_metrics import summarize, validate_options
from calligraphy_ai.evaluate_suggestions import Dataset, decode
from calligraphy_ai.reference_matcher import read_image
from calligraphy_ai.structure import (
    MEASUREMENT_VERSION,
    MODEL_VERSION,
    NORMALIZATION_VERSION,
    RULE_VERSION,
    compare_structure,
)


def benchmark(
    dataset: Dataset, images: Path, rounds: int, hourly_cny: float | None
) -> dict[str, object]:
    validate_options(rounds, hourly_cny)
    pairs = sorted(dataset.samples, key=lambda row: row.sha256)
    timings: list[int] = []
    comparable = 0
    with_advice = 0
    for iteration in range(rounds + 1):
        for pair in pairs:
            practice = read_image(images, pair.sha256)
            master = read_image(images, pair.master_sha256)
            start = perf_counter_ns()
            comparison = compare_structure(practice, master)
            elapsed = perf_counter_ns() - start
            actions = decode(comparison)
            if iteration:
                timings.append(elapsed)
            else:
                comparable += actions is not None
                with_advice += bool(actions)
        if not comparable:
            raise ValueError("No comparable samples")
    return {
        "scope": "cpu_serial_warm_compare_structure",
        "model_version": MODEL_VERSION,
        "normalization_version": NORMALIZATION_VERSION,
        "measurement_version": MEASUREMENT_VERSION,
        "rule_version": RULE_VERSION,
        "dataset_sha256": dataset.fingerprint(),
        "samples": len(pairs),
        "comparable_samples": comparable,
        "samples_with_advice": with_advice,
        **summarize(timings, hourly_cny),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path)
    parser.add_argument("images", type=Path)
    parser.add_argument("--rounds", type=int, default=5)
    parser.add_argument("--hourly-cny", type=float)
    args = parser.parse_args()
    try:
        report = benchmark(
            Dataset.model_validate_json(args.dataset.read_bytes()),
            args.images,
            args.rounds,
            args.hourly_cny,
        )
    except (OSError, ValueError, RuntimeError):
        parser.error("Check authorization, reviews, comparable pairs, rate and rounds")
    print(json.dumps(report, sort_keys=True, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
