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

Kind `blocks`. Each chosen column gets the transform; the result is added as a
new column (or columns, for one-hot) next to the original, unless replace is
on. Standardising and scaling use the statistics of the train rows when a
split column is given, so the test rows do not leak into them.
"""
import itertools

import numpy as np

from block_common import ROW, Segments, fields, in_order
from fit_common import Moments
from qstudio.sorter import aligned
from qstudio.store import empty
from qstudio.table import NUMBER, Batch
from stats_common import column, columns, labels, numbers, per_value, table, with_columns

TRANSFORMS = ("one_hot", "standardise", "min_max", "log", "log1p", "square_root", "rank")


async def run(params, ctx, inputs=None):
    data = table(inputs, "ml.features")
    cols = columns(data, params.get("columns"), "columns")
    tr = params.get("transform", "standardise")
    if tr not in TRANSFORMS:
        raise ValueError(f"transform must be one of {', '.join(TRANSFORMS)}")
    sc = params.get("split_column")
    if sc:
        column(data, sc, "split column")
    if tr != "one_hot":
        for c in cols:
            column(data, c, "columns", numeric=True)
    # What the transforms learn, from the rows that are not in the test part.
    k = len(cols)
    moments, low, lowest, high = [Moments(1) for _ in cols], np.full(k, np.nan), np.full(k, np.nan), np.full(k, np.nan)
    seen, ranks = [set() for _ in cols], None
    if tr == "rank":
        ranks = [ctx.store.sorter(fields(("x", NUMBER), (ROW, NUMBER)), ["x"]) for _ in cols]
    at = 0
    async for b in data:
        fit = np.array(per_value(lambda v: str(v).strip().lower() != "test", b[sc]), dtype=bool) if sc else np.ones(b.num_rows, dtype=bool)
        for i, c in enumerate(cols):
            if tr == "one_hot":
                seen[i].update(labels(b.filter(fit), c))
                continue
            x = numbers(b, c)
            lowest[i] = np.fmin.reduce(x, initial=lowest[i])
            low[i], high[i] = np.fmin.reduce(x[fit], initial=low[i]), np.fmax.reduce(x[fit], initial=high[i])
            ok = ~np.isnan(x)
            if tr == "standardise":
                moments[i].add(x[ok & fit][:, None])
            elif tr == "rank":
                ranks[i].add(Batch(ranks[i].schema, {"x": x[ok], ROW: at + np.flatnonzero(ok).astype(float)}))
        at += b.num_rows
    levels = [sorted(s - {None}) for s in seen]
    for i, c in enumerate(cols):
        if tr in ("log", "square_root") and (lowest[i] < 0 or (tr == "log" and lowest[i] <= 0)):
            raise ValueError(f"columns: '{c}' has values {'≤ 0' if tr == 'log' else '< 0'}; use log1p or shift the column first")
        if tr == "log1p" and lowest[i] <= -1:
            raise ValueError(f"columns: '{c}' has values ≤ −1, where log(1 + x) does not exist")
    replace, name = params.get("replace"), lambda c: c if params.get("replace") else f"{c}_{tr}"
    placed = [_ranks(ctx.store, r, at) for r in ranks] if ranks else []

    def start():
        takes = [aligned(p) for p in placed]

        def make(b):
            new = []
            for i, c in enumerate(cols):
                if tr == "one_hot":
                    vals = np.array(labels(b, c), dtype=object)
                    none = np.equal(vals, None).astype(bool)
                    for lv in levels[i][1:] if params.get("drop_first") else levels[i]:
                        new.append((f"{c}={lv}", NUMBER, np.where(none, np.nan, np.equal(vals, lv).astype(float))))
                    continue
                x = numbers(b, c)
                if tr == "standardise":
                    m = moments[i]
                    sd = np.sqrt(m.var()[0]) if m.n > 1 else np.nan
                    y = (x - (m.mean[0] if m.n else np.nan)) / sd if sd else x * 0
                elif tr == "min_max":
                    y = (x - low[i]) / (high[i] - low[i]) if high[i] > low[i] else x * 0
                elif tr == "rank":
                    y = takes[i](b.num_rows)["r"]
                else:
                    y = {"log": np.log, "square_root": np.sqrt, "log1p": np.log1p}[tr](x)
                new.append((name(c), NUMBER, y))
            if params.get("interactions"):
                num = [c for c in cols if b.schema[c].type == NUMBER]
                new += [(f"{a}*{c}", NUMBER, numbers(b, a) * numbers(b, c)) for a, c in itertools.combinations(num, 2)]
            out = with_columns(b, new)
            return out.select([n for n in out.schema.names if n not in cols]) if replace and tr == "one_hot" else out

        return make

    return {"data": data.map(start()(empty(data.schema)).schema, start)}


def _ranks(store, sorter, n):
    """Per row the average rank of its value as a share of the rows with a value, NaN without one."""
    ordered = in_order(store, sorter, sorter.schema)
    back = store.sorter(fields((ROW, NUMBER), ("r", NUMBER)), [ROW])
    for b, ((place, many, _), (tie, equal, _)) in Segments(store, ordered, [[], ["x"]]):
        back.add(Batch(back.schema, {ROW: b[ROW], "r": (place - tie + (equal + 1) / 2) / many}))
    out, at = store.keep(fields(("r", NUMBER))), 0

    def gap(k):
        for i in range(0, k, 1 << 18):
            out.add(Batch(out.schema, {"r": np.full(min(k - i, 1 << 18), np.nan)}))

    for b in back.blocks():
        end = int(b[ROW][-1]) + 1
        r = np.full(end - at, np.nan)
        r[b[ROW].astype(np.int64) - at] = b["r"]
        out.add(Batch(out.schema, {"r": r}))
        at = end
    gap(n - at)
    return out
