# Copyright (C) 2026 Quopt IT Services B.V.
# SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
#
# This file is part of Quopt Studio. It is dual licensed. You may use it
# under the terms of:
#   - the GNU Affero General Public License, version 3, as published by the
#     Free Software Foundation (see the LICENSE file), or
#   - a commercial licence agreement with Quopt IT Services B.V. (see LICENSING.md).
#
# This program is distributed in the hope that it will be useful, but WITHOUT
# ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
# FOR A PARTICULAR PURPOSE. See the GNU Affero General Public License for details.
#
"""Per-column statistics computed in one pass (ADR-0010).

A `Profiler` sees every batch once, keeps a small state per column and
produces the `columns` part of a dataset's meta.json. Memory use does not
grow with the number of rows (ADR-0003), except for the exact value counts
of text columns, which are capped (see TOP_CAP).

Per column:
- always:      type, count (non-missing), missing
- number:      mean, std (sample, n - 1), min, max, sum, integer (all values whole)
- both:        distinct, top (10 most frequent values with their counts),
               values (all values, when there are few)

`distinct` is exact while a column has at most EXACT_DISTINCT different
values; above that it is a HyperLogLog estimate (2^14 registers, standard
error about 0.8 %) and `distinct_exact` is false. `top` is exact while a
column has at most TOP_CAP different values; above that the counts come from
a Misra-Gries summary (they may be too low by at most `top_error`) and
`top_exact` is false. For number columns `top` is only kept while the values
are few (codes, years); for a continuous measure it is dropped.

`values` (1.1.0) lists every value, sorted, when a column has few: at most
VALUES_TEXT for text, VALUES_NUMBER for numbers (codes, years). The
dataset catalogue for the language model uses it to offer and check filter
values (build_catalog.py).

Approximate percentiles (t-digest) are not computed yet (ADR-0010, optional).

Everything is deterministic: the hashes do not depend on Python's per-process
hash seed, so the same data gives the same meta.json.

Runs unchanged in CPython and in Pyodide (NumPy only).
"""
import hashlib
import math

import numpy as np

from .table import NUMBER, STRING

PROFILE_VERSION = "1.1.0"
EXACT_DISTINCT = 10_000
TOP_CAP = 10_000
TOP_N = 10
VALUES_TEXT = 1000  # text columns with at most this many values list them all (1.1.0)
VALUES_NUMBER = 100  # same for number columns (codes, years)
HLL_P = 14
_HLL_M = 1 << HLL_P
_MASK64 = np.uint64(0xFFFFFFFFFFFFFFFF)


# ------------------------------------------------------------------ hashing
def _mix64(x):
    """splitmix64 finaliser on a uint64 array (wrapping arithmetic)."""
    with np.errstate(over="ignore"):
        x = (x ^ (x >> np.uint64(30))) * np.uint64(0xBF58476D1CE4E5B9)
        x = (x ^ (x >> np.uint64(27))) * np.uint64(0x94D049BB133111EB)
        return x ^ (x >> np.uint64(31))


def _hash_numbers(a):
    a = np.where(a == 0.0, 0.0, a)  # -0.0 and 0.0 are one value
    return _mix64(np.ascontiguousarray(a, dtype=np.float64).view(np.uint64))


def _hash_strings(values):
    return np.array([int.from_bytes(hashlib.blake2b(v.encode("utf-8"), digest_size=8).digest(), "little")
                     for v in values], dtype=np.uint64)


def _clz64(x):
    """Leading zero bits of each uint64 (64 for zero)."""
    x = x.copy()
    n = np.zeros(x.shape, dtype=np.int64)
    for s in (32, 16, 8, 4, 2, 1):
        top_zero = x < (np.uint64(1) << np.uint64(64 - s))
        n[top_zero] += s
        x[top_zero] <<= np.uint64(s)
    return np.where(x == 0, 64, n)


class _HLL:
    def __init__(self):
        self.reg = np.zeros(_HLL_M, dtype=np.uint8)

    def add_hashes(self, h):
        if h.size == 0:
            return
        idx = (h >> np.uint64(64 - HLL_P)).astype(np.int64)
        rest = (h << np.uint64(HLL_P)) & _MASK64
        # rank = position of the first 1-bit in the remaining 64 - p bits (1-based)
        rank = np.minimum(_clz64(rest) + 1, 64 - HLL_P + 1).astype(np.uint8)
        np.maximum.at(self.reg, idx, rank)

    def merge(self, other):
        np.maximum(self.reg, other.reg, out=self.reg)

    def estimate(self):
        m = float(_HLL_M)
        alpha = 0.7213 / (1 + 1.079 / m)
        z = np.sum(np.power(2.0, -self.reg.astype(np.float64)))
        e = alpha * m * m / z
        zeros = int(np.count_nonzero(self.reg == 0))
        if e <= 2.5 * m and zeros:
            e = m * math.log(m / zeros)  # linear counting for small cardinalities
        return int(round(e))


