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
"""ml.features — prepare columns for a model: one-hot encoding, standardising,
min–max scaling, log transforms, ranks and interactions.

Kind combine. Each chosen column gets the transform; the result is added as a
new column (or columns, for one-hot) next to the original, unless replace is
on. Standardising and scaling use the statistics of the train rows when a
split column is given, so the test rows do not leak into them.
"""
import itertools

import numpy as np

from qstudio.table import NUMBER
from stats_common import column, columns, is_missing, label, numbers, table, with_columns

TRANSFORMS = ("one_hot", "standardise", "min_max", "log", "log1p", "square_root", "rank")


def combine(params, ctx, inputs=None):
    from scipy.stats import rankdata

    T = table(inputs, "ml.features")
    cols = columns(T, params.get("columns"), "columns")
    tr = params.get("transform", "standardise")
    if tr not in TRANSFORMS:
        raise ValueError(f"transform must be one of {', '.join(TRANSFORMS)}")
    sc = params.get("split_column")
    fit = np.ones(T.num_rows, dtype=bool)
    if sc:
        column(T, sc, "split column")
        fit = np.array([str(v).strip().lower() != "test" for v in T[sc].tolist()])
    new, drop = [], []
    for c in cols:
        if tr == "one_hot":
            vals = [None if is_missing(v) else label(v) for v in T[c].tolist()]
            levels = sorted({v for v, f in zip(vals, fit) if v is not None and f})
            if len(levels) > 100:
                raise ValueError(f"columns: '{c}' has {len(levels)} values; one-hot would add too many columns")
            for lv in levels[1:] if params.get("drop_first") else levels:
                new.append((f"{c}={lv}", NUMBER, np.array([np.nan if v is None else float(v == lv) for v in vals])))
            drop.append(c)
            continue
        column(T, c, "columns", numeric=True)
        x = numbers(T, c)
        if tr == "standardise":
            mu, sd = np.nanmean(x[fit]), np.nanstd(x[fit], ddof=1)
            y = (x - mu) / sd if sd else x * 0
        elif tr == "min_max":
            lo, hi = np.nanmin(x[fit]), np.nanmax(x[fit])
            y = (x - lo) / (hi - lo) if hi > lo else x * 0
        elif tr in ("log", "square_root"):
            if np.nanmin(x) < 0 or (tr == "log" and np.nanmin(x) <= 0):
                raise ValueError(f"columns: '{c}' has values {'≤ 0' if tr == 'log' else '< 0'}; use log1p or shift the column first")
            y = np.log(x) if tr == "log" else np.sqrt(x)
        elif tr == "log1p":
            if np.nanmin(x) <= -1:
                raise ValueError(f"columns: '{c}' has values ≤ −1, where log(1 + x) does not exist")
            y = np.log1p(x)
        else:
            y = np.full(len(x), np.nan)
            ok = ~np.isnan(x)
            y[ok] = rankdata(x[ok]) / ok.sum()
        new.append((c if params.get("replace") else f"{c}_{tr}", NUMBER, y))
    if params.get("interactions"):
        num = [c for c in cols if T.schema[c].type == NUMBER]
        for a, b in itertools.combinations(num, 2):
            new.append((f"{a}*{b}", NUMBER, numbers(T, a) * numbers(T, b)))
    out = with_columns(T, new)
    if params.get("replace") and drop:
        from qstudio.table import Batch, Schema
        keep = [f for f in out.schema.fields if f.name not in drop]
        out = Batch(Schema(keep), {f.name: out[f.name] for f in keep})
    return {"data": out}
