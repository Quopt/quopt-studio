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
"""stats.survival — Kaplan–Meier curves, the log-rank test and Cox regression.

Kind `blocks`. Each row is a person (or firm, machine) with a time and an
event indicator (1: the event happened at that time; 0: still without event
at that time, censored).
- Kaplan–Meier: S(t) = Π (1 − d_j / n_j) over event times t_j ≤ t, with
  Greenwood's variance and a 95 % interval on the log(−log) scale
  (Kalbfleisch & Prentice), which stays within 0 and 1.
- Log-rank test (Mantel 1966): observed against expected events per group,
  χ² with groups − 1 degrees of freedom.
- Cox proportional hazards regression (Breslow ties):
  hazard ratios with 95 % intervals, and the proportional hazards check of
  Grambsch & Therneau (correlation of scaled Schoenfeld residuals with time).
"""
import math

import numpy as np

from block_common import fields, in_order
from fit_common import CELLS, Moments, Terms, climb
from qstudio.keytable import KeyTable, runs_of
from rank_common import whole_runs
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import column, is_missing, label, labels, numbers, per_value, result, table


def km(table, size, conf):
    """[(group, columns of the curve)] from rows and events per group and time; a group may come in parts."""
    from scipy import stats

    z, now, state = stats.norm.ppf(0.5 + conf / 2), None, None
    for (g, t), (n, d) in table.blocks():
        for i, j in zip(*(lambda s: (s, [*s[1:], len(g)]))(runs_of([g])[0].tolist())):
            if g[i] != now:
                now, state = g[i], (size[g[i]][0], 1.0, 0.0)
            left, S0, V0 = state
            nn, dd = n[i:j], d[i:j]
            at = left - np.r_[0.0, np.cumsum(nn)[:-1]]
            S = np.cumprod(np.r_[S0, 1 - dd / at])[1:]
            with np.errstate(divide="ignore", invalid="ignore"):
                V = np.cumsum(np.r_[V0, np.where((dd > 0) & (at > dd), dd / (at * (at - dd)), 0.0)])[1:]
                inside = (S > 0) & (S < 1) & (V > 0)
                se = np.where(inside, np.sqrt(V) / np.abs(np.log(np.where(inside, S, 0.5))), 0.0)
            state = (left - nn.sum(), S[-1], V[-1])
            yield now, [t[i:j], at, dd, nn - dd, S, np.sqrt(V) * S, np.where(inside, S ** np.exp(z * se), S), np.where(inside, S ** np.exp(-z * se), S)]


