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
"""stats.conjoint — average marginal component effects (AMCE) and marginal
means from a choice-based conjoint experiment (Hainmueller, Hopkins &
Yamamoto 2014; Leeper, Hobolt & Tilley 2020).

Input: one row per profile shown: respondent, task, the attribute values of
the profile and whether it was chosen (or a rating). With fully randomised
attributes, the AMCE of a level is the coefficient of its dummy in a linear
regression of chosen on all attribute dummies (each against its reference
level), with standard errors clustered by respondent. The marginal mean of
a level is the share of profiles with that level that were chosen; in a
two-profile task the marginal means average 0.5. For subgroups, compare
marginal means (with their difference and its test), not AMCEs: an AMCE
difference depends on the reference level (Leeper et al. 2020)."""
import math

import numpy as np

from block_common import group_keys
from fit_common import Terms, Triangle, by_cluster
from qstudio.keytable import Numbering
from econ_common import ols
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import column, columns, label, numbers, per_value, result, table, weights


async def run(params, ctx, inputs=None):
    from scipy import stats

    data = table(inputs, "Analyse conjoint experiment")
    rc = column(data, params.get("respondent"), "respondent")
    atts = columns(data, params.get("attributes"), "attributes")
    yc = column(data, params.get("chosen"), "chosen", numeric=True)
    wc = params.get("weight")
    if wc:
        column(data, wc, "weight", numeric=True)
    refs = params.get("reference") or {}
    grp, tcol = params.get("subgroup"), params.get("task")
    if grp:
        column(data, grp, "subgroup")
    if tcol:
        column(data, tcol, "task")
    q = stats.norm.ppf(0.975)
    terms, side = Terms(data, atts, categorical=atts, reference=refs), Numbering()
    kept = ctx.store.keep(Schema([Field("y", NUMBER), Field("w", NUMBER), Field("g", data.schema[rc].type), Field("side", NUMBER), *terms.fields]))
    tasks = ctx.store.key_table([data.schema[rc].type, data.schema[tcol].type], ["sum"]) if tcol else None
    async for b in data:
        y, resp = numbers(b, yc), group_keys(b, [rc])[0]
        keep = ~np.isnan(y)
        for a in group_keys(b, [rc, *atts]):
            keep &= ~np.isnan(a) if a.dtype != object else np.not_equal(a, None).astype(bool)
        b, y, resp = b.filter(keep), y[keep], resp[keep]
        cols, _ = terms.read(b)
        s = side.codes([np.array(per_value(label, b[grp]), dtype=object)]).astype(float) if grp and b.num_rows else np.zeros(b.num_rows)
        kept.add(Batch(kept.schema, {"y": y, "w": weights(b, wc) if wc else np.ones(b.num_rows), "g": resp, "side": s, **cols}))
        if tcol:
            tasks.add([resp, b[tcol]], [np.ones(b.num_rows)])
    n, levels = kept.num_rows, {}
    for a, lv in zip(atts, terms.levels):
        names = lv.sorted()[0]
        if len(names) < 2:
            raise ValueError(f"attributes: '{a}' has only one level")
        ref = label(refs[a]) if a in refs else names[0]
        if ref not in names:
            raise ValueError(f"reference: '{ref}' is no level of '{a}'. Levels: {', '.join(names)}")
        levels[a] = (ref, names)
    if grp:
        sides = sorted(k[0] for k in side.keys)
        if len(sides) != 2:
            raise ValueError(f"subgroup: '{grp}' must have exactly two values to compare; it has {len(sides)}")
    terms.close()
    k = terms.width
    tri = Triangle(k + 1)
    for b, X in terms.over(kept, extra=1):
        X[:, -1] = b["y"]
        tri.add(X * np.sqrt(b["w"])[:, None])
    R = tri.matrix()
    b, _, inv, _ = ols(R[:, :k], R[:, k])
    # clustered by respondent
    S, G = by_cluster(ctx.store, ((X * (t["w"] * (t["y"] - X @ b))[:, None], [t["g"]]) for t, X in terms.over(kept)), k)
    V = G / max(G - 1, 1) * (n - 1) / max(n - k, 1) * inv @ S @ inv
    se = np.sqrt(np.clip(np.diag(V), 0, None))
    places = {nm: j for j, nm in enumerate((a, l) for a in atts for l in levels[a][1] if l != levels[a][0])}
    amce = []
    for a in atts:
        ref, lv = levels[a]
        for l in lv:
            if l == ref:
                amce.append([a, l, 0.0, None, None, None, None, None, "yes"])
                continue
            j = places[(a, l)] + 1
            z = b[j] / se[j] if se[j] > 0 else math.nan
            amce.append([a, l, float(b[j]), float(se[j]), float(z), float(2 * stats.norm.sf(abs(z))), float(b[j] - q * se[j]), float(b[j] + q * se[j]), "no"])

    # Marginal means: per level (and side of the subgroup) the sums per respondent, for errors clustered by respondent.
    every = [(a, l, i, code) for i, a in enumerate(atts) for l, code in zip(levels[a][1], _numbers_of(terms.levels[i], levels[a][1]))]
    base = np.cumsum([0] + [len(levels[a][1]) for a in atts])

    def mm(only=None):
        per = ctx.store.key_table([NUMBER, data.schema[rc].type], ["sum", "sum", "sum"])
        for t in kept:
            if only is not None:
                t = t.filter(t["side"] == only)
            for i, key in enumerate(terms.keys):
                per.add([base[i] + t[key], t["g"]], [t["w"], t["w"] * t["y"], np.ones(t.num_rows)])
        tot = np.zeros((base[-1], 3))
        for (at, _), vals in per.blocks():
            tot += np.column_stack([np.bincount(at.astype(np.intp), weights=v, minlength=base[-1]) for v in vals])
        with np.errstate(divide="ignore", invalid="ignore"):
            mean = tot[:, 1] / tot[:, 0]
        ss, groups = np.zeros(base[-1]), np.zeros(base[-1])
        for (at, _), (w, wy, _) in per.blocks():
            at = at.astype(np.intp)
            ss += np.bincount(at, weights=(wy - mean[at] * w) ** 2, minlength=base[-1])
            groups += np.bincount(at, minlength=base[-1])
        out = []
        for a, l, i, code in every:
            j = base[i] + code
            if not tot[j, 2]:
                continue
            m, Gs = float(mean[j]), groups[j]
            sem = math.sqrt(Gs / (Gs - 1) * float(ss[j])) / float(tot[j, 0]) if Gs > 1 else math.nan
            out.append([a, l, m, sem, m - q * sem, m + q * sem, int(tot[j, 2])])
        return out

    mms = mm()
    sub = []
    if grp:
        A, B = (mm(side.keys[(s,)]) for s in sides)
        bkey = {(r[0], r[1]): r for r in B}
        for r in A:
            o = bkey.get((r[0], r[1]))
            if not o:
                continue
            d = o[2] - r[2]
            s = math.sqrt(r[3] ** 2 + o[3] ** 2)
            z = d / s if s > 0 else math.nan
            sub.append([r[0], r[1], sides[0], r[2], sides[1], o[2], d, s, float(2 * stats.norm.sf(abs(z))) if s > 0 else None])
    n_tasks = sum(len(v[0]) for v in tasks.unordered()) if tcol else None
    if hasattr(ctx, "note"):
        ctx.note(respondents=G, profiles=n)
    out = {
        "amce": result([("attribute", STRING), ("level", STRING), ("estimate", NUMBER), ("se", NUMBER), ("z", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER), ("reference", STRING)], amce),
        "marginal_means": result([("attribute", STRING), ("level", STRING), ("mean", NUMBER), ("se", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER), ("profiles", NUMBER)], mms),
        "summary": result([("statistic", STRING), ("value", NUMBER)], [["respondents", G], ["tasks", n_tasks], ["profiles", n], ["attributes", len(atts)]]),
    }
    if grp:
        out["subgroups"] = result([("attribute", STRING), ("level", STRING), ("group_a", STRING), ("mean_a", NUMBER), ("group_b", STRING), ("mean_b", NUMBER), ("difference", NUMBER), ("se", NUMBER), ("p", NUMBER)], sub)
    return out


def _numbers_of(levels, names):
    return [levels.place[n] for n in names]
