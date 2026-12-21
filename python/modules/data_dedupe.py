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

Kind `combine` with one input: the table is read whole (at most 1,000,000
rows), because a duplicate may be anywhere.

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

from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from data_fuzzy_join import METHODS, SIM, normalise
from stats_common import columns, is_missing, keep_rows, label, stat_table, table

KEEP = ("first", "last", "most_complete")


def _find(parent, i):
    while parent[i] != i:
        parent[i] = parent[parent[i]]
        i = parent[i]
    return i


def _union(parent, a, b):
    ra, rb = _find(parent, a), _find(parent, b)
    if ra != rb:
        parent[max(ra, rb)] = min(ra, rb)


def _sim(a, b, kinds, f):
    tot, n = 0.0, 0
    for x, y, k in zip(a, b, kinds):
        if x is None or y is None:
            continue
        n += 1
        tot += (1.0 if x == y else 0.0) if k == NUMBER else f(x, y)
    return tot / n if n else 0.0


def combine(params, ctx, inputs=None):
    T = table(inputs, "data.dedupe")
    cols = columns(T, params.get("columns"), "columns")
    block = columns(T, params.get("block_on") or [], "block_on", min_n=0)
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
    max_pairs = int(params.get("max_pairs", 2_000_000))
    drop = {normalise(w) for w in (params.get("ignore_words") or []) if str(w).strip()}
    n = T.num_rows
    kinds = [T.schema[c].type for c in cols]

    def norm(c, v):
        if is_missing(v):
            return None
        if T.schema[c].type == NUMBER:
            return label(v)
        s = normalise(v, drop)
        return s or None
    vals = [T[c].tolist() for c in cols]
    recs = [tuple(norm(c, v[i]) for c, v in zip(cols, vals)) for i in range(n)]
    bvals = [T[c].tolist() for c in block]
    bkeys = [tuple(None if is_missing(v[i]) else label(v[i]) for v in bvals) for i in range(n)]

    parent = list(range(n))
    # Exact (normalised) duplicates first: cheap, and they need no comparison.
    first = {}
    for i, (r, b) in enumerate(zip(recs, bkeys)):
        if all(x is None for x in r):
            continue
        j = first.setdefault((b, r), i)
        if j != i:
            _union(parent, j, i)
    pairs = 0
    if match == "similar":
        f = SIM[method]
        blocks = {}
        for (b, r), i in first.items():
            blocks.setdefault(b, []).append((r, i))
        pairs = sum(len(v) * (len(v) - 1) // 2 for v in blocks.values())
        if pairs > max_pairs:
            raise ValueError(f"comparing every pair would take {pairs:,} comparisons, more than max_pairs ({max_pairs:,}). "
                             "Add block_on columns that duplicates share exactly (a postcode, a birth date, a city), or use match exact")
        for items in blocks.values():
            for a in range(len(items)):
                ra, ia = items[a]
                for b in range(a + 1, len(items)):
                    rb, ib = items[b]
                    if _sim(ra, rb, kinds, f) >= thr:
                        _union(parent, ia, ib)
    groups = {}
    for i in range(n):
        groups.setdefault(_find(parent, i), []).append(i)
    filled = np.array([sum(not is_missing(T[c][i]) for c in T.schema.names) for i in range(n)]) if n else np.zeros(0)
    kept, gid, gsize, gkeep, gsim, grow = [], [], [], [], [], []
    f = SIM[method] if match == "similar" else (lambda x, y: 1.0 if x == y else 0.0)
    k = 0
    for root in sorted(groups):
        rows = groups[root]
        if keep == "first":
            best = rows[0]
        elif keep == "last":
            best = rows[-1]
        else:
            best = max(rows, key=lambda i: (filled[i], -i))
        kept.append(best)
        if len(rows) > 1:
            k += 1
            for i in rows:
                gid.append(float(k))
                gsize.append(float(len(rows)))
                gkeep.append(1.0 if i == best else 0.0)
                gsim.append(1.0 if i == best else round(_sim(recs[i], recs[best], kinds, f), 4))
                grow.append(i)
    kept.sort()
    G = keep_rows(T, np.array(grow, dtype=np.int64))
    gfields = [Field("group", NUMBER), Field("group_size", NUMBER), Field("kept", NUMBER), Field("similarity", NUMBER), Field("row", NUMBER)] + list(T.schema.fields)
    gcols = {"group": np.array(gid, dtype=float), "group_size": np.array(gsize, dtype=float), "kept": np.array(gkeep, dtype=float),
             "similarity": np.array(gsim, dtype=float), "row": np.array(grow, dtype=float) + 1}
    clash = [c for c in gcols if c in T.schema]
    if clash:
        raise ValueError(f"the table already has a column called {clash[0]}; rename it first")
    gcols.update({c: G[c] for c in T.schema.names})
    summary = stat_table([("rows", float(n)), ("records", float(len(kept))), ("rows removed", float(n - len(kept))),
                          ("groups with duplicates", float(k)), ("pairs compared", float(pairs)),
                          ("threshold", thr if match == "similar" else 1.0)])
    return {"data": keep_rows(T, np.array(kept, dtype=np.int64)), "groups": Batch(Schema(gfields), gcols), "summary": summary}
