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
"""stats.t_test — difference in means: one-sample, independent or paired.

Kind `blocks`. As SPSS: independent samples give two rows, equal variances
assumed (pooled) and not assumed (Welch), with Levene's test (centred on the
mean) on both. Cohen's d uses the pooled standard deviation (independent),
the standard deviation of the differences (paired) or of the values
(one-sample). Rows with a missing value are left out per test.
"""
import numpy as np

from fit_common import Moments
from qstudio.calclog import FirstRows, write_down
from qstudio.keytable import Numbering
from qstudio.table import NUMBER, STRING
from stats_common import column, label, numbers, result, table

TYPES = ("one_sample", "independent", "paired")
R_COLS = [("test", STRING), ("assumption", STRING), ("mean_difference", NUMBER), ("t", NUMBER), ("df", NUMBER), ("p", NUMBER),
          ("ci_low", NUMBER), ("ci_high", NUMBER), ("cohens_d", NUMBER), ("levene_F", NUMBER), ("levene_p", NUMBER)]
G_COLS = [("group", STRING), ("n", NUMBER), ("mean", NUMBER), ("sd", NUMBER), ("se", NUMBER)]


def _sums(x, into):
    into.add(x[~np.isnan(x)][:, None])


def _of(name, m):
    n = m.n
    sd = float(np.sqrt(m.var()[0])) if n > 1 else float("nan")
    return [name, n, float(m.mean[0]) if n else None, sd, sd / np.sqrt(n) if n > 1 else None]


