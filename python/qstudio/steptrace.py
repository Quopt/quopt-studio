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
"""Line by line through the code of a code step (owner, 2026-12-23).

follow() runs the code under sys.settrace and keeps, for every line that ran,
which variables it made or changed, so that the page can walk through the code
and show where a value comes from or where it goes wrong. It changes nothing in
what the code computes. A line in a loop is kept its first KEEP times; after
MAX_EVENTS lines the code runs on without being followed. The variables of a
line are those after it ran.
"""
import sys

import numpy as np

FILE = "<code step>"
KEEP = 20  # times a line is kept
MAX_LINES = 1500  # lines kept in all
MAX_EVENTS = 300_000  # lines followed, kept or not
HIDDEN = {"np", "math"}


def short(v, n=60):
    try:
        t = v if isinstance(v, str) else repr(v)
    except Exception:  # noqa: BLE001 - a class of the person's own
        t = f"<{type(v).__name__}>"
    t = " ".join(t.split())
    return t if len(t) <= n else t[: n - 1] + "…"


def item(v):
    v = v.item() if isinstance(v, np.generic) else v
    return "%.6g" % v if isinstance(v, float) else short(v, 24)


def describe(v):
    """What a variable holds: {kind, text}, in words a beginner knows."""
    if v is None:
        return {"kind": "nothing", "text": "None"}
    if isinstance(v, (bool, np.bool_)):
        return {"kind": "yes/no", "text": str(bool(v))}
    if isinstance(v, (int, float, np.number)):
        return {"kind": "number", "text": item(v)}
    if isinstance(v, str):
        return {"kind": "text", "text": short(v)}
    if isinstance(v, np.ndarray):
        if v.ndim != 1:
            return {"kind": "array " + " × ".join(map(str, v.shape)), "text": short(v)}
        return {"kind": f"{len(v)} values", "text": ", ".join(item(x) for x in v[:6]) + (", …" if len(v) > 6 else "")}
    if isinstance(v, dict):
        lens = {len(x) for x in v.values() if isinstance(x, (np.ndarray, list, tuple))}
        if v and all(isinstance(x, (np.ndarray, list, tuple)) for x in v.values()) and len(lens) == 1:
            return {"kind": f"table, {lens.pop()} rows", "text": "columns " + short(", ".join(map(str, v)), 100)}
        return {"kind": f"dict of {len(v)}", "text": ", ".join(f"{short(k, 24)}: {item(x)}" for k, x in list(v.items())[:4]) + (", …" if len(v) > 4 else "")}
    if isinstance(v, (list, tuple, set)):
        return {"kind": f"{type(v).__name__} of {len(v)}", "text": ", ".join(item(x) for x in list(v)[:6]) + (", …" if len(v) > 6 else "")}
    if isinstance(v, type) or callable(v):
        return {"kind": "function" if not isinstance(v, type) else "class", "text": short(getattr(v, "__name__", v))}
    return {"kind": type(v).__name__, "text": short(v)}


def mark(v):
    """Changes when the variable changes, also when that is beyond what describe() shows."""
    if isinstance(v, np.ndarray) and v.dtype != object and v.size <= 10_000:
        return hash(v.tobytes())
    return id(v) if isinstance(v, np.ndarray) else None


def looks(names):
    return {k: (describe(v), mark(v)) for k, v in list(names.items())[:200] if not k.startswith("__") and k not in HIDDEN and type(v).__name__ != "module"}


class Follower:
    def __init__(self):
        self.lines = []  # {line, part, nth, set: {name: {kind, text}}, since?, error?}
        # since: what the lines before it that were not kept (a loop that goes on) changed
        self.times = {}  # line -> how often it ran
        self.seen = {}  # frame -> variables at the last line kept
        self.open = {}  # frame -> the line that is running, its variables not known yet
        self.skipped = set()  # frames with lines not kept since the last one that was
        self.events = 0
        self.cut = False

    def close(self, frame):
        row = self.open.pop(id(frame), None)
        if row is None:
            return
        row["set"] = self.changes(frame)
        self.lines.append(row)  # when it is done: the lines of a function come before the line that called it

    def changes(self, frame):
        now, was = looks(frame.f_locals), self.seen.get(id(frame), {})
        self.seen[id(frame)] = now
        return {k: d for k, (d, m) in now.items() if was.get(k) != (d, m)}

    def __call__(self, frame, event, arg):
        if frame.f_code.co_filename != FILE or (frame.f_code.co_name.startswith("<") and frame.f_code.co_name != "<module>"):
            return None
        if event == "call":
            self.seen[id(frame)] = {} if frame.f_code.co_name != "<module>" else looks(frame.f_locals)
            return self
        if event == "exception":
            row = self.open.get(id(frame))
            if row is not None:
                row["error"] = f"{arg[0].__name__}: {short(str(arg[1]), 300)}"
            return self
        self.events += 1
        no = frame.f_lineno
        row = self.open.get(id(frame))
        if event == "line" and row is not None and row["line"] == no and self.events <= MAX_EVENTS:
            return self  # still the same line: a list made in one line, not a step per value
        self.close(frame)
        if event == "return":
            self.seen.pop(id(frame), None)
            self.skipped.discard(id(frame))
            return self
        self.times[no] = nth = self.times.get(no, 0) + 1
        if self.events > MAX_EVENTS:
            self.cut = True
            sys.settrace(None)
            frame.f_trace = None
            return None
        if nth <= KEEP and len(self.lines) < MAX_LINES:
            row = {"line": no, "part": None if frame.f_code.co_name == "<module>" else frame.f_code.co_name, "nth": nth, "set": {}}
            if id(frame) in self.skipped:
                self.skipped.discard(id(frame))
                row["since"] = self.changes(frame)
            self.open[id(frame)] = row
        else:
            self.cut = True
            self.skipped.add(id(frame))
        return self


def follow(run, code):
    """Runs run() and returns its trace; an error of the code goes on to the caller, with e.trace."""
    f, old = Follower(), sys.gettrace()

    def result():
        return {"code": code, "lines": f.lines, "times": {str(k): v for k, v in f.times.items()}, "cut": f.cut}

    sys.settrace(f)
    try:
        run()
    except Exception as e:
        sys.settrace(old)
        e.trace = result()
        raise
    finally:
        sys.settrace(old)
    return result()
