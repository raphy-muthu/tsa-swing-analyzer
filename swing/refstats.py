"""The tour range of one measurement, in the shape data/ranges.json and swing/scoring.py use."""

from collections.abc import Iterable

import numpy as np

PERCENTILES = {"p2_5": 2.5, "p15": 15, "p50": 50, "p85": 85, "p97_5": 97.5}


def summarize(values: Iterable[float], old: dict | None = None) -> dict:
    """Percentiles of one measurement over the tour swings. Noise (how far one reading can be off) is
    measured separately, so it is carried over from the measurement's `old` entry, not recomputed."""
    v = np.asarray(list(values), float)
    out = {name: round(float(np.percentile(v, q)), 3) for name, q in PERCENTILES.items()}
    return {**out, "n": len(v), "noise": (old or {}).get("noise", 0.0)}
