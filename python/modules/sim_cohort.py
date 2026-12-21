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
"""sim.cohort: cohort-component population projection in single years of
age, as statistical offices project populations (Preston, Heuveline &
Guillot 2001, ch. 6).

Each year: births B = sum over ages of fertility rate x women at the start of
the year; boys are srb / (1 + srb) of them. Someone aged a at the start
survives the year with probability 1 - q(a) and is a + 1 at the end; the
last age is open (survivors stay in it). Newborns survive to the end of
their birth year with probability 1 - q(0) / 2 (born on average halfway).
Net migration by age (at the end of the year) is added. So every year
P(t + 1) = P(t) + births - deaths + net migration, exactly.
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, result


def by_age(T, value, what, sexes, ages, need_sex=False):
    """{sex: array over ages} from a table with age, optional sex, value; without
    a sex column the values apply to every sex."""
    column(T, "age", what, numeric=True)
    column(T, value, what, numeric=True)
    has_sex = "sex" in T.schema.names
    out = {s: np.zeros(len(ages)) for s in sexes}
    seen = {s: np.zeros(len(ages), dtype=bool) for s in sexes}
    for i, (a, v) in enumerate(zip(T["age"].tolist(), T[value].tolist())):
        if a != a or v != v:
            continue
        a = int(a)
        if a < 0:
            raise ValueError(f"{what}: age {a} below 0")
        j = min(a, len(ages) - 1)
        targets = [str(T["sex"][i])] if has_sex else sexes
        for s in targets:
            if s not in out:
                raise ValueError(f"{what}: sex '{s}' is not in the population (it has {', '.join(sexes)})")
            if value == "q":  # a probability: ages past the open age group are not used
                if a <= len(ages) - 1:
                    out[s][j] = float(v)
                    seen[s][j] = True
            else:  # people: ages past the last age go into the open age group
                out[s][j] += float(v)
                seen[s][j] = True
    return out, seen


def combine(params, ctx, inputs=None):
    inputs = inputs or {}
    P = inputs.get("population")
    if P is None:
        raise ValueError("Project population by cohort needs the population by age (and sex) at the start (input 'population')")
    column(P, "age", "population", numeric=True)
    column(P, "count", "population", numeric=True)
    sexes = sorted({str(s) for s in P["sex"].tolist()}) if "sex" in P.schema.names else ["total"]
    max_age = int(params.get("max_age", 100))
    if not 1 <= max_age <= 130:
        raise ValueError("max_age must be between 1 and 130")
    ages = list(range(max_age + 1))
    pop, _ = by_age(P, "count", "population", sexes, ages)
    M = inputs.get("mortality")
    if M is None:
        raise ValueError("Project population by cohort needs mortality: the probability q of dying within the year by age (input 'mortality')")
    q, seen = by_age(M, "q", "mortality", sexes, ages, need_sex=True)
    for s in sexes:
        if not seen[s].all():
            miss = [a for a in ages if not seen[s][a]]
            raise ValueError(f"mortality: no q for {s if len(sexes) > 1 else 'the'} ages {miss[0]}{'' if len(miss) == 1 else f' to {miss[-1]}'}; give every age up to {max_age}")
        if (q[s] < 0).any() or (q[s] > 1).any():
            raise ValueError("mortality: q is a probability between 0 and 1")
    F = inputs.get("fertility")
    female = str(params.get("female") or "female")
    male = str(params.get("male") or "male")
    if F is not None:
        if len(sexes) > 1 and female not in sexes:
            raise ValueError(f"female: the population has no sex '{female}' (it has {', '.join(sexes)})")
        column(F, "age", "fertility", numeric=True)
        column(F, "rate", "fertility", numeric=True)
        f = np.zeros(len(ages))
        for a, r in zip(F["age"].tolist(), F["rate"].tolist()):
            if a == a and r == r:
                f[min(int(a), max_age)] += float(r)
    else:
        f = np.zeros(len(ages))
    N = inputs.get("migration")
    mig = by_age(N, "net", "migration", sexes, ages)[0] if N is not None else {s: np.zeros(len(ages)) for s in sexes}
    srb = float(params.get("sex_ratio_at_birth", 1.05))
    boys = srb / (1 + srb)
    year0 = int(params.get("start_year", 2025))
    horizon = int(params.get("horizon", 25))
    if not 1 <= horizon <= 200:
        raise ValueError("horizon must be between 1 and 200 years")
    rows, totals = [], []

    def record(y, births, deaths, net):
        tot = sum(pop[s].sum() for s in sexes)
        young = sum(pop[s][:20].sum() for s in sexes)
        old = sum(pop[s][65:].sum() for s in sexes)
        cum = np.cumsum(sum(pop[s] for s in sexes))
        med = float(np.searchsorted(cum, tot / 2)) if tot > 0 else None
        totals.append([y, tot, births, deaths, net, young / tot * 100 if tot else None, old / tot * 100 if tot else None,
                       (young + old) / (tot - young - old) * 100 if tot - young - old > 0 else None, med])
        for s in sexes:
            for a in ages:
                rows.append([y, a, s, float(pop[s][a])])

    record(year0, None, None, None)
    for k in range(horizon):
        women = pop[female] if female in pop else sum(pop[s] for s in sexes) / 2
        B = float((f * women).sum())
        share = {s: (boys if s == male else 1 - boys if s == female else 1 / len(sexes)) for s in sexes} if len(sexes) > 1 else {sexes[0]: 1.0}
        deaths = net = 0.0
        new = {}
        for s in sexes:
            p, qq = pop[s], q[s]
            d = p * qq
            nxt = np.zeros(len(ages))
            nxt[1:] = (p - d)[:-1]
            nxt[-1] += (p - d)[-1]  # the open age group keeps its survivors
            b = B * share[s]
            d0 = b * qq[0] / 2
            nxt[0] = b - d0
            nxt += mig[s]
            if (nxt < -1e-9).any():
                a = int(np.argmax(nxt < -1e-9))
                raise ValueError(f"migration: more people leave than there are ({s}, age {a}, year {year0 + k + 1})")
            new[s] = np.maximum(nxt, 0)
            deaths += float(d.sum() + d0)
            net += float(mig[s].sum())
        pop.update(new)
        record(year0 + k + 1, B, deaths, net)
    last = [[a] + [float(pop[s][a]) for s in sexes] for a in ages]
    if hasattr(ctx, "note"):
        ctx.note(years=horizon, ages=len(ages), sexes=len(sexes))
    return {"population": result([("year", NUMBER), ("age", NUMBER), ("sex", STRING), ("count", NUMBER)], rows),
            "totals": result([("year", NUMBER), ("population", NUMBER), ("births", NUMBER), ("deaths", NUMBER), ("net_migration", NUMBER),
                              ("pct_0_19", NUMBER), ("pct_65_plus", NUMBER), ("dependency_ratio", NUMBER), ("median_age", NUMBER)], totals),
            "pyramid": result([("age", NUMBER)] + [(s, NUMBER) for s in sexes], last)}