# ------------------------------------------------------------------ per column
class _Column:
    def __init__(self, name, type_):
        self.name, self.type = name, type_
        self.count = 0
        self.missing = 0
        # number
        self.mean = 0.0
        self.sum = 0.0
        self.m2 = 0.0
        self.min = math.inf
        self.max = -math.inf
        self.integer = True
        # distinct and top values
        self.exact = {}  # value -> count, while small
        self.exact_ok = True  # exact holds every distinct value
        self.mg_error = 0  # Misra-Gries: counts may be this much too low
        self.hll = None

    def update(self, a):
        if self.type == NUMBER:
            a = np.asarray(a, dtype=np.float64)
            present = ~np.isnan(a)
            vals = a[present]
        else:
            present = np.fromiter((v is not None for v in a), dtype=bool, count=len(a))
            vals = np.asarray(a, dtype=object)[present]
        n = int(vals.size)
        self.missing += int(len(a) - n)
        if n == 0:
            return
        if self.type == NUMBER:
            m = float(vals.mean())
            m2 = float(np.sum((vals - m) ** 2))
            tot = self.count + n
            delta = m - self.mean
            self.mean += delta * n / tot
            self.sum += float(vals.sum())
            self.m2 += m2 + delta * delta * self.count * n / tot
            self.min = min(self.min, float(vals.min()))
            self.max = max(self.max, float(vals.max()))
            if self.integer and not np.all(np.isfinite(vals) & (vals == np.floor(vals))):
                self.integer = False
        self.count += n
        uniq, counts = np.unique(vals if self.type == NUMBER else vals.astype(str), return_counts=True)
        self._count_values(uniq, counts)

    def _count_values(self, uniq, counts):
        keys = uniq.tolist()
        if self.hll is None and self.exact_ok:
            ex = self.exact
            for k, c in zip(keys, counts.tolist()):
                ex[k] = ex.get(k, 0) + c
            if len(ex) <= max(EXACT_DISTINCT, TOP_CAP):
                return
            # too many values: switch to HyperLogLog for distinct, Misra-Gries for top
            self.hll = _HLL()
            self.hll.add_hashes(self._hash(np.array(list(ex), dtype=uniq.dtype)))
            self.exact_ok = False
            self._shrink()
            return
        self.hll.add_hashes(self._hash(uniq))
        if self.type == NUMBER and not self.exact:
            return  # a continuous number column: no top list
        ex = self.exact
        for k, c in zip(keys, counts.tolist()):
            ex[k] = ex.get(k, 0) + c
        if len(ex) > TOP_CAP:
            self._shrink()

    def _shrink(self):
        """Misra-Gries step: subtract the (TOP_CAP // 10)-th largest count from
        every counter and drop those that reach zero. For number columns with
        many values the top list is dropped instead."""
        if self.type == NUMBER:
            self.exact = {}
            return
        keep = TOP_CAP // 10
        cut = sorted(self.exact.values(), reverse=True)[keep]
        self.mg_error += cut
        self.exact = {k: c - cut for k, c in self.exact.items() if c > cut}

    def _hash(self, uniq):
        return _hash_numbers(uniq) if self.type == NUMBER else _hash_strings(uniq.tolist())

    def result(self):
        r = {"type": self.type, "count": self.count, "missing": self.missing}
        if self.type == NUMBER:
            has = self.count > 0
            r.update({
                "mean": _num(self.mean) if has else None,
                "std": _num(math.sqrt(self.m2 / (self.count - 1))) if self.count > 1 else None,
                "min": _num(self.min) if has else None,
                "max": _num(self.max) if has else None,
                "sum": _num(self.sum),
                "integer": bool(self.integer and has),
            })
        if self.exact_ok:
            r["distinct"], r["distinct_exact"] = len(self.exact), True
        else:
            r["distinct"], r["distinct_exact"] = self.hll.estimate(), False
        if self.exact_ok and len(self.exact) <= (VALUES_NUMBER if self.type == NUMBER else VALUES_TEXT):
            r["values"] = [_num(k) if self.type == NUMBER else k for k in sorted(self.exact)]
        if self.exact:
            top = sorted(self.exact.items(), key=lambda kv: (-kv[1], str(kv[0])))[:TOP_N]
            r["top"] = [{"value": _num(k) if self.type == NUMBER else k, "count": c} for k, c in top]
            r["top_exact"] = self.exact_ok and self.mg_error == 0
            if self.mg_error:
                r["top_error"] = self.mg_error
        return r


def _num(v):
    v = float(v)
    if v.is_integer() and abs(v) < 2**53:
        return int(v)
    return v


class Profiler:
    """profile = Profiler(schema); profile.update(batch) per batch; profile.result()."""

    def __init__(self, schema):
        self.schema = schema
        self.rows = 0
        self.cols = [_Column(f.name, f.type) for f in schema.fields]

    def update(self, batch):
        self.rows += batch.num_rows
        for c in self.cols:
            c.update(batch[c.name])

    def result(self):
        """{"rows": n, "columns": [{"name", "type", "count", ...}, ...]} in schema order."""
        return {"rows": self.rows, "profile_version": PROFILE_VERSION,
                "columns": [{"name": c.name, **c.result()} for c in self.cols]}


__all__ = ["Profiler", "PROFILE_VERSION", "NUMBER", "STRING"]
