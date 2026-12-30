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
"""data.dedupe — find duplicate records within one table, also when spelled differently.

Kind `blocks` with one input: equal records are found by sorting, in the
temporary storage of the run when memory is full. With `match` "similar" every
different record is compared with every other one of the same block.

Two rows are the same record when their `columns` are alike: each column is
normalised (case, accents, punctuation, the `ignore_words` left out) and
compared. With `match` "exact" the normalised values must be equal; with
"similar" the record similarity, the mean over the columns that both rows
fill of the column similarity (Jaro-Winkler by default, as in data.fuzzy_join),
must reach `threshold`. Number columns are compared exactly. Columns in
`block_on` must be exactly equal before two rows are compared at all (a
postcode, a birth date): that keeps large tables fast and avoids silly
matches.

Matches are joined into groups: when A is like B and B like C, A, B and C are
one record (single linkage). One row per group stays: the `keep` rule picks
the first, the last, or the most complete row (most filled columns; ties:
the first).

Outputs: `data` (one row per record), `groups` (every row of a group with
more than one row: group number, size, whether it is kept and its similarity
to the kept row) and `summary`.
"""
import numpy as np

from block_common import ROW, Segments, carried, fields, in_order, pick_rows, schema_with, whole_keys
from qstudio.keytable import runs_of
from qstudio.sorter import aligned
from qstudio.table import NUMBER, STRING, Batch
from data_fuzzy_join import METHODS, SIM, normalise
from stats_common import columns, is_missing, label, labels, per_value, stat_table, table

KEEP = ("first", "last", "most_complete")


def _sim(a, b, kinds, f):
    tot, n = 0.0, 0
    for x, y, k in zip(a, b, kinds):
        if x is None or y is None:
            continue
        n += 1
        tot += (1.0 if x == y else 0.0) if k == NUMBER else f(x, y)
    return tot / n if n else 0.0


