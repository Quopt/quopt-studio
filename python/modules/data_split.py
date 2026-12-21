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
"""data.split — mark rows as train or test, or number them into k folds.

Kind combine. Methods: random; stratified (each value of a column keeps its
share in train and test); time (the last share of the periods is the test
set: the future is never used to predict the past); group (all rows of a
group go to the same side, so a person or school is never in both); kfold
(fold 1..k, stratified when a column is given). Adds the column `split` (train
or test) or `fold`.
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, is_missing, label, table, with_columns

METHODS = ("random", "stratified", "time", "group", "kfold")


def combine(params, ctx, inputs=None):
    T = table(inputs, "data.split")
    m = params.get("method", "random")
    if m not in METHODS:
        raise ValueError(f"method must be one of {', '.join(METHODS)}")
    share = float(params.get("test_share", 0.25))
    if not 0 < share < 1:
        raise ValueError("test share: between 0 and 1, for example 0.25")
    rng = np.random.default_rng(int(params.get("seed", 1)))
    n = T.num_rows
    by = params.get("by")

    def keys(name, what):
        column(T, name, what)
        return [None if is_missing(v) else label(v) for v in T[name].tolist()]

    if m == "kfold":
        k = int(params.get("folds", 5))
        if not 2 <= k <= min(n, 100):
            raise ValueError(f"folds: between 2 and {min(n, 100)}")
        fold = np.zeros(n)
        groups = {}
        for i, v in enumerate(keys(by, "by") if by else [None] * n):
            groups.setdefault(v, []).append(i)
        start = 0
        for g in groups.values():  # deal each stratum's shuffled rows round the folds
            g = rng.permutation(g)
            fold[g] = (np.arange(len(g)) + start) % k + 1
            start += len(g)
        return {"data": with_columns(T, [(params.get("into") or "fold", NUMBER, fold)])}
    test = np.zeros(n, dtype=bool)
    if m == "random":
        test[rng.permutation(n)[:int(round(share * n))]] = True
    elif m == "stratified":
        if not by:
            raise ValueError("by: choose the column whose shares both sets keep (for example the target)")
        groups = {}
        for i, v in enumerate(keys(by, "by")):
            groups.setdefault(v, []).append(i)
        for g in groups.values():
            g = rng.permutation(g)
            test[g[:int(round(share * len(g)))]] = True
    elif m == "group":
        if not by:
            raise ValueError("by: choose the group column (person, school, region) whose rows stay together")
        kv = keys(by, "by")
        groups = sorted({v for v in kv if v is not None})
        pick = set(rng.permutation(groups)[:max(1, int(round(share * len(groups))))].tolist())
        test = np.array([v in pick for v in kv])
    else:
        tcol = params.get("time")
        if not tcol:
            raise ValueError("time: choose the time column; the last periods become the test set")
        from ts_common import times
        _, o = times(T[column(T, tcol, "time")].tolist())
        periods = np.unique(o)
        cut = periods[max(0, len(periods) - max(1, int(round(share * len(periods)))))]
        test = o >= cut
    lab = np.array(["test" if t else "train" for t in test], dtype=object)
    ctx.note(train=int((~test).sum()), test=int(test.sum()))
    return {"data": with_columns(T, [(params.get("into") or "split", STRING, lab)])}
