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
"""data.compute — add or replace a column from an expression.

Kind `transform`: batch in, batch out, no state between batches.

The expression is parsed with Python's `ast` module and then evaluated by a
small interpreter in this file that knows only the operators and functions
listed below: there is no `eval`, no attribute access, no imports, so an
expression can read columns and nothing else.

Syntax
- Columns by name: `income`, or in backticks when the name has spaces or
  other characters: `` `Mean income` ``. Also `col("Mean income")`.
- Numbers `3`, `0.5`, `1e6`; text in quotes `"north"`.
- Arithmetic `+ - * / // % **` with the usual precedence (** first, then
  * / // %, then + -). `/` always gives a decimal (7 / 2 = 3.5), `//` rounds
  down (7 // 2 = 3). Division by zero gives a missing value.
- Comparisons `== != < <= > >=`, `x in ("a", "b")`, and `and`, `or`, `not`.
  A condition is 1 (true) or 0 (false) when stored as a number.
- Conditions: `a if condition else b`, or `if_else(condition, a, b)`.
- Functions: abs, sqrt, log, log10, exp, floor, ceil, round(x, digits),
  min(a, b, ...), max(a, b, ...), is_missing(x), coalesce(a, b, ...),
  upper, lower, trim, len, concat(a, b, ...), substr(text, start, length),
  contains(text, part), text(x), number(text).

Missing values: any calculation with a missing value gives a missing value
(as in SQL), except is_missing, coalesce and `or`/`and` when the other side
already decides (true or missing = true, false and missing = false).
`round` rounds half to even (banker's rounding): round(2.5) = 2, round(3.5) = 4.
"""
import ast
import re

import numpy as np

from qstudio.table import NUMBER, STRING, Field, Schema

MAX_LEN = 2000
_BACKTICK = re.compile(r"`([^`]+)`")


class _V:
    """A column-shaped value: kind 'num' (float, NaN = missing), 'bool' (float 1/0/NaN) or 'text' (object, None = missing)."""
    __slots__ = ("kind", "a")

    def __init__(self, kind, a):
        self.kind, self.a = kind, a


def _err(node, msg):
    col = getattr(node, "col_offset", None)
    raise ValueError(f"{msg}" + (f" (at character {col + 1})" if col is not None else ""))


def _num(v, node, what="this"):
    if v.kind == "text":
        _err(node, f"{what} needs a number, but got text; use number(...) to convert text")
    return v.a


def _text(v, node, what="this"):
    if v.kind != "text":
        _err(node, f"{what} needs text, but got a number; use text(...) to convert a number")
    return v.a


def _tmap(f, a):
    return np.array([None if x is None else f(x) for x in a], dtype=object)


def _present(v):
    if v.kind == "text":
        return np.array([x is not None for x in v.a], dtype=bool)
    return ~np.isnan(v.a)


def _fmt(x):
    if np.isnan(x):
        return None
    return str(int(x)) if float(x).is_integer() and abs(x) < 1e15 else repr(float(x))


def _bool_and(a, b):
    out = np.where((a == 0) | (b == 0), 0.0, np.where(np.isnan(a) | np.isnan(b), np.nan, 1.0))
    return out


def _bool_or(a, b):
    return np.where((a == 1) | (b == 1), 1.0, np.where(np.isnan(a) | np.isnan(b), np.nan, 0.0))


def _cmp(op, x, y, node):
    if (x.kind == "text") != (y.kind == "text"):
        _err(node, "cannot compare text with a number")
    if x.kind == "text":
        if not isinstance(op, (ast.Eq, ast.NotEq)):
            _err(node, "text can only be compared with == or !=")
        xa, ya = x.a, y.a
        res = np.array([np.nan if (p is None or q is None) else float((p == q) == isinstance(op, ast.Eq)) for p, q in zip(xa, ya)], dtype=float)
        return res
    f = {ast.Eq: np.equal, ast.NotEq: np.not_equal, ast.Lt: np.less, ast.LtE: np.less_equal,
         ast.Gt: np.greater, ast.GtE: np.greater_equal}.get(type(op))
    if f is None:
        _err(node, "unsupported comparison")
    with np.errstate(invalid="ignore"):
        r = f(x.a, y.a).astype(float)
    r[np.isnan(x.a) | np.isnan(y.a)] = np.nan
    return r


