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
"""sim.system_dynamics: a generic stock-and-flow simulation (ROADMAP 7i, ADR-0024).

The model is data: an `equations` table with one row per variable (name, kind,
equation, inflows, outflows, table, group, units, doc), a `constants` table
(name, value) and an optional `tables` table of graphical functions in long
form (table, x, y). Constants in the constants table win over a constant row
in the equations, so a variant of the constants is a scenario (ADR-0023).

Kinds: stock (equation = initial value; inflows and outflows name flows,
separated by commas), flow, aux, constant, table (equation = the input of the
graphical function named in `table`), delay and smooth (an aux that uses one
of the built-ins below).

The formula language is small and safe (never Python's eval): numbers, names,
+ - * / ^, unary minus, comparisons (< <= > >= = <>), AND, OR, NOT,
IF c THEN a ELSE b, MIN, MAX, ABS, EXP, LN, SQRT, TIME, DT, LOOKUP(table, x)
or table(x), and the built-ins SMOOTH(x, T[, init]), SMOOTH3, DLINF3 (an
information delay of third order), DELAY1(x, T[, init]) and DELAY3 (material
delays). Names are case-insensitive.

Integration is Euler with a fixed dt, as in World3: at every time step all
variables are evaluated (a variable that needs itself without a stock or a
delay in between is an algebraic loop and an error), then stocks and the
internal states of the built-ins move one step.

Outputs: `data` (time plus every variable except constants) and `structure`
(per variable: kind, group, units, what its equation reads, and its equation),
which the page and the assistant use to show and explain the model.

With the parameter `dominance` (ROADMAP 7l) the step also computes which
feedback loops dominate when, with qstudio.dominance (Loops That Matter):
`dominance` per time step and `dominance_periods`. "all" uses every loop
found; a variable name only the loops through it.
"""
import math
import re

import numpy as np

from qstudio.calclog import clean, write_down
from qstudio.table import NUMBER, STRING, Batch, Field, Schema

KINDS = ("stock", "flow", "aux", "constant", "table", "delay", "smooth")
FUNCS = {"MIN": (2, None), "MAX": (2, None), "ABS": (1, 1), "EXP": (1, 1), "LN": (1, 1), "SQRT": (1, 1), "LOOKUP": (2, 2)}
BUILTINS = {"SMOOTH": 1, "SMOOTH3": 3, "DLINF3": 3, "DELAY1": 1, "DELAY3": 3}  # name -> stages
MATERIAL = {"DELAY1", "DELAY3"}
TOKEN = re.compile(r"\s*(?:(\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?)|([A-Za-z_][A-Za-z0-9_.]*)|(<=|>=|<>|[-+*/^(),<>=]))")


# ------------------------------------------------------------------ parser
def tokenize(text):
    text, pos, out = str(text), 0, []
    while pos < len(text):
        if text[pos:].strip() == "":
            break
        m = TOKEN.match(text, pos)
        if not m:
            raise ValueError(f"cannot read {text[pos:pos + 12]!r} in {text!r}")
        num, name, op = m.groups()
        out.append(("num", float(num)) if num else ("name", name.lower()) if name else ("op", op))
        pos = m.end()
    return out


