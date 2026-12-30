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
"""io.xmile_source — read a system dynamics model in XMILE (the OASIS standard
that Stella, iThink, Vensim and others write: .xmile, .stmx, .itmx) into the
tables of the System dynamics step: equations, constants and tables (the
graphical functions), with the simulation settings and a report of what was
and was not translated.

Kind combine, no inputs: the file comes from `path` (a file on the server or
in the model's folder) or `content` (the XMILE text itself, which the page
fills in when a file is picked).

Translation:
  - stock, flow and aux become rows of the equations table; an aux or flow
    whose equation is a plain number becomes a constant;
  - names: spaces and other characters become _, quotes are removed, and
    names are matched without case, as XMILE does;
  - graphical functions (gf) become rows of the tables table; an aux with a
    gf becomes a variable of kind table whose equation is its input;
  - built-ins: IF THEN ELSE, MIN, MAX, ABS, EXP, LN, SQRT, TIME, DT, SMTH1
    (SMOOTH), SMTH3, DELAY1, DELAY3, STEP, RAMP and PULSE (one pulse) are
    translated; a non-negative flow becomes MAX(0, ...);
  - a minus before a power gets brackets: XMILE reads -z^2 as -(z^2), the step
    as (-z)^2, so it is written -(z^2) and listed in the report;
  - not translated, and listed in the report: arrays (dimensions), modules,
    conveyors and queues, other built-ins, and an integration method other
    than Euler (the step runs Euler).
"""
import re
import xml.etree.ElementTree as ET

import numpy as np

from json_common import read_text
from power_sign import with_brackets
from qstudio.table import NUMBER, STRING
from stats_common import result

KNOWN = {"IF", "THEN", "ELSE", "AND", "OR", "NOT", "MIN", "MAX", "ABS", "EXP", "LN", "SQRT", "TIME", "DT", "LOOKUP",
         "SMOOTH", "SMOOTH3", "DLINF3", "DELAY1", "DELAY3"}
NUMBER_RE = re.compile(r"^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$")


def local(tag):
    return tag.rsplit("}", 1)[-1].lower()


def child(el, name):
    for c in el:
        if local(c.tag) == name:
            return c
    return None


def children(el, name):
    return [c for c in el if local(c.tag) == name]


def text_of(el, name, default=""):
    c = child(el, name)
    return (c.text or "").strip() if c is not None and c.text else default


def canon(name):
    """XMILE name -> a name the formula language reads."""
    s = str(name).replace("\\n", " ").replace('"', "").strip()
    s = re.sub(r"[^A-Za-z0-9_.]+", "_", s).strip("_")
    if not s:
        return "_"
    return ("_" + s) if s[0].isdigit() else s


def split_args(s):
    out, depth, cur = [], 0, ""
    for ch in s:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            out.append(cur.strip())
            cur = ""
        else:
            cur += ch
    if cur.strip():
        out.append(cur.strip())
    return out


def call_spans(s, fname):
    """Start, end and argument text of each call fname(...) in s (outermost first)."""
    for m in re.finditer(rf"\b{fname}\s*\(", s, flags=re.I):
        depth, i = 1, m.end()
        while i < len(s) and depth:
            depth += {"(": 1, ")": -1}.get(s[i], 0)
            i += 1
        yield m.start(), i, s[m.end():i - 1]


def rewrite_calls(s, fname, fn):
    while True:
        spans = list(call_spans(s, fname))
        if not spans:
            return s
        a, b, inner = spans[-1]  # innermost last: rewrite from the end
        s = s[:a] + fn(split_args(inner)) + s[b:]


