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
"""ml.anomaly — flag unusual rows over several number columns.

Kind combine. Methods: isolation forest (Liu, Ting & Zhou 2008; unusual rows
are isolated by fewer random splits) and robust z (per column (x − median) /
(1.4826 × MAD), the row's score is the largest absolute value; Iglewicz &
Hoaglin 1993). The expected share sets the threshold: that share of rows with
the highest scores is flagged. For robust z a fixed threshold (3.5) can be
used instead.
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import columns, numbers, result, table, with_columns


def combine(params, ctx, inputs=None):
    T = table(inputs, "ml.anomaly")
    feats = columns(T, params.get("features"), "features", numeric=True)
    X = np.column_stack([numbers(T, f) for f in feats])
    ok = ~np.isnan(X).any(axis=1)
    method = params.get("method", "isolation_forest")
    share = float(params.get("expected_share", 0.05))
    if not 0 < share < 0.5:
        raise ValueError("expected share: between 0 and 0.5, for example 0.05")
    score = np.full(T.num_rows, np.nan)
    if method == "isolation_forest":
        from sklearn.ensemble import IsolationForest
        m = IsolationForest(n_estimators=200, random_state=int(params.get("seed", 1))).fit(X[ok])
        score[ok] = -m.score_samples(X[ok])  # higher: more unusual, from about 0.3 to 1
    elif method == "robust_z":
        med = np.median(X[ok], axis=0)
        mad = 1.4826 * np.median(np.abs(X[ok] - med), axis=0)
        z = np.abs(X[ok] - med) / np.where(mad > 0, mad, np.nan)
        score[ok] = np.nan_to_num(np.nanmax(np.where(np.isnan(z), 0, z), axis=1))
    else:
        raise ValueError("method must be isolation_forest or robust_z")
    if method == "robust_z" and params.get("threshold"):
        thr = float(params["threshold"])
    else:
        thr = float(np.quantile(score[ok], 1 - share))
    flag = np.where(np.isnan(score), np.nan, (score >= thr).astype(float))
    top = np.argsort(-np.nan_to_num(score, nan=-np.inf))[:20]
    worst = []
    if method == "robust_z":
        med = np.median(X[ok], axis=0)
        mad = 1.4826 * np.median(np.abs(X[ok] - med), axis=0)
    for i in top:
        if np.isnan(score[i]) or score[i] < thr:
            continue
        if method == "robust_z":
            zz = np.abs(X[i] - med) / np.where(mad > 0, mad, np.inf)
            why = feats[int(np.argmax(zz))]
        else:
            why = ""
        worst.append([int(i) + 1, float(score[i]), why])
    ctx.note(flagged=int(np.nansum(flag)), threshold=thr)
    return {"data": with_columns(T, [("anomaly_score", NUMBER, score), ("anomaly", NUMBER, flag)]),
            "summary": result([("statistic", STRING), ("value", NUMBER)], [["rows", int(ok.sum())], ["flagged", int(np.nansum(flag))], ["threshold", thr]]),
            "top": result([("row", NUMBER), ("score", NUMBER), ("main_column", STRING)], worst)}