class Parser:
    """Recursive descent: or > and > not > comparison > sum > product > power > unary > atom."""

    def __init__(self, text):
        self.text, self.toks, self.i = text, tokenize(text), 0

    def peek(self, kind=None, value=None):
        if self.i >= len(self.toks):
            return None
        t = self.toks[self.i]
        if (kind and t[0] != kind) or (value is not None and str(t[1]).lower() != value):
            return None
        return t

    def take(self, kind=None, value=None):
        t = self.peek(kind, value)
        if not t:
            got = self.toks[self.i][1] if self.i < len(self.toks) else "the end"
            raise ValueError(f"expected {value or kind} but found {got!r} in {self.text!r}")
        self.i += 1
        return t

    def parse(self):
        if not self.toks:
            raise ValueError("empty equation")
        e = self.expr()
        if self.i != len(self.toks):
            raise ValueError(f"unexpected {self.toks[self.i][1]!r} in {self.text!r}")
        return e

    def expr(self):
        if self.peek("name", "if"):
            self.take()
            c = self.expr()
            self.take("name", "then")
            a = self.expr()
            self.take("name", "else")
            return ("if", c, a, self.expr())
        return self.or_()

    def or_(self):
        e = self.and_()
        while self.peek("name", "or"):
            self.take()
            e = ("or", e, self.and_())
        return e

    def and_(self):
        e = self.not_()
        while self.peek("name", "and"):
            self.take()
            e = ("and", e, self.not_())
        return e

    def not_(self):
        if self.peek("name", "not"):
            self.take()
            return ("not", self.not_())
        return self.cmp()

    def cmp(self):
        e = self.sum()
        t = self.peek("op")
        if t and t[1] in ("<", "<=", ">", ">=", "=", "<>"):
            self.take()
            e = ("cmp", t[1], e, self.sum())
        return e

    def sum(self):
        e = self.prod()
        while (t := self.peek("op")) and t[1] in "+-" and len(t[1]) == 1:
            self.take()
            e = ("bin", t[1], e, self.prod())
        return e

    def prod(self):
        e = self.power()
        while (t := self.peek("op")) and t[1] in ("*", "/"):
            self.take()
            e = ("bin", t[1], e, self.power())
        return e

    def power(self):
        e = self.unary()
        if self.peek("op", "^"):
            self.take()
            return ("bin", "^", e, self.power())  # right-associative
        return e

    def unary(self):
        if self.peek("op", "-"):
            self.take()
            return ("neg", self.unary())
        if self.peek("op", "+"):
            self.take()
            return self.unary()
        return self.atom()

    def atom(self):
        if self.peek("num"):
            return ("num", self.take()[1])
        if self.peek("op", "("):
            self.take()
            e = self.expr()
            self.take("op", ")")
            return e
        name = self.take("name")[1]
        if self.peek("op", "("):
            self.take()
            args = []
            if not self.peek("op", ")"):
                args.append(self.expr())
                while self.peek("op", ","):
                    self.take()
                    args.append(self.expr())
            self.take("op", ")")
            return ("call", name, args)
        return ("var", name)


def parse(text):
    if isinstance(text, (int, float)) and not isinstance(text, bool):
        return ("num", float(text))
    return Parser(text).parse()


def names_in(node, out=None, skip_builtins=False):
    """Variable names an expression reads (with skip_builtins, not those only read by a delay's input)."""
    out = set() if out is None else out
    k = node[0]
    if k == "var":
        out.add(node[1])
    elif k == "call":
        up = node[1].upper()
        if up in BUILTINS and skip_builtins:
            return out
        args = node[2][1:] if up == "LOOKUP" else node[2]
        for a in args:
            names_in(a, out, skip_builtins)
    elif k in ("bin", "cmp"):
        names_in(node[2], out, skip_builtins)
        names_in(node[3], out, skip_builtins)
    elif k in ("neg", "not"):
        names_in(node[1], out, skip_builtins)
    elif k in ("and", "or"):
        names_in(node[1], out, skip_builtins)
        names_in(node[2], out, skip_builtins)
    elif k == "if":
        for a in node[1:]:
            names_in(a, out, skip_builtins)
    return out


# ------------------------------------------------------------------ model
def _col(b, name, default=""):
    if b is None or name not in b.schema.names:
        return [default] * (b.num_rows if b is not None else 0)
    return [default if v is None or (isinstance(v, float) and v != v) else v for v in b[name].tolist()]


def _split(v):
    return [x.strip().lower() for x in str(v or "").replace(";", ",").split(",") if x.strip()]


