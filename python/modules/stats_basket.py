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
"""stats.basket — which items are bought together: support, confidence and lift.

Kind `combine` with one input: one row per item in a basket (an order, a
visit, a person), read whole (at most 1,000,000 rows). An item counts once per
basket, however often it is in it; rows without a basket or an item are left
out.

For every ordered pair (if A, then B), with N baskets:

- baskets: the number of baskets that hold both;
- support = baskets / N;
- confidence = baskets / baskets with A: of the baskets with A, the share that
  holds B too;
- lift = confidence / share of baskets with B: 1 when the two have nothing to
  do with each other, 2 when B is twice as common with A as in general.

Pairs in fewer than `min_baskets` baskets are left out: with one or two
baskets a high lift is chance. Only the `max_items` most common items are
paired. Output `rules` has
both directions of a pair, `pairs` has every pair once with the number of
baskets chance would give. The counts come from a 0/1 matrix of baskets by items, multiplied with
itself in blocks of baskets, so memory stays small.
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import coded, column, labels, result, table

BLOCK = 20_000  # baskets per matrix block


def combine(params, ctx, inputs=None):
    T = table(inputs, "stats.basket")
    bc = column(T, params.get("basket"), "basket")
    ic = column(T, params.get("item"), "item")
    if bc == ic:
        raise ValueError("basket and item must be two different columns")
    least = int(params.get("min_baskets", 3))
    conf_min = float(params.get("min_confidence", 0) or 0)
    top = int(params.get("max_items", 200))
    if least < 1:
        raise ValueError("min_baskets must be 1 or more")
    if not 0 <= conf_min <= 1:
        raise ValueError("min_confidence: between 0 and 1")
    if not 2 <= top <= 2000:
        raise ValueError("max_items: between 2 and 2000")
    bl, il = np.array(labels(T, bc), dtype=object), np.array(labels(T, ic), dtype=object)
    filled = np.not_equal(bl, None) & np.not_equal(il, None)
    if not filled.any():
        raise ValueError("no rows with both a basket and an item")
    (baskets, b), (items, i) = coded(bl[filled]), coded(il[filled])
    n, items = len(baskets), {v: k for k, v in enumerate(items)}
    P = np.column_stack(np.divmod(np.unique(b.astype(np.int64) * len(items) + i), len(items)))  # every pair once
    count = np.bincount(P[:, 1], minlength=len(items))
    names = np.array(list(items), dtype=object)
    order = np.array(sorted(range(len(items)), key=lambda k: (-count[k], names[k])))
    listed = result([("item", STRING), ("baskets", NUMBER), ("support", NUMBER)], [[names[k], float(count[k]), count[k] / n] for k in order])
    use = order[:top]
    place = np.full(len(items), -1)
    place[use] = np.arange(len(use))
    P = P[place[P[:, 1]] >= 0]
    both = np.zeros((len(use), len(use)))
    for lo in range(0, n, BLOCK):
        a, b = np.searchsorted(P[:, 0], [lo, lo + BLOCK])
        X = np.zeros((min(BLOCK, n - lo), len(use)), dtype=np.float32)
        X[P[a:b, 0] - lo, place[P[a:b, 1]]] = 1
        both += X.T @ X
    np.fill_diagonal(both, 0)
    rows = []
    for a, b in zip(*np.nonzero(both >= least)):
        k, ca, cb = float(both[a, b]), count[use[a]], count[use[b]]
        conf = k / ca
        if conf >= conf_min:
            rows.append([names[use[a]], names[use[b]], k, k / n, conf, conf / (cb / n)])
    rows.sort(key=lambda r: (-round(r[5], 9), -r[2], r[0], r[1]))
    # Every pair once, the more common item first; with min_confidence a pair
    # stays when one of its two directions reaches it.
    kept = {(r[0], r[1]): r for r in rows}
    once = [[f"{a} + {b}", a, b, r[2], r[3], r[2] / r[5], r[5]] for (a, b), r in kept.items() if place[items[a]] < place[items[b]] or (b, a) not in kept]
    if ctx is not None:
        ctx.note(baskets=n, items=len(items), items_paired=int(len(use)), rules=len(rows))
    return {"rules": result([("if_item", STRING), ("then_item", STRING), ("baskets", NUMBER), ("support", NUMBER), ("confidence", NUMBER), ("lift", NUMBER)], rows),
            "pairs": result([("pair", STRING), ("item_a", STRING), ("item_b", STRING), ("baskets", NUMBER), ("support", NUMBER), ("expected", NUMBER), ("lift", NUMBER)], once),
            "items": listed}