class _Eval:
    def __init__(self, batch_cols, types, n, names):
        self.cols, self.types, self.n, self.names = batch_cols, types, n, names

    def const(self, value):
        if isinstance(value, bool):
            return _V("bool", np.full(self.n, float(value)))
        if isinstance(value, (int, float)):
            return _V("num", np.full(self.n, float(value)))
        if isinstance(value, str):
            return _V("text", np.full(self.n, value, dtype=object))
        raise ValueError(f"unsupported constant {value!r}")

    def column(self, name, node):
        if name not in self.types:
            _err(node, f"column '{name}' does not exist. Columns: {self.names}")
        a = self.cols[name]
        return _V("num", a.astype(float, copy=False)) if self.types[name] == NUMBER else _V("text", a)

    def ev(self, node):
        m = getattr(self, "_" + type(node).__name__, None)
        if m is None:
            _err(node, f"'{type(node).__name__}' is not allowed in an expression")
        return m(node)

    def _Expression(self, node):
        return self.ev(node.body)

    def _Constant(self, node):
        if node.value is None:
            _err(node, "None is not a value; use is_missing(x) to test for a missing value")
        return self.const(node.value)

    def _Name(self, node):
        if node.id in ("true", "True"):
            return self.const(True)
        if node.id in ("false", "False"):
            return self.const(False)
        name = self.names_map.get(node.id, node.id)
        return self.column(name, node)

    def _UnaryOp(self, node):
        v = self.ev(node.operand)
        if isinstance(node.op, ast.Not):
            a = v.a if v.kind == "bool" else _num(v, node, "not")
            return _V("bool", np.where(np.isnan(a), np.nan, (a == 0).astype(float)))
        a = _num(v, node, "a sign")
        return _V("num", -a if isinstance(node.op, ast.USub) else +a)

    def _BinOp(self, node):
        x, y = self.ev(node.left), self.ev(node.right)
        if isinstance(node.op, ast.Add) and x.kind == "text" and y.kind == "text":
            return _V("text", np.array([None if (p is None or q is None) else p + q for p, q in zip(x.a, y.a)], dtype=object))
        if isinstance(node.op, ast.Add) and (x.kind == "text") != (y.kind == "text"):
            _err(node, "cannot add text and a number; use concat(a, text(b)) to join them as text")
        a, b = _num(x, node), _num(y, node)
        with np.errstate(divide="ignore", invalid="ignore", over="ignore"):
            if isinstance(node.op, ast.Add):
                r = a + b
            elif isinstance(node.op, ast.Sub):
                r = a - b
            elif isinstance(node.op, ast.Mult):
                r = a * b
            elif isinstance(node.op, ast.Div):
                r = np.where(b == 0, np.nan, a / np.where(b == 0, 1, b))
            elif isinstance(node.op, ast.FloorDiv):
                r = np.where(b == 0, np.nan, np.floor_divide(a, np.where(b == 0, 1, b)))
            elif isinstance(node.op, ast.Mod):
                r = np.where(b == 0, np.nan, np.mod(a, np.where(b == 0, 1, b)))
            elif isinstance(node.op, ast.Pow):
                r = np.power(a, b)
            else:
                _err(node, "unsupported operator")
        r = np.asarray(r, dtype=float)
        r[~np.isfinite(r)] = np.nan
        return _V("num", r)

    def _BoolOp(self, node):
        vals = [self.ev(v) for v in node.values]
        arrs = [v.a if v.kind == "bool" else _num(v, node, "and/or") for v in vals]
        arrs = [np.where(np.isnan(a), np.nan, (a != 0).astype(float)) for a in arrs]
        f = _bool_and if isinstance(node.op, ast.And) else _bool_or
        out = arrs[0]
        for a in arrs[1:]:
            out = f(out, a)
        return _V("bool", out)

    def _Compare(self, node):
        left = self.ev(node.left)
        out = None
        for op, comp in zip(node.ops, node.comparators):
            if isinstance(op, (ast.In, ast.NotIn)):
                if not isinstance(comp, (ast.Tuple, ast.List)):
                    _err(node, "after 'in' give a list of values in brackets, like x in (\"a\", \"b\")")
                items = [self.ev(e) for e in comp.elts]
                r = np.zeros(self.n)
                for it in items:
                    r = _bool_or(r, _cmp(ast.Eq(), left, it, node))
                r[~_present(left)] = np.nan
                if isinstance(op, ast.NotIn):
                    r = np.where(np.isnan(r), np.nan, 1 - r)
                right = left
            else:
                right = self.ev(comp)
                r = _cmp(op, left, right, node)
            out = r if out is None else _bool_and(out, r)
            left = right
        return _V("bool", out)

    def _IfExp(self, node):
        return self._choose(self.ev(node.test), self.ev(node.body), self.ev(node.orelse), node)

    def _choose(self, c, a, b, node):
        cond = c.a if c.kind == "bool" else _num(c, node, "a condition")
        if (a.kind == "text") != (b.kind == "text"):
            _err(node, "both outcomes of a condition must be numbers, or both text")
        if a.kind == "text":
            out = np.array([None if np.isnan(k) else (p if k != 0 else q) for k, p, q in zip(cond, a.a, b.a)], dtype=object)
            return _V("text", out)
        out = np.where(np.isnan(cond), np.nan, np.where(cond != 0, a.a, b.a))
        return _V("bool" if a.kind == b.kind == "bool" else "num", out)

    def _Call(self, node):
        if not isinstance(node.func, ast.Name):
            _err(node, "only the listed functions can be called")
        fn = node.func.id
        if node.keywords:
            _err(node, f"{fn}(...) takes its arguments by position")
        if fn == "col":
            if len(node.args) != 1 or not (isinstance(node.args[0], ast.Constant) and isinstance(node.args[0].value, str)):
                _err(node, 'col needs one column name in quotes, like col("Mean income")')
            return self.column(node.args[0].value, node)
        args = [self.ev(a) for a in node.args]
        spec = FUNCTIONS.get(fn)
        if spec is None:
            _err(node, f"unknown function '{fn}'. Functions: {', '.join(sorted(FUNCTIONS))}")
        lo, hi, f = spec
        if not (lo <= len(args) <= hi):
            want = f"{lo}" if lo == hi else f"{lo} to {hi}" if hi < 99 else f"at least {lo}"
            _err(node, f"{fn} takes {want} argument(s), got {len(args)}")
        return f(self, node, *args)


