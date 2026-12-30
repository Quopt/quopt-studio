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
"""out.report — the outline of a written-up analysis.

Kind `combine`, no inputs. The page builds the file itself from the run's
results (app/workspace/notebook-export.js: toReport, toReportMarkdown);
this step checks the parameters and returns the outline as a table, so the
assistant and the notebook can read what the report will contain.
"""
from qstudio.table import STRING
from stats_common import result

SECTIONS = {"research": ["Question", "Data", "Method", "Results", "Conclusions", "Caveats", "How to reproduce"],
            "plain": ["Introduction", "Results", "Conclusions"]}


def combine(params, ctx, inputs=None):
    tpl = params.get("template", "research")
    if tpl not in SECTIONS:
        raise ValueError("template must be research or plain")
    if params.get("format", "html") not in ("html", "markdown"):
        raise ValueError("format must be html or markdown")
    items = list(params.get("items") or [])
    for k, it in enumerate(items, 1):
        if not str(it.get("step") or "").strip():
            raise ValueError(f"item {k}: name the step whose result goes into the report")
    text = {"Question": params.get("question"), "Introduction": params.get("question"), "Conclusions": params.get("conclusions"), "Caveats": params.get("caveats")}
    rows = [["Title", "", params.get("title") or "Report"]]
    for s in SECTIONS[tpl]:
        if s == "Results":
            rows += [[s, str(k), f"{it['step']}{'.' + it['output'] if it.get('output') else ''}{': ' + it['caption'] if it.get('caption') else ''}"] for k, it in enumerate(items, 1)] or [[s, "", "(no results chosen)"]]
        elif s in text:
            if text[s]:
                rows.append([s, "", text[s]])
        else:
            rows.append([s, "", {"Data": "the model's data sources, with licence and attribution", "Method": "the steps of the pipeline",
                                 "How to reproduce": "model, version, date and result fingerprint"}[s]])
    return {"outline": result([("section", STRING), ("item", STRING), ("content", STRING)], rows)}
