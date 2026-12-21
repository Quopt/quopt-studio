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
"""Why does a variable of a simulation turn? (ROADMAP 7k)

The app finds the causes; a language model only tells the story. This module
works on any simulation that offers the small `Model` interface below (World3
now, the System dynamics step of ADR-0024 later):

1. Turning point. Where the series of the asked variable changes direction
   (a peak, a trough), nearest to the year in the question. Without one, the
   year in the question itself.
2. Before and after. The model is compared at the turning point and `window`
   years later (no turn: `window` years before the year, and the year).
3. Stocks. A stock (level) changes through its flows. For a stock, or a sum
   of stocks such as total population, the flows are collected; transfers
   between the stocks (children growing up) cancel out. What remains is, for
   population, births against deaths.
4. Causes. For every other variable the change from before to after is split
   over its inputs with link scores, as in Loops That Matter (Schoenberg,
   Eberlein and Hayward, 2020): the equation is evaluated again with one input
   set back to its value before, and the difference is the part of the change
   that comes from that input. Shares are the parts divided by the whole
   change; they need not add up to 1 when the inputs interact.
5. The walk goes back from the flows a few levels, keeping the strongest
   inputs at each level. An input that is already on the path closes a
   feedback loop; its polarity (reinforcing or balancing) is the product of
   the link polarities, as in Loops That Matter. Full loop dominance analysis
   over time is a later step (ROADMAP 7l).

Everything here is computed; nothing is guessed. Standard library and NumPy.
"""
import math

import numpy as np


class Model:
    """What the explanation needs from a simulation. Subclass per engine."""

    time = None  # NumPy array of the time steps
    time_unit = "time unit"

    def series(self, name):  # values over time
        raise NotImplementedError

    def kind(self, name):  # "level", "delay", "aux" or "constant"
        raise NotImplementedError

    def parents(self, name):  # variables the equation of `name` reads
        raise NotImplementedError

    def flows(self, name):  # level: [(flow, +1 or -1), ...]
        raise NotImplementedError

    def delay_input(self, name):  # delay: the variable it follows
        raise NotImplementedError

    def evaluate(self, name, k, override):  # equation of `name` at step k with {var: value} set
        raise NotImplementedError

    def title(self, name):
        return name


# ------------------------------------------------------------------ helpers
def time_digits(t):
    """Decimals for a time in the text: none for a run of 50 time units or
    more (World3's years), two for a short run (a pendulum's seconds)."""
    span = float(t[-1] - t[0]) if t is not None and len(t) > 1 else 0.0
    return 0 if span >= 50 else 2


def tf(x, digits=0):
    """A time as people read it: whole for long runs, else without trailing zeros."""
    if not digits:
        return f"{x:.0f}"
    return f"{x:.{digits}f}".rstrip("0").rstrip(".") or "0"


def _rel(before, after):
    base = max(abs(before), abs(after))
    return 0.0 if base == 0 else (after - before) / base


def turning_point(t, s, year=None, search=25.0):
    """(index, kind) of the turn in series `s` nearest to `year`.

    kind is "peak", "trough" or "year" (no turn found: the year itself), or
    for no year the largest interior peak or trough."""
    s = np.asarray(s, dtype=float)
    d = np.diff(s)
    sign = np.sign(d)
    turns = []
    for i in range(1, len(sign)):
        if sign[i - 1] > 0 and sign[i] < 0:
            turns.append((i, "peak"))
        elif sign[i - 1] < 0 and sign[i] > 0:
            turns.append((i, "trough"))
    if year is not None:
        near = [(abs(t[i] - year), i, kind) for i, kind in turns if abs(t[i] - year) <= search]
        if near:
            _, i, kind = min(near)
            return i, kind
        return int(np.argmin(np.abs(t - year))), "year"
    if turns:
        # the turn with the largest change of slope around it
        def strength(i):
            lo, hi = max(0, i - 20), min(len(s) - 1, i + 20)
            return abs((s[hi] - s[i]) - (s[i] - s[lo]))
        i, kind = max(turns, key=lambda x: strength(x[0]))
        return i, kind
    return int(np.argmax(np.abs(np.diff(d)))) + 1 if len(d) > 1 else 0, "year"


