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
"""out.publish — a page that shows the model's results, charts and tour to
others, as one HTML file to put on a website or send round.

Kind combine, no inputs. The page builds the file from the run's results
(app/workspace/notebook-export.js: toPublication); this step checks the
parameters and returns the outline, so the assistant and the notebook can
read what the page will contain. Audience: public (plain words, no step
details), colleagues (with method and sources) or experts (also the steps
and the result fingerprint). With include data, the tables are added in
full as CSV downloads inside the page, each with its source's licence.
"""
from qstudio.table import STRING
from stats_common import result

AUDIENCES = ("public", "colleagues", "experts")


def combine(params, ctx, inputs=None):
    aud = params.get("audience", "public")
    if aud not in AUDIENCES:
        raise ValueError(f"audience must be one of {', '.join(AUDIENCES)}")
    items = list(params.get("items") or [])
    if not items:
        raise ValueError("items: choose the results to publish (a chart or table step each)")
    for k, it in enumerate(items, 1):
        if not str(it.get("step") or "").strip():
            raise ValueError(f"item {k}: name the step whose result goes on the page")
    rows = [["title", "", params.get("title") or "Results"], ["audience", "", aud],
            ["summary", "", (params.get("summary") or "")[:200]]]
    rows += [["item", it["step"], it.get("caption") or it.get("output") or ""] for it in items]
    rows += [["tour", "", "the model's guided tour" if params.get("include_tour", True) else "no tour"],
             ["data", "", "tables in full as CSV inside the page" if params.get("include_data", False) else "no data files"],
             ["uncertainty", "", (params.get("uncertainty") or "")[:200]]]
    return {"outline": result([("part", STRING), ("step", STRING), ("content", STRING)], rows)}
