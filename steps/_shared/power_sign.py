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
"""A minus straight before a power, without brackets: `-z ^ 2`.

The System dynamics step takes the minus first, (-z) ^ 2; the XMILE standard
takes the power first, -(z ^ 2). `with_brackets` writes the brackets that keep
the meaning when an equation goes from one to the other (io.xmile_source and
out.xmile). It reads the equation as words and signs, as the step itself does,
so `a - b ^ 2` and `2 ^ -1` stay as they are. An odd whole power (`-z ^ 3`)
gives the same either way and stays too. app/workspace/power-sign.js holds the
same rule for the warnings on the page.
"""
import re

TOKEN = re.compile(r"\s*(?:(?P<num>\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?)|(?P<name>[A-Za-z_][A-Za-z0-9_.]*)|(?P<op><=|>=|<>|\S))")
BEFORE = {"if", "then", "else", "and", "or", "not"}  # a minus after one of these is a sign


def _tokens(s):
    return [(m.lastgroup, m.group(m.lastgroup), m.start(m.lastgroup), m.end()) for m in TOKEN.finditer(s)]


def _value_end(ts, i):
    """The place after one value (a number, a name, a call or brackets), or None."""
    if i >= len(ts):
        return None
    kind, s = ts[i][:2]
    if kind == "num":
        return i + 1
    if kind == "name":
        if s.lower() in BEFORE:
            return None
        i += 1
        if i >= len(ts) or ts[i][1] != "(":
            return i
    elif s != "(":
        return None
    depth = 0
    for k in range(i, len(ts)):
        depth += {"(": 1, ")": -1}.get(ts[k][1], 0)
        if depth == 0:
            return k + 1
    return None


def _is_sign(ts, i):
    if i == 0:
        return True
    kind, s = ts[i - 1][:2]
    return s.lower() in BEFORE if kind == "name" else kind == "op" and s != ")"


def find(s):
    """[(start, end, sign, value, rest)]: every minus before a power without brackets."""
    ts, out = _tokens(s), []
    for i, (_, t, start, _e) in enumerate(ts):
        if t not in ("-", "+") or not _is_sign(ts, i) or (i and ts[i - 1][1] in ("-", "+") and _is_sign(ts, i - 1)):
            continue
        j = i
        while j < len(ts) and ts[j][1] in ("-", "+"):
            j += 1
        end = _value_end(ts, j)
        if "-" not in [x[1] for x in ts[i:j]] or end is None or end >= len(ts) or ts[end][1] != "^":
            continue
        k, powers = end, []
        while k < len(ts) and ts[k][1] == "^":  # the whole chain: z ^ 2 ^ 3
            e = k + 1
            while e < len(ts) and ts[e][1] in ("-", "+"):
                e += 1
            stop = _value_end(ts, e)
            if stop is None:
                break
            powers.append("".join(x[1] for x in ts[k + 1:stop]))
            k = stop
        if not powers or (len(powers) == 1 and re.fullmatch(r"\d*[13579]", powers[0])):
            continue
        out.append((start, ts[k - 1][3], "".join(x[1] for x in ts[i:j]), s[ts[j][2]:ts[end - 1][3]], s[ts[end - 1][3]:ts[k - 1][3]]))
    return out


def with_brackets(s, power_first):
    """The equation with brackets around what is read first: power_first gives -(z ^ 2), else (-z) ^ 2.
    Returns the text and [(as it was, as it is)]."""
    done = []
    while hits := find(s):
        a, b, sign, value, rest = hits[-1]  # the last one first: a power inside a power
        new = f"{sign}({value}{rest})" if power_first else f"({sign}{value}){rest}"
        done.append((s[a:b], new))
        s = s[:a] + new + s[b:]
    return s, done[::-1]
