"""Serial CPU benchmark of the shape matcher, run in a fresh process."""

import argparse
import json
import math
import platform
import sys
from pathlib import Path
from time import perf_counter_ns

from calligraphy_ai.evaluate_recognition import Dataset
from calligraphy_ai.reference_matcher import ReferenceMatcher, ReferenceSet, read_image


def peak_rss_bytes() -> int:
    if sys.platform == "win32":
        import ctypes as c

        class Counters(c.Structure):
            _fields_ = [
                ("size", c.c_ulong),
                ("faults", c.c_ulong),
                ("peak_working_set", c.c_size_t),
                ("remaining", c.c_size_t * 7),
            ]

        counters = Counters()
        counters.size = c.sizeof(counters)
        # Pseudo-handle for the current process, including on 64-bit Windows.
        if not c.windll.psapi.GetProcessMemoryInfo(
            c.c_void_p(-1), c.byref(counters), counters.size
        ):
            raise OSError("Process memory unavailable")
        return int(counters.peak_working_set)

    else:
        import resource

        peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        return peak if platform.system() == "Darwin" else peak * 1024


def benchmark(
    dataset: Dataset, images: Path, bank: ReferenceSet, rounds: int, hourly_cny: float | None
) -> dict[str, object]:
    if not 1 <= rounds <= 100:
        raise ValueError("Invalid rounds")
    if hourly_cny is not None and (not math.isfinite(hourly_cny) or hourly_cny <= 0):
        raise ValueError("Invalid hourly rate")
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
    timings.sort()
    rate = len(timings) * 1e9 / sum(timings)
    return {
        "scope": "cpu_serial_warm_shape_infer",
        "platform": [platform.system(), platform.machine(), platform.python_version()],
        "model_version": matcher.version,
        "dataset_sha256": dataset.fingerprint(),
        "references": len(bank.references),
        "samples": len(digests),
        "samples_with_candidates": available,
        "calls": len(timings),
        "p50_ms": timings[math.ceil(len(timings) * 0.5) - 1] / 1e6,
        "p95_ms": timings[math.ceil(len(timings) * 0.95) - 1] / 1e6,
        "calls_per_second": rate,
        "process_peak_rss_bytes": peak_rss_bytes(),
        "hourly_cny": hourly_cny,
        "estimated_cny_per_1000_calls": (
            hourly_cny / 3600 * 1000 / rate if hourly_cny is not None else None
        ),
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
