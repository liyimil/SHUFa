"""Common measurements for isolated serial inference benchmarks."""

import math
import platform
import sys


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


def validate_options(rounds: int, hourly_cny: float | None) -> None:
    if not 1 <= rounds <= 100:
        raise ValueError("Invalid rounds")
    if hourly_cny is not None and (not math.isfinite(hourly_cny) or hourly_cny <= 0):
        raise ValueError("Invalid hourly rate")


def summarize(timings: list[int], hourly_cny: float | None) -> dict[str, object]:
    timings.sort()
    rate = len(timings) * 1e9 / sum(timings)
    return {
        "platform": [platform.system(), platform.machine(), platform.python_version()],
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
