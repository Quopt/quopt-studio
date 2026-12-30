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
"""stats.ideal_points — places legislators (or parties, judges, voters) on one
or two dimensions from their votes, with an item response model of voting
(Clinton, Jackman & Rivers 2004), built from the published model.

Vote of member i on motion j: P(yea) = Λ(β_j · x_i − α_j), with x_i the
ideal point, β_j the motion's discrimination (how strongly it splits along
the dimension) and α_j its difficulty; the cutting point is α_j / β_j.
Estimation: maximum a posteriori with normal priors (x ~ N(0, 1),
α, β ~ N(0, 5²)) by L-BFGS on all parameters at once, starting from the
principal components of the double-centred votes. Absences are
left out. Identification: ideal points are centred and scaled to mean 0 and
sd 1 per dimension, and turned so the left anchor has a negative score; two
dimensions are rotated to their principal axes.

Fit: correct classification (a member votes yea when β x > α) and the
aggregate proportional reduction in error (APRE) against everyone voting
with the majority on each motion (Poole & Rosenthal 1997).
"""
import math

import numpy as np

from block_common import fields
from fit_common import CELLS, Levels
from qstudio.keytable import runs_of
from rank_common import whole_runs
from qstudio.table import NUMBER, STRING, Batch
from stats_common import column, is_missing, label, per_value, result, table

YEA = {"yea", "yes", "aye", "y", "1", "1.0", "voor", "for", "true"}
NAY = {"nay", "no", "n", "0", "0.0", "tegen", "against", "false"}