class Model:
    def __init__(self, equations, constants=None, tables=None):
        if equations is None or "name" not in equations.schema.names or "kind" not in equations.schema.names:
            raise ValueError("the equations table needs at least the columns name, kind and equation")
        self.rows = {}
        for name, kind, eq, inf, outf, tab, grp, units, doc in zip(*[_col(equations, c) for c in ("name", "kind", "equation", "inflows", "outflows", "table", "group", "units", "doc")]):
            n = str(name).strip().lower()
            if not n:
                continue
            kind = str(kind).strip().lower()
            if kind not in KINDS:
                raise ValueError(f"variable {name!r}: kind must be one of {', '.join(KINDS)}")
            if n in self.rows:
                raise ValueError(f"variable {name!r} is defined twice")
            self.rows[n] = {"name": str(name).strip(), "kind": kind, "equation": eq, "inflows": _split(inf), "outflows": _split(outf),
                            "table": str(tab or "").strip().lower(), "group": str(grp or ""), "units": str(units or ""), "doc": str(doc or "")}
        self.consts = {}
        for r in self.rows.values():
            if r["kind"] == "constant":
                self.consts[r["name"].lower()] = None  # evaluated below, may be overridden
        given = {}
        if constants is not None:
            for n, v in zip(_col(constants, "name"), _col(constants, "value", None)):
                if str(n).strip():
                    given[str(n).strip().lower()] = float(v) if v is not None else math.nan
        self.tables = {}
        if tables is not None:
            pts = {}
            for t, x, y in zip(_col(tables, "table"), _col(tables, "x", None), _col(tables, "y", None)):
                pts.setdefault(str(t).strip().lower(), []).append((float(x), float(y)))
            for t, p in pts.items():
                p.sort()
                self.tables[t] = (np.array([a for a, _ in p]), np.array([b for _, b in p]))
        self.ast, self.builtins = {}, []  # builtins: dicts with node, kind, stages, owner
        for n, r in self.rows.items():
            if r["kind"] == "stock":
                for f in r["inflows"] + r["outflows"]:
                    if f not in self.rows or self.rows[f]["kind"] != "flow":
                        raise ValueError(f"stock {r['name']!r}: {f!r} is not a flow")
            if r["kind"] == "table":
                if r["table"] not in self.tables:
                    raise ValueError(f"variable {r['name']!r}: lookup table {r['table']!r} is not in the tables")
            if r["kind"] == "constant" and n in given:
                continue
            try:
                self.ast[n] = self._prepare(parse(r["equation"] if r["equation"] != "" else "0"), n)
            except ValueError as e:
                raise ValueError(f"variable {r['name']!r}: {e}") from None
        for n, v in given.items():
            self.consts[n] = v
        known = set(self.rows) | set(self.consts) | {"time", "dt"}
        for n, a in self.ast.items():
            missing = sorted(x for x in names_in(a) if x not in known and x not in self.tables)
            if missing:
                raise ValueError(f"variable {self.rows[n]['name']!r} reads unknown name(s): {', '.join(missing)}")

    def _prepare(self, node, owner):
        """Give every built-in its own state slot (two SMOOTHs are two states)."""
        k = node[0]
        if k == "call":
            up = node[1].upper()
            args = [self._prepare(a, owner) for a in node[2]]
            if up in BUILTINS:
                if len(args) not in (2, 3):
                    raise ValueError(f"{up} takes (input, delay time[, initial value])")
                slot = len(self.builtins)
                self.builtins.append({"fn": up, "stages": BUILTINS[up], "args": args, "owner": owner})
                return ("builtin", slot)
            if up in FUNCS:
                lo, hi = FUNCS[up]
                if len(args) < lo or (hi and len(args) > hi):
                    raise ValueError(f"{up} takes {lo}{'' if hi == lo else ' or more'} argument(s)")
                if up == "LOOKUP" and (args[0][0] != "var" or args[0][1] not in self.tables):
                    raise ValueError("LOOKUP needs the name of a table first")
                return ("call", up, args)
            if node[1] in self.tables and len(args) == 1:
                return ("call", "LOOKUP", [("var", node[1]), args[0]])
            raise ValueError(f"unknown function {node[1]!r}")
        if k in ("bin", "cmp"):
            return (k, node[1], self._prepare(node[2], owner), self._prepare(node[3], owner))
        if k in ("neg", "not"):
            return (k, self._prepare(node[1], owner))
        if k in ("and", "or"):
            return (k, self._prepare(node[1], owner), self._prepare(node[2], owner))
        if k == "if":
            return ("if", *[self._prepare(a, owner) for a in node[1:]])
        return node

    def lookup(self, t, x):
        xs, ys = self.tables[t]
        return float(np.interp(x, xs, ys))  # clamps at the ends, as graphical functions do


