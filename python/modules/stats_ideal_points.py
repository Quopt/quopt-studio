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
principal components of the double-centred agreement matrix. Absences are
left out. Identification: ideal points are centred and scaled to mean 0 and
sd 1 per dimension, and turned so the left anchor has a negative score; two
dimensions are rotated to their principal axes.

Fit: correct classification (a member votes yea when β x > α) and the
aggregate proportional reduction in error (APRE) against everyone voting
with the majority on each motion (Poole & Rosenthal 1997).
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, is_missing, label, result, table

YEA = {"yea", "yes", "aye", "y", "1", "1.0", "voor", "for", "true"}
NAY = {"nay", "no", "n", "0", "0.0", "tegen", "against", "false"}


def combine(params, ctx, inputs=None):
    from scipy.optimize import minimize

    T = table(inputs, "Estimate ideal points", "votes")
    mc = column(T, params.get("member") or "member", "member")
    vc = column(T, params.get("motion") or "motion", "motion")
    yc = column(T, params.get("vote") or "vote", "vote")
    D = int(params.get("dimensions", 1))
    if D not in (1, 2):
        raise ValueError("dimensions must be 1 or 2")
    mem, mot, vot = [], [], []
    for a, b, v in zip(T[mc].tolist(), T[vc].tolist(), T[yc].tolist()):
        if is_missing(a) or is_missing(b) or is_missing(v):
            continue
        s = label(v).strip().lower()
        if s in YEA:
            vot.append(1.0)
        elif s in NAY:
            vot.append(0.0)
        else:
            continue  # abstention or absence
        mem.append(label(a)), mot.append(label(b))
    members, mi = np.unique(mem, return_inverse=True)
    motions, mj = np.unique(mot, return_inverse=True)
    y = np.array(vot)
    I, J = len(members), len(motions)
    if I < 3 or J < 2:
        raise ValueError("at least 3 members and 2 motions with yea or nay votes are needed")
    min_votes = int(params.get("min_votes", 10))
    # Drop near-unanimous motions (less than 2.5 % on the minority side): they carry no information.
    yes = np.bincount(mj, weights=y, minlength=J)
    cnt = np.bincount(mj, minlength=J)
    minority = np.minimum(yes, cnt - yes) / np.maximum(cnt, 1)
    good_m = minority >= 0.025
    keep = good_m[mj]
    nvotes = np.bincount(mi[keep], minlength=I)
    good_i = nvotes >= min(min_votes, int(good_m.sum()))
    keep &= good_i[mi]
    if good_m.sum() < 2 or good_i.sum() < 3:
        raise ValueError("too few contested motions or members with enough votes")
    old_i = np.where(good_i)[0]
    old_j = np.where(good_m)[0]
    ri = -np.ones(I, dtype=int)
    ri[old_i] = np.arange(len(old_i))
    rj = -np.ones(J, dtype=int)
    rj[old_j] = np.arange(len(old_j))
    ii, jj, yy = ri[mi[keep]], rj[mj[keep]], y[keep]
    I2, J2 = len(old_i), len(old_j)
    # Start: principal components of the double-centred agreement matrix.
    M = np.full((I2, J2), np.nan)
    M[ii, jj] = 2 * yy - 1
    Mf = np.where(np.isnan(M), 0.0, M)
    obs = (~np.isnan(M)).astype(float)
    A = (Mf @ Mf.T) / np.maximum(obs @ obs.T, 1)
    A = A - A.mean(axis=0) - A.mean(axis=1)[:, None] + A.mean()
    vals, vecs = np.linalg.eigh(A)
    x0 = vecs[:, ::-1][:, :D] * np.sqrt(np.maximum(vals[::-1][:D], 1e-9))
    x0 = (x0 - x0.mean(axis=0)) / np.maximum(x0.std(axis=0), 1e-9)
    p0 = np.concatenate([x0.ravel(), np.zeros(J2), np.ones(J2 * D) * 0.5])

    def unpack(p):
        x = p[:I2 * D].reshape(I2, D)
        a = p[I2 * D:I2 * D + J2]
        b = p[I2 * D + J2:].reshape(J2, D)
        return x, a, b

    sa, sb = 5.0, 5.0

    def f(p):
        x, a, b = unpack(p)
        eta = np.sum(b[jj] * x[ii], axis=1) - a[jj]
        ll = yy * eta - np.logaddexp(0, eta)
        r = yy - 1 / (1 + np.exp(-eta))
        gx = np.zeros_like(x)
        np.add.at(gx, ii, r[:, None] * b[jj])
        gb = np.zeros_like(b)
        np.add.at(gb, jj, r[:, None] * x[ii])
        ga = -np.bincount(jj, weights=r, minlength=J2)
        obj = -(ll.sum() - 0.5 * np.sum(x ** 2) - 0.5 * np.sum(a ** 2) / sa ** 2 - 0.5 * np.sum(b ** 2) / sb ** 2)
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
    eta = np.sum(b[jj] * x[ii], axis=1) - a[jj]
    pred = (eta > 0).astype(float)
    correct = float((pred == yy).mean())
    err_model = int((pred != yy).sum())
    yes2 = np.bincount(jj, weights=yy, minlength=J2)
    cnt2 = np.bincount(jj, minlength=J2)
    err_major = int(np.minimum(yes2, cnt2 - yes2).sum())
    apre = (err_major - err_model) / err_major if err_major else math.nan
    ll = float(np.sum(yy * eta - np.logaddexp(0, eta)))
    mrows = []
    for k, i0 in enumerate(old_i):
        mrows.append([members[i0], *map(float, x[k]), int(np.sum(ii == k)), float((pred[ii == k] == yy[ii == k]).mean())])
    mrows.sort(key=lambda r: r[1])
    vrows = []
    for k, j0 in enumerate(old_j):
        m = jj == k
        bn = float(np.linalg.norm(b[k]))
        vrows.append([motions[j0], *map(float, b[k]), float(a[k]), float(a[k] / b[k][0]) if D == 1 and abs(b[k][0]) > 1e-9 else None,
                      int(yes2[k]), int(cnt2[k] - yes2[k]), float((pred[m] == yy[m]).mean()), bn])
    dims = [f"dim{d + 1}" for d in range(D)]
    if hasattr(ctx, "note"):
        ctx.note(members=I2, motions=J2, converged=bool(res.success))
    return {
        "ideal_points": result([("member", STRING)] + [(d, NUMBER) for d in dims] + [("votes", NUMBER), ("correct", NUMBER)], mrows),
        "motions": result([("motion", STRING)] + [(f"discrimination_{d}", NUMBER) for d in dims] + [("difficulty", NUMBER), ("cutting_point", NUMBER), ("yea", NUMBER), ("nay", NUMBER), ("correct", NUMBER), ("discrimination", NUMBER)], vrows),
        "summary": result([("statistic", STRING), ("value", NUMBER)], [["members", I2], ["motions", J2], ["motions_dropped_unanimous", int((~good_m).sum())], ["members_dropped_few_votes", int((~good_i).sum())],
                                                                        ["dimensions", D], ["correct_classification", correct], ["apre", apre], ["log_likelihood", ll], ["converged", int(res.success)]]),
    }
