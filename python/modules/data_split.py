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

Kind `blocks`. Methods: random; stratified (each value of a column keeps its
share in train and test); time (the last share of the periods is the test
set: the future is never used to predict the past); group (all rows of a
group go to the same side, so a person or school is never in both); kfold
(fold 1..k, stratified when a column is given). Adds the column `split` (train
or test) or `fold`.
"""
import numpy as np

from block_common import Times, group_keys, place_within, schema_with
from qstudio.keytable import Numbering
from qstudio.table import NUMBER, STRING
from stats_common import column, labels, table, with_columns

METHODS = ("random", "stratified", "time", "group", "kfold")


async def run(params, ctx, inputs):
    data = table(inputs, "data.split")
    m = params.get("method", "random")
    if m not in METHODS:
        raise ValueError(f"method must be one of {', '.join(METHODS)}")
    share = float(params.get("test_share", 0.25))
    if not 0 < share < 1:
        raise ValueError("test share: between 0 and 1, for example 0.25")
    rng = np.random.default_rng(int(params.get("seed", 1)))
    by = params.get("by")
    into = params.get("into") or ("fold" if m == "kfold" else "split")
    names = np.array(["train", "test"], dtype=object)

    def marked(test_of):
        """The rows with train or test beside them; test_of() gives a function of a block, new for every pass."""
        def start():
            test = test_of()
            return lambda b: with_columns(b, [(into, STRING, names[test(b).astype(np.int64)])])

        return data.map(schema_with(data.schema, [(into, STRING)]), start)

    if m in ("random", "stratified", "kfold"):
        if m == "stratified" and not by:
            raise ValueError("by: choose the column whose shares both sets keep (for example the target)")
        strata = m != "random" and bool(by)
        if strata:
            column(data, by, "by")
        groups = Numbering()

        def codes(b):
            return groups.codes(group_keys(b, [by])) if strata else np.zeros(b.num_rows, dtype=np.int64)

        sizes = np.zeros(1, dtype=np.int64)
        async for b in data:  # how many rows per stratum
            c = np.bincount(codes(b), minlength=len(sizes)) if strata else np.array([b.num_rows])
            c[:len(sizes)] += sizes
            sizes = c
        n = int(sizes.sum())
        if m == "kfold":
            k = int(params.get("folds", 5))
            if not 2 <= k <= min(n, 100):
                raise ValueError(f"folds: between 2 and {min(n, 100)}")
        # One byte per row says where it goes: a draw without replacement has to know every row.
        drawn, start = np.zeros(n, dtype=np.int8), 0
        for size in sizes.tolist():
            order = rng.permutation(size)
            if m == "kfold":  # deal each stratum's shuffled rows round the folds
                drawn[start + order] = (np.arange(size) + start) % k + 1
            else:
                drawn[start + order[:int(round(share * size))]] = 1
            start += size
        starts = np.cumsum(sizes) - sizes

        def place_of():
            seen = np.zeros(len(sizes), dtype=np.int64)

            def of(b):
                nonlocal seen
                code = codes(b)
                at = starts[code] + seen[code] + place_within(code)
                seen = seen + np.bincount(code, minlength=len(seen))
                return drawn[at]

            return of

        if m == "kfold":
            def start_folds():
                of = place_of()
                return lambda b: with_columns(b, [(into, NUMBER, of(b).astype(float))])

            return {"data": data.map(schema_with(data.schema, [(into, NUMBER)]), start_folds)}
        n_test = int(drawn.sum())
        ctx.note(train=n - n_test, test=n_test)
        return {"data": marked(place_of)}
    if m == "group":
        if not by:
            raise ValueError("by: choose the group column (person, school, region) whose rows stay together")
        column(data, by, "by")
        seen, n = ctx.store.key_table([STRING], ["sum"]), 0
        async for b in data:
            n += b.num_rows
            seen.add([np.array(labels(b, by), dtype=object)], [np.ones(b.num_rows)])
        groups, size = [], {}
        for (v,), (c,) in seen.blocks():
            groups += [x for x in v.tolist() if x is not None]
            size.update(zip(v.tolist(), c.tolist()))
        pick = set(rng.permutation(groups)[:max(1, int(round(share * len(groups))))].tolist())
        n_test = int(sum(size[g] for g in pick))
        ctx.note(train=n - n_test, test=n_test)
        return {"data": marked(lambda: lambda b: np.array([v in pick for v in labels(b, by)], dtype=bool))}
    tcol = params.get("time")
    if not tcol:
        raise ValueError("time: choose the time column; the last periods become the test set")
    column(data, tcol, "time")
    read, periods = Times(), ctx.store.key_table([NUMBER], ["sum"])
    async for b in data:
        periods.add([read(b[tcol])], [np.ones(b.num_rows)])
    count = sum(len(k) for (k,), _ in periods.blocks())
    skip, cut, n_train, n_test = max(0, count - max(1, int(round(share * count)))), np.nan, 0, 0
    for (k,), (c,) in periods.blocks():  # the test set starts at this period
        if np.isnan(cut) and skip < len(k):
            cut = k[skip]
        skip -= len(k)
        late = k >= cut
        n_train, n_test = n_train + int(c[~late].sum()), n_test + int(c[late].sum())
    ctx.note(train=n_train, test=n_test)
    return {"data": marked(lambda: lambda b: read(b[tcol]) >= cut)}