class Run:
    def __init__(self, model, start, stop, dt):
        if not dt > 0 or not stop > start:
            raise ValueError("needs dt > 0 and stop after start")
        self.m, self.dt = model, float(dt)
        self.n = int(round((stop - start) / dt)) + 1
        self.times = start + self.dt * np.arange(self.n)
        self.stock = {}
        self.state = [None] * len(model.builtins)  # list of stage values per built-in

    def value(self, name, t, cache, stack):
        if name in cache:
            return cache[name]
        if name == "time":
            return t
        if name == "dt":
            return self.dt
        m = self.m
        if name in m.consts and m.consts[name] is not None:
            return m.consts[name]
        r = m.rows.get(name)
        if r is None:
            raise ValueError(f"unknown name {name!r}")
        if name in stack:
            loop = stack[stack.index(name):] + [name]
            raise ValueError(f"algebraic loop (no stock or delay in between): {' -> '.join(m.rows[x]['name'] for x in loop)}")
        stack.append(name)
        if r["kind"] == "stock":
            if name not in self.stock:
                self.stock[name] = self.ev(m.ast[name], t, cache, stack)
            v = self.stock[name]
        elif r["kind"] == "table":
            v = m.lookup(r["table"], self.ev(m.ast[name], t, cache, stack))
        else:
            v = self.ev(m.ast[name], t, cache, stack)
            if r["kind"] == "constant":
                m.consts[name] = v
        stack.pop()
        cache[name] = v
        return v

    def builtin_out(self, slot, t, cache, stack):
        b = self.m.builtins[slot]
        if self.state[slot] is None:  # first time step: start in equilibrium with the input
            x = self.ev(b["args"][0], t, cache, stack)
            T = self.ev(b["args"][1], t, cache, stack)
            init = self.ev(b["args"][2], t, cache, stack) if len(b["args"]) > 2 else x
            each = T / b["stages"]
            self.state[slot] = [init * each] * b["stages"] if b["fn"] in MATERIAL else [init] * b["stages"]
        s = self.state[slot]
        if b["fn"] in MATERIAL:
            T = self.ev(b["args"][1], t, cache, stack)
            return s[-1] / (T / b["stages"])
        return s[-1]

    def ev(self, node, t, cache, stack):
        k = node[0]
        if k == "num":
            return node[1]
        if k == "var":
            return self.value(node[1], t, cache, stack)
        if k == "bin":
            a, b = self.ev(node[2], t, cache, stack), self.ev(node[3], t, cache, stack)
            op = node[1]
            if op == "+":
                return a + b
            if op == "-":
                return a - b
            if op == "*":
                return a * b
            if op == "/":
                return a / b if b != 0 else (math.copysign(math.inf, a) if a else math.nan)
            return a ** b
        if k == "neg":
            return -self.ev(node[1], t, cache, stack)
        if k == "cmp":
            a, b = self.ev(node[2], t, cache, stack), self.ev(node[3], t, cache, stack)
            return float({"<": a < b, "<=": a <= b, ">": a > b, ">=": a >= b, "=": a == b, "<>": a != b}[node[1]])
        if k == "not":
            return float(not self.ev(node[1], t, cache, stack))
        if k == "and":
            return float(bool(self.ev(node[1], t, cache, stack)) and bool(self.ev(node[2], t, cache, stack)))
        if k == "or":
            return float(bool(self.ev(node[1], t, cache, stack)) or bool(self.ev(node[2], t, cache, stack)))
        if k == "if":
            return self.ev(node[2], t, cache, stack) if self.ev(node[1], t, cache, stack) else self.ev(node[3], t, cache, stack)
        if k == "builtin":
            return self.builtin_out(node[1], t, cache, stack)
        if k == "call":
            fn, args = node[1], node[2]
            if fn == "LOOKUP":
                return self.m.lookup(args[0][1], self.ev(args[1], t, cache, stack))
            vals = [self.ev(a, t, cache, stack) for a in args]
            if fn == "MIN":
                return min(vals)
            if fn == "MAX":
                return max(vals)
            if fn == "ABS":
                return abs(vals[0])
            if fn == "EXP":
                return math.exp(vals[0])
            if fn == "LN":
                return math.log(vals[0]) if vals[0] > 0 else math.nan
            if fn == "SQRT":
                return math.sqrt(vals[0]) if vals[0] >= 0 else math.nan
        raise ValueError(f"cannot evaluate {node!r}")

    def snapshot(self, i, out):
        """The state at the start of step i: stocks, built-in stages and every row before i."""
        return {"i": i, "stock": dict(self.stock), "state": [None if s is None else list(s) for s in self.state],
                "out": out[:i].copy(), "bhist": self.bhist[:i].copy()}

    def run(self, report=None, snap_at=None, resume=None, on_snapshot=None):
        m = self.m
        out_names = [n for n, r in m.rows.items() if r["kind"] != "constant"]
        out = np.full((self.n, len(out_names)), np.nan)
        self.bhist = np.full((self.n, len(m.builtins)), np.nan)  # built-in outputs per step (7l)
        first = 0
        if resume is not None:  # a checkpoint: everything before step i is the same as in the run that stored it
            first = resume["i"]
            self.stock = dict(resume["stock"])
            self.state = [None if s is None else list(s) for s in resume["state"]]
            out[:first], self.bhist[:first] = resume["out"], resume["bhist"]
        for i, t in enumerate(self.times):
            if i < first:
                continue
            if snap_at is not None and i == snap_at and on_snapshot:
                on_snapshot(self.snapshot(i, out))
            cache = {}
            for j, n in enumerate(out_names):
                out[i, j] = self.value(n, t, cache, [])
            for slot in range(len(m.builtins)):
                self.bhist[i, slot] = self.builtin_out(slot, t, cache, [])
            if i == self.n - 1:
                break
            # Derivatives first (all from this time step), then move every state.
            d_stock = {n: sum(cache[f] for f in r["inflows"]) - sum(cache[f] for f in r["outflows"]) for n, r in m.rows.items() if r["kind"] == "stock"}
            d_state = []
            for slot, b in enumerate(m.builtins):
                if self.state[slot] is None:  # a built-in in a branch not taken yet
                    self.builtin_out(slot, t, cache, [])
                x = self.ev(b["args"][0], t, cache, [])
                T = self.ev(b["args"][1], t, cache, [])
                s, k = self.state[slot], b["stages"]
                each = T / k
                if b["fn"] in MATERIAL:  # stages are amounts in transit; outflow of stage = amount / (T/k)
                    flows = [x] + [q / each for q in s]
                    d_state.append([flows[j] - flows[j + 1] for j in range(k)])
                else:  # information delay: each stage adjusts to the one before
                    prev = [x] + s[:-1]
                    d_state.append([(prev[j] - s[j]) / each for j in range(k)])
            for n, d in d_stock.items():
                self.stock[n] += self.dt * d
            for slot, d in enumerate(d_state):
                self.state[slot] = [a + self.dt * b for a, b in zip(self.state[slot], d)]
            if report and i % 50 == 0:
                report(i, self.n)
        return out_names, out


