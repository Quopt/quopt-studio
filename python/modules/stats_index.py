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
"""stats.index — index numbers, growth, chain index and CAGR per group.

Kind `combine`. Within each group the periods are sorted; index = 100 ×
value / value in the base period; growth_pct = the change against the
previous period in %; chain_index multiplies the period-to-period ratios
from 100 at the first period (the same as the plain index when every period
is there, but it is what statistics offices publish for changing baskets).
With a deflator (a price index, base 100) the values are first divided by
it, so everything is in real terms. CAGR = (last / first)^(1 / periods) - 1,
where periods counts the steps between the first and last period when the
time column is a number (years), else the number of rows minus one.
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, group_index, label, numbers, result, table, with_columns


def combine(params, ctx, inputs=None):
    T = table(inputs, "stats.index")
    v = column(T, params.get("value"), "value", numeric=True)
    tc = column(T, params.get("time"), "time")
    x = numbers(T, v)
    defl = params.get("deflator") or ""
    if defl:
        column(T, defl, "deflator", numeric=True)
        d = numbers(T, defl)
        x = np.where(d > 0, x / d * 100, np.nan)
    tnum = T.schema[tc].type == NUMBER
    tvals = T[tc]
    base = params.get("base")
    idx_out, gr_out, ch_out = (np.full(T.num_rows, np.nan) for _ in range(3))
    srows = []
    for key, idx in group_index(T, params.get("group_by")).items():
        order = idx[np.argsort(np.array([float(tvals[i]) if tnum else 0 for i in idx]) if tnum else np.array([str(tvals[i]) for i in idx]), kind="stable")]
        vv = x[order]
        labs = [label(tvals[i]) for i in order]
        if base is None or base == "":
            b = next((k for k in range(len(vv)) if not np.isnan(vv[k])), None)
        else:
            b = labs.index(label(base)) if label(base) in labs else None
            if b is None:
                raise ValueError(f"base: period '{label(base)}' is not in the data{' of group ' + ', '.join(map(str, key)) if key else ''}")
        bv = vv[b] if b is not None else np.nan
        idx_out[order] = 100 * vv / bv if bv else np.nan
        prev = np.r_[np.nan, vv[:-1]]
        gr_out[order] = np.where(prev != 0, 100 * (vv - prev) / np.abs(prev), np.nan)
        ratios = np.where(prev != 0, vv / prev, np.nan)
        ratios[0] = 1.0
        ch_out[order] = 100 * np.cumprod(ratios)
        ok = ~np.isnan(vv)
        if ok.sum() >= 2:
            f, l = np.nonzero(ok)[0][[0, -1]]
            steps = float(tvals[order[l]]) - float(tvals[order[f]]) if tnum else float(l - f)
            cagr = 100 * ((vv[l] / vv[f]) ** (1 / steps) - 1) if steps > 0 and vv[f] > 0 and vv[l] > 0 else None
            srows.append([", ".join(map(str, key)), labs[f], labs[l], float(vv[f]), float(vv[l]), 100 * (vv[l] / vv[f] - 1) if vv[f] else None, cagr])
    data = with_columns(T, [("index", NUMBER, idx_out), ("growth_pct", NUMBER, gr_out), ("chain_index", NUMBER, ch_out)]
                        + ([(f"{v}_real", NUMBER, x)] if defl else []))
    summary = result([("group", STRING), ("first_period", STRING), ("last_period", STRING), ("first_value", NUMBER), ("last_value", NUMBER),
                      ("total_growth_pct", NUMBER), ("cagr_pct", NUMBER)], srows)
    return {"data": data, "summary": summary}
