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
"""out.xmile — write a system dynamics model as XMILE, the OASIS standard that
Stella, iThink, Vensim and others read (kind `combine`; the reverse of
io.xmile_source).

Inputs are the tables of the System dynamics step: equations (name, kind,
equation, inflows, outflows, table, units, doc), constants (name, value) and
tables (table, x, y); start, stop and dt are parameters, as on that step.
The step passes on one row with the file (name, type, size and the bytes in
base64), as Export does, and a report of what XMILE cannot hold.

Translation:
  - a stock becomes <stock> with its initial value, inflows and outflows;
    a flow <flow>; aux, delay and smooth rows <aux>;
  - constants (the constants table wins over constant rows) become <aux>
    with a number, which io.xmile_source reads back as constants;
  - a table row becomes an <aux> with its input and a <gf> with x and y
    points; a graphical function no variable uses becomes a <gf> of its own;
  - built-ins: SMOOTH becomes SMTH1, SMOOTH3 and DLINF3 (both third-order
    information delays) SMTH3; DELAY1, DELAY3, LOOKUP, IF THEN ELSE, MIN,
    MAX, ABS, EXP, LN, SQRT, TIME and DT are written as they are;
  - a minus before a power gets brackets: the step reads -z ^ 2 as (-z) ^ 2 and
    XMILE as -(z ^ 2), so it is written (-z) ^ 2 and listed in the report;
  - the integration method is Euler, as the step runs it;
  - not in the file, and listed in the report: groups, checkpoints and
    variants (write a variant by exporting its constants), and the diagram
    (the file has no <views>: Stella lays the variables out itself).
The same tables always give the same bytes.
"""
import base64
import math
import re
from xml.sax.saxutils import escape, quoteattr

import numpy as np

from power_sign import with_brackets
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import result

NS = "http://docs.oasis-open.org/xmile/ns/XMILE/v1.0"
RENAME = (("SMOOTH3", "SMTH3"), ("DLINF3", "SMTH3"), ("SMOOTH", "SMTH1"))


def _rows(T):
    if T is None:
        return []
    names = list(T.schema.names)
    cols = [list(T[n]) if T.schema[n].type == STRING else np.asarray(T[n], dtype=float).tolist() for n in names]
    return [dict(zip(names, r)) for r in zip(*cols)]


def _s(v):
    return "" if v is None or (isinstance(v, float) and math.isnan(v)) else str(v).strip()


def _num(v):
    v = float(v)
    return str(int(v)) if v.is_integer() and abs(v) < 1e15 else repr(v)


def equation(s):
    s = _s(s)
    for a, b in RENAME:
        s = re.sub(rf"\b{a}\s*\(", f"{b}(", s, flags=re.I)
    return s


def _el(tag, name, body, indent="\t\t\t"):
    inner = "".join(f"{indent}\t{line}\n" for line in body)
    return f"{indent}<{tag} name={quoteattr(name)}>\n{inner}{indent}</{tag}>\n"


def _gf(points):
    xs = ",".join(_num(x) for x, _ in points)
    ys = ",".join(_num(y) for _, y in points)
    return [f"<gf>", f"\t<xpts>{xs}</xpts>", f"\t<ypts>{ys}</ypts>", "</gf>"]