class Explainer:
    def __init__(self, model, window=10.0, depth=12, top=3, min_share=0.1, max_nodes=30, min_weight=0.05):
        self.m = model
        self.window, self.depth, self.top = window, depth, top
        self.min_share, self.max_nodes, self.min_weight = min_share, max_nodes, min_weight
        self.digits = time_digits(model.time)

    # -------------------------------------------------------------- steps
    def _moments(self, k, turn):
        """At a peak or trough: the turn itself and `window` later (what
        happens after the turn). Otherwise: `window` before and the year."""
        t = self.m.time
        dt = float(t[1] - t[0]) if len(t) > 1 else 1.0
        w = max(1, int(round(self.window / dt)))
        if turn in ("peak", "trough"):
            return k, min(len(t) - 1, k + w)
        return max(0, k - w), k

    def _net_flows(self, name, seen=None):
        """{flow: sign} for a level, or for an aux that is a sum of levels."""
        seen = seen or set()
        kind = self.m.kind(name)
        if kind == "level":
            return {f: s for f, s in self.m.flows(name)}
        if kind != "aux" or name in seen:
            return None
        parents = self.m.parents(name)
        # a sum of two or more stocks (population = p1+..+p4); one input is a
        # copy (a flow equal to a stock, as a pendulum's swing = its velocity):
        # that is a cause to follow, not bookkeeping
        if len(parents) < 2 or not self._is_sum(name, parents):
            return None
        total = {}
        for p in parents:
            sub = self._net_flows(p, seen | {name})
            if sub is None:
                return None
            for f, s in sub.items():
                total[f] = total.get(f, 0) + s
        return {f: s for f, s in total.items() if s != 0}

    def _is_sum(self, name, parents):
        """True when `name` is the plain sum of its inputs (population = p1+..+p4)."""
        k = len(self.m.time) - 1
        base = self._value(name, k)
        for p in parents:
            try:
                d = self.m.evaluate(name, k, {p: self._value(p, k) + 1.0}) - base
            except (ZeroDivisionError, ValueError, OverflowError):
                return False
            if abs(d - 1.0) > 1e-6 * max(1.0, abs(base)) ** 0.5 and abs(d - 1.0) > 1e-3:
                return False
        return True

    def _group(self, flows):
        """Replace flows that together are one variable (deaths = d1+..+d4) by it."""
        out = dict(flows)
        for name in self.m.names():
            ps = set(self.m.parents(name))
            if self.m.kind(name) != "aux" or len(ps) < 2 or not ps <= set(out):
                continue
            signs = {out[p] for p in ps}
            if len(signs) == 1:
                s = signs.pop()
                for p in ps:
                    del out[p]
                out[name] = s
        return out

    def _value(self, name, k):
        return float(self.m.series(name)[k])

    def _links(self, name, ka, kb):
        """[(parent, share, polarity)] of the change of `name` from ka to kb."""
        m = self.m
        kind = m.kind(name)
        before, after = self._value(name, ka), self._value(name, kb)
        change = after - before
        if kind == "delay":
            return [(m.delay_input(name), 1.0, +1)]
        if kind == "level":
            # change = sum of sign * flow over the steps: split by flow
            dt = float(m.time[1] - m.time[0])
            parts = [(f, s * float(np.sum(m.series(f)[ka:kb])) * dt, s) for f, s in m.flows(name)]
            whole = sum(p for _, p, _ in parts) or change
            return [(f, (p / whole) if whole else 0.0, s) for f, p, s in parts]
        if kind != "aux" or change == 0:
            return []
        out = []
        for p in m.parents(name):
            if m.kind(p) == "constant":
                continue
            pb, pa = self._value(p, ka), self._value(p, kb)
            try:
                without = m.evaluate(name, kb, {p: pb})
                part = after - without
            except (ZeroDivisionError, ValueError, OverflowError):
                continue
            h = 1e-6 * (abs(pa) or 1.0)
            try:
                pol = 1 if m.evaluate(name, kb, {p: pa + h}) - after >= 0 else -1
            except (ZeroDivisionError, ValueError, OverflowError):
                pol = 1
            out.append((p, part / change, pol))
        return out

    # ---------------------------------------------------------------- main
    def explain(self, target, year=None, between=None):
        """The chain of causes. `between` = (year a, year b) compares two
        chosen years instead of the turning point and `window` later."""
        m = self.m
        t = m.time
        s = m.series(target)
        if between:
            ka, kb = self.k_of(between[0]), self.k_of(between[1])
            k, turn = kb, "between"
        else:
            span = float(t[-1] - t[0]) if len(t) > 1 else 0.0
            k, turn = turning_point(t, s, year, 25.0 if span >= 50 else span / 4)
            ka, kb = self._moments(k, turn)
        rows, loops = [], []

        def node(name, parent, depth, share, polarity, role):
            b, a = self._value(name, ka), self._value(name, kb)
            rows.append({
                "depth": depth, "name": name, "title": m.title(name), "effect_on": parent or "",
                "role": role, "kind": m.kind(name), "before": b, "after": a,
                "change_pct": 100 * _rel(b, a), "share_pct": None if share is None else 100 * share,
                "polarity": polarity,
            })

        node(target, None, 0, None, 0, "target")
        flows = self._net_flows(target)
        start = []
        if flows:
            flows = self._group(flows)
            ranked = sorted(flows.items(), key=lambda fs: -abs(self._value(fs[0], kb) - self._value(fs[0], ka)))
            delta = lambda f: abs(self._value(f, kb) - self._value(f, ka))  # noqa: E731
            biggest = max((delta(f) for f, _ in ranked), default=0.0)
            for f, sgn in ranked[: self.top + 1]:
                node(f, target, 1, None, sgn, "inflow" if sgn > 0 else "outflow")
                if biggest and delta(f) >= 0.25 * biggest:  # a flow that hardly moved is shown, not opened
                    start.append((f, 1, [target, f]))
        else:
            start.append((target, 0, [target]))

        # Best first: the input with the largest share of the change along its
        # path is explained next. Stocks are not opened (their own flows would
        # only repeat the bookkeeping); delays pass through without a level.
        weight = {name: 1.0 for name, _, _ in start}
        queue = list(start)
        while queue and len(rows) < self.max_nodes:
            queue.sort(key=lambda q: -weight[q[0]])
            name, depth, path = queue.pop(0)
            stocklike = m.kind(name) == "level" or (m.kind(name) == "aux" and self._net_flows(name) is not None)
            # A stock is opened only when it carries most of the explanation
            # (pollution falls because assimilation overtakes appearance).
            if depth >= self.depth or (stocklike and len(path) > 1 and
                                       (weight[name] < 0.5 or m.kind(name) != "level")):
                continue
            links = [(p, sh, pol) for p, sh, pol in self._links(name, ka, kb) if p is not None]
            links = [x for x in links if math.isfinite(x[1]) and abs(x[1]) >= self.min_share]
            links.sort(key=lambda x: -abs(x[1]))
            for p, sh, pol in links[: self.top]:
                if p in path:
                    loops.append(path[path.index(p):] + [p])
                    continue
                w = weight[name] * min(1.0, abs(sh))
                if any(r["name"] == p for r in rows):
                    # reached again (life expectancy drives all four mortalities): it matters more
                    weight[p] = weight.get(p, 0.0) + w
                    continue
                if w < self.min_weight:
                    continue
                weight[p] = w
                node(p, name, depth + 1, sh, pol, "cause")
                queue.append((p, depth + (0 if m.kind(name) == "delay" else 1), path + [p]))

        loop_rows = []
        for cyc in loops:
            pol = 1
            names = list(reversed(cyc))  # cause -> effect order
            for a, b in zip(names, names[1:]):
                links = {p: x for p, _, x in self._links(b, ka, kb)}
                pol *= links.get(a, 1)
            loop_rows.append({"loop": " -> ".join(names), "polarity": "reinforcing" if pol > 0 else "balancing"})
        summary = {
            "target": target, "title": m.title(target), "turn": turn, "year": float(t[k]),
            "value": float(s[k]), "before_year": float(t[ka]), "after_year": float(t[kb]),
            "time_unit": m.time_unit, "time_digits": self.digits,
        }
        return summary, rows, loop_rows

    # ------------------------------------------------------------ tools
    # Small questions the assistant may ask in any order (ADR-0026, 7k):
    # causes, loops through a variable, the strength of a loop over time, a
    # comparison of two years. Each answers in short lines with its numbers.

    def k_of(self, year):
        return int(np.argmin(np.abs(self.m.time - float(year))))

    def inputs(self, name):
        kind = self.m.kind(name)
        if kind == "level":
            return [f for f, _ in self.m.flows(name)]
        if kind == "delay":
            return [self.m.delay_input(name)]
        if kind == "aux":
            return [p for p in self.m.parents(name) if self.m.kind(p) != "constant"]
        return []

    def causes(self, name, y_from, y_to, top=6):
        """The direct inputs of `name` and their share of its change between two years."""
        ka, kb = self.k_of(y_from), self.k_of(y_to)
        b, a = self._value(name, ka), self._value(name, kb)
        d = self.digits
        lines = [f"{self.m.title(name)}: {fmt(b)} in {tf(self.m.time[ka], d)} -> {fmt(a)} in {tf(self.m.time[kb], d)} ({100 * _rel(b, a):+.0f}%)."]
        flows = self._net_flows(name) if self.m.kind(name) == "aux" else None
        if flows:
            lines.append("It is a sum of stocks; its flows:")
            for f, sg in sorted(self._group(flows).items(), key=lambda fs: -abs(self._value(fs[0], kb) - self._value(fs[0], ka))):
                lines.append(f"- {self.m.title(f)} ({'in' if sg > 0 else 'out'}): {fmt(self._value(f, ka))} -> {fmt(self._value(f, kb))}")
            return lines
        links = [x for x in self._links(name, ka, kb) if x[0] is not None and math.isfinite(x[1])]
        links.sort(key=lambda x: -abs(x[1]))
        if not links:
            lines.append("No inputs that change (a constant, or a switch at a policy year).")
        for p, sh, pol in links[:top]:
            lines.append(f"- {self.m.title(p)} [{p}]: {fmt(self._value(p, ka))} -> {fmt(self._value(p, kb))}, "
                         f"share {100 * sh:.0f}% of the change, {'same' if pol > 0 else 'opposite'} direction")
        return lines

    # Loop strength, as in Loops That Matter: a link score per time step is the
    # part of the effect's change that comes through the link, divided by the
    # effect's change; for a flow into a stock it is the flow's change divided by
    # the change of the net flow. A loop's score is the product of its link
    # scores; the relative score divides by the sum over the loops found.
    def _link_score(self, z, x, k, cache):
        key = (z, x, k)
        if key in cache:
            return cache[key]
        m = self.m
        kind = m.kind(z)
        sc = 0.0
        try:
            if kind == "delay":
                sc = 1.0
            elif kind == "level":
                sign = dict(m.flows(z)).get(x, 1)
                net = lambda kk: sum(s * self._value(f, kk) for f, s in m.flows(z))  # noqa: E731
                dn = net(k) - net(k - 1)
                sc = 0.0 if dn == 0 else sign * abs((self._value(x, k) - self._value(x, k - 1)) / dn)
            else:
                # |part of z's change through x / z's change| with the sign of the
                # link (does z move with x or against it), as in Loops That Matter
                dz = self._value(z, k) - self._value(z, k - 1)
                dx = self._value(x, k) - self._value(x, k - 1)
                if dz != 0 and dx != 0:
                    part = self._value(z, k) - m.evaluate(z, k, {x: self._value(x, k - 1)})
                    sc = abs(part / dz) * (1 if part / dx > 0 else -1)
        except (ZeroDivisionError, ValueError, OverflowError):
            sc = 0.0
        cache[key] = sc if math.isfinite(sc) else 0.0
        return cache[key]

    def cycles_through(self, name, max_len=12, limit=400, budget=200000):
        """Feedback loops through `name` (cause -> effect order, first = last), shortest first."""
        found, seen = [], set()
        stack = [(name, [name])]
        while stack and len(found) < limit and budget > 0:
            budget -= 1
            node, path = stack.pop()
            for p in self.inputs(node):
                if p == name and len(path) > 1:
                    cyc = list(reversed(path + [p]))
                    key = canonical(cyc)
                    if key not in seen:
                        seen.add(key)
                        found.append(cyc)
                elif p not in path and len(path) < max_len:
                    stack.append((p, path + [p]))
        found.sort(key=len)
        return found

    def _scores(self, cycles, ka, kb):
        cache = {}
        per = np.zeros((len(cycles), max(1, kb - ka)))
        for j, k in enumerate(range(max(1, ka) + 1, max(ka, 1) + 1 + per.shape[1])):
            k = min(k, len(self.m.time) - 1)
            for i, cyc in enumerate(cycles):
                s = 1.0
                for x, z in zip(cyc, cyc[1:]):
                    s *= self._link_score(z, x, k, cache)
                per[i, j] = s
        tot = np.abs(per).sum(axis=0)
        rel = np.divide(per, tot, out=np.zeros_like(per), where=tot > 0)
        return per, rel

    def loops(self, name, y_from, y_to, names=None, top=6):
        """The strongest feedback loops through `name` in a period."""
        ka, kb = self.k_of(y_from), self.k_of(y_to)
        cycles = self.cycles_through(name)
        if not cycles:
            return [f"No feedback loop runs through {self.m.title(name)} (within 12 links)."], []
        per, rel = self._scores(cycles, ka, kb)
        strength = np.abs(rel).mean(axis=1)
        order = np.argsort(-strength)[:top]
        lines = [f"Feedback loops through {self.m.title(name)}, {tf(self.m.time[ka], self.digits)}-{tf(self.m.time[kb], self.digits)} "
                 f"({len(cycles)} found; share = average part of the loop strength among these loops):"]
        out = []
        for i in order:
            cyc = cycles[i]
            pol = "reinforcing" if np.mean(per[i]) > 0 else "balancing"
            key = canonical(cyc)
            label = (names or {}).get(key)
            lines.append(f"- {key}{f' ({label})' if label else ''}: {pol}, share {100 * strength[i]:.0f}%")
            out.append({"loop": key, "polarity": pol, "share_pct": 100 * float(strength[i]), "name": label or ""})
        return lines, out

    def loop_score(self, loop, y_from, y_to, every=5.0, names=None, through=None):
        """The relative strength of one loop over a period, every `every` years."""
        cyc = [v.strip() for v in loop.split("->")]
        if len(cyc) < 2 or cyc[0] != cyc[-1]:
            raise ValueError("a loop is written as a -> b -> ... -> a")
        for x, z in zip(cyc, cyc[1:]):
            if x not in self.inputs(z):
                raise ValueError(f"{x} is not an input of {z}: not a loop of this model")
        ka, kb = self.k_of(y_from), self.k_of(y_to)
        base = through if through in cyc else cyc[0]
        rivals = self.cycles_through(base)
        key = canonical(cyc)
        cycles = [cyc] + [c for c in rivals if canonical(c) != key]
        per, rel = self._scores(cycles, ka, kb)
        dt = float(self.m.time[1] - self.m.time[0])
        stepn = max(1, int(round(every / dt)))
        label = (names or {}).get(key)
        lines = [f"Loop {key}{f' ({label})' if label else ''}: share of the strength of the {len(cycles)} loops through {self.m.title(base)}"]
        for j in range(0, per.shape[1], stepn):
            yr = self.m.time[min(len(self.m.time) - 1, max(1, ka) + j)]
            seg = rel[0, j:j + stepn]
            pol = "reinforcing" if np.mean(per[0, j:j + stepn]) > 0 else "balancing"
            when = f"{math.floor(yr):d}" if not self.digits else tf(yr, self.digits)
            lines.append(f"- {when}: {100 * float(np.mean(np.abs(seg))):.0f}% ({pol})")
        return lines


