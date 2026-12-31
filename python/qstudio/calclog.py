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
"""The calculation log: the figures a step works with on its way to its result (ROADMAP A58).

A step hands them over with write_down(ctx, fn), or a streaming step has a function
explain(state). The page puts them in the formulas of steps/<name>/explain.json
(workspace/formulas.js). The log is small, however many rows are read: totals, the
first rows, and how the totals stood after a few blocks. It never changes a result, and
a mistake in it never stops a run.

    {"rows": {"read": 1000, "used": 987},
     "parts": [{"name": "area and gas", "at": {"output": "pairs", "row": 0},
                "values": {"n": 987, "Sxy": 14446845.7},
                "rows": {"columns": ["x", "y"], "rows": [[88, 1566]], "of": 987},
                "blocks": [{"block": 1, "n": 247}]}],
     "more_parts": 3}
"""
import json
import math

import numpy as np

MAX_PARTS = 12  # pairs of columns, groups or terms that are written down
ALL_ROWS = 30  # a table of at most this many rows is written down whole, so a reader can do the sum again
SOME_ROWS = 5  # of a larger one the first rows
MAX_CHARS = 200
MAX_BYTES = 120_000  # a large simulation takes about 60,000


def clean(v):
    """Only what JSON can hold: a number that is not finite becomes None."""
    if isinstance(v, dict):
        return {str(k): clean(x) for k, x in v.items()}
    if isinstance(v, np.ndarray):
        v = v.tolist()
    if isinstance(v, (list, tuple)):
        return [clean(x) for x in v]
    if isinstance(v, (bool, np.bool_)):
        return bool(v)
    if isinstance(v, (int, np.integer)):
        return int(v)
    if isinstance(v, (float, np.floating)):
        return float(v) if math.isfinite(v) else None
    return None if v is None else str(v)[:MAX_CHARS]


def written(fn, *args):
    """The log that fn makes, cleaned and bounded; {"failed": why} when it goes wrong."""
    try:
        with np.errstate(all="ignore"):
            log = clean(fn(*args))
        if not log:
            return None
        parts = log.get("parts")
        if parts and len(parts) > MAX_PARTS:
            log["more_parts"] = log.get("more_parts", 0) + len(parts) - MAX_PARTS
            log["parts"] = parts[:MAX_PARTS]
        if len(json.dumps(log)) > MAX_BYTES:
            return {"failed": "the figures of this step are too many to write down"}
        return log
    except Exception as e:  # noqa: BLE001 - a log never stops a run
        return {"failed": f"{type(e).__name__}: {e}"[:MAX_CHARS]}


def write_down(ctx, fn):
    """What a step calls. A context without a log (a step that is called on its own) writes nothing."""
    if hasattr(ctx, "explain"):
        ctx.explain(fn)


class FirstRows:
    """The first rows a calculation used: all of them when there are few."""

    def __init__(self, columns):
        self.columns, self.rows, self.of = list(columns), [], 0

    def add(self, *arrays, of=None):
        """Rows of a block: one array per column, all of the same length. of: how many rows the block has, when only its first are given."""
        n = len(arrays[0]) if of is None else of
        self.of += n
        want = ALL_ROWS + 1 - len(self.rows)
        if n and want > 0:  # no copy of a block: only what is written down
            self.rows += [list(r) for r in zip(*(np.asarray(a[:want]).tolist() for a in arrays))]

    def merge(self, other):
        out = FirstRows(self.columns)
        out.rows, out.of = (self.rows + other.rows)[:ALL_ROWS + 1], self.of + other.of
        return out

    def log(self):
        return {"columns": self.columns, "rows": self.rows if self.of <= ALL_ROWS else self.rows[:SOME_ROWS], "of": self.of}


def is_mark(block):
    """Whether the totals after this block are written down: after 1, 10, 100, 1000 and so on."""
    while block % 10 == 0:
        block //= 10
    return block == 1
