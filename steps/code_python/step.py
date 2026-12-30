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
"""code.python — a step of your own in Python: tables in, one table out.

Kind combine. The code runs only after the person approved it on this
computer (ADR-0013): the page keeps the approved code's hash and sets
`approved` when the code is unchanged; a model file cannot approve its own
code. In the code, `data` (and `data2` … `data5` when connected) is a dict of
columns, each a NumPy array; set `result` to a dict of equally long columns
or a list of row dicts. Imports are limited to a list of calculation
packages; files, the network and the page are out of reach of `import`.
"""
import builtins
import math

import numpy as np

from qstudio import steptrace
from qstudio.table import NUMBER, STRING, Batch, Field, Schema

ALLOWED = {"math", "statistics", "random", "re", "json", "datetime", "collections", "itertools", "functools", "operator", "decimal",
           "fractions", "string", "textwrap", "numpy", "scipy", "statsmodels", "sklearn", "heapq", "bisect", "dataclasses", "typing"}
BLOCKED_BUILTINS = {"open", "input", "breakpoint", "compile", "exec", "eval", "globals", "locals", "vars", "memoryview", "help", "exit", "quit"}
INPUTS = ("data", "data2", "data3", "data4", "data5")


def guarded_import(name, globals=None, locals=None, fromlist=(), level=0):
    root = name.split(".")[0]
    if level or root not in ALLOWED:
        raise ImportError(f"import {name}: not allowed in a code step. Allowed: {', '.join(sorted(ALLOWED))}")
    return builtins.__import__(name, globals, locals, fromlist, level)


def columns_of(T):
    return {n: (np.asarray(T[n], dtype=float) if T.schema[n].type == NUMBER else np.asarray(T[n], dtype=object)) for n in T.schema.names}


def to_table(res):
    if isinstance(res, Batch):
        return res
    if isinstance(res, list):
        if not res:
            return Batch(Schema([]), {})
        if not all(isinstance(r, dict) for r in res):
            raise ValueError("result: a list must hold one dict per row")
        names = list(dict.fromkeys(k for r in res for k in r))
        res = {n: [r.get(n) for r in res] for n in names}
    if not isinstance(res, dict):
        raise ValueError("result: set result to a dict of columns or a list of row dicts")
    lens = {k: len(v) for k, v in res.items()}
    if len(set(lens.values())) > 1:
        raise ValueError(f"result: the columns differ in length: {lens}")
    fields, cols = [], {}
    for k, v in res.items():
        if type(v) is np.ndarray and v.ndim == 1 and v.dtype.kind in "fiub":
            fields.append(Field(str(k), NUMBER))
            cols[str(k)] = v.astype(float)
            continue
        arr = np.asarray(v, dtype=object)
        nums = all(x is None or isinstance(x, (int, float, np.integer, np.floating, bool, np.bool_)) for x in arr)
        if nums:
            fields.append(Field(str(k), NUMBER))
            cols[str(k)] = np.array([np.nan if x is None else float(x) for x in arr], dtype=float)
        else:
            fields.append(Field(str(k), STRING))
            cols[str(k)] = np.array([None if x is None or (isinstance(x, float) and math.isnan(x)) else str(x) for x in arr], dtype=object)
    return Batch(Schema(fields), cols)


def combine(params, ctx, inputs=None):
    code = params.get("code") or ""
    if not code.strip():
        raise ValueError("code: write the Python code of this step")
    if params.get("approved") is not True:
        raise ValueError("code: not approved on this computer. Read the code in the step pane and press Approve code; a changed code needs a new approval")
    safe = {k: getattr(builtins, k) for k in dir(builtins) if k not in BLOCKED_BUILTINS and not k.startswith("__")}
    safe["__import__"] = guarded_import
    safe["__build_class__"] = builtins.__build_class__
    safe["__name__"] = "code_step"
    printed = []
    safe["print"] = lambda *a, **k: printed.append(" ".join(str(x) for x in a))
    ns = {"__builtins__": safe, "np": np, "math": math, "result": None}
    for name in INPUTS:
        if inputs and inputs.get(name) is not None:
            ns[name] = columns_of(inputs[name])
    def run():
        exec(compile(code, steptrace.FILE, "exec"), ns)  # noqa: S102 - approved by the person, see the docstring

    followed = getattr(ctx, "follow", None) is not None and ctx.follow == ctx.step_id  # the page asked to go through the code line by line
    if followed:
        ctx.trace = {"inputs": {k: inputs[k].to_json(max_rows=5) for k in INPUTS if inputs and inputs.get(k) is not None}}
    try:
        if followed:
            ctx.trace.update(steptrace.follow(run, code))
        else:
            run()
    except Exception as e:  # report the line of the person's code
        import traceback
        tb = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == "<code step>"]
        where = f" (line {tb[-1].lineno})" if tb else ""
        if followed:
            ctx.trace.update(getattr(e, "trace", {"code": code, "lines": [], "times": {}, "cut": False}), printed="\n".join(printed)[:2000],
                             error={"line": tb[-1].lineno if tb else getattr(e, "lineno", None), "text": f"{type(e).__name__}: {e}"})
        raise ValueError(f"code{where}: {type(e).__name__}: {e}") from None
    if followed:
        ctx.trace["printed"] = "\n".join(printed)[:2000]
    if ns.get("result") is None:
        raise ValueError("code: the code did not set result")
    if printed:
        ctx.note(printed="\n".join(printed)[:2000])
    out = to_table(ns["result"])
    if followed:
        ctx.trace["output"] = out.to_json(max_rows=5)
    return {"data": out}