class Explained:
    """The run as qstudio.explain sees a simulation (7k/7l): kinds, inputs,
    flows, and one equation evaluated again at a step with some inputs set."""

    time_unit = "time unit"

    def __init__(self, m, run, names, out):
        from qstudio.explain import Model  # noqa: F401  (interface documented there)
        self.mm, self.run, self.out = m, run, out
        self.time = run.times
        self.col = {n: j for j, n in enumerate(names)}
        self.key = {m.rows[n]["name"]: n for n in m.rows}
        self.disp = {n: m.rows[n]["name"] for n in m.rows}
        self._reads = {}
        for n, r in m.rows.items():
            try:
                rd = names_in(parse(r["equation"])) if r["equation"] != "" else []
            except ValueError:
                rd = []
            self._reads[n] = sorted(x for x in set(rd) if x in m.rows)  # sorted: the same causes in every run

    def names(self):
        return [self.disp[n] for n in self.col]

    def series(self, name):
        j = self.col.get(self.key[name])
        if j is None:  # a constant among the equations is no column of the run
            return np.full(len(self.time), float(self.run.value(self.key[name], float(self.time[0]), {}, [])))
        return self.out[:, j]

    def kind(self, name):
        k = self.mm.rows[self.key[name]]["kind"]
        return {"stock": "level", "delay": "delay", "smooth": "delay", "constant": "constant"}.get(k, "aux")

    def parents(self, name):
        return [self.disp[x] for x in self._reads[self.key[name]]]

    def flows(self, name):
        r = self.mm.rows[self.key[name]]
        return [(self.disp[f], 1) for f in r["inflows"]] + [(self.disp[f], -1) for f in r["outflows"]]

    def delay_input(self, name):
        a = self.mm.ast.get(self.key[name])
        if a and a[0] == "builtin":
            first = self.mm.builtins[a[1]]["args"][0]
            rd = [x for x in names_in(first) if x in self.mm.rows]
            if rd:
                return self.disp[rd[0]]
        rd = self._reads[self.key[name]]
        return self.disp[rd[0]] if rd else name

    def evaluate(self, name, k, override):
        m, run, n = self.mm, self.run, self.key[name]
        cache = {x: float(self.out[k, j]) for x, j in self.col.items() if x != n}
        for x, v in override.items():
            cache[self.key[x]] = float(v)
        t = float(self.time[k])
        saved = run.builtin_out
        run.builtin_out = lambda slot, *_: float(run.bhist[k, slot])
        try:
            r = m.rows[n]
            v = run.ev(m.ast[n], t, cache, [])
            return m.lookup(r["table"], v) if r["kind"] == "table" else v
        finally:
            run.builtin_out = saved

    def title(self, name):
        r = self.mm.rows[self.key[name]]
        return (r["doc"] or r["name"]) + (f" [{r['units']}]" if r["units"] else "")