def start_values(table, many, few, D, members_first):
    """The first D principal components of the votes (1 yea, -1 nay, 0 none) with the means of members and motions taken
    out, scaled to sd 1. table: a KeyTable of the votes in order of the longer side; the cross product has the size of the shorter side."""

    def rows():
        for (i, j), (y, _) in whole_runs(table.blocks(), 1):
            first, code = runs_of([i])
            step = max(1, CELLS // few)
            for lo in range(0, len(first), step):
                s = slice(first[lo], first[lo + step] if lo + step < len(first) else len(i))
                X = np.zeros((min(step, len(first) - lo), few))
                X[code[s] - lo, j[s].astype(np.intp)] = np.sign(y[s])
                yield i[first[lo:lo + step]].astype(np.intp), X

    total, C = np.zeros(few), np.zeros((few, few))
    for _, X in rows():
        X = X - X.mean(axis=1)[:, None]
        total += X.sum(axis=0)
        C += X.T @ X
    mean = total / many
    vals, vecs = np.linalg.eigh(C - many * np.outer(mean, mean))
    V = vecs[:, ::-1][:, :D]
    if not members_first:
        x = V * 1.0
    else:
        x = np.zeros((many, D))
        for i, X in rows():
            x[i] = X @ V - X.mean(axis=1)[:, None] * V.sum(axis=0)
    x = x * np.where(x[np.abs(x).argmax(axis=0), np.arange(D)] < 0, -1.0, 1.0)  # the same way round whichever side is longer
    return (x - x.mean(axis=0)) / np.maximum(x.std(axis=0), 1e-9)


async def run(params, ctx, inputs):
    from scipy.optimize import minimize

    V = table(inputs, "Estimate ideal points", "votes")
    mc = column(V, params.get("member") or "member", "member")
    vc = column(V, params.get("motion") or "motion", "motion")
    yc = column(V, params.get("vote") or "vote", "vote")
    D = int(params.get("dimensions", 1))
    if D not in (1, 2):
        raise ValueError("dimensions must be 1 or 2")
    # The votes as numbers, the members and motions counted along.
    members, motions, votes, tally = Levels(), Levels(), ctx.store.keep(fields(("i", NUMBER), ("j", NUMBER), ("y", NUMBER))), np.zeros((0, 2))

    def vote(v):
        s = "" if is_missing(v) else label(v).strip().lower()
        return 1.0 if s in YEA else 0.0 if s in NAY else np.nan  # else: abstention or absence

    def add(T, at, w):
        """T plus the weights w at the places `at`, with room for new places."""
        out = np.zeros((max(len(T), int(at.max()) + 1 if len(at) else 0), T.shape[1]))
        out[:len(T)] = T
        for d in range(T.shape[1]):
            out[:, d] += np.bincount(at, weights=w[d], minlength=len(out))
        return out

    async for b in V:
        y = np.array(per_value(vote, b[yc]), dtype=float)
        gone = np.array([is_missing(p) or is_missing(q) for p, q in zip(b[mc].tolist(), b[vc].tolist())], dtype=bool)
        some = np.flatnonzero(~np.isnan(y) & ~gone)
        i, j, y = members.codes(b[mc][some]), motions.codes(b[vc][some]), y[some]
        votes.add(Batch(votes.schema, {"i": i.astype(float), "j": j.astype(float), "y": y}))
        tally = add(tally, j, (y, np.ones(len(y))))
    (members, mr), (motions, vr) = members.sorted(), motions.sorted()
    members, motions = np.array(members, dtype=object), np.array(motions, dtype=object)
    I, J = len(members), len(motions)
    if I < 3 or J < 2:
        raise ValueError("at least 3 members and 2 motions with yea or nay votes are needed")
    min_votes = int(params.get("min_votes", 10))
    # Drop near-unanimous motions (less than 2.5 % on the minority side): they carry no information.
    yes, cnt = tally[np.argsort(vr[:-1])].T
    minority = np.minimum(yes, cnt - yes) / np.maximum(cnt, 1)
    good_m = minority >= 0.025
    nvotes = np.zeros(I)
    for b in votes:
        nvotes += np.bincount(mr[b["i"].astype(np.intp)], weights=good_m[vr[b["j"].astype(np.intp)]].astype(float), minlength=I)
    good_i = nvotes >= min(min_votes, int(good_m.sum()))
    if good_m.sum() < 2 or good_i.sum() < 3:
        raise ValueError("too few contested motions or members with enough votes")
    old_i = np.where(good_i)[0]
    old_j = np.where(good_m)[0]
    ri = -np.ones(I, dtype=int)
    ri[old_i] = np.arange(len(old_i))
    rj = -np.ones(J, dtype=int)
    rj[old_j] = np.arange(len(old_j))
    I2, J2 = len(old_i), len(old_j)
    kept, table_of = ctx.store.keep(votes.schema), ctx.store.key_table([NUMBER, NUMBER], ["sum", "sum"])
    ri, rj = ri[mr], rj[vr]
    for b in votes:
        i, j = ri[b["i"].astype(np.intp)], rj[b["j"].astype(np.intp)]
        both = (i >= 0) & (j >= 0)
        kept.add(Batch(kept.schema, {"i": i[both].astype(float), "j": j[both].astype(float), "y": b["y"][both]}))
        # one row per member (or, with more motions than members, one per motion) for the start values
        key = [i[both].astype(float), j[both].astype(float)]
        table_of.add(key if I2 >= J2 else key[::-1], [2 * b["y"][both] - 1, np.ones(int(both.sum()))])
    votes.drop()

    def rows():
        """[(member, motion, vote)] block by block."""
        for b in kept:
            yield b["i"].astype(np.intp), b["j"].astype(np.intp), b["y"]

    x0 = start_values(table_of, max(I2, J2), min(I2, J2), D, I2 >= J2)
    p0 = np.concatenate([x0.ravel(), np.zeros(J2), np.ones(J2 * D) * 0.5])

    def unpack(p):
        x = p[:I2 * D].reshape(I2, D)
        a = p[I2 * D:I2 * D + J2]
        b = p[I2 * D + J2:].reshape(J2, D)
        return x, a, b

    sa, sb = 5.0, 5.0

    def f(p):
        x, a, b = unpack(p)
        ll, gx, gb, ga = 0.0, np.zeros_like(x), np.zeros_like(b), np.zeros(J2)
        for ii, jj, yy in rows():
            eta = np.sum(b[jj] * x[ii], axis=1) - a[jj]
            ll += float(np.sum(yy * eta - np.logaddexp(0, eta)))
            r = yy - 1 / (1 + np.exp(-eta))
            for d in range(D):
                gx[:, d] += np.bincount(ii, weights=r * b[jj, d], minlength=I2)
                gb[:, d] += np.bincount(jj, weights=r * x[ii, d], minlength=J2)
            ga -= np.bincount(jj, weights=r, minlength=J2)
        obj = -(ll - 0.5 * np.sum(x ** 2) - 0.5 * np.sum(a ** 2) / sa ** 2 - 0.5 * np.sum(b ** 2) / sb ** 2)
        g = -np.concatenate([(gx - x).ravel(), ga - a / sa ** 2, (gb - b / sb ** 2).ravel()])
        return obj, g

    res = minimize(f, p0, jac=True, method="L-BFGS-B", options={"maxiter": int(params.get("max_iter", 2000))})
    x, a, b = unpack(res.x)
    # Identify: centre, scale (moving the scale into β), rotate two dimensions to principal axes.
    mu, sd = x.mean(axis=0), x.std(axis=0)
    a = a - b @ mu
    x = x - mu
    if D == 2:
        _, _, Vt = np.linalg.svd(x, full_matrices=False)
        x, b = x @ Vt.T, b @ Vt.T
        sd = x.std(axis=0)
    x, b = x / sd, b * sd
    anchor = params.get("left_anchor")
    if anchor:
        if str(anchor) not in members[old_i]:
            raise ValueError(f"left_anchor: '{anchor}' is no member with enough votes")
        k = list(members[old_i]).index(str(anchor))
        flip = np.where(x[k] > 0, -1.0, 1.0)
        x, b = x * flip, b * flip
    yes2, cnt2, right_j, of_i, right_i, ll = np.zeros(J2), np.zeros(J2), np.zeros(J2), np.zeros(I2), np.zeros(I2), 0.0
    for ii, jj, yy in rows():
        eta = np.sum(b[jj] * x[ii], axis=1) - a[jj]
        hit = ((eta > 0) == yy).astype(float)
        yes2 += np.bincount(jj, weights=yy, minlength=J2)
        cnt2 += np.bincount(jj, minlength=J2)
        right_j += np.bincount(jj, weights=hit, minlength=J2)
        of_i += np.bincount(ii, minlength=I2)
        right_i += np.bincount(ii, weights=hit, minlength=I2)
        ll += float(np.sum(yy * eta - np.logaddexp(0, eta)))
    correct = float(right_i.sum() / kept.num_rows)
    err_model = int(kept.num_rows - right_i.sum())
    err_major = int(np.minimum(yes2, cnt2 - yes2).sum())
    apre = (err_major - err_model) / err_major if err_major else math.nan
    mrows = []
    for k, i0 in enumerate(old_i):
        mrows.append([members[i0], *map(float, x[k]), int(of_i[k]), float(right_i[k] / of_i[k]) if of_i[k] else math.nan])
    mrows.sort(key=lambda r: r[1])
    vrows = []
    for k, j0 in enumerate(old_j):
        bn = float(np.linalg.norm(b[k]))
        vrows.append([motions[j0], *map(float, b[k]), float(a[k]), float(a[k] / b[k][0]) if D == 1 and abs(b[k][0]) > 1e-9 else None,
                      int(yes2[k]), int(cnt2[k] - yes2[k]), float(right_j[k] / cnt2[k]) if cnt2[k] else math.nan, bn])
    dims = [f"dim{d + 1}" for d in range(D)]
    if hasattr(ctx, "note"):
        ctx.note(members=I2, motions=J2, converged=bool(res.success))
    return {
        "ideal_points": result([("member", STRING)] + [(d, NUMBER) for d in dims] + [("votes", NUMBER), ("correct", NUMBER)], mrows),
        "motions": result([("motion", STRING)] + [(f"discrimination_{d}", NUMBER) for d in dims] + [("difficulty", NUMBER), ("cutting_point", NUMBER), ("yea", NUMBER), ("nay", NUMBER), ("correct", NUMBER), ("discrimination", NUMBER)], vrows),
        "summary": result([("statistic", STRING), ("value", NUMBER)], [["members", I2], ["motions", J2], ["motions_dropped_unanimous", int((~good_m).sum())], ["members_dropped_few_votes", int((~good_i).sum())],
                                                                        ["dimensions", D], ["correct_classification", correct], ["apre", apre], ["log_likelihood", ll], ["converged", int(res.success)]]),
    }