def _f_math(np_f):
    def f(ev, node, x):
        a = _num(x, node)
        with np.errstate(divide="ignore", invalid="ignore"):
            r = np_f(a).astype(float)
        r[~np.isfinite(r)] = np.nan
        return _V("num", r)
    return f


def _f_round(ev, node, x, d=None):
    a = _num(x, node, "round")
    if d is None:
        return _V("num", np.round(a))
    dd = _num(d, node, "round's digits")
    if ev.n and not np.all(dd == dd[0]):
        _err(node, "round's number of digits must be a fixed number")
    return _V("num", np.round(a, int(dd[0]) if ev.n else 0))


def _f_minmax(np_f):
    def f(ev, node, *xs):
        arrs = [_num(x, node) for x in xs]
        out = arrs[0]
        for a in arrs[1:]:
            out = np_f(out, a)  # np.minimum/maximum propagate NaN: missing in, missing out
        return _V("num", out)
    return f


def _f_if_else(ev, node, c, a, b):
    return ev._choose(c, a, b, node)


def _f_is_missing(ev, node, x):
    return _V("bool", (~_present(x)).astype(float))


def _f_coalesce(ev, node, *xs):
    kinds = {"text" if x.kind == "text" else "num" for x in xs}
    if len(kinds) > 1:
        _err(node, "coalesce needs all numbers or all text")
    if "text" in kinds:
        out = np.array([next((v for v in vals if v is not None), None) for vals in zip(*[x.a for x in xs])], dtype=object)
        return _V("text", out)
    out = xs[0].a.copy()
    for x in xs[1:]:
        out = np.where(np.isnan(out), x.a, out)
    return _V("num", out)


def _f_text1(py_f):
    def f(ev, node, x):
        return _V("text", _tmap(py_f, _text(x, node)))
    return f


def _f_len(ev, node, x):
    return _V("num", np.array([np.nan if s is None else float(len(s)) for s in _text(x, node, "len")], dtype=float))


def _f_concat(ev, node, *xs):
    parts = [x.a if x.kind == "text" else np.array([_fmt(v) for v in x.a], dtype=object) for x in xs]
    return _V("text", np.array([None if any(p is None for p in row) else "".join(row) for row in zip(*parts)], dtype=object))


def _f_substr(ev, node, s, start, length=None):
    t = _text(s, node, "substr")
    st = _num(start, node, "substr's start")
    ln = _num(length, node, "substr's length") if length is not None else np.full(ev.n, np.inf)
    out = []
    for x, a, b in zip(t, st, ln):
        if x is None or np.isnan(a) or np.isnan(b):
            out.append(None)
        else:
            i = max(int(a) - 1, 0)
            out.append(x[i:] if np.isinf(b) else x[i:i + max(int(b), 0)])
    return _V("text", np.array(out, dtype=object))


