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
"""data.fuzzy_join — join two tables on names that are spelled differently.

Kind `blocks`; inputs left and right. Both keys are normalised first (lower
case, accents and punctuation removed, spaces collapsed, optional words
dropped) and compared with a similarity from 0 to 1: Levenshtein (1 − edit
distance / length of the longer), Jaro–Winkler (Winkler 1990, prefix scale
0.1 over at most 4 characters), or token set (the best Levenshtein
similarity among the shared words and either side's rest, so word order and
extra words matter less). Each left row gets its best right match at or above
the threshold; exact matches after normalisation score 1. Blocking compares
only keys with the same first character, which makes large tables feasible.
"""
import math
import re
import unicodedata

import numpy as np

from block_common import ROW, fetch, fields, in_order, repeated
from qstudio.sorter import aligned
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import column, is_missing, label, per_value, result, table

METHODS = ("levenshtein", "jaro_winkler", "token_set")


def normalise(s, drop=()):
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode("ascii").lower()
    s = re.sub(r"[^a-z0-9]+", " ", s)
    words = [w for w in s.split() if w not in drop]
    return " ".join(words)


def levenshtein(a, b):
    if a == b:
        return 0
    if len(a) < len(b):
        a, b = b, a
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def lev_sim(a, b):
    m = max(len(a), len(b))
    return 1.0 if m == 0 else 1 - levenshtein(a, b) / m


def jaro_winkler(a, b, p=0.1):
    if a == b:
        return 1.0
    la, lb = len(a), len(b)
    if not la or not lb:
        return 0.0
    rng = max(la, lb) // 2 - 1
    ma, mb = [False] * la, [False] * lb
    m = 0
    for i, ca in enumerate(a):
        for j in range(max(0, i - rng), min(lb, i + rng + 1)):
            if not mb[j] and b[j] == ca:
                ma[i] = mb[j] = True
                m += 1
                break
    if not m:
        return 0.0
    sa = [c for c, f in zip(a, ma) if f]
    sb = [c for c, f in zip(b, mb) if f]
    t = sum(x != y for x, y in zip(sa, sb)) / 2
    jaro = (m / la + m / lb + (m - t) / m) / 3
    pre = 0
    for x, y in zip(a[:4], b[:4]):
        if x != y:
            break
        pre += 1
    return jaro + pre * p * (1 - jaro)


def token_set(a, b):
    A, Bs = set(a.split()), set(b.split())
    common = " ".join(sorted(A & Bs))
    ra = " ".join(sorted(A - Bs))
    rb = " ".join(sorted(Bs - A))
    t1 = (common + " " + ra).strip()
    t2 = (common + " " + rb).strip()
    if common and (not ra or not rb):
        return 1.0  # one side's words are all in the other
    return max(lev_sim(common, t1) if common else 0.0, lev_sim(common, t2) if common else 0.0, lev_sim(t1, t2))


SIM = {"levenshtein": lev_sim, "jaro_winkler": jaro_winkler, "token_set": token_set}