def dominance_tables(res):
    """Loop dominance as two small tables: per time step and per period (7l)."""
    st, pe = res.get("steps") or [], res.get("periods") or []
    steps = Batch(Schema([Field("time", NUMBER), Field("loop", STRING), Field("polarity", STRING), Field("share_pct", NUMBER),
                          Field("reinforcing_pct", NUMBER), Field("loop_set", STRING)]),
                  {"time": np.array([s["time"] for s in st], dtype=float), "loop": np.array([s["loop"] for s in st], dtype=object),
                   "polarity": np.array([s["polarity"] for s in st], dtype=object), "share_pct": np.array([s["share_pct"] for s in st], dtype=float),
                   "reinforcing_pct": np.array([s["reinforcing_pct"] for s in st], dtype=float), "loop_set": np.array([s["set"] for s in st], dtype=object)})
    periods = Batch(Schema([Field("from", NUMBER), Field("to", NUMBER), Field("loop", STRING), Field("name", STRING), Field("polarity", STRING), Field("share_pct", NUMBER)]),
                    {"from": np.array([x["from"] for x in pe], dtype=float), "to": np.array([x["to"] for x in pe], dtype=float),
                     "loop": np.array([x["loop"] for x in pe], dtype=object), "name": np.array([x["name"] for x in pe], dtype=object),
                     "polarity": np.array([x["polarity"] for x in pe], dtype=object), "share_pct": np.array([x["share_pct"] for x in pe], dtype=float)})
    return steps, periods


