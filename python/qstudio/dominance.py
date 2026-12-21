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
"""Which feedback loops drive a simulation, and when? (ROADMAP 7l)

Loop dominance in the way of Loops That Matter (Schoenberg, Eberlein and
Hayward 2020), on any simulation that offers the small `Model` interface of
qstudio.explain (World3 now; the System dynamics step offers it too).

1. Link scores. For every link x -> z and every time step, the part of z's
   change that comes through x, divided by z's change (for a flow into a
   stock: the flow's change divided by the change of the net flow), with the
   sign of the link. These come from Explainer._link_score (7k).
2. Loop search. A model has far more loops than can be listed, so the loops
   that matter are found as the strongest paths, as in Eberlein and Schoenberg
   (2020, "Finding the loops that matter"): at a number of time steps, start
   at every state variable (a stock or a delay; every loop passes one) and
   walk forward along the links, going on to a variable only when the path to
   it is stronger than the strongest path found to it so far from the same
   start. A path that comes back to its start is a loop. The loops of all
   time steps together are the loop set. It is a heuristic: a loop that is
   never the strongest way back to one of its states is not found; with the
   paper we accept that, because such a loop is never the one that matters.
3. Loop scores. A loop's score per time step is the product of its link
   scores; positive is reinforcing, negative is balancing. The relative score
   divides by the sum of the absolute scores of all loops in the set.
4. Dominance. Per time step, the dominant loop is the one with the largest
   relative score; the dominant set is the smallest group of loops that
   together make up at least half of the strength. Consecutive time steps with
   the same dominant loop make a period.

Everything here is computed; nothing is guessed. Standard library and NumPy.
"""
import math

import numpy as np

from qstudio.explain import Explainer, canonical, fmt, tf, time_digits