async def run(params, ctx, inputs=None):
    from scipy import stats

    data = table(inputs, "stats.t_test")
    kind = params.get("type", "independent")
    if kind not in TYPES:
        raise ValueError(f"type must be one of {', '.join(TYPES)}")
    v = column(data, params.get("value"), "value", numeric=True)
    conf = float(params.get("confidence", 0.95))
    q = lambda df: stats.t.ppf(0.5 + conf / 2, df)

    def one_mean(what, m, mu, first, **more):
        """The calculation log of a test of one mean, or of the mean of differences."""
        write_down(ctx, lambda: {"parts": [{"name": what, "at": {"output": "result", "row": 0}, "rows": first.log(),
                                        "values": {"n": m.n, "mean": m.mean[0], "mu": mu, "S": m.S[0, 0], "q": q(m.n - 1), "confidence": conf, **more}}]})

    def against(name, assumption, m, mu):
        """The test of one mean (or of the mean of differences) against mu."""
        d, sd, df = float(m.mean[0] - mu), np.sqrt(m.var()[0]), m.n - 1
        se = sd / np.sqrt(m.n)
        with np.errstate(divide="ignore", invalid="ignore"):
            t = np.float64(d) / se
            return [name, assumption, d, t, df, 2 * stats.t.sf(abs(t), df), d - q(df) * se, d + q(df) * se, d / sd, None, None]

    if kind == "one_sample":
        m, first = Moments(1), FirstRows(["x"])
        async for b in data:
            x = numbers(b, v)
            _sums(x, m)
            first.add(x[~np.isnan(x)])
        if m.n < 2:
            raise ValueError("value: at least two rows with a number are needed")
        mu = float(params.get("test_value", 0))
        one_mean(f"{v} against {label(mu)}", m, mu, first)
        return {"result": result(R_COLS, [against(f"{v} against {label(mu)}", "", m, mu)]), "groups": result(G_COLS, [_of(v, m)])}
    if kind == "paired":
        s = column(data, params.get("second"), "second", numeric=True)
        a, c, dd = Moments(1), Moments(1), Moments(1)
        first = FirstRows(["x", "y"])
        async for b in data:
            x, y = numbers(b, v), numbers(b, s)
            ok = ~np.isnan(x) & ~np.isnan(y)
            for m, z in ((a, x), (c, y), (dd, x - y)):
                _sums(z[ok], m)
            first.add(x[ok], y[ok])
        if a.n < 2:
            raise ValueError("value and second: at least two rows with both numbers are needed")
        one_mean(f"{v} - {s}", dd, 0.0, first, mean_x=a.mean[0], mean_y=c.mean[0])
        return {"result": result(R_COLS, [against(f"{v} - {s}", "paired", dd, 0.0)]), "groups": result(G_COLS, [_of(v, a), _of(s, c), _of(f"{v} - {s}", dd)])}
    g = column(data, params.get("group"), "group")
    want = [label(a) for a in params.get("groups") or []]
    present, sums, known = set(), {}, Numbering()
    first = {}

    def split(b):
        """The numbers of a block per group."""
        code, x = known.codes([b[g]]), numbers(b, v)
        here = {label(k): i for i, (k,) in enumerate(known.keys) if k is not None}
        present.update(here)
        for lv in here if len(here) <= 2 or not want else set(want) & set(here):
            z = x[code == here[lv]]
            yield lv, z[~np.isnan(z)][:, None]

    async for b in data:
        for lv, x in split(b):
            if len(present) <= 2 or want:
                sums.setdefault(lv, Moments(1)).add(x)
                first.setdefault(lv, FirstRows(["x"])).add(x[:, 0])
    present = sorted(present)
    if not want:
        if len(present) != 2:
            raise ValueError(f"group: '{g}' has {len(present)} values ({', '.join(present[:8])}); choose the two to compare in groups")
        want = present
    if len(want) != 2:
        raise ValueError("groups: name exactly two values")
    for a in want:
        if a not in present:
            raise ValueError(f"groups: '{a}' is not a value of '{g}'. Values: {', '.join(present[:12])}")
    a, b = (sums[lv] for lv in want)
    if a.n < 2 or b.n < 2:
        raise ValueError("each group needs at least two rows with a number")
    present = set(present)
    far = {lv: Moments(1) for lv in want}  # Levene: the distances to the mean of the group
    async for block in data:
        for lv, x in split(block):
            far[lv].add(np.abs(x - sums[lv].mean))
    na, nb = a.n, b.n
    va, vb = a.var()[0], b.var()[0]
    za, zb = (far[lv] for lv in want)
    ma, mb = za.mean[0], zb.mean[0]
    m = (na * ma + nb * mb) / (na + nb)
    diff = float(a.mean[0] - b.mean[0])
    with np.errstate(divide="ignore", invalid="ignore"):
        lev = np.float64((na + nb - 2) * (na * (ma - m) ** 2 + nb * (mb - m) ** 2)) / (za.S[0, 0] + zb.S[0, 0])
        lev_p = stats.f.sf(lev, 1, na + nb - 2)
        sp = np.sqrt(((na - 1) * va + (nb - 1) * vb) / (na + nb - 2))
        d = diff / sp
        se_p = sp * np.sqrt(1 / na + 1 / nb)
        se_w = np.sqrt(va / na + vb / nb)
        df_w = (va / na + vb / nb) ** 2 / ((va / na) ** 2 / (na - 1) + (vb / nb) ** 2 / (nb - 1))
        tp, tw = diff / se_p, diff / se_w
    df = na + nb - 2
    name = f"{v}: {want[0]} - {want[1]}"
    rows = [[name, "equal variances assumed", diff, tp, df, 2 * stats.t.sf(abs(tp), df), diff - q(df) * se_p, diff + q(df) * se_p, d, lev, lev_p],
            [name, "equal variances not assumed", diff, tw, df_w, 2 * stats.t.sf(abs(tw), df_w), diff - q(df_w) * se_w, diff + q(df_w) * se_w, d, None, None]]
    log = {"n_a": na, "n_b": nb, "mean_a": a.mean[0], "mean_b": b.mean[0], "S_a": a.S[0, 0], "S_b": b.S[0, 0], "confidence": conf}
    write_down(ctx, lambda: {"parts": [{"name": rows[i][1], "a": want[0], "b": want[1], "at": {"output": "result", "row": i}, "values": {**log, "q": q(rows[i][4]), "equal": i == 0},
                                    "samples": [{"name": lv, **first[lv].log()} for lv in want]} for i in (0, 1)]})
    return {"result": result(R_COLS, rows), "groups": result(G_COLS, [_of(want[0], a), _of(want[1], b)])}