def structure(m):
    rows = []
    for n, r in m.rows.items():
        a = m.ast.get(n)
        try:  # from the equation as written: the prepared tree hides what a built-in reads
            reads = sorted(x for x in names_in(parse(r["equation"])) if x not in m.tables) if a and r["equation"] != "" else []
        except ValueError:
            reads = []
        if r["kind"] == "stock":
            reads = sorted(set(reads) | set(r["inflows"]) | set(r["outflows"]))
        rows.append([r["name"], r["kind"], r["group"], r["units"], ", ".join(m.rows[x]["name"] if x in m.rows else x for x in reads if x not in ("time", "dt")),
                     str(r["equation"]) if r["kind"] != "constant" or m.consts.get(n) is None else str(m.consts[n]), r["doc"],
                     (r['doc'] or r['name']) + (f" [{r['units']}]" if r['units'] else '')])
    return Batch.from_rows(Schema([Field(c, STRING) for c in ("name", "kind", "group", "units", "reads", "equation", "doc", "title")]), rows)


# Checkpoints (ADR-0014, ROADMAP A13): runs that differ only in constants that act
# after the checkpoint time share their past. The state at the start of the last
# step at or before that time is kept in memory; a later run with the same past
# resumes from it. A checkpoint never changes a result, only the time a run takes.
CHECKPOINT_SLOTS = 8
CHECKPOINTS_ENABLED = True
_checkpoints = {}  # key -> snapshot, oldest first


def _checkpoint_key(params, inputs, late):
    import hashlib
    import json

    def rows(b, skip=None):
        if b is None:
            return []
        names = b.schema.names
        cols = [b[n].tolist() for n in names]
        out = [names] + [list(r) for r in zip(*cols)]
        if skip:
            i = names.index("name") if "name" in names else None
            out = [out[0]] + [r for r in out[1:] if i is None or str(r[i]).strip().lower() not in skip]
        return out

    obj = {"run": [float(params["start"]), float(params["dt"]), float(params["checkpoint_time"])],
           "equations": rows(inputs.get("equations")), "tables": rows(inputs.get("tables")), "constants": rows(inputs.get("constants"), late)}
    return hashlib.sha256(json.dumps(obj, sort_keys=True, default=str).encode()).hexdigest()