class Dominance:
    def __init__(self, model, max_len=24, search_every=5.0):
        self.m = model
        self.ex = model if isinstance(model, Explainer) else Explainer(model)
        self.m = self.ex.m
        self.max_len = max_len
        self.search_every = search_every
        self._cache = {}
        names = self.m.names() if hasattr(self.m, "names") else []
        self.nodes = [n for n in names if self.m.kind(n) != "constant"]
        self.out = {n: [] for n in self.nodes}  # cause -> [effects]
        for z in self.nodes:
            for x in self.ex.inputs(z):
                if x in self.out:
                    self.out[x].append(z)
        self.states = [n for n in self.nodes if self.m.kind(n) in ("level", "delay")]

    # ------------------------------------------------------------ links
    def link(self, x, z, k):
        """Signed link score of x -> z at step k (k >= 1)."""
        return self.ex._link_score(z, x, k, self._cache)

    def _steps(self, ka, kb, every):
        t = self.m.time
        dt = float(t[1] - t[0]) if len(t) > 1 else 1.0
        n = max(1, int(round(every / dt)))
        return list(range(max(1, ka), kb + 1, n)) or [max(1, ka)]

    # ------------------------------------------------------- loop search
    def strongest_loops(self, ka=1, kb=None, every=None):
        """The loop set: strongest paths back to each state, at several steps."""
        kb = len(self.m.time) - 1 if kb is None else kb
        found = {}
        for k in self._steps(ka, kb, every or self.search_every):
            for s in self.states:
                for cyc in self._search(s, k):
                    found.setdefault(canonical(cyc), cyc)
        return list(found.values())

    def _search(self, start, k):
        best = {}
        loops = []
        stack = [(start, 1.0, [start])]
        while stack:
            node, score, path = stack.pop()
            for z in self.out.get(node, ()):
                w = abs(self.link(node, z, k))
                if w == 0:
                    continue
                s2 = score * w
                if z == start:
                    loops.append(path + [start])
                elif z not in path and len(path) < self.max_len and s2 > best.get(z, 0.0):
                    best[z] = s2
                    stack.append((z, s2, path + [z]))
        return loops

    # ----------------------------------------------------- loop scores
    def scores(self, loops, ka=1, kb=None):
        """(steps, per-step loop scores, relative scores); rows = loops."""
        kb = len(self.m.time) - 1 if kb is None else kb
        ks = list(range(max(1, ka), kb + 1))
        per = np.zeros((len(loops), len(ks)))
        for j, k in enumerate(ks):
            for i, cyc in enumerate(loops):
                s = 1.0
                for x, z in zip(cyc, cyc[1:]):
                    s *= self.link(x, z, k)
                    if s == 0:
                        break
                per[i, j] = s if math.isfinite(s) else 0.0
        tot = np.abs(per).sum(axis=0)
        rel = np.divide(per, tot, out=np.zeros_like(per), where=tot > 0)
        return ks, per, rel

    def analyse(self, y_from=None, y_to=None, names=None, through=None, min_period=None):
        """Loop set, dominance per step and periods for a time span.

        through: only loops through this variable (relative scores among them).
        min_period: periods shorter than this (in time units) are merged into
        their neighbour, so one noisy step does not split a period.
        """
        t = self.m.time
        ka = 1 if y_from is None else max(1, self.ex.k_of(y_from))
        kb = len(t) - 1 if y_to is None else self.ex.k_of(y_to)
        loops = self.strongest_loops(ka, kb)
        if through:
            loops = [c for c in loops if through in c]
        names = names or {}
        if not loops:
            return {"loops": [], "steps": [], "periods": [], "time": [], "dominant": []}
        ks, per, rel = self.scores(loops, ka, kb)
        strength = np.abs(rel).mean(axis=1)
        order = list(np.argsort(-strength))
        loops = [loops[i] for i in order]
        per, rel, strength = per[order], rel[order], strength[order]
        keys = [canonical(c) for c in loops]
        info = []
        for i, c in enumerate(loops):
            pol = "reinforcing" if per[i].sum() > 0 else "balancing"
            info.append({"loop": keys[i], "length": len(c) - 1, "polarity": pol, "share_pct": 100 * float(strength[i]),
                         "peak_pct": 100 * float(np.abs(rel[i]).max()), "name": names.get(keys[i], "")})
        dom = []
        for j in range(len(ks)):
            col = np.abs(rel[:, j])
            if col.sum() == 0:
                dom.append((-1, 0.0, []))
                continue
            srt = np.argsort(-col)
            acc, group = 0.0, []
            for i in srt:
                group.append(int(i))
                acc += col[i]
                if acc >= 0.5:
                    break
            dom.append((int(srt[0]), float(col[srt[0]]), group))
        dt = float(t[1] - t[0]) if len(t) > 1 else 1.0
        min_steps = max(1, int(round((min_period if min_period is not None else 5 * dt) / dt)))
        runs = []
        for j, (i, sh, _) in enumerate(dom):
            if runs and runs[-1][0] == i:
                runs[-1][2] = j
            else:
                runs.append([i, j, j])
        # merge short runs into the previous one (or the next, at the start)
        merged = []
        for r in runs:
            if merged and (r[2] - r[1] + 1) < min_steps:
                merged[-1][2] = r[2]
            elif merged and merged[-1][0] == r[0]:
                merged[-1][2] = r[2]
            else:
                merged.append(list(r))
        if len(merged) > 1 and (merged[0][2] - merged[0][1] + 1) < min_steps:
            merged[1][1] = merged[0][1]
            merged.pop(0)
        periods = []
        for i, a, b in merged:
            seg = [dom[j][1] for j in range(a, b + 1) if dom[j][0] == i]
            periods.append({"from": float(t[ks[a]]), "to": float(t[ks[b]]), "loop": keys[i] if i >= 0 else "",
                            "name": names.get(keys[i], "") if i >= 0 else "",
                            "polarity": ("reinforcing" if per[i, a:b + 1].sum() > 0 else "balancing") if i >= 0 else "",
                            "share_pct": 100 * float(np.mean(seg)) if seg else 0.0})
        pos = np.where(rel > 0, rel, 0).sum(axis=0)
        steps = [{"time": float(t[k]), "loop": keys[d[0]] if d[0] >= 0 else "", "share_pct": 100 * d[1],
                  "polarity": ("reinforcing" if per[d[0], j] > 0 else "balancing") if d[0] >= 0 else "",
                  "reinforcing_pct": 100 * float(pos[j]), "set": " | ".join(keys[i] for i in d[2])}
                 for j, (k, d) in enumerate(zip(ks, dom))]
        return {"loops": info, "steps": steps, "periods": periods}

    def text(self, result, title=None, top=6):
        """Short lines for the assistant and the notebook."""
        m = self.m
        d = time_digits(m.time)
        loops, periods = result["loops"], result["periods"]
        if not loops:
            return [f"No feedback loops found{f' through {title}' if title else ''}."]
        lines = [f"Loop dominance{f' for loops through {title}' if title else ''}: {len(loops)} loop(s) found as strongest paths."]
        lines.append("Which loop dominates when:")
        for p in periods:
            nm = f" ({p['name']})" if p["name"] else ""
            lines.append(f"- {tf(p['from'], d)}-{tf(p['to'], d)}: {p['loop'] or 'no loop active'}{nm}"
                         f"{', ' + p['polarity'] + ', ' + format(p['share_pct'], '.0f') + '% of the strength' if p['loop'] else ''}")
        steps = result.get("steps") or []
        if steps:
            span = steps[-1]["time"] - steps[0]["time"]
            every = 25.0 if span > 100 else 10.0 if span > 40 else max(1.0, span / 4) if span >= 4 else span / 4
            marks, nxt = [], steps[0]["time"]
            for s in steps:
                if s["time"] >= nxt - 1e-9:
                    marks.append(f"{tf(s['time'], d)} {s['reinforcing_pct']:.0f}%")
                    nxt += every
            lines.append("Share of reinforcing loops in all loop strength: " + ", ".join(marks) + ".")
        lines.append("Strongest loops over the whole period:")
        for x in loops[:top]:
            nm = f" ({x['name']})" if x["name"] else ""
            lines.append(f"- {x['loop']}{nm}: {x['polarity']}, average share {x['share_pct']:.0f}%, at most {x['peak_pct']:.0f}%")
        return lines


def short(loop, keep=6):
    """A long loop in a few words: the first variables, an ellipsis, the count."""
    parts = [x.strip() for x in loop.split("->")]
    n = len(parts) - 1
    if n <= keep:
        return loop
    return " -> ".join(parts[:3]) + f" -> … -> {parts[-2]} -> {parts[-1]} ({n} links)"


__all__ = ["Dominance", "short", "fmt"]