def canonical(cycle):
    """One spelling per loop: start at the alphabetically first variable."""
    body = list(cycle[:-1]) if cycle and cycle[0] == cycle[-1] else list(cycle)
    i = body.index(min(body))
    body = body[i:] + body[:i]
    return " -> ".join(body + [body[0]])


def fmt(x):
    """A number as people read it: 3 significant digits, with thousands words."""
    if x is None or not math.isfinite(x):
        return "?"
    a = abs(x)
    for div, word in ((1e12, " trillion"), (1e9, " billion"), (1e6, " million")):
        if a >= div:
            return f"{x / div:.3g}{word}"
    if a >= 100:
        return f"{x:,.0f}"
    return f"{x:.3g}"


def chain_text(summary, rows, loops):
    """The explanation as short plain lines: the prompt for the language model,
    and the answer when there is none."""
    s = summary
    d = s.get("time_digits", 0)
    if s["turn"] == "between":
        lines = [f"{s['title']}: compared {tf(s['before_year'], d)} with {tf(s['after_year'], d)} (now {fmt(s['value'])})."]
    elif s["turn"] == "year":
        lines = [f"{s['title']} in {tf(s['year'], d)}: {fmt(s['value'])} (no peak or low point near that year). "
                 f"Compared: {tf(s['before_year'], d)} with {tf(s['after_year'], d)}."]
    else:
        kind = "reaches its peak" if s["turn"] == "peak" else "reaches its lowest point"
        lines = [f"{s['title']} {kind} around {tf(s['year'], d)} ({fmt(s['value'])}). "
                 f"Compared: {tf(s['before_year'], d)} with {tf(s['after_year'], d)}."]
    by_parent = {}
    for r in rows[1:]:
        by_parent.setdefault(r["effect_on"], []).append(r)

    value = {r["name"]: (r["before"], r["after"]) for r in rows}

    def same(a, b):
        return all(abs(x - y) <= 1e-9 * max(1.0, abs(x)) for x, y in zip(a, b))

    def walk(name, indent):
        for r in by_parent.get(name, []):
            if r["role"] == "cause" and same(value[r["name"]], value[name]):
                walk(r["name"], indent)  # the same numbers under another name (a switch): skip it
                continue
            head = "  " * indent + "- "
            if r["role"] in ("inflow", "outflow"):
                what = "adds to" if r["role"] == "inflow" else "takes from"
                lines.append(f"{head}{r['title']} ({what} {rows[0]['title']}): "
                             f"{fmt(r['before'])} -> {fmt(r['after'])} ({r['change_pct']:+.0f}%)")
            else:
                sp = r["share_pct"]
                share = ("" if sp is None else ", the main cause, other inputs partly offset it" if sp > 120
                         else ", works against the change" if sp < 0
                         else f", explains {sp:.0f}% of the change")
                lines.append(f"{head}{r['title']}: {fmt(r['before'])} -> {fmt(r['after'])} "
                             f"({r['change_pct']:+.0f}%{share})")
            walk(r["name"], indent + 1)

    flows = [r for r in rows[1:] if r["role"] in ("inflow", "outflow")]
    if flows:
        sign = lambda r: 1 if r["role"] == "inflow" else -1  # noqa: E731
        nb = sum(sign(r) * r["before"] for r in flows)
        na = sum(sign(r) * r["after"] for r in flows)
        names = " minus ".join(r["title"].split(" [")[0] for r in sorted(flows, key=lambda r: -sign(r)))
        lines.append(f"Net change ({names}): {fmt(nb)} -> {fmt(na)} per {s.get('time_unit', 'time unit')}.")
    walk(rows[0]["name"], 0)
    for lp in loops[:3]:
        lines.append(f"Feedback loop ({lp['polarity']}): {lp['loop']}")
    return lines
