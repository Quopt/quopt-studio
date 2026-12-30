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
"""opt.linear — linear and integer programming: allocation, capacity,
rosters, transport, blending.

Kind combine. Input `variables`: one row per decision variable with its
name, objective coefficient and optional lower and upper bound and type
(continuous, integer or binary). Input `constraints` in one of two forms:
  - wide: a name column, one column per variable with its coefficient, a
    column `op` (<=, >= or =) and a column `rhs`;
  - expressions: a column `expression` with a linear constraint written out,
    such as "2 x + 3 y <= 12" or "x - y >= -2" (names as in the variables).
The objective can also be written as an expression (parameter objective),
which then wins over the coefficient column.

Solver: HiGHS (Huangfu & Hall 2018, MIT) through SciPy: linprog for a
continuous problem, which also gives shadow prices (the dual values: how
much the objective improves per unit more of a constraint's right-hand
side) and reduced costs; milp for a problem with integer variables, with a
time limit and the MIP gap. Shadow prices of an integer problem are those of
its relaxation with the integers fixed at their optimum.
"""
import math
import re

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import is_missing, result, table

TERM = re.compile(r"\s*([+-]?)\s*(\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+)?\s*\*?\s*([A-Za-z_][A-Za-z0-9_.]*)?\s*")
OPS = {"<=": "<=", "=<": "<=", ">=": ">=", "=>": ">=", "=": "=", "==": "="}


def parse_linear(text, names, where):
    """'3x + 2 y - z' -> coefficients over `names` and a constant."""
    s = str(text).strip()
    if not s:
        raise ValueError(f"{where}: empty expression")
    coef = np.zeros(len(names))
    const = 0.0
    low = {n.lower(): i for i, n in enumerate(names)}
    pos, first = 0, True
    while pos < len(s):
        m = TERM.match(s, pos)
        if not m or m.end() == pos:
            raise ValueError(f"{where}: cannot read '{s[pos:]}'. Write terms like 3 x + 2 y")
        sg, num, name = m.groups()
        if not sg and not first:
            raise ValueError(f"{where}: put + or - between the terms near '{s[pos:m.end()].strip()}'")
        if num is None and name is None:
            raise ValueError(f"{where}: a sign without a number or name near '{s[pos:]}'")
        v = float(num) if num is not None else 1.0
        v = -v if sg == "-" else v
        if name is None:
            const += v
        else:
            if name.lower() not in low:
                raise ValueError(f"{where}: '{name}' is no variable. Variables: {', '.join(names[:30])}")
            coef[low[name.lower()]] += v
        pos, first = m.end(), False
    return coef, const


def parse_constraint(text, names, where):
    m = re.search(r"(<=|>=|=<|=>|==|=|<|>)", str(text))
    if not m:
        raise ValueError(f"{where}: no <=, >= or = in '{text}'")
    op = {"<": "<=", ">": ">="}.get(m.group(1), OPS.get(m.group(1)))
    lc, lk = parse_linear(text[:m.start()], names, where)
    rc, rk = parse_linear(text[m.end():], names, where)
    return lc - rc, op, rk - lk


