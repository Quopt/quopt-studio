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
"""text.terms — word and phrase frequencies in a text column, and the
keywords that set each group apart (TF-IDF).

Kind `blocks`. Tokens are runs of letters and digits (accents kept), lower
case; stop words come from the project's own short lists (English, Dutch,
German, French). n-grams are formed within a text, not across texts, and
not across a removed stop word. Output terms: per group and term the count,
the share of all tokens in the group and the number of texts it occurs in.
Output keywords: per group the terms with the highest TF-IDF, with every
group as one document: tf × log((1 + G) / (1 + df)) + 1 (the smoothed
inverse document frequency), so a term frequent in one group and rare in
the others ranks first.
"""
import math
import re
from collections import Counter

import numpy as np

from block_common import fields
from qstudio.keytable import runs_of
from qstudio.table import NUMBER, STRING, Batch
from rank_common import whole_runs
from stats_common import column, is_missing, labels, table

TOKEN = re.compile(r"[^\W_]+(?:['’][^\W_]+)?", re.UNICODE)
STOP = {
    "en": "a about above after again against all am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself no nor not now of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours yourself yourselves also may might must shall us",
    "nl": "aan al alle alles als ben bij dan dat de der deze die dit doch doen door dus een eens en er ge geen geweest haar had heb hebben heeft hem het hier hij hoe hun iemand iets ik in is ja je kan kon kunnen maar me meer men met mij mijn moet na naar niet niets nog nu of om omdat onder ons ook op over reeds te tegen toch toen tot u uit uw van veel voor want waren was wat we wel werd wezen wie wij wil worden wordt zal ze zei zelf zich zij zijn zo zonder zou",
    "de": "aber alle als also am an auch auf aus bei bin bis bist da damit dann das dass dein dem den der des dich die dir doch du durch ein eine einem einen einer es euch für hab habe haben hat hatte ich ihm ihn ihr im in ist ja jede kann kein mich mir mit muss nach nicht noch nur ob oder ohne sein sich sie sind so über um und uns unser vom von vor war was weil wenn wer wie wir wird zu zum zur",
    "fr": "à au aux avec ce ces dans de des du elle en et eux il je la le les leur lui ma mais me même mes moi mon ne nos notre nous on ou par pas pour qu que qui sa se ses son sur ta te tes toi ton tu un une vos votre vous c d j l m n s t y été être avoir est sont",
}
STOP = {k: set(v.split()) for k, v in STOP.items()}


def tokens(text, stop, min_len):
    out = []
    for m in TOKEN.finditer(text.lower()):
        w = m.group(0)
        out.append(None if (w in stop or len(w) < min_len or w.isdigit()) else w)
    return out


def grams(toks, n):
    for i in range(len(toks) - n + 1):
        win = toks[i:i + n]
        if all(win):
            yield " ".join(win)


