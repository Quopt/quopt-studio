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
"""psy.score_interval — measurement error around individual scores.

Kind `combine`. SEM = SD·√(1 - r). Around the observed score: x ± z·SEM.
Around the estimated true score (Kelley): T' = M + r(x - M), ± z·SD·√(r(1 - r))
(the standard error of estimation), which pulls extreme scores toward the
mean. Reliable change (Jacobson and Truax 1991): RCI = (x2 - x1) / S_diff,
S_diff = √2·SEM; |RCI| > z (1.96 at 95 %) is a reliable change.
"""
import math
from statistics import NormalDist

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, numbers, stat_table, table, with_columns


def combine(params, ctx, inputs=None):
    T = table(inputs, "psy.score_interval")
    sc = column(T, params.get("score"), "score", numeric=True)
    r = params.get("reliability")
    if r is None or not 0 < float(r) < 1:
        raise ValueError("reliability: give the reliability of the score, between 0 and 1 (for example Cronbach's alpha)")
    r = float(r)
    x = numbers(T, sc)
    ok = x[np.isfinite(x)]
    sd = float(params["sd"]) if params.get("sd") is not None else float(ok.std(ddof=1))
    mean = float(params["mean"]) if params.get("mean") is not None else float(ok.mean())
    conf = float(params.get("confidence", 0.95))
    z = NormalDist().inv_cdf(0.5 + conf / 2)
    sem = sd * math.sqrt(1 - r)
    method = params.get("method", "observed")
    if method not in ("observed", "true_score"):
        raise ValueError("method must be observed or true_score")
    if method == "observed":
        centre, half = x, z * sem
    else:
        centre, half = mean + r * (x - mean), z * sd * math.sqrt(r * (1 - r))
    new = [("sem", NUMBER, np.where(np.isfinite(x), sem, np.nan))]
    if method == "true_score":
        new.append(("estimated_true_score", NUMBER, centre))
    new += [("lower", NUMBER, centre - half), ("upper", NUMBER, centre + half)]
    sdiff = math.sqrt(2) * sem
    rt = params.get("retest") or ""
    if rt:
        column(T, rt, "retest", numeric=True)
        y = numbers(T, rt)
        diff = y - x
        rci = diff / sdiff
        new += [("change", NUMBER, diff), ("rci", NUMBER, rci),
                ("reliable_change", STRING, np.array([None if not np.isfinite(c) else "up" if c > z else "down" if c < -z else "no" for c in rci], dtype=object))]
    summary = stat_table([("reliability", r), ("sd", sd), ("mean", mean), ("SEM", sem), ("standard error of the difference", sdiff), ("z", z),
                          ("interval width", 2 * half), ("confidence", conf)])
    return {"data": with_columns(T, new), "summary": summary}