def combine(params, ctx, inputs=None):
    V = table(inputs, "Solve planning problem", "variables")
    C = table(inputs, "Solve planning problem", "constraints")
    ncol = params.get("name") or "name"
    if ncol not in V.schema.names:
        raise ValueError(f"variables: no column '{ncol}' with the variable names. Columns: {', '.join(V.schema.names)}")
    names = [str(x).strip() for x in V[ncol].tolist()]
    if len(set(n.lower() for n in names)) < len(names) or any(not n for n in names):
        raise ValueError("variables: every variable needs its own name")
    n = len(names)

    def num_col(T, col, default):
        if col not in T.schema.names:
            return np.full(T.num_rows, default, dtype=float)
        return np.array([default if is_missing(v) or str(v).strip() == "" else float(v) for v in T[col].tolist()], dtype=float)

    sense = params.get("direction", "minimise")
    if sense not in ("minimise", "maximise"):
        raise ValueError("direction must be minimise or maximise")
    if (params.get("objective") or "").strip():
        c, c0 = parse_linear(params["objective"], names, "objective")
    else:
        ocol = params.get("objective_column") or "objective"
        if ocol not in V.schema.names:
            raise ValueError(f"objective: write it as an expression, or give the variables a column '{ocol}' with their coefficients")
        c, c0 = num_col(V, ocol, 0.0), 0.0
    lower = num_col(V, "lower", 0.0)
    upper = num_col(V, "upper", math.inf)
    kinds = [str(x).strip().lower() if not is_missing(x) else "continuous" for x in (V["type"].tolist() if "type" in V.schema.names else ["continuous"] * n)]
    for k in kinds:
        if k not in ("continuous", "integer", "binary", ""):
            raise ValueError(f"variables: type '{k}' must be continuous, integer or binary")
    integ = np.array([k in ("integer", "binary") for k in kinds])
    for i, k in enumerate(kinds):
        if k == "binary":
            lower[i], upper[i] = max(lower[i], 0), min(upper[i], 1)
    if (lower > upper).any():
        bad = [names[i] for i in np.where(lower > upper)[0]]
        raise ValueError(f"variables: lower above upper for {', '.join(bad[:10])}")

    rows_A, ops, rhs, cnames = [], [], [], []
    if "expression" in C.schema.names:
        labels = C["name"].tolist() if "name" in C.schema.names else [f"c{i + 1}" for i in range(C.num_rows)]
        for i, (lab, e) in enumerate(zip(labels, C["expression"].tolist()), 1):
            a, op, b = parse_constraint(str(e), names, f"constraints, row {i}")
            rows_A.append(a), ops.append(op), rhs.append(b), cnames.append(str(lab))
    else:
        missing = [x for x in ("op", "rhs") if x not in C.schema.names]
        if missing:
            raise ValueError(f"constraints: give a column 'expression', or columns per variable plus {' and '.join(missing)}")
        low = {c_.lower(): c_ for c_ in C.schema.names}
        cols = [low.get(nm.lower()) for nm in names]
        if all(x is None for x in cols):
            raise ValueError(f"constraints: no column named after a variable ({', '.join(names[:10])})")
        labels = C["name"].tolist() if "name" in C.schema.names else [f"c{i + 1}" for i in range(C.num_rows)]
        for i in range(C.num_rows):
            a = np.array([0.0 if c_ is None or is_missing(C[c_][i]) else float(C[c_][i]) for c_ in cols])
            op = OPS.get(str(C["op"][i]).strip(), {"<": "<=", ">": ">="}.get(str(C["op"][i]).strip()))
            if op is None:
                raise ValueError(f"constraints, row {i + 1}: op must be <=, >= or =")
            rows_A.append(a), ops.append(op), rhs.append(float(C["rhs"][i])), cnames.append(str(labels[i]))
    A = np.array(rows_A) if rows_A else np.zeros((0, n))
    b = np.array(rhs, dtype=float)
    tl = float(params.get("time_limit", 60))

    from scipy.optimize import Bounds, LinearConstraint, linprog, milp

    cs = c if sense == "minimise" else -c
    ub_idx = [i for i, o in enumerate(ops) if o != "="]
    eq_idx = [i for i, o in enumerate(ops) if o == "="]
    A_ub = np.array([A[i] if ops[i] == "<=" else -A[i] for i in ub_idx]).reshape(-1, n)
    b_ub = np.array([b[i] if ops[i] == "<=" else -b[i] for i in ub_idx])
    A_eq = A[eq_idx].reshape(-1, n)
    b_eq = b[eq_idx]
    bounds = list(zip(lower, [None if math.isinf(u) else u for u in upper]))
    gap = None
    if integ.any():
        cons = [LinearConstraint(A, np.where(np.array(ops) == "<=", -np.inf, b), np.where(np.array(ops) == ">=", np.inf, b))] if len(A) else []
        res = milp(cs, constraints=cons, integrality=integ.astype(int), bounds=Bounds(lower, upper), options={"time_limit": tl})
        status = {0: "optimal", 1: "time or node limit", 2: "infeasible", 3: "unbounded", 4: "solver error"}.get(res.status, "solver error")
        x = res.x
        gap = getattr(res, "mip_gap", None)
        if x is not None and status in ("optimal", "time or node limit"):  # duals of the LP with the integers fixed
            fb = [(xi, xi) if it else bd for xi, it, bd in zip(np.round(x), integ, bounds)]
            lp = linprog(cs, A_ub=A_ub if len(A_ub) else None, b_ub=b_ub if len(A_ub) else None, A_eq=A_eq if len(A_eq) else None, b_eq=b_eq if len(A_eq) else None, bounds=fb, method="highs")
        else:
            lp = None
    else:
        lp = linprog(cs, A_ub=A_ub if len(A_ub) else None, b_ub=b_ub if len(A_ub) else None, A_eq=A_eq if len(A_eq) else None, b_eq=b_eq if len(A_eq) else None, bounds=bounds, method="highs", options={"time_limit": tl})
        status = {0: "optimal", 1: "time or iteration limit", 2: "infeasible", 3: "unbounded", 4: "solver error"}.get(lp.status, "solver error")
        x = lp.x if lp.status in (0, 1) else None
    flip = 1.0 if sense == "minimise" else -1.0
    sol_rows, con_rows = [], []
    obj = None
    if x is not None:
        x = np.where(integ, np.round(x), x)
        obj = float(c @ x + c0)
        rc = None
        if lp is not None and lp.status == 0 and getattr(lp, "lower", None) is not None:
            rc = flip * (lp.lower.marginals + lp.upper.marginals)
        for i in range(n):
            sol_rows.append([names[i], float(x[i]), float(c[i]), float(c[i] * x[i]), None if rc is None or integ[i] else float(rc[i]),
                             float(lower[i]), None if math.isinf(upper[i]) else float(upper[i]), kinds[i] or "continuous"])
        duals = {}
        if lp is not None and lp.status == 0:
            mu = getattr(lp.ineqlin, "marginals", None) if getattr(lp, "ineqlin", None) is not None else None
            for j, i in enumerate(ub_idx):
                if mu is not None and len(mu):
                    duals[i] = flip * float(mu[j]) * (1 if ops[i] == "<=" else -1)
            me = getattr(lp.eqlin, "marginals", None) if getattr(lp, "eqlin", None) is not None else None
            for j, i in enumerate(eq_idx):
                if me is not None and len(me):
                    duals[i] = flip * float(me[j])
        for i in range(len(A)):
            act = float(A[i] @ x)
            slack = b[i] - act if ops[i] == "<=" else (act - b[i] if ops[i] == ">=" else 0.0)
            con_rows.append([cnames[i], act, ops[i], float(b[i]), float(slack), None if i not in duals else (0.0 if abs(duals[i]) < 1e-12 else duals[i]),
                             "yes" if abs(slack) <= 1e-7 * max(1.0, abs(b[i])) else "no"])
    hint = {"infeasible": "No values meet all constraints at once: look for constraints that contradict each other, or bounds that are too tight.",
            "unbounded": "The objective can improve without end: a constraint or a bound is missing (often an upper limit on a variable)."}.get(status, "")
    if hasattr(ctx, "note"):
        ctx.note(status=status, variables=n, constraints=len(A), integers=int(integ.sum()))
    summ = [["objective", obj], ["variables", n], ["constraints", len(A)], ["integer_variables", int(integ.sum())]]
    if gap is not None:
        summ.append(["mip_gap", float(gap)])
    return {
        "solution": result([("variable", STRING), ("value", NUMBER), ("objective_coefficient", NUMBER), ("contribution", NUMBER), ("reduced_cost", NUMBER), ("lower", NUMBER), ("upper", NUMBER), ("type", STRING)], sol_rows),
        "constraints": result([("constraint", STRING), ("activity", NUMBER), ("op", STRING), ("rhs", NUMBER), ("slack", NUMBER), ("shadow_price", NUMBER), ("binding", STRING)], con_rows),
        "summary": result([("statistic", STRING), ("value", NUMBER)], summ),
        "status": result([("status", STRING), ("direction", STRING), ("advice", STRING)], [[status, sense, hint]]),
    }
