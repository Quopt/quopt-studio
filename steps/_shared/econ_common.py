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
"""Shared by the A23 econometrics steps: coefficient tables, OLS, weighted
least squares and robust (HC1) covariances."""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import result

COEF_COLS = [("term", STRING), ("B", NUMBER), ("se", NUMBER), ("t", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER)]


def coef_rows(names, b, se, df=None, conf=0.95, prefix=()):
    """Rows of term, B, se, t, p and interval; df None uses the normal distribution."""
    from scipy import stats

    q = stats.norm.ppf(0.5 + conf / 2) if df is None else stats.t.ppf(0.5 + conf / 2, df)
    out = []
    for n, bi, si in zip(names, b, se):
        if not si > 0:
            out.append([*prefix, n, float(bi), None, None, None, None, None])
            continue
        t = bi / si
        p = 2 * (stats.norm.sf(abs(t)) if df is None else stats.t.sf(abs(t), df))
        out.append([*prefix, n, float(bi), float(si), float(t), float(p), float(bi - q * si), float(bi + q * si)])
    return out


def ols(X, y, w=None):
    if w is not None:
        sw = np.sqrt(w)
        X, y = X * sw[:, None], y * sw
    inv = np.linalg.pinv(X.T @ X)
    b = inv @ X.T @ y
    return b, y - X @ b, inv, X


def hc1(Xw, e, inv):
    n, k = Xw.shape
    meat = (Xw * e[:, None]).T @ (Xw * e[:, None])
    return inv @ meat @ inv * n / max(n - k, 1)


def classical(e, inv, n, k):
    return inv * float(e @ e) / max(n - k, 1)


def se_of(V):
    return np.sqrt(np.clip(np.diag(V), 0, None))
