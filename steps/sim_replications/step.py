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
"""sim.replications: run a random model with many seeds; mean, confidence
interval and percentiles of every output, and how many replications a
given precision needs (n* = n (h / h*)^2, Law 2015 §9.4.1)."""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from sim_common import bands, keys_and_values, model_step, pick, run, stack, summary
from stats_common import result


def combine(params, ctx, inputs=None):
    model = model_step(ctx, "Summarise replications", params.get("table"))
    if "seed" not in model["params"]:
        raise ValueError(f"step '{model['step']}' has no random seed: one run of it is the answer, replications add nothing")
    n = int(params.get("replications", 20))
    if not 2 <= n <= 1000:
        raise ValueError("replications must be between 2 and 1,000")
    seed = int(params.get("seed", 1))
    conf = float(params.get("confidence", 0.95))
    if not 0.5 <= conf < 1:
        raise ValueError("confidence must be between 0.5 and 1, such as 0.95")
    tables, tname = [], None
    for r in range(n):
        outs = run(ctx, model, [], seed + r)
        tname, T = pick(outs, model, params.get("table"))
        tables.append(T)
        if hasattr(ctx, "report"):
            ctx.report(runs_done=r + 1, runs_total=n)
    keys, nums = keys_and_values(tables[0], params.get("outputs"))
    kv, arr = stack(tables, keys, nums)
    S = summary(kv, keys, nums, arr, conf, tables[0].schema)
    # Replications needed for a relative half-width `precision` (0 = not asked).
    want = float(params.get("precision") or 0)
    prec = []
    if want > 0:
        for i, k in enumerate(kv):
            for j, v in enumerate(nums):
                x = arr[:, i, j]
                x = x[~np.isnan(x)]
                m = float(x.mean()) if len(x) else math.nan
                if len(x) < 2 or m == 0:
                    continue
                from sim_common import t_quantile

                h = t_quantile(0.5 + conf / 2, len(x) - 1) * float(x.std(ddof=1)) / math.sqrt(len(x))
                rel = abs(h / m)
                prec.append([" ".join(str(c) for c in k if c is not None) or "-", v, len(x), rel, want, max(len(x), math.ceil(len(x) * (rel / want) ** 2))])
    runs = [[r + 1, *k, v, arr[r, i, j]]
            for r in range(n) for i, k in enumerate(kv) for j, v in enumerate(nums)] if len(kv) * len(nums) * n <= 200000 else []
    runs_t = result([("replication", NUMBER)] + [(k, NUMBER if tables[0].schema[k].type == NUMBER else STRING) for k in keys] + [("variable", STRING), ("value", NUMBER)], runs)
    if hasattr(ctx, "note"):
        ctx.note(replications=n, model=model["step"], table=tname, seeds=f"{seed} to {seed + n - 1}")
    return {"summary": S, "bands": bands(kv, keys, nums, arr, tables[0].schema), "runs": runs_t,
            "precision": result([("row", STRING), ("variable", STRING), ("replications", NUMBER), ("relative_half_width", NUMBER), ("wanted", NUMBER), ("replications_needed", NUMBER)], prec)}
