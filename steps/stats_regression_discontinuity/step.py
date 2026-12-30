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
"""stats.regression_discontinuity — the effect of crossing a threshold (an age
limit, an income limit, a test score cut-off), sharp or fuzzy.

Sharp: local polynomial regression on each side of the cut-off c within the
bandwidth h, with triangular (or uniform) kernel weights; the effect is the
jump of the fitted line at c: one weighted least squares fit of
y ~ D + (x − c) + D (x − c) (+ higher powers), D = 1{x ≥ c}, with robust
(HC1) standard errors (Hahn, Todd & van der Klaauw 2001; Lee & Lemieux 2010).
Fuzzy: the jump in the outcome divided by the jump in the share treated,
estimated as 2SLS in the window with D as the instrument.

Bandwidth: given, or chosen by Imbens & Kalyanaraman (2012) for local
linear regression with a triangular kernel. The step also re-estimates at
half and double the bandwidth, gives binned means for the picture, and
McCrary's (2008) density test: a jump in the density of x at c suggests
that people sort themselves across the threshold.
"""
import math

import numpy as np

from block_common import fields
from fit_common import Moments, Triangle
from qstudio.keytable import KeyTable, medians
from econ_common import se_of
from qstudio.table import NUMBER, STRING, Batch
from stats_common import column, numbers, result, table


def kernel(u, kind):
    u = np.abs(u)
    return np.where(u <= 1, 1 - u, 0.0) if kind == "triangular" else np.where(u <= 1, 1.0, 0.0)


def ik_bandwidth(store, kept, c, sx, Nl):
    """Imbens & Kalyanaraman (2012), local linear, triangular kernel. sx: the standard deviation of x; Nl: rows left of c."""
    N = kept.num_rows
    h1 = 1.84 * sx * N ** (-0.2)
    sides, middle = [Moments(1), Moments(1)], KeyTable(store, [NUMBER, NUMBER], ["sum"])
    for b in kept:
        x = b["x"]
        for m, near in zip(sides, ((x >= c - h1) & (x < c), (x >= c) & (x <= c + h1))):
            m.add(b["y"][near][:, None])
        middle.add([(x >= c).astype(float), x], [np.ones(len(x))])
    nl, nr = (m.n for m in sides)
    if nl < 3 or nr < 3:
        raise ValueError("too few rows near the cut-off to choose a bandwidth; give one")
    f = (nl + nr) / (2 * N * h1)
    s2 = float(sum(m.S[0, 0] for m in sides)) / (nl + nr)
    lo, hi = np.concatenate([med for *_, med in medians(middle, 1)]).tolist()
    tri = Triangle(6)
    for b in kept:
        near = (b["x"] >= lo) & (b["x"] <= hi)
        d = b["x"][near] - c
        tri.add(np.column_stack([np.ones(len(d)), (b["x"][near] >= c).astype(float), d, d ** 2, d ** 3, b["y"][near]]))
    m3 = 6 * tri.solve(5)[0][4]
    if m3 == 0:
        m3 = 1e-8
    Nr = N - Nl
    h2l = 3.56 * (s2 / (f * m3 ** 2)) ** (1 / 7) * Nl ** (-1 / 7)
    h2r = 3.56 * (s2 / (f * m3 ** 2)) ** (1 / 7) * Nr ** (-1 / 7)

    def curv(inside):
        t = Triangle(4)
        for b in kept:
            sel = inside(b["x"])
            dd = b["x"][sel] - c
            t.add(np.column_stack([np.ones(len(dd)), dd, dd ** 2, b["y"][sel]]))
        return (2 * float(t.solve(3)[0][2]) if t.n >= 4 else 0.0), t.n

    m2r, n2r = curv(lambda x: (x >= c) & (x <= c + h2r))
    m2l, n2l = curv(lambda x: (x < c) & (x >= c - h2l))
    rr = 720 * s2 / (max(n2r, 1) * h2r ** 4)
    rl = 720 * s2 / (max(n2l, 1) * h2l ** 4)
    return 3.4375 * (2 * s2 / f / ((m2r - m2l) ** 2 + rr + rl)) ** 0.2 * N ** (-0.2)


