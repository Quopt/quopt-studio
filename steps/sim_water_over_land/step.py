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
"""sim.water_over_land — the settings of a flood and what they do outside the land, moment by moment.

The page calculates the water itself (app/compute/water.c) and shows it as a film in a water block of the
story (ADR-0047). This step checks the settings and gives, per moment, what drives the water: the level of
the sea or the river, the push of the waves, the width of the gap, the wind or the rain. The formulas are
those of app/compute/water-logic.js; python/tests/test_water_over_land.py compares the two.
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import result, rows_of

# per kind: name, unit, lowest, highest, value when the table does not have it
SETTINGS = {
    "coast": [("sea_level_rise", "m", 0, 5, 0), ("tide", "m", 0, 10, .8), ("surge", "m", 0, 5, .1), ("waves", "m", 0, 15, 3.5), ("sea_wall", "m", 0, 10, 0)],
    "breach": [("tide", "m", 0, 5, .95), ("wind", "m/s", 0, 60, 28), ("sea_level_rise", "m", 0, 5, 0), ("gap_width", "m", 1, 1000, 100), ("closed_after", "h", 0, 1000, 24)],
    "valley": [("rain", "mm", 0, 1000, 128), ("duration", "h", .5, 1000, 48), ("soaking", "mm/h", 0, 200, 3), ("soil_room", "mm", 0, 1000, 105), ("roughness", "", .01, .5, .1)],
}
TIDE, HIGH = 12.42, 6  # hours between high waters, and the hour of high water


def coast(p, h):
    level = p["sea_level_rise"] + p["surge"] + p["tide"] * math.cos(2 * math.pi * (h - HIGH) / TIDE)
    push = min(1, h / 2) * max(0, .33 * p["waves"] - .14)
    return {"water_level": level, "highest_with_waves": level + push}


def breach(p, h):
    x = (h - HIGH) / (18 + p["wind"] * .3)
    surge = .0033 * p["wind"] ** 2 * (math.cos(math.pi * x / 2) ** 2 if abs(x) < 1 else 0)
    level = .35 + p["tide"] * math.cos(2 * math.pi * (h - HIGH) / TIDE) + p["sea_level_rise"] + surge
    after, close = h - HIGH, p["closed_after"]
    grown = 0 if after < 0 else min(1, .15 + .85 * math.log10(1 + .785 * min(after, close)) / math.log10(1 + .785 * 12))
    shut = 1 if after < close else max(0, 1 - (after - close))
    return {"water_level": level, "gap_width": p["gap_width"] * grown if shut > 0 else 0,
            "wind": p["wind"] * max(.25, math.cos(min(1.3, abs(after) / 30)))}


def valley(p, h):
    x = h / p["duration"]
    shape = .95 if x < .45 else .5 if x < .5 else 1.39 if x < .85 else .4
    return {"rain_per_hour": p["rain"] / p["duration"] * shape if x < 1 else 0}


KINDS = {"coast": coast, "breach": breach, "valley": valley}


def simulate(params, ctx, inputs=None):
    kind = params.get("kind", "coast")
    if kind not in KINDS:
        raise ValueError(f"kind is {', '.join(KINDS)}, not {kind}")
    hours, every = float(params.get("hours", 24)), float(params.get("every", .5))
    if not (hours > 0 and every > 0):
        raise ValueError("hours and every must be above 0")
    given = {}
    T = (inputs or {}).get("settings")
    if T is not None:
        for c in ("name", "value"):
            if c not in T.schema.names:
                raise ValueError(f"the settings need a column '{c}'")
        i, j = T.schema.names.index("name"), T.schema.names.index("value")
        given = {str(r[i]): r[j] for r in rows_of(T)}
    known = [s[0] for s in SETTINGS[kind]]
    odd = [n for n in given if n not in known]
    if odd:
        raise ValueError(f"'{odd[0]}' is no setting of the kind {kind}; known are {', '.join(known)}")
    p = {}
    for name, unit, low, high, usual in SETTINGS[kind]:
        v = given.get(name, usual)
        if not isinstance(v, (int, float, np.number)) or not math.isfinite(v) or not low <= v <= high:
            raise ValueError(f"{name} must be a number from {low} to {high}{' ' + unit if unit else ''}, not {v}")
        p[name] = float(v)
    moments = [k * every for k in range(int(hours / every + 1e-9) + 1)]
    rows = [KINDS[kind](p, h) for h in moments]
    return {"drive": result([("hour", NUMBER), *[(n, NUMBER) for n in rows[0]]], [[h, *r.values()] for h, r in zip(moments, rows)]),
            "settings": result([("name", STRING), ("value", NUMBER), ("unit", STRING)], [[n, p[n], u] for n, u, *_ in SETTINGS[kind]])}