def translate(eqn, names, notes, owner):
    s = (eqn or "").strip()
    if not s:
        return s
    s = re.sub(r'"([^"]+)"', lambda m: canon(m.group(1)), s)  # quoted names
    s = re.sub(r"\{[^}]*\}", "", s)  # comments
    s = s.replace("\n", " ").replace("\r", " ")
    s = re.sub(r"\bmod\b", " MOD ", s, flags=re.I)
    if re.search(r"\bMOD\b", s):
        notes.append((owner, "not translated", "the MOD operator"))
    s = rewrite_calls(s, "STEP", lambda a: f"(IF TIME >= ({a[1]}) THEN ({a[0]}) ELSE 0)" if len(a) == 2 else "STEP(" + ",".join(a) + ")")
    s = rewrite_calls(s, "RAMP", lambda a: f"(IF TIME >= ({a[1]}) THEN ({a[0]}) * (TIME - ({a[1]})) ELSE 0)" if len(a) >= 2 else "RAMP(" + ",".join(a) + ")")

    def pulse(a):
        if len(a) >= 3 and a[2].strip() not in ("0", ""):
            notes.append((owner, "approximated", "PULSE with a repeat interval: only the first pulse"))
        if len(a) < 2:
            return "PULSE(" + ",".join(a) + ")"
        return f"(IF TIME >= ({a[1]}) AND TIME < ({a[1]}) + DT THEN ({a[0]}) / DT ELSE 0)"

    s = rewrite_calls(s, "PULSE", pulse)
    s = re.sub(r"\bSMTH1\s*\(", "SMOOTH(", s, flags=re.I)
    s = re.sub(r"\bSMTH3\s*\(", "SMOOTH3(", s, flags=re.I)
    s = re.sub(r"\bSTARTTIME\b", "0", s, flags=re.I)
    s = re.sub(r"\bIF_THEN_ELSE\b", "IF", s, flags=re.I)
    s = s.replace("**", "^").replace("==", "=").replace("!=", "<>")
    s, bracketed = with_brackets(s, power_first=True)
    notes += [(owner, "brackets added", f"{a} is written {b}, as XMILE reads it: this step takes the minus first") for a, b in bracketed]
    for w in sorted(set(re.findall(r"\b([A-Za-z_][A-Za-z0-9_.]*)\s*\(", s)), key=len, reverse=True):
        if w.upper() not in KNOWN and w.lower() not in names:
            notes.append((owner, "not translated", f"the built-in {w.upper()}"))
    return s


def parse_gf(gf, name):
    ys = [float(v) for v in re.split(r"[,\s]+", text_of(gf, "ypts")) if v]
    xp = text_of(gf, "xpts")
    if xp:
        xs = [float(v) for v in re.split(r"[,\s]+", xp) if v]
    else:
        xsc = child(gf, "xscale")
        lo, hi = (float(xsc.get("min", 0)), float(xsc.get("max", len(ys) - 1))) if xsc is not None else (0.0, float(len(ys) - 1))
        xs = list(np.linspace(lo, hi, len(ys))) if len(ys) > 1 else [lo]
    if len(xs) != len(ys):
        raise ValueError(f"graphical function {name}: {len(xs)} x values and {len(ys)} y values")
    return list(zip(xs, ys))


