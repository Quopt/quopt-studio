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
"""stats.survey_estimate — design-based means, totals and shares.

Kind `blocks`. The estimators are the Horvitz-Thompson total Σ w·y and the
ratio mean Σ w·y / Σ w. Variances by Taylor linearisation with the
with-replacement approximation for the first stage (as R survey's default
and SPSS Complex Samples): per stratum h with n_h clusters, the cluster
totals z_hj of the linearised values u give
    V = Σ_h n_h / (n_h - 1) · Σ_j (z_hj - z̄_h)²,
with u = w·y for a total and u = w·(y - R) / Σw for a mean or share.
A group is a domain: rows outside it get u = 0 but keep their cluster, so
the degrees of freedom (clusters - strata) are those of the whole design.
A stratum with one cluster adds nothing (R's survey.lonely.psu = "remove").
The design effect compares with simple random sampling of the same size:
V_srs = s²_w / n for a mean (s²_w the weighted variance), N²·s²_w / n for a total.
"""
import math

import numpy as np

from block_common import group_keys
from qstudio.keytable import Numbering, group_codes, runs_of
from rank_common import whole_runs
from qstudio.table import NUMBER, STRING
from stats_common import column, columns, label, labels, numbers, result, stat_table, table, weights


class Spread:
    """The linearised variance of the sum over clusters of their scores, per domain:
    over strata, n / (n - 1) times the squared distances of the scores to their mean."""

    def __init__(self, store, clusters):
        self.table = store.key_table([NUMBER, NUMBER], ["var"])  # by domain and stratum
        self.clusters = clusters  # per stratum, how many there are

    def add(self, domain, stratum, z):
        self.table.add([domain, stratum], [np.ones(len(z)), z, np.zeros(len(z))])

    def variances(self, n):
        out = np.zeros(n)
        for (d, h), (m, mean, ss) in self.table.blocks():
            n_h = self.clusters[h.astype(np.intp)]
            ss = ss + m * (n_h - m) / n_h * mean ** 2  # the clusters without a row in the domain have score 0
            out += np.bincount(d.astype(np.intp), weights=np.where(n_h > 1, n_h / np.maximum(n_h - 1, 1) * ss, 0.0), minlength=n)
        return out


