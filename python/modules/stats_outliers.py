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
"""stats.outliers — flag, drop or cap outliers by IQR, z-score or MAD.

Kind `combine`, per group. IQR: Tukey's fences Q1 - k·IQR and Q3 + k·IQR
with the quartiles as NumPy's default (linear interpolation; SPSS's
weighted average differs slightly in small samples). z-score: |x - mean| /
sd > k. MAD: |x - median| / (1.4826 × MAD) > k (Iglewicz and Hoaglin's
modified z-score uses 0.6745 × (x - median) / MAD, which is the same).
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import columns, group_index, keep_rows, numbers, result, table, with_columns

K = {"iqr": 1.5, "zscore": 3.0, "mad": 3.5}


def combine(params, ctx, inputs=None):
    T = table(inputs, "stats.outliers")
    names = columns(T, params.get("columns"), "columns", numeric=True)
    method = params.get("method", "iqr")
    if method not in K:
        raise ValueError("method must be iqr, zscore or mad")
    k = float(params.get("threshold") or K[method])
    action = params.get("action", "flag")
    if action not in ("flag", "drop", "cap"):
        raise ValueError("action must be flag, drop or cap")
    flag = np.zeros(T.num_rows, dtype=bool)
    capped = {c: numbers(T, c).copy() for c in names}
    rows = []
    groups = group_index(T, params.get("group_by"))
    for c in names:
        x = numbers(T, c)
        for key, idx in groups.items():
            v = x[idx]
            ok = ~np.isnan(v)
            if ok.sum() < 3:
                continue
            vv = v[ok]
            if method == "iqr":
                q1, q3 = np.percentile(vv, [25, 75])
                lo, hi = q1 - k * (q3 - q1), q3 + k * (q3 - q1)
                score = np.where(v < q1, (q1 - v) / (q3 - q1 or 1), np.where(v > q3, (v - q3) / (q3 - q1 or 1), 0))
            elif method == "zscore":
                m, s = vv.mean(), vv.std(ddof=1)
                lo, hi = m - k * s, m + k * s
                score = np.abs(v - m) / (s or 1)
            else:
                med = np.median(vv)
                mad = 1.4826 * np.median(np.abs(vv - med))
                lo, hi = med - k * mad, med + k * mad
                score = np.abs(v - med) / (mad or 1)
            out = ok & ((v < lo) | (v > hi))
            for j in np.nonzero(out)[0]:
                i = idx[j]
                rows.append([float(i + 1), c, ", ".join(map(str, key)), float(v[j]), float(lo), float(hi), float(score[j])])
            flag[idx[out]] = True
            capped[c][idx] = np.where(ok, np.clip(v, lo, hi), v)
    report = result([("row", NUMBER), ("column", STRING), ("group", STRING), ("value", NUMBER), ("lower_limit", NUMBER), ("upper_limit", NUMBER), ("score", NUMBER)], rows)
    if action == "flag":
        data = with_columns(T, [("outlier", NUMBER, flag.astype(float))])
    elif action == "drop":
        data = keep_rows(T, np.nonzero(~flag)[0])
    else:
        data = with_columns(T, [(c, NUMBER, capped[c]) for c in names])
    return {"data": data, "outliers": report}