def _f_contains(ev, node, s, part):
    t, p = _text(s, node, "contains"), _text(part, node, "contains")
    return _V("bool", np.array([np.nan if (x is None or y is None) else float(y in x) for x, y in zip(t, p)], dtype=float))


def _f_text(ev, node, x):
    if x.kind == "text":
        return x
    return _V("text", np.array([_fmt(v) for v in x.a], dtype=object))


def _f_number(ev, node, x):
    if x.kind != "text":
        return _V("num", x.a.astype(float))
    def p(s):
        try:
            return float(str(s).strip().replace(",", "."))
        except ValueError:
            return np.nan
    return _V("num", np.array([np.nan if s is None else p(s) for s in x.a], dtype=float))


FUNCTIONS = {
    "abs": (1, 1, _f_math(np.abs)), "sqrt": (1, 1, _f_math(np.sqrt)), "log": (1, 1, _f_math(np.log)),
    "log10": (1, 1, _f_math(np.log10)), "exp": (1, 1, _f_math(np.exp)), "floor": (1, 1, _f_math(np.floor)),
    "ceil": (1, 1, _f_math(np.ceil)), "round": (1, 2, _f_round),
    "min": (2, 99, _f_minmax(np.minimum)), "max": (2, 99, _f_minmax(np.maximum)),
    "if_else": (3, 3, _f_if_else), "is_missing": (1, 1, _f_is_missing), "coalesce": (2, 99, _f_coalesce),
    "upper": (1, 1, _f_text1(str.upper)), "lower": (1, 1, _f_text1(str.lower)), "trim": (1, 1, _f_text1(str.strip)),
    "len": (1, 1, _f_len), "concat": (2, 99, _f_concat), "substr": (2, 3, _f_substr), "contains": (2, 2, _f_contains),
    "text": (1, 1, _f_text), "number": (1, 1, _f_number),
}


def parse(expr):
    """The expression as an ast tree plus a map of backtick placeholders to column names."""
    if not isinstance(expr, str) or not expr.strip():
        raise ValueError("write an expression, for example: income / 1000")
    if len(expr) > MAX_LEN:
        raise ValueError(f"the expression is longer than {MAX_LEN} characters")
    names = {}

    def sub(m):
        key = f"__c{len(names)}__"
        names[key] = m.group(1)
        return key
    src = _BACKTICK.sub(sub, expr.strip())
    if "`" in src:
        raise ValueError("a backtick ` is not closed")
    try:
        tree = ast.parse(src, mode="eval")
    except SyntaxError as e:
        raise ValueError(f"the expression cannot be read: {e.msg} (at character {e.offset or 0})") from None
    return tree, names


def _run(tree, names, batch_cols, types, n, all_names):
    ev = _Eval(batch_cols, types, n, all_names)
    ev.names_map = names
    return ev.ev(tree)


def init(params, schema):
    name = (params.get("name") or "").strip()
    if not name:
        raise ValueError("give the new column a name")
    want = params.get("type", "auto")
    if want not in ("auto", "number", "text"):
        raise ValueError("type must be auto, number or text")
    tree, names = parse(params.get("expr"))
    types = {f.name: f.type for f in schema.fields}
    empty = {f.name: np.array([], dtype=float if f.type == NUMBER else object) for f in schema.fields}
    v = _run(tree, names, empty, types, 0, schema.names)  # type check on zero rows
    kind = "text" if v.kind == "text" else "number"
    if want != "auto" and want != kind:
        raise ValueError(f"the expression gives {kind}, but type is set to {want}; use text(...) or number(...) to convert")
    t = STRING if kind == "text" else NUMBER
    fields = [Field(f.name, t) if f.name == name else f for f in schema.fields]
    if name not in schema:
        fields.append(Field(name, t))
    return {"tree": tree, "names": names, "types": types, "all": schema.names, "name": name, "schema": Schema(fields)}


def output_schema(state):
    return state["schema"]


def apply(state, batch):
    v = _run(state["tree"], state["names"], batch.columns, state["types"], batch.num_rows, state["all"])
    cols = dict(batch.columns)
    cols[state["name"]] = v.a if v.kind == "text" else np.asarray(v.a, dtype=float)
    from qstudio.table import Batch
    return Batch(state["schema"], {f.name: cols[f.name] for f in state["schema"].fields})