async def run(params, ctx, inputs=None):
    from scipy.stats import t as tdist

    data = table(inputs, "stats.survey_estimate")
    stat = params.get("statistic", "mean")
    if stat not in ("mean", "total", "share"):
        raise ValueError("statistic must be mean, total or share")
    vc = column(data, params.get("value"), "value", numeric=stat != "share")
    if params.get("weight"):
        column(data, params["weight"], "weight", numeric=True)
    for k in ("strata", "cluster"):
        if params.get(k):
            column(data, params[k], k)
    conf = float(params.get("confidence", 0.95))
    if not 0.5 <= conf < 1:
        raise ValueError("confidence must be between 0.5 and 1, like 0.95")
    gb = [g for g in (params.get("group_by") or []) if g]
    columns(data, gb, "group by", min_n=0)
    sc, cc, store, share = params.get("strata"), params.get("cluster"), ctx.store, stat == "share"
    domains, strata, cats = Numbering(), Numbering(), Numbering()  # a missing stratum or cluster is one of its own
    ctype = data.schema[cc].type if cc else NUMBER

    def read(b, at):
        """Per row: domain, stratum, cluster, whether it has a value, its value (for a share: the number of its category), weight."""
        n = b.num_rows
        zero = np.zeros(n)
        d = domains.codes(group_keys(b, gb)).astype(float) if gb else zero
        h = strata.codes(group_keys(b, [sc])).astype(float) if sc else zero
        c = group_keys(b, [cc])[0] if cc else at + np.arange(n, dtype=float)
        if share:
            lab = np.array(labels(b, vc), dtype=object)
            ok = np.not_equal(lab, None).astype(bool)
            y = np.zeros(n)
            y[ok] = cats.codes([lab[ok]])
        else:
            x = numbers(b, vc)
            ok = np.isfinite(x)
            y = np.where(ok, x, 0.0)
        return d, h, c, ok, y, weights(b, params.get("weight"))

    all_clusters = store.key_table([NUMBER, ctype], ["sum"])  # also those without a value
    size = store.key_table([NUMBER], ["sum"])  # rows per stratum: the clusters when each row is one
    main = store.key_table([NUMBER, NUMBER] if share else [NUMBER], ["var", "sum"])  # by domain (and category): weight, mean, squares; rows
    sums = store.key_table([NUMBER, NUMBER, ctype] + ([NUMBER] if share else []), ["sum", "sum"])  # by domain, stratum, cluster (category): weight, weighted value
    used, at = np.zeros(3), 0
    async for b in data:
        d, h, c, ok, y, w = read(b, at)
        at += b.num_rows
        one = np.ones(b.num_rows)
        (all_clusters.add([h, c], [one]) if cc else size.add([h], [one]))
        d, h, c, y, w = (a[ok] for a in (d, h, c, y, w))
        pos = w > 0
        used += [pos.sum(), w.sum(), (w ** 2).sum()]
        main.add([d, y] if share else [d], [w, np.zeros(len(w)) if share else y, np.zeros(len(w)), pos.astype(float)])
        if cc:
            sums.add([d, h, c, y] if share else [d, h, c], [w, w * y])
        elif share:
            sums.add([d, h, np.zeros(len(w)), y], [w, w ** 2])
    n_domains = len(domains) if gb else 1 if at else 0
    n_strata = len(strata) if sc else 1 if at else 0
    per = np.zeros(max(n_strata, 1))
    for keys, vals in (all_clusters if cc else size).blocks():
        per += np.bincount(keys[0].astype(np.intp), weights=np.ones(len(keys[0])) if cc else vals[0], minlength=len(per))
    n_clusters = int(per.sum())
    df = max(1, n_clusters - n_strata)
    tq = float(tdist.ppf(0.5 + conf / 2, df))
    names = [k[0] for k in cats.keys]
    order = sorted(range(len(names)), key=lambda i: (len(names[i]), names[i]) if names[i].lstrip("-").isdigit() else (1e9, names[i]))
    K = max(len(names), 1) if share else 1
    # what main has, per domain (and category)
    W, M, S, n = (np.zeros((n_domains, K)) for _ in range(4))
    for keys, vals in main.blocks():
        i = (keys[0].astype(np.intp), keys[1].astype(np.intp) if share else 0)
        for a, v in zip((W, M, S, n), vals):
            a[i] = v
    N, n = W.sum(axis=1), n.sum(axis=1)
    with np.errstate(divide="ignore", invalid="ignore"):
        if share:
            est = W / N[:, None]
            mean, S = est, W * (1 - est)
        else:
            mean = np.where(N[:, None] > 0, M, np.nan)
            est = N[:, None] * np.nan_to_num(M) if stat == "total" else mean
        centre = np.zeros_like(est) if stat == "total" else est
        unit = np.ones(n_domains) if stat == "total" else N
        var = np.zeros((n_domains, K))
        if share:
            # A cluster's score is (its weight in the category - share x its weight) / N. Per stratum the clusters
            # with the category are added one by one, those without it as share x weight from the totals.
            clusters = _share_scores(sums, est, K, bool(cc))
            for (d, h, k), (z, zz) in clusters:
                n_h = per[h]
                var[d, k] += np.where(n_h > 1, n_h / np.maximum(n_h - 1, 1) * np.maximum(zz - z ** 2 / n_h, 0.0), 0.0) / N[d] ** 2
        else:
            spread = Spread(store, per)
            if cc:
                for (d, h, _), (cw, cy) in sums.blocks():
                    i = d.astype(np.intp)
                    spread.add(d, h, (cy - centre[i, 0] * cw) / unit[i])
            else:
                async for b in data:
                    d, h, _, ok, y, w = read(b, 0)
                    i = d[ok].astype(np.intp)
                    spread.add(d[ok], h[ok], w[ok] * (y[ok] - centre[i, 0]) / unit[i])
            var[:, 0] = spread.variances(n_domains)
    rows = []
    for d, key in enumerate(domains.keys if gb else [()] * n_domains):
        for k in order if share else [0]:
            if stat != "total" and N[d] <= 0:
                continue
            e, v = float(est[d, k]), float(var[d, k])
            se = math.sqrt(v)
            deff = None
            if n[d] > 1 and N[d] > 0:
                s2 = float(S[d, k] / N[d]) * n[d] / (n[d] - 1)
                v_srs = s2 / n[d] * (N[d] ** 2 if stat == "total" else 1)
                deff = v / v_srs if v_srs > 0 else None
            rows.append([*[label(x) for x in key], *([names[k]] if share else []), e, se, e - tq * se, e + tq * se,
                         100 * se / abs(e) if e else None, deff, float(n[d]), float(N[d])])
    cols_ = [(g, STRING) for g in gb] + ([("category", STRING)] if share else []) + [
        ("estimate", NUMBER), ("se", NUMBER), ("ci_lower", NUMBER), ("ci_upper", NUMBER), ("cv_pct", NUMBER), ("deff", NUMBER), ("n", NUMBER), ("sum_weights", NUMBER)]
    design = stat_table([("rows used", used[0]), ("strata", float(n_strata)), ("clusters", float(n_clusters)), ("degrees of freedom", float(df)),
                         ("sum of weights", used[1]), ("effective sample size (Kish)", used[1] ** 2 / used[2] if used[0] else None),
                         ("confidence", conf)])
    return {"estimates": result(cols_, rows), "design": design}


def _share_scores(sums, est, K, clustered):
    """[((domain, stratum, category), (sum, sum of squares) of the scores of the clusters, times N)]."""
    total, some = {}, {}

    def into(where, key, vals):
        have = where.setdefault(key, [0.0] * len(vals))
        for i, v in enumerate(vals):
            have[i] += v

    if clustered:
        for keys, (w, _) in whole_runs(sums.blocks(), 3):
            new, code = runs_of(keys[:3])
            d, h, k = (keys[i].astype(np.intp) for i in (0, 1, 3))
            whole = np.add.reduceat(w, new)
            for a, b, c in zip(*_by([d[new], h[new]], [whole, whole ** 2])):
                into(total, a, (b, c))
            cw = whole[code]
            for a, b, c, e in zip(*_by([d, h, k], [w, (w - est[d, k] * cw) ** 2, cw ** 2])):
                into(some, a, (b, c, e))
    else:
        for keys, (w, w2) in sums.blocks():  # every row is a cluster of its own
            d, h, k = (keys[i].astype(np.intp) for i in (0, 1, 3))
            for a, b, c in zip(*_by([d, h], [w, w2])):
                into(total, a, (b, c))
            for a, b, c, e in zip(*_by([d, h, k], [w, w2 * (1 - est[d, k]) ** 2, w2])):
                into(some, a, (b, c, e))
    for (d, h), (W, W2) in total.items():
        for k in range(K):
            p = est[d, k]
            w, near, w2 = some.get((d, h, k), (0.0, 0.0, 0.0))
            yield (d, h, k), (w - p * W, near + p ** 2 * (W2 - w2))


def _by(keys, vals):
    first, code = group_codes(keys)
    return (list(zip(*[k[first].tolist() for k in keys])), *[np.bincount(code, weights=v).tolist() for v in vals])
