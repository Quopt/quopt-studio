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
"""psy.item_analysis — classical item analysis of one scale.

Kind `blocks`. Persons with a missing item are left out (listwise), as in
SPSS RELIABILITY. p (difficulty) = proportion right for keyed items, else
(mean - min) / (max - min). Item-rest correlation: the item against the sum
of the other items. McDonald's omega (total) from a one-factor model fitted
to the correlation matrix by iterated principal axis factoring, which
converges to the minimum-residual (ULS) solution of psych::omega:
omega = (Σλ)² / ((Σλ)² + Σ(1 - λ²)).
"""
from collections import Counter

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import columns, labels, numbers, result, stat_table, table
from stats_reliability import alpha_of, complete, rest_r, turned


def one_factor(R, iters=500, tol=1e-10):
    """Loadings of one common factor (iterated principal axis = minres)."""
    k = R.shape[0]
    h = 1 - 1 / np.diag(np.linalg.inv(R)) if np.linalg.matrix_rank(R) == k else np.full(k, 0.5)
    for _ in range(iters):
        Rh = R.copy()
        np.fill_diagonal(Rh, h)
        val, vec = np.linalg.eigh(Rh)
        lam = vec[:, -1] * np.sqrt(max(val[-1], 0))
        new = np.clip(lam ** 2, 0, 0.999)
        if np.max(np.abs(new - h)) < tol:
            h = new
            break
        h = new
    return lam if lam.sum() >= 0 else -lam


def omega(R):
    lam = one_factor(R)
    s = lam.sum() ** 2
    return float(s / (s + (1 - lam ** 2).sum())), lam


def _key(text):
    out = {}
    for part in str(text or "").replace(";", ",").split(","):
        if part.strip():
            if "=" not in part:
                raise ValueError(f"key: write item=answer pairs, like q1=B (got '{part.strip()}')")
            a, b = part.split("=", 1)
            out[a.strip()] = b.strip()
    return out


async def run(params, ctx, inputs=None):
    data = table(inputs, "psy.item_analysis")
    key = _key(params.get("key"))
    items = columns(data, params.get("items"), "items", numeric=not key, min_n=2)
    for k in key:
        if k not in items:
            raise ValueError(f"key: '{k}' is not one of the items")
    if key:
        for c in items:
            if c not in key:
                raise ValueError(f"key: give the right answer of '{c}' too")
    dist = {c: {} for c in items}

    def read(b, c):
        """The answers of an item as numbers; counts them on the way."""
        lab = labels(b, c)
        for v, n in Counter(lab).items():
            if v is not None:
                dist[c][v] = dist[c].get(v, 0) + n
        return numbers(b, c) if not key else np.array([np.nan if v is None else 1.0 if v == key[c] else 0.0 for v in lab])

    m, low, high, total = await complete(data, items, read)
    if m.n < 3:
        raise ValueError("items: fewer than three persons answered every item")
    if key:
        lo, hi = 0.0, 1.0
    else:
        lo = float(params["scale_min"]) if params.get("scale_min") is not None else low
        hi = float(params["scale_max"]) if params.get("scale_max") is not None else high
    rev = set(params.get("reversed") or [])
    mean, C = turned(m, items, rev, lo, hi)
    k = len(items)
    sd = np.sqrt(np.diag(C))
    with np.errstate(divide="ignore", invalid="ignore"):
        R = C / sd[:, None] / sd[None, :]
    ok_r = np.all(np.isfinite(R))
    om, lam = omega(R) if ok_r else (None, np.full(k, np.nan))
    rbar = (R.sum() - k) / (k * (k - 1)) if ok_r else None
    rows = []
    for j, c in enumerate(items):
        n = sum(dist[c].values())
        d = ", ".join(f"{a}: {100 * b / n:.0f}%" for a, b in sorted(dist[c].items(), key=lambda kv: (len(kv[0]), kv[0])))
        rows.append([c + (" (reversed)" if c in rev else ""), float(m.n), float(mean[j]), float((mean[j] - lo) / (hi - lo)) if hi > lo else None,
                     float(sd[j]), rest_r(C, j), alpha_of(np.delete(np.delete(C, j, axis=0), j, axis=1)) if k > 2 else None, float(lam[j]) if ok_r else None, d])
    summary = stat_table([("items", float(k)), ("persons used", float(m.n)), ("persons left out (a missing item)", float(total - m.n)),
                          ("Cronbach's alpha", alpha_of(C)), ("standardised alpha", k * rbar / (1 + (k - 1) * rbar) if rbar is not None else None),
                          ("McDonald's omega", om), ("mean inter-item correlation", rbar), ("mean score", float(mean.sum())), ("sd of the score", float(np.sqrt(max(C.sum(), 0.0))))])
    return {"items": result([("item", STRING), ("n", NUMBER), ("mean", NUMBER), ("p", NUMBER), ("sd", NUMBER), ("item_rest_r", NUMBER), ("alpha_if_deleted", NUMBER),
                             ("loading", NUMBER), ("answers", STRING)], rows),
            "summary": summary}
