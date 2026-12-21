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

Kind combine; inputs left and right. Both keys are normalised first (lower
case, accents and punctuation removed, spaces collapsed, optional words
dropped) and compared with a similarity from 0 to 1: Levenshtein (1 − edit
distance / length of the longer), Jaro–Winkler (Winkler 1990, prefix scale
0.1 over at most 4 characters), or token set (the best Levenshtein
similarity among the shared words and either side's rest, so word order and
extra words matter less). Each left row gets its best right match at or above
the threshold; exact matches after normalisation score 1. Blocking compares
only keys with the same first character, which makes large tables feasible.
"""
import re
import unicodedata

import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import column, is_missing, label, table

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


def combine(params, ctx, inputs=None):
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
    lv = [None if is_missing(v) else normalise(label(v), drop) for v in L[lk].tolist()]
    rv = [None if is_missing(v) else normalise(label(v), drop) for v in R[rk].tolist()]
    exact = {}
    for j, v in enumerate(rv):
        if v is not None:
            exact.setdefault(v, j)
    cands = {}
    for j, v in enumerate(rv):
        if v:
            cands.setdefault(v[0] if block else "", []).append(j)
    work = sum(len(cands.get((v[0] if block else ""), [])) for v in lv if v)
    if work > 3_000_000:
        raise ValueError(f"{work:,} comparisons is too many in the browser; turn blocking on or filter the tables first")
    sim = SIM[method]
    best = []
    for v in lv:
        if not v:
            best.append((None, None))
            continue
        if v in exact:
            best.append((exact[v], 1.0))
            continue
        bj, bs = None, -1.0
        for j in cands.get(v[0] if block else "", []):
            s = sim(v, rv[j])
            if s > bs:
                bj, bs = j, s
        best.append((bj, bs) if bj is not None and bs >= thr else (None, bs if bj is not None else None))
    rnames = [n for n in R.schema.names]
    clash = {n: (f"{n}_right" if n in L.schema.names else n) for n in rnames}
    fields = list(L.schema.fields) + [Field(clash[n], R.schema[n].type) for n in rnames] + [Field("similarity", NUMBER)]
    idx_l, idx_r, sims = [], [], []
    for i, (j, s) in enumerate(best):
        if j is None and how == "inner":
            continue
        idx_l.append(i)
        idx_r.append(j)
        sims.append(np.nan if j is None else s)
    cols = {f.name: L[f.name][idx_l] for f in L.schema.fields}
    for n in rnames:
        src = R[n]
        if R.schema[n].type == NUMBER:
            cols[clash[n]] = np.array([np.nan if j is None else src[j] for j in idx_r], dtype=float)
        else:
            cols[clash[n]] = np.array([None if j is None else src[j] for j in idx_r], dtype=object)
    cols["similarity"] = np.array(sims, dtype=float)
    matched = [(i, j, s) for i, (j, s) in enumerate(best) if j is not None]
    review = sorted(((label(L[lk][i]), label(R[rk][j]), s) for i, j, s in matched if s < 1), key=lambda r: r[2])[:200]
    from stats_common import result
    summ = [["left rows", L.num_rows], ["matched exactly", sum(1 for _, _, s in matched if s == 1)],
            ["matched approximately", sum(1 for _, _, s in matched if s < 1)], ["not matched", L.num_rows - len(matched)]]
    ctx.note(matched=len(matched), threshold=thr, method=method)
    return {"data": Batch(Schema(fields), cols),
            "matches": result([("left", STRING), ("right", STRING), ("similarity", NUMBER)], [list(r) for r in review]),
            "summary": result([("statistic", STRING), ("value", NUMBER)], summ)}
