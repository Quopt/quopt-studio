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
"""data.rank — rank, dense rank, percent rank, percentile rank and n-tiles.

Kind `blocks`, per group. Missing values get no rank. rank: ties as chosen
(average, as SPSS RANK's default MEAN). percent_rank: (rank - 1) / (n - 1)
with the lowest rank of ties. percentile: the mid-point definition,
100 × (number below + half the number equal) / n. ntile: floor(n_tiles ×
(rank - 1) / n) + 1 in row order of the sorted values, as SQL NTILE.
"""
import numpy as np

from block_common import ROW, Segments, beside, carried, fields, group_keys, in_order
from qstudio.table import NUMBER, Batch
from stats_common import column, numbers, table

METHODS = ("rank", "dense", "percent_rank", "percentile", "ntile")


async def run(params, ctx, inputs):
    data = table(inputs, "data.rank")
    c = column(data, params.get("column"), "column", numeric=True)
    m = params.get("method", "rank")
    if m not in METHODS:
        raise ValueError(f"method must be one of {', '.join(METHODS)}")
    ties = params.get("ties", "average")
    if ties not in ("average", "min", "max", "first"):
        raise ValueError("ties must be average, min, max or first")
    group = list(params.get("group_by") or [])
    for g in group:
        column(data, g, "group by")
    store = ctx.store
    names = [f"g{i}" for i in range(len(group))]
    rows = store.sorter(fields(*[(g, data.schema[k].type) for g, k in zip(names, group)], ("x", NUMBER), (ROW, NUMBER)), [*names, "x"])
    ranks = store.sorter(fields((ROW, NUMBER), ("r", NUMBER)), [ROW])
    at = 0
    async for b in data:
        x = numbers(b, c)
        if params.get("descending"):
            x = -x
        place = np.arange(at, at + b.num_rows, dtype=float)
        at += b.num_rows
        ok = ~np.isnan(x)
        rows.add(Batch(rows.schema, {**dict(zip(names, [k[ok] for k in group_keys(b, group)])), "x": x[ok], ROW: place[ok]}))
        ranks.add(Batch(ranks.schema, {ROW: place[~ok], "r": np.full(int((~ok).sum()), np.nan)}))
    state = {}
    for b, ((place, n, _), (tie, equal, number)) in Segments(store, in_order(store, rows, rows.schema), [names, [*names, "x"]]):
        below = place - tie  # rows of the group with a lower value
        if m == "rank":
            r = place + 1 if ties == "first" else below + (1 if ties == "min" else equal if ties == "max" else (equal + 1) / 2)
        elif m == "dense":
            r = number - carried(number.astype(float), place == 0, state) + 1
        elif m == "percent_rank":
            r = np.where(n > 1, below / np.maximum(n - 1, 1), 0.0)
        elif m == "percentile":
            r = 100 * (below + equal / 2) / n
        else:
            r = np.floor(int(params.get("n", 4)) * place / n) + 1
        ranks.add(Batch(ranks.schema, {ROW: b[ROW], "r": np.asarray(r, dtype=float)}))
    into = params.get("into") or f"{m}_{c}"
    return {"data": beside(data, in_order(store, ranks, fields((into, NUMBER)), {into: "r"}))}