async def run(params, ctx, inputs):
    L = table(inputs, "data.fuzzy_join", "left")
    R = table(inputs, "data.fuzzy_join", "right")
    lk = column(L, params.get("left_key"), "left key")
    rk = column(R, params.get("right_key") or params.get("left_key"), "right key")
    method = params.get("method", "jaro_winkler")
    if method not in METHODS:
        raise ValueError(f"method must be one of {', '.join(METHODS)}")
    thr = float(params.get("threshold", 0.9))
    if not 0 < thr <= 1:
        raise ValueError("threshold: a similarity between 0 and 1, for example 0.9")
    drop = {normalise(w) for w in (params.get("ignore_words") or []) if normalise(w)}
    how = params.get("how", "inner")
    block = bool(params.get("blocking", False))
    store, sim = ctx.store, SIM[method]

    async def names(T, key):
        """The different names of a table: (name, its first row, how many rows have it), in order of the name."""
        found, at = store.key_table([STRING], ["min", "sum"]), 0
        async for b in T.select([key]):
            v = np.array(per_value(lambda v: None if is_missing(v) else normalise(label(v), drop), b[key]), dtype=object)
            found.add([v], [np.arange(at, at + b.num_rows, dtype=float), np.ones(b.num_rows)])
            at += b.num_rows
        out = store.keep(fields(("name", STRING), ("row", NUMBER), ("n", NUMBER)))
        for (v,), (row, n) in found.blocks():
            some = np.not_equal(v, None)
            out.add(Batch(out.schema, {"name": v[some], "row": row[some], "n": n[some]}))
        return out

    left, right = await names(L, lk), await names(R, rk)
    # Every different name of the left table against those of the right table: the same name, else the one most alike.
    ln = store.keep(fields(("name", STRING), ("row", NUMBER), ("similarity", NUMBER)))
    for a in left:
        some = [v != "" for v in a["name"].tolist()]
        todo = dict.fromkeys(a["name"][some].tolist())
        got = {}
        for b in right:
            for v, j in zip(b["name"].tolist(), b["row"].tolist()):
                if v in todo:
                    got[v] = (1.0, j, True)
        todo = [v for v in todo if v not in got]
        for b in right:
            if not todo:
                break
            groups = {}
            for v, j in zip(b["name"].tolist(), b["row"].tolist()):
                if v:
                    groups.setdefault(v[0] if block else "", []).append((v, j))
            for v in todo:
                bs, bj, _ = got.get(v, (-1.0, math.inf, False))
                for w, j in groups.get(v[0] if block else "", ()):
                    s = sim(v, w)
                    if s > bs or (s == bs and j < bj):
                        bs, bj = s, j
                got[v] = (bs, bj, False)
        ok = {v: (j, s) for v, (s, j, exact) in got.items() if exact or s >= thr}
        both = [ok.get(v, (np.nan, np.nan)) for v in a["name"].tolist()]
        ln.add(Batch(ln.schema, {"name": a["name"], "row": np.array([j for j, _ in both], dtype=float), "similarity": np.array([s for _, s in both], dtype=float)}))
    # Back to the rows of the left table: by name, and then in their own order again.
    sizes = store.keep(fields(("n", NUMBER), ("row", NUMBER), ("similarity", NUMBER)))
    for a, b in zip(left, ln):
        sizes.add(Batch(sizes.schema, {"n": a["n"], "row": b["row"], "similarity": b["similarity"]}))
    rows, back, at = store.sorter(fields(("name", STRING), (ROW, NUMBER)), ["name"]), store.sorter(fields((ROW, NUMBER), ("row", NUMBER), ("similarity", NUMBER)), [ROW]), 0
    async for b in L.select([lk]):
        v = np.array(per_value(lambda v: None if is_missing(v) else normalise(label(v), drop), b[lk]), dtype=object)
        place, some = np.arange(at, at + b.num_rows, dtype=float), np.not_equal(v, None)
        at += b.num_rows
        rows.add(Batch(rows.schema, {"name": v, ROW: place}).filter(some))
        none = np.full(int((~some).sum()), np.nan)
        back.add(Batch(back.schema, {ROW: place[~some], "row": none, "similarity": none}))
    take = repeated(sizes)
    for b in rows.blocks():
        of = take(b.num_rows)
        back.add(Batch(back.schema, {ROW: b[ROW], "row": of["row"], "similarity": of["similarity"]}))
    places, alike = store.keep(fields(("row", NUMBER))), store.keep(fields(("similarity", NUMBER)))
    exact = near = 0
    for b in back.blocks():
        places.add(Batch(places.schema, {"row": b["row"]}))
        alike.add(Batch(alike.schema, {"similarity": b["similarity"]}))
        exact += int((b["similarity"] == 1).sum())
        near += int((b["similarity"] < 1).sum())
    other = {n: (f"{n}_right" if n in L.schema.names else n) for n in R.schema.names}
    found = await fetch(store, R, other, places)
    new = [*[(other[n], R.schema[n].type) for n in R.schema.names], ("similarity", NUMBER)]
    schema = Schema(list(L.schema.fields) + [Field(n, t) for n, t in new])

    def start():
        theirs, how_alike = aligned(found), aligned(alike)

        def add(b):
            r, s = theirs(b.num_rows), how_alike(b.num_rows)["similarity"]
            out = Batch(schema, {**b.columns, **r.columns, "similarity": s})
            return out.filter(~np.isnan(s)) if how == "inner" else out

        return add

    review, name, theirs, how_alike = store.sorter(fields(("left", STRING), ("right", STRING), ("similarity", NUMBER)), ["similarity"]), other[rk], aligned(found), aligned(alike)
    if near:
        async for b in L.select([lk]):
            r, s = theirs(b.num_rows)[name], how_alike(b.num_rows)["similarity"]
            some = s < 1
            review.add(Batch(review.schema, {"left": np.array(per_value(label, b[lk][some]), dtype=object), "right": np.array(per_value(label, r[some]), dtype=object), "similarity": s[some]}))
    ctx.note(matched=exact + near, threshold=thr, method=method)
    return {"data": L.map(schema, start), "matches": in_order(store, review, review.schema),
            "summary": result([("statistic", STRING), ("value", NUMBER)], [["left rows", at], ["matched exactly", exact], ["matched approximately", near], ["not matched", at - exact - near]])}