async def run(params, ctx, inputs=None):
    data = table(inputs, "text.terms")
    tc = column(data, params.get("text"), "text")
    gb = params.get("group_by")
    if gb:
        column(data, gb, "group by")
    lang = params.get("language", "en")
    if lang not in (*STOP, "none"):
        raise ValueError(f"language must be one of {', '.join([*STOP, 'none'])}")
    stop = set() if (lang == "none" or not params.get("stop_words", True)) else STOP[lang]
    stop |= {w.lower() for w in (params.get("extra_stop_words") or [])}
    ns = sorted({int(n) for n in (params.get("ngrams") or [1])})
    if not ns or ns[0] < 1 or ns[-1] > 4:
        raise ValueError("ngrams: word counts from 1 to 4, for example [1, 2]")
    min_len = int(params.get("min_length", 2))
    min_count = int(params.get("min_count", 2))
    top = int(params.get("top", 20))
    # Per term and group: when it first came, how often, in how many texts.
    found = ctx.store.key_table([STRING, STRING], ["min", "sum", "sum"])
    words, seen_at, texts = Counter(), 0, 0
    async for b in data:
        counts, docs = {}, Counter()
        for txt, g in zip(b[tc].tolist(), labels(b, gb) if gb else ["all"] * b.num_rows):
            if is_missing(txt):
                continue
            texts += 1
            if g is None:
                continue
            toks = tokens(str(txt), stop, min_len)
            seen = {}
            for n in ns:
                for t in grams(toks, n):
                    seen[t] = seen.get(t, 0) + 1
            words[g] += sum(1 for t in toks if t)
            for t, n in seen.items():
                k = (t, g)
                counts[k] = counts.get(k, 0) + n
                docs[k] += 1
        if counts:
            ks = np.empty((2, len(counts)), dtype=object)
            ks[0], ks[1] = zip(*counts)
            found.add([ks[0], ks[1]], [seen_at + np.arange(len(counts), dtype=float), np.array(list(counts.values()), dtype=float), np.array([docs[k] for k in counts], dtype=float)])
            seen_at += len(counts)
    names = sorted(words)
    place, G = {g: i for i, g in enumerate(names)}, len(names)
    totals = np.array([words[g] for g in names], dtype=float)
    all_terms = np.zeros(G)
    of = lambda a: np.fromiter(map(place.__getitem__, a.tolist()), dtype=np.intp, count=len(a))
    for (_, g), (_, n, _) in found.blocks():
        all_terms += np.bincount(of(g), weights=n, minlength=G)
    base = [("g", NUMBER), ("term", STRING), ("n", NUMBER)]
    by_count = ctx.store.sorter(fields(*base, ("at", NUMBER), ("texts", NUMBER)), ["g", ("n", {"descending": True}), "at"])
    by_score = ctx.store.sorter(fields(*base, ("score", NUMBER)), ["g", ("score", {"descending": True}), "term"])
    for (t, g), (at, n, d) in whole_runs(found.blocks(), 1):
        new, code = runs_of([t])
        in_groups = np.diff(np.r_[new, len(t)])
        rare = {k: math.log((1 + G) / (1 + k)) + 1 for k in set(in_groups.tolist())}
        df = np.array([rare[k] for k in in_groups.tolist()])[code]
        keep = n >= min_count
        i = of(g)[keep]
        by_count.add(Batch(by_count.schema, {"g": i.astype(float), "term": t[keep], "n": n[keep], "at": at[keep], "texts": d[keep]}))
        by_score.add(Batch(by_score.schema, {"g": i.astype(float), "term": t[keep], "n": n[keep], "score": n[keep] / all_terms[i] * df[keep]}))
    gname = gb or "group"
    labs = np.array(names, dtype=object)
    terms = ctx.store.keep(fields((gname, STRING), ("term", STRING), ("words", NUMBER), ("count", NUMBER), ("share", NUMBER), ("texts", NUMBER)))
    for b in by_count.blocks():
        i = b["g"].astype(np.intp)
        with np.errstate(divide="ignore", invalid="ignore"):
            share = np.where(totals[i] > 0, b["n"] / totals[i], np.nan)
        terms.add(Batch(terms.schema, dict(zip(terms.schema.names, (labs[i], b["term"], np.array([t.count(" ") + 1.0 for t in b["term"].tolist()]), b["n"], share, b["texts"])))))
    keywords = ctx.store.keep(fields((gname, STRING), ("rank", NUMBER), ("term", STRING), ("tf_idf", NUMBER), ("count", NUMBER)))
    now, had = None, 0
    for b in by_score.blocks():
        starts, _ = runs_of([b["g"]])
        for i, j in zip(starts.tolist(), np.r_[starts[1:], b.num_rows].tolist()):
            had = had if b["g"][i] == now else 0
            now, k = b["g"][i], max(0, min(j - i, top - had))
            keywords.add(Batch(keywords.schema, dict(zip(keywords.schema.names, (np.full(k, names[int(now)], dtype=object), had + 1.0 + np.arange(k), b["term"][i:i + k], b["score"][i:i + k], b["n"][i:i + k])))))
            had += j - i
    ctx.note(texts=texts, groups=G)
    return {"terms": terms, "keywords": keywords}