def local_fit(kept, out, c, h, order, kind, take=None):
    """out: the outcome column; take: the treatment column of a fuzzy design. Its rows count as [design, treatment, outcome]."""
    k, sides = 2 + 2 * order, np.zeros(2, dtype=int)

    def near():
        for b in kept:
            w = kernel((b["x"] - c) / h, kind)
            sel = w > 0
            xs = b["x"][sel] - c
            D = (xs >= 0).astype(float)
            cols = [np.ones(len(xs)), D]
            for p in range(1, order + 1):
                cols += [xs ** p, D * xs ** p]
            yield np.column_stack([*cols, *([b[take][sel]] if take else []), b[out][sel]]) * np.sqrt(w[sel])[:, None], D

    tri = Triangle(k + 1 + (take is not None))
    for M, D in near():
        tri.add(M)
        sides += np.bincount(D.astype(int), minlength=2)
    nl, nr = sides.tolist()
    if nl < order + 1 or nr < order + 1:
        raise ValueError(f"bandwidth {h:g}: {nl} rows left and {nr} right of the cut-off; widen it")
    n, meat = nl + nr, np.zeros((k, k))
    if take is None:
        b, inv, _ = tri.solve(k)
        for M, _ in near():
            U = M[:, :k] * (M[:, -1] - M[:, :k] @ b)[:, None]
            meat += U.T @ U
        V = inv @ meat @ inv * n / max(n - k, 1)
        return float(b[1]), float(se_of(V)[1]), nl, nr, b
    R = tri.matrix()  # fuzzy: 2SLS with D instrumenting the treatment
    x_at = [k if j == 1 else j for j in range(k)]
    Z, X, y = R[:, :k], R[:, x_at], R[:, -1]
    first = np.linalg.pinv(Z.T @ Z) @ (Z.T @ X)
    Xh = Z @ first
    b = np.linalg.pinv(Xh.T @ X) @ Xh.T @ y
    A = np.linalg.pinv(Xh.T @ Xh)
    for M, _ in near():
        U = M[:, :k] @ first * (M[:, -1] - M[:, x_at] @ b)[:, None]
        meat += U.T @ U
    V = A @ meat @ A * n / max(n - k, 1)
    return float(b[1]), float(np.sqrt(max(V[1, 1], 0))), nl, nr, b


def mccrary(kept, c, sx, lo, hi):
    """McCrary (2008): log difference of the density just right and left of c."""
    N = kept.num_rows
    b = 2 * sx * N ** (-0.5)
    kl = int(math.floor((c - lo) / b)) + 1
    kr = int(math.floor((hi - c) / b)) + 1
    edges = np.concatenate([c - b * np.arange(kl, 0, -1), c + b * np.arange(0, kr + 1)])
    cnt = sum(np.histogram(b["x"], bins=edges)[0] for b in kept)
    mid = (edges[:-1] + edges[1:]) / 2
    fh = cnt / (N * b)
    left, right = mid < c, mid >= c
    if left.sum() < 5 or right.sum() < 5:
        return None

    def rot(sel):  # rule-of-thumb bandwidth from a 4th-order polynomial fit
        r = mid[sel] - c
        P = np.column_stack([r ** k for k in range(5)])
        g, res, *_ = np.linalg.lstsq(P, fh[sel], rcond=None)
        s2 = float(np.sum((fh[sel] - P @ g) ** 2)) / max(sel.sum() - 5, 1)
        f2 = 2 * g[2] + 6 * g[3] * r + 12 * g[4] * r ** 2
        span = float(r.max() - r.min()) if sel.sum() > 1 else b
        return 3.348 * (s2 * span / max(float(np.sum(f2 ** 2)), 1e-12)) ** 0.2

    h = 0.5 * (rot(left) + rot(right))
    h = max(h, 3 * b)

    def at_c(sel):
        r = mid[sel] - c
        w = kernel(r / h, "triangular")
        k = w > 0
        if k.sum() < 3:
            return None
        X = np.column_stack([np.ones(k.sum()), r[k]])
        g = np.linalg.lstsq(X * np.sqrt(w[k])[:, None], fh[sel][k] * np.sqrt(w[k]), rcond=None)[0]
        return float(g[0])

    fl, fr = at_c(left), at_c(right)
    if not fl or not fr or fl <= 0 or fr <= 0:
        return None
    theta = math.log(fr) - math.log(fl)
    se = math.sqrt(1 / (N * h) * 24 / 5 * (1 / fr + 1 / fl))
    return theta, se, fl, fr, h, b


