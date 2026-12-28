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
"""data.compare — rows added, removed and changed between two tables.

Kind `blocks` with two inputs, left (old) and right (new), matched on the
key. A key that occurs twice in one table is an error (the match would be
ambiguous). Numbers equal within the tolerance are unchanged; a missing
value against a value is a change.
"""
import numpy as np

from block_common import ROW, fields, new_segments, whole_keys
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import columns, is_missing, label, per_value, stat_table


async def run(params, ctx, inputs):
    inputs = inputs or {}
    if "left" not in inputs or "right" not in inputs:
        raise ValueError("data.compare needs two input tables, left and right")
    L, R = inputs["left"], inputs["right"]
    key = list(params.get("key") or [])
    columns(L, key, "key")
    columns(R, key, "key")
    cols = list(params.get("columns") or [c for c in L.schema.names if c in R.schema and c not in key])
    for c in cols:
        if c not in L.schema or c not in R.schema:
            raise ValueError(f"columns: '{c}' is not in both tables")
    tol = float(params.get("tolerance") or 0)

    def numeric(c):
        return L.schema[c].type == R.schema[c].type == NUMBER

    # The rows of both tables in order of the key: the left and the right row of a key stand next to each other.
    ks, vs = [f"k{i}" for i in range(len(key))], [f"v{i}" for i in range(len(cols))]
    kinds = [(n, NUMBER if numeric(c) else STRING) for n, c in zip([*ks, *vs], [*key, *cols])]
    both, size = ctx.store.sorter(fields(*kinds, ("side", NUMBER), (ROW, NUMBER)), [*ks, "side"]), []
    for side, T in enumerate((L, R)):
        at = 0
        async for b in T:
            of = {n: b[c] if numeric(c) else np.array(per_value(lambda v: gone if is_missing(v) else label(v), b[c]), dtype=object) for n, c, gone in zip([*ks, *vs], [*key, *cols], [""] * len(ks) + [None] * len(vs))}
            both.add(Batch(both.schema, {**of, "side": np.full(b.num_rows, float(side)), ROW: np.arange(at, at + b.num_rows, dtype=float)}))
            at += b.num_rows
        size.append(at)

    def text(a):
        return per_value(lambda v: "" if is_missing(v) else label(v), a)

    kname = " | ".join(key)
    out = ctx.store.sorter(fields(("part", NUMBER), (ROW, NUMBER), ("col", NUMBER), (kname, STRING), ("left", STRING), ("right", STRING), ("difference", NUMBER)), ["part", ROW, "col"])
    number, changed, twice = np.zeros(3), 0, None  # rows removed, added and differences

    def add(part, b, col, left=None, right=None, diff=None):
        n = b.num_rows
        number[part] += n
        none = np.full(n, None, dtype=object)
        out.add(Batch(out.schema, {"part": np.full(n, float(part)), ROW: b[ROW], "col": np.full(n, float(col)), kname: np.array([" | ".join(k) for k in zip(*[text(b[c]) for c in ks])], dtype=object),
                                   "left": none if left is None else np.array(left, dtype=object), "right": none if right is None else np.array(right, dtype=object), "difference": np.full(n, np.nan) if diff is None else diff}))

    for b in whole_keys(both.blocks(), ks):
        side, keys = b["side"], [b[c] for c in ks]
        double = np.flatnonzero(~new_segments([*keys, side], b.num_rows))
        if len(double):
            i = double[np.lexsort([b[ROW][double], side[double]])[0]]
            twice = min(twice or (2,), (side[i], b[ROW][i], ", ".join(text(np.array([k[i]], dtype=k.dtype))[0] for k in keys)))
        if twice:
            continue
        new = new_segments(keys, b.num_rows)
        j = np.flatnonzero(~new)
        alone = new & np.r_[new[1:], True]
        for part in (0, 1):
            add(part, b.filter(alone & (side == part)), 0)
        old, now = (Batch(b.schema, {c: a[i] for c, a in b.columns.items()}) for i in (j - 1, j))
        differs = np.zeros(len(j), dtype=bool)
        for m, (c, v) in enumerate(zip(cols, vs)):
            x, y = old[v], now[v]
            if numeric(c):
                with np.errstate(invalid="ignore"):
                    d = ~(np.abs(x - y) <= tol) & ~(np.isnan(x) & np.isnan(y))
            else:
                d = (x != y).astype(bool)
            differs |= d
            x, y = x[d], y[d]
            add(2, old.filter(d), m, *([per_value(lambda q: None if is_missing(q) else label(q), a) for a in (x, y)] if numeric(c) else (x, y)), y - x if numeric(c) else None)
        changed += int(differs.sum())
    if twice:
        raise ValueError(f"key: {twice[2]} occurs twice in the {'right' if twice[0] else 'left'} table; choose a key that identifies one row")
    status, names = np.array(["removed", "added", "changed"], dtype=object), np.array([*cols, ""], dtype=object)
    rows = ctx.store.keep(Schema([Field(n, t) for n, t in [(kname, STRING), ("status", STRING), ("column", STRING), ("left", STRING), ("right", STRING), ("difference", NUMBER)]]))
    for b in out.blocks():
        part = b["part"].astype(np.intp)
        rows.add(Batch(rows.schema, {"status": status[part], "column": names[np.where(part == 2, b["col"], len(cols)).astype(np.intp)], **{c: b[c] for c in (kname, "left", "right", "difference")}}))
    summary = stat_table([("rows left", float(size[0])), ("rows right", float(size[1])), ("added", number[1]), ("removed", number[0]),
                          ("changed", float(changed)), ("unchanged", float(size[0] - number[0] - changed))])
    return {"changes": rows, "summary": summary}