def convert(xml_text):
    try:
        root = ET.fromstring(xml_text.encode("utf-8") if isinstance(xml_text, str) else xml_text)
    except ET.ParseError as e:
        raise ValueError(f"the file is not valid XML: {e}") from None
    if local(root.tag) != "xmile":
        raise ValueError(f"the file is no XMILE model (its root element is <{local(root.tag)}>, not <xmile>)")
    notes = []
    sims = child(root, "sim_specs")
    settings = {"start": 0.0, "stop": 100.0, "dt": 1.0}
    time_units = ""
    if sims is not None:
        for k in ("start", "stop"):
            v = text_of(sims, k)
            if v:
                settings[k] = float(v)
        dt = child(sims, "dt")
        if dt is not None and dt.text:
            settings["dt"] = 1 / float(dt.text) if str(dt.get("reciprocal", "")).lower() == "true" else float(dt.text)
        method = (sims.get("method") or "euler").lower()
        if method != "euler":
            notes.append(("sim_specs", "approximated", f"integration method {method}: the step uses Euler, so results can differ slightly; a smaller dt brings them closer"))
        time_units = sims.get("time_units") or ""
    models = children(root, "model")
    if not models:
        raise ValueError("the XMILE file has no <model>")
    if len(models) > 1 or any(child(m, "variables") is not None and children(child(m, "variables"), "module") for m in models):
        notes.append(("model", "not translated", "modules: only the main model is read"))
    main = next((m for m in models if not m.get("name")), models[0])
    vs = child(main, "variables")
    if vs is None:
        raise ValueError("the model has no <variables>")
    if child(root, "dimensions") is not None:
        notes.append(("model", "not translated", "arrays (dimensions): array variables are read as one element"))
    elems = [e for e in vs if local(e.tag) in ("stock", "flow", "aux", "gf")]
    names = {canon(e.get("name", "")).lower() for e in elems}
    eq_rows, const_rows, table_rows = [], [], []
    for e in elems:
        kind, raw = local(e.tag), e.get("name", "")
        name = canon(raw)
        if name != raw:
            notes.append((name, "renamed", f"'{raw}' is written {name}"))
        units, doc = text_of(e, "units"), text_of(e, "doc")
        if child(e, "dimensions") is not None:
            notes.append((name, "not translated", "an array variable"))
        gf = child(e, "gf") if kind != "gf" else e
        if kind == "gf":
            table_rows += [[name, x, y] for x, y in parse_gf(e, name)]
            continue
        eqn = text_of(e, "eqn")
        if kind == "stock":
            if child(e, "conveyor") is not None or child(e, "queue") is not None:
                notes.append((name, "not translated", "a conveyor or queue: read as an ordinary stock"))
            if child(e, "non_negative") is not None:
                notes.append((name, "not translated", "a non-negative stock: the stock may go below zero"))
            ins = ", ".join(canon(x.text or "") for x in children(e, "inflow"))
            outs = ", ".join(canon(x.text or "") for x in children(e, "outflow"))
            eq_rows.append([name, "stock", translate(eqn, names, notes, name) or "0", ins, outs, "", units, doc])
            continue
        if gf is not None:
            table_rows += [[name, x, y] for x, y in parse_gf(gf, name)]
            eq_rows.append([name, "table", translate(eqn, names, notes, name) or "TIME", "", "", name, units, doc])
            continue
        if NUMBER_RE.match(eqn or "") and kind == "aux":
            const_rows.append([name, float(eqn), doc])
            continue
        t = translate(eqn, names, notes, name)
        if kind == "flow" and child(e, "non_negative") is not None:
            t = f"MAX(0, {t})"
        eq_rows.append([name, kind, t, "", "", "", units, doc])
    if not eq_rows:
        raise ValueError("the model has no stocks, flows or auxiliaries")
    header = child(root, "header")
    title = text_of(header, "name") if header is not None else ""
    vendor = ""
    if header is not None and child(header, "product") is not None:
        p = child(header, "product")
        vendor = f"{(p.text or '').strip()} {p.get('version', '')}".strip()
    return {"equations": eq_rows, "constants": const_rows, "tables": table_rows, "settings": settings, "time_units": time_units, "notes": notes, "title": title, "vendor": vendor}


def combine(params, ctx, inputs=None):
    content = params.get("content") or ""
    path = (params.get("path") or "").strip()
    if not content.strip():
        if not path:
            raise ValueError("give the XMILE file: path (a file next to the model) or content (the XMILE text)")
        content = read_text(ctx, path)
        if isinstance(content, bytes):
            content = content.decode("utf-8-sig", errors="replace")
    m = convert(content)
    st = m["settings"]
    if hasattr(ctx, "note"):
        ctx.note(stocks=sum(1 for r in m["equations"] if r[1] == "stock"), variables=len(m["equations"]), constants=len(m["constants"]), not_translated=sum(1 for n in m["notes"] if n[1] == "not translated"))
    rep = [[o, w, d] for o, w, d in m["notes"]]
    if not any(n[1] == "not translated" for n in m["notes"]):
        rep.insert(0, ["model", "translated", "everything in the model was translated"])
    return {
        "equations": result([("name", STRING), ("kind", STRING), ("equation", STRING), ("inflows", STRING), ("outflows", STRING), ("table", STRING), ("units", STRING), ("doc", STRING)], m["equations"]),
        "constants": result([("name", STRING), ("value", NUMBER), ("doc", STRING)], m["constants"]),
        "tables": result([("table", STRING), ("x", NUMBER), ("y", NUMBER)], m["tables"]),
        "settings": result([("setting", STRING), ("value", NUMBER), ("text", STRING)],
                           [["start", st["start"], m["time_units"]], ["stop", st["stop"], m["time_units"]], ["dt", st["dt"], m["time_units"]],
                            ["title", None, m["title"]], ["made_with", None, m["vendor"]]]),
        "report": result([("variable", STRING), ("what", STRING), ("detail", STRING)], rep),
    }