async def run(params, ctx, inputs=None):
    from scipy import stats

    T = table(inputs, "Regression discontinuity")
    yc = column(T, params.get("outcome"), "outcome", numeric=True)
    xc = column(T, params.get("running"), "running", numeric=True)
    if params.get("cutoff") is None:
        raise ValueError("cutoff: give the threshold value of the running variable")
    c = float(params["cutoff"])
    kind = params.get("kernel", "triangular")
    if kind not in ("triangular", "uniform"):
        raise ValueError("kernel must be triangular or uniform")
    design_ = params.get("design", "sharp")
    if design_ not in ("sharp", "fuzzy"):
        raise ValueError("design must be sharp or fuzzy")
    order = int(params.get("order", 1))
    if not 1 <= order <= 3:
        raise ValueError("order must be 1, 2 or 3")
    tc = column(T, params.get("treated"), "treated", numeric=True) if design_ == "fuzzy" else None
    kept, spread, low, high, left = ctx.store.keep(fields(("x", NUMBER), ("y", NUMBER), *([("t", NUMBER)] if tc else []))), Moments(1), math.inf, -math.inf, 0
    async for b in T:
        cols = {"x": numbers(b, xc), "y": numbers(b, yc), **({"t": numbers(b, tc)} if tc else {})}
        got = Batch(kept.schema, cols).filter(~np.isnan(np.column_stack(list(cols.values()))).any(axis=1))
        if got.num_rows:
            x = got["x"]
            kept.add(got)
            spread.add(x[:, None])
            low, high, left = min(low, float(x.min())), max(high, float(x.max())), left + int((x < c).sum())
    N = kept.num_rows
    if left < 5 or N - left < 5:
        raise ValueError("fewer than 5 rows on one side of the cut-off")
    sx = math.sqrt(float(spread.var()[0]))
    t = "t" if tc else None
    h = params.get("bandwidth")
    chosen = "given"
    if not h:
        h, chosen = ik_bandwidth(ctx.store, kept, c, sx, left), "Imbens-Kalyanaraman"
    h = float(h)
    conf = 0.95
    q = stats.norm.ppf(0.975)
    est, se, nl, nr, b = local_fit(kept, "y", c, h, order, kind, t)
    z = est / se if se > 0 else math.nan
    rows = [["effect", est, se, z, float(2 * stats.norm.sf(abs(z))), est - q * se, est + q * se, h, nl, nr]]
    if design_ == "fuzzy":
        j, sj, *_ = local_fit(kept, t, c, h, order, kind)
        rows.append(["jump in share treated (first stage)", j, sj, j / sj if sj > 0 else None, float(2 * stats.norm.sf(abs(j / sj))) if sj > 0 else None, j - q * sj, j + q * sj, h, nl, nr])
        jy, sy, *_ = local_fit(kept, "y", c, h, order, kind)
        rows.append(["jump in outcome (reduced form)", jy, sy, jy / sy if sy > 0 else None, float(2 * stats.norm.sf(abs(jy / sy))) if sy > 0 else None, jy - q * sy, jy + q * sy, h, nl, nr])
    sens = []
    for f in (0.5, 0.75, 1.0, 1.5, 2.0):
        try:
            e2, s2, a2, b2, _ = local_fit(kept, "y", c, h * f, order, kind, t)
            sens.append([f, h * f, e2, s2, e2 - q * s2, e2 + q * s2, a2 + b2])
        except ValueError:
            pass
    nb = int(params.get("bins", 20))
    bins = []
    edges = [np.linspace(low, c, nb + 1), np.linspace(c, high, nb + 1)]
    n_of, sum_of = np.zeros((2, nb)), np.zeros((2, nb))
    for b in kept:
        for s, sel in enumerate((b["x"] < c, b["x"] >= c)):
            idx = np.clip(np.digitize(b["x"][sel], edges[s]) - 1, 0, nb - 1)
            n_of[s] += np.bincount(idx, minlength=nb)
            sum_of[s] += np.bincount(idx, weights=b["y"][sel], minlength=nb)
    for s, side in enumerate(("left", "right")):
        for k_ in np.flatnonzero(n_of[s]):
            bins.append([side, float((edges[s][k_] + edges[s][k_ + 1]) / 2), float(sum_of[s, k_] / n_of[s, k_]), int(n_of[s, k_])])
    dens = mccrary(kept, c, sx, low, high)
    tests = []
    if dens:
        th, sd, fl, fr, hb, bw = dens
        zz = th / sd
        tests.append(["McCrary density jump (log difference)", th, sd, zz, float(2 * stats.norm.sf(abs(zz))), fl, fr])
    if hasattr(ctx, "note"):
        ctx.note(bandwidth=h, chosen=chosen, design=design_)
    return {
        "effect": result([("estimate_of", STRING), ("estimate", NUMBER), ("se", NUMBER), ("z", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER), ("bandwidth", NUMBER), ("n_left", NUMBER), ("n_right", NUMBER)], rows),
        "bandwidths": result([("factor", NUMBER), ("bandwidth", NUMBER), ("estimate", NUMBER), ("se", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER), ("n", NUMBER)], sens),
        "bins": result([("side", STRING), ("x", NUMBER), ("mean_outcome", NUMBER), ("n", NUMBER)], bins),
        "density_test": result([("test", STRING), ("estimate", NUMBER), ("se", NUMBER), ("z", NUMBER), ("p", NUMBER), ("density_left", NUMBER), ("density_right", NUMBER)], tests),
        "summary": result([("statistic", STRING), ("value", NUMBER)], [["cutoff", c], ["bandwidth", h], ["order", order], ["rows", N], ["bandwidth_chosen_automatically", int(chosen != "given")]]),
    }