def _log(m, run, names, out, asked=None):
    """The calculation log: every variable at a few moments, and the stocks one time step later.
    asked: the moment a reader chose; else the first step, one halfway and the last."""
    last = run.n - 2
    if asked is None:
        steps = sorted({0, run.n // 2 if run.n > 2 else 0, last})
    else:
        steps = [min(last, max(0, int(round((float(asked) - run.times[0]) / run.dt))))]
    shown = {n: r["name"] for n, r in m.rows.items()}
    stocks = [n for n, r in m.rows.items() if r["kind"] == "stock"]
    moments = []
    for i in steps:
        now, t = dict(zip(names, out[i].tolist())), float(run.times[i])
        after = dict(zip(names, out[i + 1].tolist()))
        points = {}
        for n, r in m.rows.items():
            if n not in m.ast or _delays(m.ast[n]):
                continue
            read = _lookups(m.ast[n]) + ([(r["table"], m.ast[n])] if r["kind"] == "table" else [])
            if read:
                points[n] = [_between(*m.tables[table], run.ev(node, t, dict(now), [])) for table, node in read]
        moments.append({"time": t, "next_time": float(run.times[i + 1]), "step": i, "now": now, "next": {n: after[n] for n in stocks}, "points": points})
    return clean({"dt": run.dt, "start": float(run.times[0]), "stop": float(run.times[-1]), "steps": run.n - 1, "asked": asked is not None, "moments": moments,
                  "constants": {n: v for n, v in m.consts.items() if v is not None}, "names": shown,
                  "flows": {n: {"in": m.rows[n]["inflows"], "out": m.rows[n]["outflows"]} for n in stocks}})


def _lookups(node):
    """The tables an equation reads, the innermost first: (name of the table, equation of its input)."""
    if not isinstance(node, (tuple, list)):
        return []
    inside = [x for part in node for x in _lookups(part)]
    return inside + ([(node[2][0][1], node[2][1])] if node[:1] == ("call",) and str(node[1]).upper() == "LOOKUP" else [])


def _between(xs, ys, x):
    """The two points of a table that x lies between."""
    j = int(np.clip(np.searchsorted(xs, x), 1, max(1, len(xs) - 1)))
    i = max(0, j - 1)
    j = min(j, len(xs) - 1)
    return {"x": x, "x0": xs[i], "y0": ys[i], "x1": xs[j], "y1": ys[j]}


def _delays(node):
    """Whether an equation holds a delay or an average over time, which one moment cannot show."""
    return isinstance(node, (tuple, list)) and (node[:1] == ("builtin",) or any(_delays(x) for x in node))


def simulate(params, ctx, inputs=None):
    import time as _time

    inputs = inputs or {}
    t0 = _time.perf_counter()
    m = Model(inputs.get("equations"), inputs.get("constants"), inputs.get("tables"))
    run = Run(m, float(params["start"]), float(params["stop"]), float(params["dt"]))
    cpt = params.get("checkpoint_time")
    key = snap_at = resume = None
    info = {}
    if cpt is not None and CHECKPOINTS_ENABLED:
        late = {str(x).strip().lower() for x in (params.get("late_constants") or [])}
        unknown = sorted(x for x in late if x not in m.consts)
        if unknown:
            raise ValueError(f"late_constants: {', '.join(unknown)} are not constants of the model")
        snap_at = int((float(cpt) - run.times[0]) / run.dt + 1e-9)
        if 0 < snap_at < run.n - 1:
            key = _checkpoint_key(params, inputs, late)
            resume = _checkpoints.get(key)
            info["checkpoint"] = "hit" if resume else "stored"
            if resume:
                info["resumed_from"] = float(run.times[snap_at])
        else:
            snap_at = None

    def store(s):
        if key and key not in _checkpoints:
            _checkpoints[key] = s
            while len(_checkpoints) > CHECKPOINT_SLOTS:
                _checkpoints.pop(next(iter(_checkpoints)))

    names, out = run.run(lambda i, n: ctx.report(rows=i, rows_total=n) if hasattr(ctx, "report") else None, snap_at=snap_at if key and not resume else None, resume=resume, on_snapshot=store)
    if key:
        info["steps_computed"] = run.n - (snap_at if resume else 0)
    info["seconds"] = round(_time.perf_counter() - t0, 4)
    every = max(1, int(round(float(params.get("save_every", 1)))))
    idx = list(range(0, run.n, every))
    if idx[-1] != run.n - 1:
        idx.append(run.n - 1)
    cols = {"time": run.times[idx]}
    fields = [Field("time", NUMBER)]
    for j, n in enumerate(names):
        cols[m.rows[n]["name"]] = out[idx, j]
        fields.append(Field(m.rows[n]["name"], NUMBER))
    stocks = sum(1 for r in m.rows.values() if r["kind"] == "stock")
    ctx.note(variables=len(names), stocks=stocks, delays=len(m.builtins), steps=run.n, **info)
    result = {"data": Batch(Schema(fields), cols), "structure": structure(m)}
    at = getattr(ctx, "explain_at", None)
    asked = at["time"] if at and at.get("step") == ctx.step_id else None
    write_down(ctx, lambda: _log(m, run, names, out, asked))
    dom = str(params.get("dominance") or "").strip()
    if dom:
        from qstudio.dominance import Dominance
        ex = Explained(m, run, names, out)
        through = None
        if dom.lower() != "all":
            if dom.lower() not in m.rows:
                raise ValueError(f"dominance: unknown variable {dom!r}; use all or a variable name")
            through = m.rows[dom.lower()]["name"]
        res = Dominance(ex).analyse(names=params.get("loop_names") or {}, through=through)
        result["dominance"], result["dominance_periods"] = dominance_tables(res)
        ctx.note(loops=len(res["loops"]), periods=len(res["periods"]))
    return result
