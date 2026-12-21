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

Kind combine. Tokens are runs of letters and digits (accents kept), lower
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

from qstudio.table import NUMBER, STRING
from stats_common import column, is_missing, label, result, table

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


def combine(params, ctx, inputs=None):
    T = table(inputs, "text.terms")
    tc = column(T, params.get("text"), "text")
    gb = params.get("group_by")
    if gb:
        column(T, gb, "group by")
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
    counts, docs, totals = {}, {}, Counter()
    groups = [None if (not gb or is_missing(v)) else label(v) for v in (T[gb].tolist() if gb else [None] * T.num_rows)]
    for txt, g in zip(T[tc].tolist(), groups):
        if is_missing(txt):
            continue
        key = g if gb else "all"
        if gb and g is None:
            continue
        toks = tokens(str(txt), stop, min_len)
        c = counts.setdefault(key, Counter())
        seen = set()
        for n in ns:
            for t in grams(toks, n):
                c[t] += 1
                seen.add(t)
        totals[key] += sum(1 for t in toks if t)
        d = docs.setdefault(key, Counter())
        d.update(seen)
    rows = []
    for key in sorted(counts):
        for t, n in counts[key].most_common():
            if n < min_count:
                break
            rows.append([key, t, len(t.split()), n, n / totals[key] if totals[key] else None, docs[key][t]])
    G = len(counts)
    df = Counter()
    for key in counts:
        df.update({t for t, n in counts[key].items() if n >= 1})
    kw = []
    for key in sorted(counts):
        tot = sum(counts[key].values())
        scored = [(t, (n / tot) * (math.log((1 + G) / (1 + df[t])) + 1), n) for t, n in counts[key].items() if n >= min_count]
        scored.sort(key=lambda x: (-x[1], x[0]))
        kw += [[key, i + 1, t, s, n] for i, (t, s, n) in enumerate(scored[:top])]
    gname = gb or "group"
    ctx.note(texts=int(sum(1 for v in T[tc].tolist() if not is_missing(v))), groups=G)
    return {"terms": result([(gname, STRING), ("term", STRING), ("words", NUMBER), ("count", NUMBER), ("share", NUMBER), ("texts", NUMBER)], rows),
            "keywords": result([(gname, STRING), ("rank", NUMBER), ("term", STRING), ("tf_idf", NUMBER), ("count", NUMBER)], kw)}
