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
"""stats.reliability — Cronbach's alpha with item statistics.

Kind `blocks`. Listwise: rows with a missing item are left out, as SPSS
Reliability does by default. Reversed items become min + max - value
(min and max from the parameters, else as seen in the data). Alpha =
k / (k - 1) * (1 - sum of item variances / variance of the sum); the
standardised alpha uses the mean inter-item correlation.
"""
import numpy as np

from fit_common import Moments
from qstudio.table import NUMBER, STRING
from stats_common import columns, numbers, result, stat_table, table


def alpha_of(C):
    """Cronbach's alpha from the covariances of the items."""
    k, vt = len(C), C.sum()
    return k / (k - 1) * (1 - np.trace(C) / vt) if vt > 1e-13 * np.abs(C).sum() else float("nan")


async def complete(data, items, read=numbers):
    """(Moments of the rows with every item, lowest, highest answer, rows in all)."""
    m, lo, hi, total = Moments(len(items)), np.inf, -np.inf, 0
    async for b in data:
        X = np.column_stack([read(b, c) for c in items])
        X = X[~np.isnan(X).any(axis=1)]
        total += b.num_rows
        if len(X):
            m.add(X)
            lo, hi = min(lo, float(X.min())), max(hi, float(X.max()))
    return m, lo, hi, total


def turned(m, items, rev, lo, hi):
    """(means, covariances) with the reversed items scored lo + hi - x."""
    s = np.array([-1.0 if c in rev else 1.0 for c in items])
    return np.where(s < 0, lo + hi - m.mean, m.mean), m.S * s[:, None] * s[None, :] / (m.n - 1)


def rest_r(C, j):
    """The correlation of item j with the sum of the others."""
    row, v = C[j].sum(), C[j, j]
    rest = C.sum() - 2 * row + v
    return float(np.clip((row - v) / np.sqrt(v * rest), -1, 1)) if v > 0 and rest > 1e-13 * np.abs(C).sum() else None


async def run(params, ctx, inputs=None):
    data = table(inputs, "stats.reliability")
    items = columns(data, params.get("items"), "items", numeric=True, min_n=2)
    rev = set(params.get("reverse") or [])
    for r in rev:
        if r not in items:
            raise ValueError(f"reverse: '{r}' is not one of the items")
    m, low, high, total = await complete(data, items)
    if m.n < 3:
        raise ValueError("items: fewer than three rows have an answer on every item")
    lo, hi = params.get("scale_min"), params.get("scale_max")
    mean, C = turned(m, items, rev, low if lo is None else float(lo), high if hi is None else float(hi))
    k = len(items)
    with np.errstate(divide="ignore", invalid="ignore"):
        sd = np.sqrt(np.diag(C))
        R = C / sd[:, None] / sd[None, :]
    rbar = (R.sum() - k) / (k * (k - 1))
    std_alpha = k * rbar / (1 + (k - 1) * rbar)
    irows = []
    for j, c in enumerate(items):
        a_del = alpha_of(np.delete(np.delete(C, j, axis=0), j, axis=1)) if k > 2 else None
        irows.append([c + (" (reversed)" if c in rev else ""), float(mean[j]), float(sd[j]), rest_r(C, j), a_del])
    summary = stat_table([("Cronbach's alpha", alpha_of(C)), ("standardised alpha", std_alpha), ("items", k), ("rows used", m.n),
                          ("rows left out (a missing item)", total - m.n), ("mean inter-item correlation", rbar)])
    return {"summary": summary, "items": result([("item", STRING), ("mean", NUMBER), ("sd", NUMBER), ("corrected_item_total_r", NUMBER), ("alpha_if_deleted", NUMBER)], irows)}
