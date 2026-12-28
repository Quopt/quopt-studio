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

Kind `blocks` with one input: one row per item in a basket (an order, a
visit, a person). An item counts once per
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
baskets a high lift is chance. With `max_items` only that many of the most
common items are paired. Output `rules` has
both directions of a pair, `pairs` has every pair once with the number of
baskets chance would give. The pairs are counted basket by basket, so
memory stays small.
"""
import numpy as np

from block_common import fields, in_order
from qstudio.keytable import runs_of
from rank_common import whole_runs
from qstudio.table import NUMBER, STRING, Batch
from stats_common import column, labels, table


async def run(params, ctx, inputs):
    T = table(inputs, "stats.basket")
    bc = column(T, params.get("basket"), "basket")
    ic = column(T, params.get("item"), "item")
    if bc == ic:
        raise ValueError("basket and item must be two different columns")
    least = int(params.get("min_baskets", 3))
    conf_min = float(params.get("min_confidence", 0) or 0)
    top = params.get("max_items")
    if least < 1:
        raise ValueError("min_baskets must be 1 or more")
    if not 0 <= conf_min <= 1:
        raise ValueError("min_confidence: between 0 and 1")
    if top is not None and int(top) < 2:
        raise ValueError("max_items: 2 or more")
    store = ctx.store
    number = T.schema[bc].type == NUMBER
    held = store.key_table([NUMBER if number else STRING, STRING], ["sum"])  # every basket with each of its items once
    async for b in T:
        bl, il = b[bc] + 0.0 if number else np.array(labels(b, bc), dtype=object), np.array(labels(b, ic), dtype=object)
        filled = (~np.isnan(bl) if number else np.not_equal(bl, None)) & np.not_equal(il, None)
        held.add([bl[filled], il[filled]], [np.ones(int(filled.sum()))])
    n, count = 0, store.key_table([STRING], ["sum"])
    for (g, i), _ in whole_runs(held.blocks(), 1):
        n += len(runs_of([g])[0])
        count.add([i], [np.ones(len(i))])
    if not n:
        raise ValueError("no rows with both a basket and an item")
    common = store.sorter(fields(("item", STRING), ("baskets", NUMBER)), [("baskets", {"descending": True}), "item"])
    for (i,), (k,) in count.blocks():
        common.add(Batch(common.schema, {"item": i, "baskets": k}))
    listed, use, C = store.keep(fields(("item", STRING), ("baskets", NUMBER), ("support", NUMBER))), [], []
    for b in common.blocks():
        listed.add(Batch(listed.schema, {**b.columns, "support": b["baskets"] / n}))
        some = min(int((b["baskets"] >= least).sum()), b.num_rows if top is None else int(top) - len(use))  # a less common item cannot reach min_baskets
        use += b["item"][:some].tolist()
        C.append(b["baskets"][:some])
    C, names, place = np.concatenate(C), np.array(use, dtype=object), {v: k for k, v in enumerate(use)}
    pairs, m = store.key_table([NUMBER], ["sum"]), len(use)
    for (g, i), _ in whole_runs(held.blocks(), 1):
        at = np.fromiter((place.get(v, -1) for v in i.tolist()), dtype=np.int64, count=len(i))
        g, at = runs_of([g])[1][at >= 0], at[at >= 0]
        for step in range(1, len(g)):  # each item with the one `step` places further in the same basket
            same = g[step:] == g[:-step]
            if not same.any():
                break
            a, b = at[:-step][same], at[step:][same]
            pairs.add([np.minimum(a, b) * m + np.maximum(a, b)], [np.ones(len(a))])
    best = [("order", {"descending": True}), ("baskets", {"descending": True}), "a", "b"]
    kinds = [("a", STRING), ("b", STRING), ("order", NUMBER), ("baskets", NUMBER), ("support", NUMBER), ("confidence", NUMBER), ("lift", NUMBER)]
    rules, once = store.sorter(fields(*kinds), best), store.sorter(fields(*kinds), best)
    for (code,), (k,) in pairs.blocks():
        code, k = code[k >= least].astype(np.int64), k[k >= least]
        a, b = code // max(m, 1), code % max(m, 1)
        there = None
        for a, b in ((a, b), (b, a)):  # the more common item first
            conf = k / C[a]
            lift = conf / (C[b] / n)
            ok = conf >= conf_min
            rows = Batch(rules.schema, {"a": names[a], "b": names[b], "order": np.round(lift, 9), "baskets": k, "support": k / n, "confidence": conf, "lift": lift})
            rules.add(rows.filter(ok))
            # Every pair once; with min_confidence a pair stays when one of its two directions reaches it.
            once.add(rows.filter(ok if there is None else ok & ~there))
            there = ok
    paired = store.keep(fields(("pair", STRING), ("item_a", STRING), ("item_b", STRING), ("baskets", NUMBER), ("support", NUMBER), ("expected", NUMBER), ("lift", NUMBER)))
    for b in once.blocks():
        paired.add(Batch(paired.schema, {"pair": b["a"] + " + " + b["b"], "item_a": b["a"], "item_b": b["b"], "expected": b["baskets"] / b["lift"], **{c: b[c] for c in ("baskets", "support", "lift")}}))
    if ctx is not None:
        ctx.note(baskets=n, items=listed.num_rows, items_paired=m if top is None else min(int(top), listed.num_rows), rules=rules.num_rows)
    return {"rules": in_order(store, rules, fields(("if_item", STRING), ("then_item", STRING), ("baskets", NUMBER), ("support", NUMBER), ("confidence", NUMBER), ("lift", NUMBER)), {"if_item": "a", "then_item": "b"}),
            "pairs": paired, "items": listed}
