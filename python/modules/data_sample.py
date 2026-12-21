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
"""data.sample — the first n rows, a random n rows or a random share.

Kind `combine` with one input: the table is read whole (at most 1,000,000
rows); a random sample needs to know how many rows there are.

- first: the first n rows, in file order (not a sample: files are sorted);
- random: n rows drawn at random without replacement;
- share: a share of the rows (0.1 = 10 %, rounded to whole rows).
With `by`, this is done per group (stratified sampling). The same `seed`
gives the same rows every run, so a result can be reproduced. The rows keep
their original order.
"""
import numpy as np

from qstudio.table import Batch

METHODS = ("first", "random", "share")


def combine(params, ctx, inputs=None):
    inputs = inputs or {}
    if "data" not in inputs:
        raise ValueError("data.sample needs an input table")
    T = inputs["data"]
    method = params.get("method", "random")
    if method not in METHODS:
        raise ValueError(f"method must be one of {', '.join(METHODS)}")
    n = params.get("n", 100)
    share = params.get("share")
    if method == "share":
        if share is None or not 0 < float(share) <= 1:
            raise ValueError("method share: give a share above 0 and at most 1 (0.1 is 10 %)")
    elif n is None or int(n) < 1:
        raise ValueError("n must be at least 1")
    by = params.get("by") or []
    for c in by:
        if c not in T.schema:
            raise ValueError(f"by: column '{c}' does not exist. Columns: {T.schema.names}")
    rng = np.random.default_rng(int(params.get("seed", 1)))
    if by:
        keys = list(zip(*[T[c].tolist() for c in by]))
        groups = {}
        for i, k in enumerate(keys):
            groups.setdefault(tuple(None if (isinstance(v, float) and v != v) else v for v in k), []).append(i)
        parts = [np.array(ix, dtype=np.int64) for ix in groups.values()]
    else:
        parts = [np.arange(T.num_rows, dtype=np.int64)]
    chosen = []
    for ix in parts:
        size = len(ix)
        k = min(size, int(n)) if method != "share" else int(np.floor(size * float(share) + 0.5))
        if method == "first":
            chosen.append(ix[:k])
        elif k:
            chosen.append(rng.choice(ix, size=k, replace=False))
    idx = np.sort(np.concatenate(chosen)) if chosen else np.array([], dtype=np.int64)
    return {"data": Batch(T.schema, {c: T[c][idx] for c in T.schema.names})}
