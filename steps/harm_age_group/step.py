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
"""harm.age_group — a visible age-group correction (ADR-0036), where the source
has the breakdown: combines age classes into the target groups of another
source (15–24 and 25–74 into 15–74, or five-year classes into 15–64).

Counts are added up. A rate cannot be added: it is rebuilt from its
numerator and denominator. Give the count (for example unemployed persons)
and either the denominator (the labour force) or the rate itself, from
which the denominator is derived as count / (rate / 100). The rate of the
target group is then Σ count / Σ denominator × 100. Classes that a target
needs but the data lack are reported, never silently skipped.
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, is_missing, label, numbers, result, table


def combine(params, ctx, inputs=None):
    T = table(inputs, "Combine age groups")
    ac = column(T, params.get("age"), "age")
    cc = column(T, params.get("count"), "count", numeric=True)
    dc, rc = params.get("denominator"), params.get("rate")
    if dc:
        column(T, dc, "denominator", numeric=True)
    if rc:
        column(T, rc, "rate", numeric=True)
    targets = params.get("targets") or {}
    if not isinstance(targets, dict) or not targets:
        raise ValueError("targets: give each target group with its age classes, such as {\"15-74\": [\"15-24\", \"25-74\"]}")
    keys = [k for k in (params.get("keep") or []) if k]
    for k in keys:
        column(T, k, "keep")
    cnt = numbers(T, cc)
    den = numbers(T, dc) if dc else (cnt / (numbers(T, rc) / 100) if rc else None)
    ages = [label(v) for v in T[ac].tolist()]
    kv = [tuple(label(T[k][i]) for k in keys) for i in range(T.num_rows)]
    have = {}
    for i in range(T.num_rows):
        have.setdefault(kv[i], {})[ages[i]] = i
    rows, issues = [], []
    for kk, by_age in have.items():
        for tname, classes in targets.items():
            classes = [str(c) for c in classes]
            miss = [c for c in classes if c not in by_age or np.isnan(cnt[by_age[c]]) or (den is not None and np.isnan(den[by_age[c]]))]
            if miss:
                issues.append([*kk, tname, f"missing class {', '.join(miss)}"])
                continue
            sc = float(sum(cnt[by_age[c]] for c in classes))
            sd = float(sum(den[by_age[c]] for c in classes)) if den is not None else None
            rows.append([*kk, tname, sc, sd, sc / sd * 100 if sd else None, " + ".join(classes)])
    if hasattr(ctx, "note"):
        ctx.note(rows=len(rows), issues=len(issues))
    K = [(k, STRING) for k in keys]
    return {
        "data": result(K + [(ac, STRING), (cc, NUMBER), (dc or "denominator", NUMBER), (rc or "rate", NUMBER), ("from_classes", STRING)], rows),
        "issues": result(K + [("target", STRING), ("issue", STRING)], issues),
    }
