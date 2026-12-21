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

Kind `combine`. Listwise: rows with a missing item are left out, as SPSS
Reliability does by default. Reversed items become min + max - value
(min and max from the parameters, else as seen in the data). Alpha =
k / (k - 1) * (1 - sum of item variances / variance of the sum); the
standardised alpha uses the mean inter-item correlation.
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import columns, numbers, result, stat_table, table


def alpha(X):
    k = X.shape[1]
    tot = X.sum(axis=1)
    vt = tot.var(ddof=1)
    return k / (k - 1) * (1 - X.var(axis=0, ddof=1).sum() / vt) if vt > 0 else float("nan")


def combine(params, ctx, inputs=None):
    T = table(inputs, "stats.reliability")
    items = columns(T, params.get("items"), "items", numeric=True, min_n=2)
    rev = set(params.get("reverse") or [])
    for r in rev:
        if r not in items:
            raise ValueError(f"reverse: '{r}' is not one of the items")
    X = np.column_stack([numbers(T, c) for c in items])
    X = X[~np.isnan(X).any(axis=1)]
    if len(X) < 3:
        raise ValueError("items: fewer than three rows have an answer on every item")
    lo = params.get("scale_min")
    hi = params.get("scale_max")
    lo = float(np.nanmin(X)) if lo is None else float(lo)
    hi = float(np.nanmax(X)) if hi is None else float(hi)
    for j, c in enumerate(items):
        if c in rev:
            X[:, j] = lo + hi - X[:, j]
    k = len(items)
    R = np.corrcoef(X, rowvar=False)
    rbar = (R.sum() - k) / (k * (k - 1))
    std_alpha = k * rbar / (1 + (k - 1) * rbar)
    tot = X.sum(axis=1)
    irows = []
    for j, c in enumerate(items):
        rest = tot - X[:, j]
        r_it = float(np.corrcoef(X[:, j], rest)[0, 1]) if X[:, j].std() > 0 and rest.std() > 0 else None
        a_del = alpha(np.delete(X, j, axis=1)) if k > 2 else None
        irows.append([c + (" (reversed)" if c in rev else ""), float(X[:, j].mean()), float(X[:, j].std(ddof=1)), r_it, a_del])
    summary = stat_table([("Cronbach's alpha", alpha(X)), ("standardised alpha", std_alpha), ("items", k), ("rows used", len(X)),
                          ("rows left out (a missing item)", T.num_rows - len(X)), ("mean inter-item correlation", rbar)])
    return {"summary": summary, "items": result([("item", STRING), ("mean", NUMBER), ("sd", NUMBER), ("corrected_item_total_r", NUMBER), ("alpha_if_deleted", NUMBER)], irows)}
