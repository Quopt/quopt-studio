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

Kind `blocks`: the rows are read in blocks and never held. A random sample
needs to know how many rows there are, so it reads them twice: once to count
them (per group, with `by`), and once to let the drawn rows through. The first
n rows need one pass.

- first: the first n rows, in file order (not a sample: files are sorted);
- random: n rows drawn at random without replacement;
- share: a share of the rows (0.1 = 10 %, rounded to whole rows).
With `by`, this is done per group (stratified sampling). The same `seed`
gives the same rows every run, so a result can be reproduced. The rows keep
their original order.

Drawing a share, or a large part of the rows, needs 8 bytes of memory per row
of the table for a moment; a small n needs no more than n.
"""
import numpy as np

from qstudio.keytable import Numbering

METHODS = ("first", "random", "share")


async def run(params, ctx, inputs):
    if "data" not in inputs:
        raise ValueError("data.sample needs an input table")
    data = inputs["data"]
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
        if c not in data.schema:
            raise ValueError(f"by: column '{c}' does not exist. Columns: {data.schema.names}")
    groups = Numbering()

    def codes(b):
        return groups.codes([b[c] for c in by]) if by else np.zeros(b.num_rows, dtype=np.int64)

    sizes = np.zeros(1, dtype=np.int64)
    if method != "first":  # the first pass counts the rows per group
        async for b in data:
            c = np.bincount(codes(b), minlength=len(sizes)) if by else np.array([b.num_rows])
            c[:len(sizes)] += sizes
            sizes = c
        rng = np.random.default_rng(int(params.get("seed", 1)))
        drawn = []  # per group the drawn places within the group, in order
        for size in sizes.tolist():
            k = min(size, int(n)) if method != "share" else int(np.floor(size * float(share) + 0.5))
            drawn.append(np.sort(rng.choice(size, size=k, replace=False)) if k else np.empty(0, dtype=np.int64))
        starts = np.r_[0, np.cumsum(sizes)[:-1]]
        drawn = np.concatenate([d + s for d, s in zip(drawn, starts)])

    def start():
        seen = np.zeros(max(1, len(groups)), dtype=np.int64)  # rows of each group before this block

        def pick(b):
            nonlocal seen
            code = codes(b)
            if len(seen) < len(groups):
                seen = np.r_[seen, np.zeros(len(groups) - len(seen), dtype=np.int64)]
            place = seen[code] + _place_within(code)
            seen = seen + np.bincount(code, minlength=len(seen))
            if method == "first":
                return b.filter(place < int(n))
            place += starts[code]
            at = np.searchsorted(drawn, place)
            return b.filter((at < len(drawn)) & (drawn[np.minimum(at, len(drawn) - 1)] == place) if len(drawn) else np.zeros(b.num_rows, dtype=bool))

        return pick

    return {"data": data.map(data.schema, start)}


def _place_within(code):
    """Per row, how many rows of its group came before it in this block."""
    if not len(code) or code.max() == 0:
        return np.arange(len(code))
    order = np.argsort(code, kind="stable")
    count = np.bincount(code)
    out = np.empty(len(code), dtype=np.int64)
    out[order] = np.arange(len(code)) - np.repeat(np.cumsum(count) - count, count)
    return out