async def run(params, ctx, inputs):
    data = table(inputs, "data.dedupe")
    cols = columns(data, params.get("columns"), "columns")
    block = columns(data, params.get("block_on") or [], "block_on", min_n=0)
    match = params.get("match", "similar")
    if match not in ("exact", "similar"):
        raise ValueError("match must be exact or similar")
    method = params.get("method", "jaro_winkler")
    if method not in METHODS:
        raise ValueError(f"method must be one of {', '.join(METHODS)}")
    thr = float(params.get("threshold", 0.9))
    if not 0 < thr <= 1:
        raise ValueError("threshold must be above 0 and at most 1")
    keep = params.get("keep", "most_complete")
    if keep not in KEEP:
        raise ValueError(f"keep must be one of {', '.join(KEEP)}")
    max_pairs = params.get("max_pairs")
    drop = {normalise(w) for w in (params.get("ignore_words") or []) if str(w).strip()}
    kinds = [data.schema[c].type for c in cols]
    marks = ("group", "group_size", "kept", "similarity", "row")
    clash = [c for c in marks if c in data.schema]
    if clash:
        raise ValueError(f"the table already has a column called {clash[0]}; rename it first")

    def norm(c, v):
        if is_missing(v):
            return None
        if data.schema[c].type == NUMBER:
            return label(v)
        s = normalise(v, drop)
        return s or None

    store = ctx.store
    bs, rs = [f"b{i}" for i in range(len(block))], [f"r{i}" for i in range(len(cols))]
    rows = store.sorter(fields(*[(k, STRING) for k in [*bs, *rs]], (ROW, NUMBER), ("filled", NUMBER)), [*bs, *rs])
    kept, n = store.sorter(fields((ROW, NUMBER)), [ROW]), 0
    async for b in data:
        of = {k: np.array(per_value(lambda v: norm(c, v), b[c]), dtype=object) for k, c in zip(rs, cols)}
        of.update({k: np.array(labels(b, c), dtype=object) for k, c in zip(bs, block)})
        filled = sum((~np.isnan(b[f.name]) if f.type == NUMBER else np.not_equal(b[f.name], None) & np.not_equal(b[f.name], "")).astype(float) for f in b.schema.fields)
        place, blank = np.arange(n, n + b.num_rows, dtype=float), np.all([np.equal(of[k], None) for k in rs], axis=0)
        n += b.num_rows
        rows.add(Batch(rows.schema, {**of, ROW: place, "filled": filled}).filter(~blank))
        kept.add(Batch(kept.schema, {ROW: place[blank]}))  # nothing to compare: a record of its own
    # Equal (normalised) records stand together now; each run of them goes by its first row.
    rows = in_order(store, rows, rows.schema)
    pairs, parent = 0, {}
    if match == "similar":
        f = SIM[method]
        first = store.keep(rows.schema)
        for b, ((place, _, _),) in Segments(store, rows, [[*bs, *rs]]):
            first.add(b.filter(place == 0))
        alone = store.key_table([STRING] * max(len(bs), 1), ["sum"])
        for b in first:
            alone.add([b[k] for k in bs] or [np.full(b.num_rows, "", dtype=object)], [np.ones(b.num_rows)])
        pairs = int(sum((k * (k - 1) / 2).sum() for (k,) in alone.unordered()))
        if max_pairs is not None and pairs > int(max_pairs):
            raise ValueError(f"comparing every pair would take {pairs:,} comparisons, more than max_pairs ({int(max_pairs):,}). "
                             "Add block_on columns that duplicates share exactly (a postcode, a birth date, a city), or use match exact")

        def root(i):
            while parent.get(i, i) != i:
                parent[i] = i = parent.get(parent[i], parent[i])
            return i

        for b in whole_keys(first, bs):
            at, _ = runs_of([b[k] for k in bs]) if bs else ([0], None)
            recs, ids = list(zip(*[b[k].tolist() for k in rs])), b[ROW].tolist()
            for lo, hi in zip(at, [*at[1:], b.num_rows]):
                for i in range(lo, hi):
                    for j in range(i + 1, hi):
                        if _sim(recs[i], recs[j], kinds, f) >= thr:
                            x, y = root(ids[i]), root(ids[j])
                            if x != y:
                                parent[max(x, y)] = min(x, y)
        parent = {i: root(i) for i in list(parent)}
    linked = np.array(sorted(set(parent) | set(parent.values())), dtype=float)
    to = np.array([parent.get(i, i) for i in linked.tolist()], dtype=float)
    order = [ROW] if keep == "first" else [(ROW, {"descending": True})] if keep == "last" else [("filled", {"descending": True}), ROW]
    groups, state = store.sorter(fields(("root", NUMBER), *[(k, STRING) for k in rs], (ROW, NUMBER), ("filled", NUMBER)), ["root", *order]), {}  # the row that stays first
    for b, ((place, size, _),) in Segments(store, rows, [[*bs, *rs]]):
        root_ = carried(b[ROW], place == 0, state)
        many = size > 1
        if len(linked):
            i = np.minimum(np.searchsorted(linked, root_), len(linked) - 1)
            found = linked[i] == root_
            root_, many = np.where(found, to[i], root_), many | found
        kept.add(Batch(kept.schema, {ROW: b[ROW][~many]}))
        groups.add(Batch(groups.schema, {"root": root_, **{k: b[k] for k in groups.schema.names[1:]}}).filter(many))
    found = store.sorter(fields((ROW, NUMBER), *[(k, NUMBER) for k in marks[:4]]), [ROW])
    best, k = None, 0
    for b, ((place, size, number),) in Segments(store, in_order(store, groups, groups.schema), [["root"]]):
        stays = place == 0
        kept.add(Batch(kept.schema, {ROW: b[ROW][stays]}))
        sim = np.ones(b.num_rows)
        if match == "similar":
            for i, (r, s) in enumerate(zip(zip(*[b[c].tolist() for c in rs]), stays.tolist())):
                if s:
                    best = r
                elif r != best:
                    sim[i] = round(_sim(r, best, kinds, f), 4)
        k = int(number[-1]) + 1
        found.add(Batch(found.schema, {ROW: b[ROW], "group": number + 1.0, "group_size": size.astype(float), "kept": stays * 1.0, "similarity": sim}))
    found = in_order(store, found, found.schema)
    out, take, at = store.sorter(schema_with(fields(*[(m, NUMBER) for m in marks]), [(f.name, f.type) for f in data.schema.fields]), ["group", "row"]), aligned(found), 0
    if found.num_rows:
        member = pick_rows(data, found).start()
        async for b in data:
            b = member(b)
            of = take(b.num_rows)
            out.add(Batch(out.schema, {**{m: of[m] for m in marks[:4]}, "row": of[ROW] + 1, **b.columns}))
    summary = stat_table([("rows", float(n)), ("records", float(kept.num_rows)), ("rows removed", float(n - kept.num_rows)),
                          ("groups with duplicates", float(k)), ("pairs compared", float(pairs)),
                          ("threshold", thr if match == "similar" else 1.0)])
    return {"data": pick_rows(data, in_order(store, kept, kept.schema)), "groups": in_order(store, out, out.schema), "summary": summary}