def convert(eq_rows, const_rows, table_rows, start, stop, dt, title="", time_units=""):
    notes = []
    tables = {}
    for r in table_rows:
        tables.setdefault(_s(r.get("table")), []).append((float(r["x"]), float(r["y"])))
    for k in tables:
        tables[k].sort()
    consts = {_s(r["name"]).lower(): (_s(r["name"]), float(r["value"]), _s(r.get("doc"))) for r in const_rows}
    eq_rows = [dict(r) for r in eq_rows]
    tlow = {k.lower(): k for k in tables}
    for r in eq_rows:  # an aux LOOKUP(own name, x) is XMILE's aux with a graphical function: input x
        m = re.match(r"^\s*LOOKUP\s*\(\s*([A-Za-z_][A-Za-z0-9_.]*)\s*,(.*)\)\s*$", _s(r.get("equation")), flags=re.I | re.S)
        if m and _s(r.get("kind")).lower() in ("aux", "") and m.group(1).lower() == _s(r.get("name")).lower() and m.group(1).lower() in tlow and "LOOKUP" not in m.group(2).upper():
            r.update(kind="table", table=tlow[m.group(1).lower()], equation=m.group(2).strip())
    names = {_s(r.get("name")).lower() for r in eq_rows} | set(consts)
    embedded = {_s(r.get("table")).lower() or _s(r.get("name")).lower() for r in eq_rows if _s(r.get("kind")).lower() == "table"}
    for low, t in list(tlow.items()):  # a table that shares its name with a variable but is not inside it gets a name of its own
        if low in names and low not in embedded:
            new = f"{t}_gf"
            tables[new] = tables.pop(t)
            for r in eq_rows:
                r["equation"] = re.sub(rf"\bLOOKUP\s*\(\s*{re.escape(t)}\s*,", f"LOOKUP({new},", _s(r.get("equation")), flags=re.I)
            notes.append((t, "renamed", f"the graphical function {t} shares its name with a variable and is written as {new}"))
    used_tables, out, seen = set(), [], set()
    for r in eq_rows:
        name, kind = _s(r.get("name")), _s(r.get("kind")).lower() or "aux"
        if not name:
            continue
        seen.add(name.lower())
        body = []
        units, doc = _s(r.get("units")), _s(r.get("doc"))
        tail = ([f"<units>{escape(units)}</units>"] if units else []) + ([f"<doc>{escape(doc)}</doc>"] if doc else [])
        if _s(r.get("group")):
            notes.append((name, "not exported", f"the group {_s(r.get('group'))}: XMILE has no groups"))
        if kind == "constant" or name.lower() in consts:
            c = consts.get(name.lower())
            value = _num(c[1]) if c else with_brackets(equation(r.get("equation")), power_first=False)[0]
            out.append(_el("aux", name, [f"<eqn>{escape(value)}</eqn>"] + tail))
            continue
        eqn, bracketed = with_brackets(equation(r.get("equation")), power_first=False)
        notes += [(name, "brackets added", f"{a} is written {b}, as the System dynamics step reads it: XMILE takes the power first") for a, b in bracketed]
        if kind == "stock":
            body = [f"<eqn>{escape(eqn or '0')}</eqn>"]
            body += [f"<inflow>{escape(x.strip())}</inflow>" for x in _s(r.get("inflows")).split(",") if x.strip()]
            body += [f"<outflow>{escape(x.strip())}</outflow>" for x in _s(r.get("outflows")).split(",") if x.strip()]
            out.append(_el("stock", name, body + tail))
        elif kind == "flow":
            out.append(_el("flow", name, [f"<eqn>{escape(eqn)}</eqn>"] + tail))
        elif kind == "table":
            t = _s(r.get("table")) or name
            if t not in tables:
                raise ValueError(f"{name} reads the graphical function {t}, which the tables do not have")
            used_tables.add(t)
            out.append(_el("aux", name, [f"<eqn>{escape(eqn or 'TIME')}</eqn>"] + _gf(tables[t]) + tail))
            if t.lower() != name.lower():
                notes.append((name, "renamed", f"its graphical function {t} is written inside {name}; a call {t}(x) elsewhere still needs {t}"))
        else:
            out.append(_el("aux", name, [f"<eqn>{escape(eqn)}</eqn>"] + tail))
    for k, (name, value, doc) in consts.items():
        if k not in seen:
            out.append(_el("aux", name, [f"<eqn>{_num(value)}</eqn>"] + ([f"<doc>{escape(doc)}</doc>"] if doc else [])))
    for t, pts in tables.items():
        if t not in used_tables and t.lower() not in seen:
            out.append(f"\t\t\t<gf name={quoteattr(t)}>\n" + "".join(f"\t\t\t\t{line}\n" for line in _gf(pts)[1:-1]) + "\t\t\t</gf>\n")
    if not out:
        raise ValueError("the model has no variables to write")
    tu = f" time_units={quoteattr(time_units)}" if time_units else ""
    xml = (f'<?xml version="1.0" encoding="utf-8"?>\n<xmile version="1.0" xmlns="{NS}">\n'
           f"\t<header>\n\t\t<name>{escape(title or 'Model')}</name>\n\t\t<vendor>Quopt IT Services B.V.</vendor>\n\t\t<product version=\"1.0\">Quopt Studio</product>\n\t</header>\n"
           f'\t<sim_specs method="Euler"{tu}>\n\t\t<start>{_num(start)}</start>\n\t\t<stop>{_num(stop)}</stop>\n\t\t<dt>{_num(dt)}</dt>\n\t</sim_specs>\n'
           f"\t<model>\n\t\t<variables>\n{''.join(out)}\t\t</variables>\n\t</model>\n</xmile>\n")
    notes.append(("model", "not exported", "the diagram: the file has no <views>, so Stella or Vensim lays the variables out"))
    return xml, notes


def _filename(name):
    n = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', "_", str(name or "model")).strip(" .") or "model"
    n = re.sub(r"\.(xmile|stmx|itmx|xml)$", "", n, flags=re.I)
    return f"{n[:100]}.xmile"


def combine(params, ctx, inputs):
    eq = inputs.get("equations")
    if eq is None:
        raise ValueError("Export SD model needs the equations table as input")
    start, stop, dt = (float(params.get(k, d)) for k, d in (("start", 0), ("stop", 100), ("dt", 1)))
    if not dt > 0 or not stop > start:
        raise ValueError("stop must be after start, and dt above 0")
    xml, notes = convert(_rows(eq), _rows(inputs.get("constants")), _rows(inputs.get("tables")), start, stop, dt,
                         params.get("title") or "", params.get("time_units") or "")
    data = xml.encode("utf-8")
    name = _filename(params.get("filename") or params.get("title"))
    n_vars = xml.count("<stock ") + xml.count("<flow ") + xml.count("<aux ")
    if hasattr(ctx, "note"):
        ctx.note(file=name, bytes=len(data), variables=n_vars)
    schema = Schema([Field("name", STRING), Field("mime", STRING), Field("bytes", NUMBER), Field("rows", NUMBER), Field("base64", STRING)])
    return {"file": Batch(schema, {"name": np.array([name], dtype=object), "mime": np.array(["application/xml"], dtype=object),
                                   "bytes": np.array([float(len(data))]), "rows": np.array([float(n_vars)]),
                                   "base64": np.array([base64.b64encode(data).decode("ascii")], dtype=object)}),
            "report": result([("variable", STRING), ("what", STRING), ("detail", STRING)], [list(n) for n in notes])}