def logrank(table, size):
    """Observed against expected events per group, from rows and events per time and group."""
    from scipy import stats

    levels = list(size)
    k, place = len(levels), {g: i for i, g in enumerate(levels)}
    at_risk = np.array([size[g][0] for g in levels])
    O, E, V = np.zeros(k), np.zeros(k), np.zeros((k, k))
    for (t, g), (n, d) in whole_runs(table.blocks(), 1):
        _, code = runs_of([t])
        col = np.array([place[v] for v in g.tolist()])
        step = max(1, CELLS // k)
        for first in range(0, code[-1] + 1, step):
            here = (code >= first) & (code < first + step)
            m = int(min(step, code[-1] + 1 - first))
            cell = (code[here] - first) * k + col[here]
            out = np.bincount(cell, weights=n[here], minlength=m * k).reshape(m, k)
            dk = np.bincount(cell, weights=d[here], minlength=m * k).reshape(m, k)
            nk = at_risk - np.concatenate([np.zeros((1, k)), np.cumsum(out, axis=0)[:-1]])
            at_risk = at_risk - out.sum(axis=0)
            nt, dt = nk.sum(axis=1), dk.sum(axis=1)
            O += dk.sum(axis=0)
            E += (dt / nt) @ nk
            c = np.where(nt > 1, dt * (nt - dt) / np.maximum(nt - 1, 1), 0.0)
            V += np.diag((c / nt) @ nk) - (nk * (c / nt ** 2)[:, None]).T @ nk
    diff = (O - E)[:-1]
    chi2 = float(diff @ np.linalg.pinv(V[:-1, :-1]) @ diff)
    return levels, O, E, chi2, k - 1, float(stats.chi2.sf(chi2, k - 1))


class Cox:
    """Proportional hazards regression (Cox 1972, ties as Breslow 1974) on rows in order of time, the last time first:
    the rows at risk at a time are then all rows read so far."""

    def __init__(self, terms, rows):
        self.terms, self.rows, p = terms, rows, terms.width
        about = Moments(p)
        for _, X in terms.over(rows):
            about.add(X)
        self.mean, sd = about.mean, np.sqrt(np.diag(about.S) / max(about.n, 1))
        self.size = np.where(sd > 0, sd, 1.0)
        b, _, H, _ = climb(self.fit, np.zeros(p))
        self.scaled, self.b = b, b / self.size
        self.se = np.sqrt(np.diag(np.linalg.inv(-H))) / self.size

    def steps(self, b):
        """Per part of the rows: X, the hazards e, the last row of every time that ends in it, and up to and with that
        time the sum of e, of e X, the events d and the sum of X and X² over those events. The last time comes at the end."""
        p, last = self.terms.width, None
        S0, S1, d, dX, dXX = 0.0, np.zeros(p), 0.0, np.zeros(p), np.zeros(p)
        for r, X in self.terms.over(self.rows):
            X = (X - self.mean) / self.size
            t, ev = r["t"], r["e"] == 1
            e = np.exp(X @ b)
            new = np.flatnonzero(np.r_[last is not None and t[0] != last, t[1:] != t[:-1]])  # the first row of a time, but for the first of all
            c0, c1 = np.r_[S0, S0 + np.cumsum(e)], np.concatenate([S1[None], S1 + np.cumsum(X * e[:, None], axis=0)])
            E = np.column_stack([ev, X * ev[:, None], X ** 2 * ev[:, None]])
            C = np.concatenate([[np.r_[d, dX, dXX]], np.r_[d, dX, dXX] + np.cumsum(E, axis=0)])
            ends = C[new]
            per = np.diff(np.concatenate([np.zeros((1, 2 * p + 1)), ends]), axis=0) if len(new) else np.zeros((0, 2 * p + 1))
            yield X, e, new, c0[new], c1[new], per[:, 0], per[:, 1:p + 1], per[:, p + 1:]
            S0, S1 = c0[-1], c1[-1]
            left = C[-1] - (ends[-1] if len(new) else 0)
            d, dX, dXX, last = left[0], left[1:p + 1], left[p + 1:], t[-1]
        none = np.zeros((0, p))
        yield none, np.zeros(0), np.zeros(1, dtype=np.intp), np.array([S0]), S1[None], np.array([d]), dX[None], dXX[None]

    def fit(self, b):
        """(log-likelihood, score, Hessian)"""
        p = len(b)
        ll, g, H, S2 = 0.0, np.zeros(p), np.zeros((p, p)), np.zeros((p, p))
        for X, e, new, S0, S1, d, dX, _ in self.steps(b):
            with np.errstate(divide="ignore"):
                ll += float((dX @ b).sum() - d[d > 0] @ np.log(S0[d > 0]))
            m, w = S1 / S0[:, None], d / S0
            g += dX.sum(axis=0) - d @ m
            H += (m * d[:, None]).T @ m - w.sum() * S2
            # a row is at risk at the times that end after it
            after = np.zeros(len(e) + 1)
            np.add.at(after, new, w)
            after = np.cumsum(after[::-1])[::-1][1:]
            H -= (X * (e * after)[:, None]).T @ X
            S2 += (X * e[:, None]).T @ X
        return ll, g, H

    def check(self):
        """The correlation of each term's Schoenfeld residuals with the rank of the time, over the events."""
        n = self.events = int(sum(d.sum() for *_, d, _, _ in self.steps(self.scaled)))
        seen, p = 0.0, len(self.b)
        s, ss, rs, rr = np.zeros(p), np.zeros(p), np.zeros(p), 0.0
        for _, _, _, S0, S1, d, dX, dXX in self.steps(self.scaled):
            m = S1 / S0[:, None]
            rank = n - (seen + np.cumsum(d) - d) - (d - 1) / 2 - (n + 1) / 2  # from the middle
            seen += float(d.sum())
            one = dX - d[:, None] * m
            s += one.sum(axis=0)
            ss += (dXX - 2 * m * dX + d[:, None] * m ** 2).sum(axis=0)
            rs += rank @ one
            rr += float(d @ rank ** 2)
        with np.errstate(divide="ignore", invalid="ignore"):
            return np.clip(rs / np.sqrt(rr * (ss - s ** 2 / n)), -1, 1)


async def run(params, ctx, inputs=None):
    from scipy import stats

    T = table(inputs, "stats.survival")
    tc = column(T, params.get("time"), "time", numeric=True)
    ec = column(T, params.get("event"), "event")
    gc = params.get("group")
    preds = list(params.get("predictors") or [])
    conf = float(params.get("confidence", 0.95))
    if gc:
        column(T, gc, "group")
    words = {**dict.fromkeys(("1", "1.0", "true", "yes", "event", "dead", "died"), 1.0), **dict.fromkeys(("0", "0.0", "false", "no", "censored", "alive"), 0.0)}

    def happened(v):
        if is_missing(v):
            return np.nan
        if label(v).lower() not in words:
            raise ValueError(f"event: use 1 for an event and 0 for censored (found '{label(v)}')")
        return words[label(v).lower()]

    terms = Terms(T, preds, constant=False) if preds else None
    rows = ctx.store.keep(Schema([Field("t", NUMBER), Field("e", NUMBER), *terms.fields])) if preds else None
    by_group = KeyTable(ctx.store, [STRING, NUMBER], ["sum", "sum"])  # per group and time: rows, events
    by_time = KeyTable(ctx.store, [NUMBER, STRING], ["sum", "sum"]) if gc else None
    below = False
    async for b in T:
        t, e = numbers(b, tc), np.array(per_value(happened, b[ec]), dtype=float)
        g = np.array(labels(b, gc) if gc else [""] * b.num_rows, dtype=object)
        keep = ~np.isnan(t) & ~np.isnan(e)
        below = below or bool((t[keep] < 0).any())
        keep &= np.not_equal(g, None).astype(bool)
        t, e, g = t[keep] + 0.0, e[keep], g[keep]
        by_group.add([g, t], [np.ones(len(t)), e])
        if gc:
            by_time.add([t, g], [np.ones(len(t)), e])
        if preds:
            cols, ok = terms.read(b)
            got = Batch(rows.schema, {"t": t, "e": e, **{c: a[keep] for c, a in cols.items()}})
            rows.add(got.filter(ok[keep]))
    if below:
        raise ValueError("time: survival times cannot be negative")
    size = {}
    for (g, _), (n, e) in by_group.blocks():
        new, code = runs_of([g])
        for v, a, c in zip(g[new].tolist(), np.bincount(code, weights=n), np.bincount(code, weights=e)):
            had = size.get(v, (0.0, 0.0))
            size[v] = (had[0] + a, had[1] + c)
    total, deaths = (int(sum(v[i] for v in size.values())) for i in (0, 1))
    if total < 2 or deaths == 0:
        raise ValueError("at least two rows and one event are needed")
    curves = ctx.store.keep(fields(("group", STRING), *[(c, NUMBER) for c in ("time", "at_risk", "events", "censored", "survival", "se", "ci_low", "ci_high")]))
    medians = {g: [None, None, None] for g in size}
    for g, rows_ in km(by_group, size, conf):
        curves.add(Batch(curves.schema, dict(zip(curves.schema.names, (np.full(len(rows_[0]), g or "all", dtype=object), *rows_)))))
        for i, c in enumerate((4, 7, 6)):
            under = np.flatnonzero(rows_[c] <= 0.5)
            if medians[g][i] is None and len(under):
                medians[g][i] = float(rows_[0][under[0]])
    summ = [[g or "all", int(n), int(e), *medians[g]] for g, (n, e) in size.items()]
    tests = []
    if gc and len(size) > 1:
        levels, O, E, chi2, df, p = logrank(by_time, size)
        tests.append(["log-rank", chi2, df, p])
        for lv, o, ex in zip(levels, O, E):
            tests.append([f"observed/expected {lv}", float(o), float(ex), None])
    cox = []
    if preds:
        names = terms.close().names
        order = ctx.store.sorter(rows.schema, [("t", {"descending": True})])
        for b in rows:
            order.add(b)
        m = Cox(terms, in_order(ctx.store, order, rows.schema))
        q = stats.norm.ppf(0.5 + conf / 2)
        for nm, b, se in zip(names, m.b.tolist(), m.se.tolist()):
            cox.append([nm, b, math.exp(b), se, b / se, float(2 * stats.norm.sf(abs(b / se))), math.exp(b - q * se), math.exp(b + q * se)])
        # Proportional hazards check: correlation of the Schoenfeld residuals with the rank of time.
        for nm, r in zip(names, m.check()):
            n = m.events
            pv = float(2 * stats.t.sf(abs(r) * math.sqrt((n - 2) / max(1 - r * r, 1e-300)), n - 2)) if n > 2 and r == r else math.nan
            cox.append([f"PH check: {nm}", float(r) if n > 2 else math.nan, None, None, None, pv, None, None])
    ctx.note(rows=total, events=deaths)
    return {"curve": curves,
            "summary": result([("group", STRING), ("n", NUMBER), ("events", NUMBER), ("median", NUMBER), ("median_ci_low", NUMBER), ("median_ci_high", NUMBER)], summ),
            "tests": result([("test", STRING), ("statistic", NUMBER), ("df", NUMBER), ("p", NUMBER)], tests),
            "cox": result([("term", STRING), ("coefficient", NUMBER), ("hazard_ratio", NUMBER), ("se", NUMBER), ("z", NUMBER), ("p", NUMBER), ("hr_low", NUMBER), ("hr_high", NUMBER)], cox)}
