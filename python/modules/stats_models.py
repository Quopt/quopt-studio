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
"""Shared parts of the regression steps (A17, A23): the kinds of standard errors
and the table of coefficients. Not a step itself (no JSON).
"""
import numpy as np

from qstudio.table import NUMBER, STRING

COEF_COLS = [("term", STRING), ("coefficient", NUMBER), ("se", NUMBER), ("statistic", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER)]


def coef_rows(res, names, conf, transform=None):
    """One row per term from a statsmodels result; transform adds exp(coef) and its interval."""
    alpha = 1 - conf
    ci = np.asarray(res.conf_int(alpha))
    params, bse = np.asarray(res.params), np.asarray(res.bse)
    stat, p = np.asarray(res.tvalues), np.asarray(res.pvalues)
    rows = []
    for i, n in enumerate(names):
        r = [n, params[i], bse[i], stat[i], p[i], ci[i, 0], ci[i, 1]]
        if transform:
            r += [float(np.exp(params[i])), float(np.exp(ci[i, 0])), float(np.exp(ci[i, 1]))]
        rows.append(r)
    return rows
