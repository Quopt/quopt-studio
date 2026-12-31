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
"""sim.cases_and_checks — cases that grow until somebody sees them, checks that
look for them, and teams in three lines that work on what comes up, day by day.

Kind `simulation`. The model is data, tables in the `.qs`:

- `threats`: what can go wrong. One row per kind: threat, how (what happens, in
  words), sign (how it shows without a check), weight (how often, against the
  others), opens (the day it starts; empty: it opens when the ones before it pay
  too little), tries_min, tries_max, gap (days between tries), size_min, size_max
  (units per try), value (money per unit), found_after (days until the sign),
  inside (1: by staff; seen by a tip, with tip_days the median time), feeds
  (another threat that happens more when this one succeeds), report (1: a
  confirmed case has to be reported), cap (at most so many units per case, used
  when the constant use_caps is 1) and cap_customers (honest customers a day who
  want more than the cap).
- `checks`: one row per threat: threat, check (its name), department, text (with
  {n} for the size), look_back (days), limit (units in the look-back from which
  it makes a case), live (1: from the start), holds (1: it stops the order or the
  line at once), split (1: the records come from two systems), honest_per_day and
  honest_mean (honest customers it looks at each day and their mean size: an
  exponential spread) and lines (contracts of an honest customer, for what is
  lost when that customer leaves).
- `resources`: the teams: name, line (1, 2 or 3), capacity (people), hours (a
  day per person), at_once (cards per person), wage (per hour), weekend (hours a
  day for urgent cases) and people (names, with commas).
- `constants` (optional): name and value; CONSTANTS below has the names.
- `tasks` (optional): work that comes back: line, title, why, first, every,
  hours, kind (empty, sample or count).
- `places` (optional): region and weight.

A check sees only what a department can see: the units of one case within the
look-back. The hidden truth is used to count losses, and once somebody has
looked into a case. One seeded generator per part of the model (fraud, honest
customers, work, places) makes a change in one part leave the others the same,
so two runs with one seed can be compared.
"""
import datetime
import math
import random

import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema

CONSTANTS = {
    "strict": 0, "build_days": 20, "build_cost": 30000, "adapt_days": 21, "use_caps": 0, "leave_pct": 20, "customer_value": 600,
    "loss_limit": 0, "honest_limit": 0, "improve": 1, "joined": 1, "new_after": 38, "cases_per_day": 0.45, "work_per_case": 100,
    "back_none": 56, "back_part": 29, "sent_back_pct": 35,
}
LINES = {1: "First line", 2: "Second line", 3: "Third line"}
BUILD_NORMAL = 20  # build_cost is the price of a check built in this many working days
KEEP_DONE = 14  # days a finished card stays on the board


def cells(b, name, default):
    if b is None:
        return []
    if name not in b.schema.names:
        return [default] * b.num_rows
    num = not isinstance(default, str)
    out = []
    for v in b[name].tolist():
        if v is None or v == "" or (isinstance(v, float) and math.isnan(v)):
            out.append(default)
        elif num:
            try:
                out.append(float(v))
            except (TypeError, ValueError):
                raise ValueError(f"column {name}: {v!r} is not a number") from None
        else:
            out.append(str(v).strip())
    return out


def rows(b, what, need, defaults):
    if b is None:
        raise ValueError(f"the input {what} is needed")
    for n in need:
        if n not in b.schema.names:
            raise ValueError(f"{what}: the column '{n}' is missing. Columns: {', '.join(b.schema.names)}")
    cols = {k: cells(b, k, d) for k, d in defaults.items()}
    return [dict(zip(cols, v)) for v in zip(*cols.values())]


def constants_of(b):
    c = dict(CONSTANTS)
    if b is not None:
        for n, v in zip(cells(b, "name", ""), cells(b, "value", math.nan)):
            if not n:
                continue
            if n not in c:
                raise ValueError(f"constants: '{n}' is not known. Known: {', '.join(CONSTANTS)}")
            if math.isnan(v):
                raise ValueError(f"constants: '{n}' has no value")
            c[n] = v
    if c["build_days"] < 1:
        raise ValueError("constants: build_days must be 1 or more")
    for n in ("adapt_days", "leave_pct", "loss_limit", "honest_limit", "build_cost", "customer_value", "new_after", "cases_per_day", "work_per_case", "back_none", "back_part", "sent_back_pct"):
        if c[n] < 0:
            raise ValueError(f"constants: {n} cannot be negative")
    return c


def low(t):
    return t if t[:2].isupper() else t[:1].lower() + t[1:]


def poisson(r, mean):
    if mean <= 0:
        return 0
    if mean > 30:
        return max(0, round(r.gauss(mean, math.sqrt(mean))))
    limit, k, p = math.exp(-mean), 0, r.random()
    while p > limit:
        k += 1
        p *= r.random()
    return k


class Case:
    __slots__ = ("id", "k", "start", "plan", "at", "lost", "stopped", "seen", "held", "back", "total", "hoped", "ring", "card", "region", "told", "window", "counted", "closed", "nr")


class Card:
    __slots__ = ("id", "line", "kind", "k", "title", "why", "amount", "need", "done", "col", "born", "due", "owner", "result", "case", "cases", "alerts", "each", "wait", "asked", "holds", "unpaid", "secret", "via", "about", "solved", "closed", "shown", "escalated", "again", "urgent", "check", "nr")

    def __init__(self, **kw):
        for s in self.__slots__:
            setattr(self, s, None)
        self.done, self.col, self.alerts, self.cases, self.result, self.owner = 0.0, "todo", 1, [], "", ""
        for k, v in kw.items():
            setattr(self, k, v)


class Log:
    """Rows of an output, a column at a time."""

    def __init__(self, *cols):
        self.fields = [Field(n, t) for n, t in cols]
        self.cols = [[] for _ in cols]

    def add(self, *row):
        for c, v in zip(self.cols, row):
            c.append(v)

    def batch(self):
        return Batch(Schema(self.fields), {f.name: np.array(c, dtype=float if f.type == NUMBER else object) for f, c in zip(self.fields, self.cols)})


class Model:
    def __init__(self, params, inputs):
        self.p, self.c = params, constants_of(inputs.get("constants"))
        c = self.c
        self.T = rows(inputs.get("threats"), "threats", ("threat",), dict(threat="", how="", sign="something does not add up", weight=1.0, opens=math.nan, tries_min=1.0, tries_max=1.0, gap=1.0, size_min=1.0, size_max=1.0,
                      value=1.0, found_after=45.0, inside=0.0, tip_days=365.0, feeds="", report=0.0, cap=0.0, cap_customers=0.0))
        names = [t["threat"] for t in self.T]
        if not names:
            raise ValueError("threats: add at least one row")
        if len(set(names)) < len(names) or "" in names:
            raise ValueError("threats: every row needs its own name in the column threat")
        ix = {n: i for i, n in enumerate(names)}
        for t in self.T:
            if t["tries_max"] < t["tries_min"] or t["size_max"] < t["size_min"] or t["tries_min"] < 1:
                raise ValueError(f"threats, {t['threat']}: tries and size need a lowest value that is not above the highest, and at least one try")
            if t["feeds"] and t["feeds"] not in ix:
                raise ValueError(f"threats, {t['threat']}: feeds names '{t['feeds']}', which is no threat")
        self.fed_by = {}
        for i, t in enumerate(self.T):
            if t["feeds"]:
                self.fed_by.setdefault(ix[t["feeds"]], []).append(i)
        self.K = [None] * len(self.T)
        for r in rows(inputs.get("checks"), "checks", ("threat", "check"), dict(threat="", check="", department="", text="{n} in a short time", look_back=1.0, limit=1.0, live=0.0, holds=0.0, split=0.0, honest_per_day=0.0, honest_mean=1.0, lines=3.0)):
            if r["threat"] not in ix:
                raise ValueError(f"checks: '{r['threat']}' is no threat. Threats: {', '.join(names)}")
            if r["look_back"] < 1 or r["honest_mean"] <= 0:
                raise ValueError(f"checks, {r['check']}: look_back must be 1 or more and honest_mean above 0")
            self.K[ix[r["threat"]]] = r
        self.R = rows(inputs.get("resources"), "resources", ("name", "line", "capacity"), dict(name="", line=1.0, capacity=1.0, hours=6.0, at_once=3.0, wage=0.0, weekend=0.0, people=""))
        self.team = {}
        for r in self.R:
            if int(r["line"]) not in LINES:
                raise ValueError(f"resources, {r['name']}: line must be 1, 2 or 3")
            if r["capacity"] < 0 or r["capacity"] != int(r["capacity"]):
                raise ValueError(f"resources, {r['name']}: capacity is a whole number of people")
            self.team[int(r["line"])] = r
        if 1 not in self.team:
            raise ValueError("resources: a team of line 1 is needed")
        self.tasks = [] if inputs.get("tasks") is None else rows(inputs["tasks"], "tasks", ("title", "first", "every"), dict(line=2.0, title="", why="", first=0.0, every=28.0, hours=8.0, kind=""))
        for t in self.tasks:
            if t["every"] < 1 or t["kind"] not in ("", "sample", "count", "routine"):
                raise ValueError(f"tasks, {t['title']}: every is 1 day or more, and kind is empty, sample or count")
        P = [] if inputs.get("places") is None else rows(inputs["places"], "places", ("region",), dict(region="", weight=1.0))
        self.places = [p["region"] for p in P]
        self.place_weights = [p["weight"] for p in P]
        seed = int(params.get("seed", 1))
        self.rf, self.rh, self.rw, self.ri, self.rp, self.rc = (random.Random(seed * 1000 + i) for i in range(6))
        self.days = int(params.get("days", 364))
        if self.days < 1:
            raise ValueError("days must be 1 or more")
        try:
            self.first = datetime.date.fromisoformat(str(params.get("start_date") or "2027-01-04"))
        except ValueError:
            raise ValueError("start_date must be a date such as 2027-01-04") from None
        self.money = params.get("currency", "$")
        self.state = ["live" if k and k["live"] else "none" for k in self.K]
        self.since = [0 if s == "live" else None for s in self.state]
        self.until = [None] * len(self.T)
        self.by = ["from the start" if s == "live" else "" for s in self.state]
        # strict: 1 lowers every limit by a quarter, -1 raises it by a quarter
        self.limit = [k["limit"] * (1 - .25 * c["strict"]) if k else math.inf for k in self.K]
        if any(x <= 0 for x in self.limit):
            raise ValueError("constants: strict must stay below 4, and every limit above 0")
        n = len(self.T)
        self.pays, self.confirmed = [1.0] * n, [0] * n
        self.verdict = [[0, 0] for _ in range(n)]
        self.fed = [0.0] * n
        self.outside = [i for i, t in enumerate(self.T) if not t["inside"] and not math.isnan(t["opens"]) and t["opens"] <= 0]
        self.waiting = [i for i, t in enumerate(self.T) if not t["inside"] and i not in self.outside]
        self.inside = [i for i, t in enumerate(self.T) if t["inside"]]
        self.running, self.cases, self.open, self.later, self.lessons = [], [], [], {}, {}
        self.booked, self.hurt, self.alarm, self.raised = [], [], {}, {}
        self.nr = 0  # cases and the cards of honest customers share one row of numbers, so a number does not tell which it is
        self.lastnew, self.due, self.push, self.cid, self.extra, self.skipped, self.faster = 0, 0.0, None, 0, -1, 0, 1.0
        self.missed = [0] * n
        self.unchecked = 0
        self.fading = []
        self.spot = {}
        s, f = STRING, NUMBER
        self.cards = Log(("day", f), ("date", s), ("card", s), ("line", s), ("column", s), ("title", s), ("note", s), ("done", f), ("badge", s), ("owner", s), ("due", s), ("amount", f), ("kind", s), ("mark", s))
        self.log = Log(("day", f), ("date", s), ("line", s), ("text", s))
        self.daily = Log(*[("day", f), ("date", s)], *[(x, f) for x in ("lost", "stopped", "recovered", "wages", "building", "customers", "total_cost", "lost_so_far", "known_so_far", "stopped_so_far", "open_cases", "running", "loss_4_weeks", "honest_4_weeks", "loss_limit", "honest_limit", "live_checks")])
        self.where = Log(("day", f), ("date", s), ("region", s), ("status", s), ("loss", f), ("cases", f), ("what", s))
        self.sum = dict.fromkeys(("lost", "stopped", "recovered", "wages", "building", "customers"), 0.0)
        self.known = 0.0
        self.left = 0
        self.details = params.get("details", True)

    # ---------------------------------------------------------------- small things
    def usd(self, v):
        return f"{self.money}{v / 1e6:.2f}m" if v >= 999500 else f"{self.money}{v / 1000:.0f}k" if v >= 1000 else f"{self.money}{v:.0f}"

    def date(self, d):
        return (self.first + datetime.timedelta(days=int(d))).isoformat()

    def workday(self, d):
        return (self.first.weekday() + d) % 7 < 5

    def say(self, line, text):
        if self.details:
            self.log.add(self.d + 1, self.today, line if isinstance(line, str) else LINES[line], text)

    def after(self, day, fn):
        self.later.setdefault(int(day), []).append(fn)

    def add(self, name, v):
        self.now[name] += v
        self.sum[name] += v

    def card(self, line, kind, need, days=21, amount=0, **kw):
        if line not in self.team:  # nobody in that line: the first line does it
            line = 1
        self.cid += 1
        c = Card(id=self.cid, line=line, kind=kind, need=max(1.0, need), born=self.d, due=self.d + days, amount=amount, **kw)
        c.title = c.title or self.T[c.k]["threat"] + "?"
        if c.case is not None:
            c.cases = [c.case]
            if c.case.card is None:
                c.case.card = c
                c.case.seen = self.d
        if kind in ("case", "tip"):
            c.nr = c.case.nr if c.case is not None else self.number()
        self.open.append(c)
        return c

    def number(self):
        self.nr += 1
        return self.nr

    def effort(self, amount):
        return min(24.0, 5 + amount / 900) * self.c["work_per_case"] / 100 * self.faster

    def leaves(self, chance, lines):
        if self.rc.random() < min(1.0, chance * self.c["leave_pct"] / 100):
            self.add("customers", lines * self.c["customer_value"])
            self.left += 1
            return True
        return False

    # ---------------------------------------------------------------- the threats
    def start(self, k):
        t = self.T[k]
        r = self.ri if t["inside"] else self.rf
        g = Case()
        g.id, g.k, g.start, g.at, g.lost, g.stopped, g.seen, g.held, g.back, g.card, g.told, g.counted, g.closed, g.window = len(self.cases) + 1, k, self.d, 0, 0.0, 0.0, None, None, None, None, False, False, None, []
        n, gap = r.randint(int(t["tries_min"]), int(t["tries_max"])), t["gap"]
        g.plan = [(self.d + int(i * gap), r.uniform(t["size_min"], t["size_max"]) if t["size_max"] > t["size_min"] else t["size_min"], .45 + .1 * r.random()) for i in range(n)]
        if t["value"] >= 100:  # whole things: phones, contracts
            g.plan = [(d, float(round(s)), e) for d, s, e in g.plan]
        g.hoped = sum(p[1] for p in g.plan) * t["value"]
        if self.c["use_caps"] and t["cap"] > 0:
            left, plan = t["cap"], []
            for d, s, e in g.plan:
                if left <= 0:
                    break
                plan.append((d, min(s, left), e))
                left -= s
            g.plan = plan
        g.total = sum(p[1] for p in g.plan) * t["value"]
        old = [x for x in self.running if x.k == k]
        g.ring = r.choice(old).ring if old and r.random() < .3 else g.id
        g.region = self.rp.choices(self.places, self.place_weights)[0] if self.places else ""
        g.nr = self.number()
        self.cases.append(g)
        self.running.append(g)

    def arrive(self):
        c, d, r = self.c, self.d, self.rf
        for k, share in self.lessons.pop(d, []):
            self.pays[k] = .6 * self.pays[k] + .4 * share
        for k in list(self.waiting):
            o = self.T[k]["opens"]
            if not math.isnan(o) and o <= d:
                self.waiting.remove(k)
                self.outside.append(k)
        w = []
        for k in self.outside:
            x = self.T[k]["weight"] * (.06 + self.pays[k] ** 2)
            if k in self.fed_by:
                x *= min(1.8, .3 + sum(self.fed[j] for j in self.fed_by[k]) / 15000)
            w.append(x)
        total = sum(w)
        mean = sum(self.pays[k] * x for k, x in zip(self.outside, w)) / total if total else 0.0
        fresh = [k for k in self.waiting if math.isnan(self.T[k]["opens"])]
        if fresh and ((mean < .62 and d - self.lastnew >= c["new_after"] * .66) or d - self.lastnew >= c["new_after"]):
            k = fresh[0]
            self.waiting.remove(k)
            self.outside.append(k)
            w.append(0)
            self.lastnew, self.due, self.push = d, max(self.due, 1.0), k
            self.say("Outside", f"A new trick starts: {low(self.T[k]['how'] or self.T[k]['threat'])}.")
        self.due += c["cases_per_day"] * (.45 + .85 * mean) * (1 + .3 * d / 364) * (.4 + 1.2 * r.random())
        while self.due >= 1 and self.outside:
            self.due -= 1
            k, self.push = self.push, None
            self.start(r.choices(self.outside, w)[0] if k is None and total > 0 else self.outside[0] if k is None else k)
        for k in self.inside:
            if self.ri.random() < self.T[k]["weight"] / 364 * (.5 if self.state[k] == "live" else 1):
                self.start(k)

    def take(self):
        d, still = self.d, []
        for g in self.running:
            t, k = self.T[g.k], g.k
            while g.at < len(g.plan) and g.plan[g.at][0] <= d:
                _, size, e = g.plan[g.at]
                if g.held is None and self.state[k] == "live":
                    K = self.K[k]
                    g.window.append((d, size if self.c["joined"] or not K["split"] else size * max(e, 1 - e)))
                    while g.window[0][0] <= d - K["look_back"]:
                        g.window.pop(0)
                    n = sum(x[1] for x in g.window)
                    if n >= self.limit[k] and g.seen is None:
                        self.flag(k, n, g)
                if g.held is not None:
                    break
                g.at += 1
                v = size * t["value"]
                g.lost += v
                self.add("lost", v)
                if g.counted or g.seen is not None and g.card is not None and g.card.closed is not None:
                    self.known += v
                if t["feeds"]:
                    self.fed[k] += v
                self.missed[k] += 1
                self.touch(g)
            if g.held is not None:
                g.stopped = g.total - g.lost
                self.add("stopped", g.stopped)
                self.over(g)
            elif g.at >= len(g.plan):
                self.over(g)
            else:
                still.append(g)
        self.running = still

    def over(self, g):
        if not self.T[g.k]["inside"]:
            self.lessons.setdefault(self.d + max(1, int(self.c["adapt_days"])), []).append((g.k, g.lost / g.hoped if g.hoped else 0.0))

    def hold(self, g):
        if g.held is None:
            g.held = self.d
            if g.at >= len(g.plan):
                g.stopped = 0.0

    def book(self, g):
        if not g.counted:
            g.counted = True
            self.known += g.lost
            self.booked.append((self.d, g.lost, g.k))

    def flag(self, k, n, g):
        """A check makes a case, or adds its alert to the open case of the same offenders."""
        K = self.K[k]
        same = g and next((c for c in self.open if c.kind in ("case", "tip") and c.case and (c.case is g or c.case.ring == g.ring and c.k == k)), None)
        if same:
            self.join(same, g)
        else:
            amount = round(n * self.T[k]["value"] * 1.5 / 100) * 100
            c = self.card(1, "case", self.effort(amount), 7 if K["holds"] and amount < 3000 else 14 if amount >= 5000 else 30, amount, k=k, why=K["text"].replace("{n}", f"{round(n):,}"), case=g, holds=bool(K["holds"]), check=True)
            c.urgent = bool(K["holds"]) or amount >= 6000
        if g and K["holds"]:
            self.hold(g)
        if g:
            self.touch(g)

    def join(self, c, g):
        c.alerts += 1
        c.need += 1.5 * self.c["work_per_case"] / 100
        if g not in c.cases:
            c.cases.append(g)
            g.card, g.seen = c, self.d
            self.touch(g)
        if c.done / c.need >= .25:
            self.hold(g)

    def honest(self):
        r = self.rh
        for k, K in enumerate(self.K):
            if K and self.state[k] == "live" and K["honest_per_day"] > 0:
                capped = self.c["use_caps"] and self.T[k]["cap"] > 0
                if capped and self.T[k]["cap"] < self.limit[k]:
                    continue  # nobody can reach the limit any more
                for _ in range(poisson(r, K["honest_per_day"] * math.exp(-self.limit[k] / K["honest_mean"]))):
                    self.flag(k, self.limit[k] - math.log(1 - r.random()) * K["honest_mean"], None)
            if self.c["use_caps"] and self.T[k]["cap"] > 0:
                for _ in range(poisson(self.rc, self.T[k]["cap_customers"])):
                    self.leaves(1.0, (K["lines"] if K else 3) * 1.9)
        if r.random() < .07 and any(not t["inside"] for t in self.T):  # customers who simply do not pay look the same at first
            k = r.choice([i for i, t in enumerate(self.T) if not t["inside"]])
            amount = r.randint(9, 28) * 100
            self.card(1, "case", self.effort(amount), 30, amount, k=k, why="a first bill that nobody pays", unpaid=True)

    def signs(self):
        """Without a check it takes a bill, a complaint or a tip."""
        d = self.d
        for g in self.pending:
            t = self.T[g.k]
            if g.seen is not None or g.told:
                continue
            if t["inside"]:
                if g.at >= len(g.plan) or self.ri.random() >= math.log(2) / max(1.0, t["tip_days"]):
                    continue
            elif d < g.start + t["found_after"]:
                continue
            g.told = True
            same = next((c for c in self.open if c.kind in ("case", "tip") and c.case and c.case.ring == g.ring and c.k == g.k), None)
            if same:
                self.join(same, g)
                continue
            amount = max(1000, round(g.lost * (1.5 if t["inside"] else 1) / 100) * 100)
            c = self.card(2 if t["inside"] else 1, "tip" if t["inside"] else "case", self.effort(amount), 14 if amount >= 5000 else 30, amount, k=g.k, why=t["sign"], case=g, secret=bool(t["inside"]))
            c.urgent = amount >= 6000
            self.touch(g)
        self.pending = [g for g in self.pending if g.seen is None and not g.told and not (self.T[g.k]["inside"] and g.at >= len(g.plan))]

    # ---------------------------------------------------------------- the three lines
    def build(self, k, by):
        if not self.c["improve"] or self.state[k] != "none" or not self.K[k]:
            return
        self.state[k], self.by[k] = "being built", by
        self.add("building", self.c["build_cost"] * (BUILD_NORMAL / self.c["build_days"]) ** .38)
        self.card(1, "build", self.c["build_days"] * 3, int(self.c["build_days"] * 7 / 5) + 21, 60000, k=k, title=f"Build: {low(self.K[k]['check'])}", why=f"{by} saw the pattern", each=3)

    def finding(self, k, title=None, who="Head of the first line", weight="High", days=60):
        if not self.c["improve"] or 3 not in self.team or any(c.kind == "finding" and c.title == title for c in self.open):
            return
        title = title or f"No check for {low(self.T[k]['threat'])}"
        if any(c.kind == "finding" and c.title == title for c in self.open):
            return
        self.say(3, f"Finding ({weight.lower()}): {low(title)}. {who} has {days} days.")
        self.card(3, "finding", 100, days, 30000 if weight == "High" else 10000, k=k, title=title, why=f"{weight}, a plan is agreed", owner=who, solved=None if k is not None else self.d + 35)
        if k is not None:
            self.build(k, "Audit")

    def finish(self, c):
        d, rw = self.d, self.rw
        c.col, c.closed = "done", d
        self.open.remove(c)
        self.fading.append(c)
        K, T = (self.K[c.k], self.T[c.k]) if c.k is not None else (None, None)
        kind = c.kind
        if kind in ("case", "tip"):
            c.result = "Confirmed" if c.case else "Unpaid bill" if c.unpaid else "Honest customer"
            if c.check:
                self.verdict[c.k][0 if c.case else 1] += 1
            if c.case:
                back = 0
                for g in c.cases:
                    self.hold(g)
                    self.book(g)
                    if g.closed is None:
                        g.closed = d
                        u, none, part = rw.random() * 100, self.c["back_none"], self.c["back_part"]
                        g.back = round(g.lost * (0 if u < none else .1 + .5 * rw.random() if u < none + part else 1))
                        back += g.back
                    self.touch(g)
                if back:
                    self.add("recovered", back)
                c.why = ("Dismissed, reported to the police" if kind == "tip" else "Blocked, reported to the police" if c.case.lost >= 5000 else "Blocked") + (f", {self.usd(back)} came back" if back else "")
                self.confirmed[c.k] += len(c.cases)
                busy = {x.kind for x in self.open}
                if T["report"] and "report" not in busy:
                    self.card(2, "report", 12, 10, 70000, k=c.k, title="Who must be told?", why=f"{low(T['threat'])}, there is a legal deadline", each=4, via=1)
                elif not T["report"] and c.case.lost >= 10000 and "large" not in busy:
                    self.card(2, "large", 6, 21, 25000, k=c.k, title="Large loss: what went wrong?", why=f"{low(T['threat'])}, {self.usd(c.case.lost)}", each=2, via=1)
                if self.confirmed[c.k] >= 2:
                    self.build(c.k, "Integrity desk" if kind == "tip" else "The first line")
            elif c.unpaid:
                c.why = "To collections"
            else:
                self.hurt.append(d)
                c.why = "Released" if c.holds else "No action"
                if c.holds and self.leaves(min(2.0, (d - c.born) / 7), K["lines"] if K else 3):
                    c.why += ", the customer left"
                if (d - c.born >= 6 if c.holds else d - c.born >= 14) and sum(x.kind == "complaint" for x in self.open) < 4:
                    self.card(2, "complaint", 5, 14, 5000, k=c.k, title="Complaint of an honest customer", why=f"{'held' if c.holds else 'waited'} for {d - c.born} days", each=2, via=1)
        elif kind == "build":
            c.result = "Built"
            self.say(1, f"The {low(K['check'])} is built and goes to the second line for approval.")
            self.card(2, "review", 10, 14, 50000, k=c.k, title=f"Approve: {low(K['check'])}", why="privacy, fairness and limits", each=2, via=1)
            if self.c["loss_limit"] and sum(v for x, v, k in self.booked if k == c.k and x > d - 56) >= self.c["loss_limit"] * .27:
                k = c.k
                self.state[k], self.since[k], self.until[k] = "live", d + 1, d + 30
                self.say(2, f"The {low(K['check'])} may run for 30 days while the approval is under way, because the losses are high.")
                self.after(d + 30, lambda: self.expire(k))
        elif kind == "review" and not c.again and rw.random() * 100 < self.c["sent_back_pct"]:
            c.result = "Sent back"
            self.say(2, f"The {low(K['check'])} goes back to the first line: it uses more personal data than needed.")
            self.card(1, "rework", 9, 14, 55000, k=c.k, title=f"Change: {low(K['check'])}", why="the second line wants less personal data in it", each=3, via=2)
        elif kind == "review":
            c.result, k = "Approved", c.k
            if self.until[k] is None:
                self.since[k] = d + 1
            self.state[k], self.until[k] = "live", None
            self.say(2, f"The {low(K['check'])} is approved and live.")
            self.after(d + 45, lambda: self.card(2, "test", 14, 21, 20000, k=k, title=f"Test: {low(K['check'])}", why="does it work, and whom does it hit?", each=3))
        elif kind == "rework":
            c.result = "Changed"
            self.card(2, "review", 4, 14, 50000, k=c.k, title=f"Approve: {low(K['check'])}", why="second look", each=2, again=True, via=1)
        elif kind == "limit":
            self.limit[c.k] *= 1.2
            self.raised[c.k] = d
            c.result = "Limit raised"
            self.say(1, f"The first line raised the limit of the {low(K['check'])}.")
        elif kind == "test":
            f, h = self.verdict[c.k]
            if f + h >= 5 and h / (f + h) > .6:
                c.result = "Too strict"
                self.say(2, f"The {low(K['check'])} flagged {h} honest customers in {f + h} cases. Its limit has to go up.")
                self.ease(c.k)
            else:
                c.result = "Works"
                self.say(2, f"The {low(K['check'])} works: {f} of {f + h} closed cases were real.")
        elif kind == "alarm":
            if c.about == "loss":
                c.result, self.extra = "Extra help", d + 28
                self.say(2, "The loss is above the limit. The first line borrows one person for four weeks.")
            else:
                c.result = "Limit to change"
                best = sorted((h - f, k) for k, (f, h) in enumerate(self.verdict) if self.state[k] == "live" and d - self.raised.get(k, -99) > 80 and not any(x.kind == "limit" and x.k == k for x in self.open))
                if best and best[-1][0] > 0:
                    self.say(2, f"Too many honest customers are hit. The limit of the {low(self.K[best[-1][1]]['check'])} has to go up.")
                    self.ease(best[-1][1])
        elif kind == "sample":
            total = sum(self.missed)
            pool = max(1, self.unchecked + total)
            hit, by = 0, {}
            for _ in range(300):
                u = self.ri.random() * pool
                for k, m in enumerate(self.missed):
                    u -= m
                    if u < 0:
                        hit += 1
                        by[k] = by.get(k, 0) + 1
                        break
            c.result = f"{hit} missed"
            self.say(3, f"Audit read 300 files that nobody flagged and found something in {hit}. That points to about {round(hit / 300 * pool)} missed ones.")
            self.missed, self.unchecked = [0] * len(self.T), 0
            top = max(((n, k) for k, n in by.items() if self.state[k] == "none" and self.K[k]), default=None)
            if top and top[0] >= 2:
                self.finding(top[1])
            if self.skipped >= 5 and self.faster == 1:
                self.finding(None, f"{self.skipped} small cases closed without a look", weight="Medium", days=45)
                self.after(d + 30, self.quicker)
        elif kind == "count":
            g = next((g for g in self.running if self.T[g.k]["inside"] and self.ri.random() < .2), None)
            c.result = "Something missing" if g else "All in order"
            if g:
                self.hold(g)
                self.book(g)
                g.seen, g.closed = g.seen if g.seen is not None else d, d
                self.touch(g)
                self.confirmed[g.k] += 1
                self.say(3, f"A surprise count points to {low(self.T[g.k]['threat'])}.")
                self.finding(g.k)
        c.result = c.result or "Done"

    def quicker(self):
        self.faster = .75
        self.say(1, "Case files are filled in automatically: 25% less work per case.")

    def expire(self, k):
        if self.until[k] is not None:
            self.state[k], self.until[k] = "being built", None
            self.say(2, f"The temporary permission for the {low(self.K[k]['check'])} has ended. It stops until it is approved.")

    def ease(self, k):
        self.card(1, "limit", 6, 14, 40000, k=k, title=f"Raise limit: {low(self.K[k]['check'])}", why="too many honest customers", each=3, via=2)

    def follow(self):
        d = self.d
        for c in [c for c in self.open if c.kind == "finding"]:
            live = c.k is not None and self.state[c.k] == "live"
            ready = live and self.until[c.k] is None and d > self.since[c.k] + 6 if c.k is not None else d >= c.solved
            c.col, c.done = "follow", 100 if ready else 90 if live else min(80, (d - c.born) * 2)
            if ready and self.workday(d):
                c.col, c.closed, c.result = "done", d, "Closed, late" if d > c.due else "Closed in time"
                self.open.remove(c)
                self.fading.append(c)
                self.say(3, f"Audit looked again and closed the finding “{low(c.title)}”.")
            elif d == c.due + 1:
                c.escalated = True
                self.say(3, f"The finding “{low(c.title)}” is past its deadline and goes to the audit committee.")

    def work(self, line, hours, urgent=False):
        """People take the largest amount first, work on a few cards at a time and wait for answers."""
        team, d = self.team[line], self.d
        mine = [c for c in self.open if c.line == line and c.kind != "finding" and (not urgent or c.kind == "case" and c.urgent and c.done / c.need < .3)]
        mine.sort(key=lambda c: (-c.amount, c.id))
        busy = 0.0
        for c in mine:
            if c.col == "wait" and c.wait <= d:
                c.col = "doing"
            busy += 1 if c.col == "doing" else .3 if c.col == "wait" else 0  # a waiting card takes little attention
        most = max(1.0, team["at_once"] * team["capacity"])
        names = [x.strip() for x in team["people"].split(",") if x.strip()][:int(team["capacity"])] or [f"Person {i + 1}" for i in range(int(team["capacity"]))] or ["Borrowed"]
        for c in mine:
            if busy >= most:
                break
            if c.col == "todo":
                c.col = "doing"
                busy += 1
                load = [x.owner for x in self.open]
                c.owner = min(names, key=load.count)
        for c in mine:
            if hours <= 0:
                break
            if c.col != "doing":
                continue
            h, was = min(hours, c.each or 4, c.need - c.done), c.done / c.need
            c.done += h
            hours -= h
            p = c.done / c.need
            if was < .25 <= p:
                for g in c.cases:
                    self.hold(g)
            if c.kind in ("case", "tip") and not c.asked and .45 <= p < .999:
                c.asked, c.col, c.wait = True, "wait", d + self.rw.randint(2, 7)
            if c.done >= c.need - 1e-9:
                self.finish(c)
        for c in mine:
            if c.kind == "case" and c.col == "todo" and d - c.born >= 45 and c.amount < 6000:
                c.col, c.result, c.closed = "done", "Closed, no time", d
                self.skipped += 1
                self.open.remove(c)
                self.fading.append(c)

    # ---------------------------------------------------------------- what is written down
    def touch(self, g):
        self.moved[g.id] = g

    def name_of(self, g):
        """(number, text) of a case: once it is seen, the number of its card, which can hold more cases."""
        nr = g.card.nr if g.card is not None else g.nr
        return nr, f"#{nr} {self.T[g.k]['threat']}"

    def note(self, c):
        if c.kind == "tip" and c.col != "done":
            title, why = "Confidential report", "Only the integrity desk can open this"
        else:
            title = f"Tip: {low(self.T[c.k]['threat'])}" if c.kind == "tip" else c.title
            why = f"{c.alerts} alerts, first: {c.why}" if c.alerts > 1 and c.col != "done" else c.why or ""
            why = why[:1].upper() + why[1:]
        if c.nr:  # the same number stands at the circle on the map
            title = f"#{c.nr} {title}"
        p = min(100, round(c.done / c.need * 100)) if c.kind != "finding" else c.done
        if c.col == "done":
            col, p = ("Closed" if c.line == 3 else "Done"), 100
        elif c.line == 3:
            col = "Follow-up of findings" if c.kind == "finding" else "Plan" if p < 12 else "Fieldwork" if p < 75 else "Report"
        else:
            col = {"todo": "To do", "doing": "Working on it", "wait": "Waiting for an answer"}[c.col]
        now = (col, p, title, why, c.owner)
        if c.shown == now:
            return
        c.shown = now
        self.cards.add(self.d + 1, self.today, str(c.id), LINES[c.line], col, title, why, float(p), c.result if c.col == "done" else "", c.owner, self.date(c.due), float(c.amount) if c.kind in ("case", "tip") and not (c.kind == "tip" and c.col != "done") else math.nan,
                       {"case": "Case", "tip": "Tip", "finding": "Finding"}.get(c.kind, "Improvement" if c.kind in ("build", "review", "rework", "limit") else "Task"), "Improvement" if c.kind in ("build", "review", "rework", "limit") else "")

    def write(self):
        for c in self.open:
            self.note(c)
        keep = []
        for c in self.fading:
            self.note(c)
            if self.d - c.closed >= KEEP_DONE:  # an empty column takes the card off the board
                self.cards.add(self.d + 1, self.today, str(c.id), LINES[c.line], "", c.title or "", "", 100.0, c.result, c.owner, self.date(c.due), math.nan, "", "")
            else:
                keep.append(c)
        self.fading = keep
        if self.places:
            was = set()
            for g in self.moved.values():
                old = self.spot.get(g.id)
                new = None if g.closed is not None else (g.region, "Seen, on a board" if g.seen is not None else "Nobody has seen it", g.lost, self.name_of(g))
                for x in (old, new):
                    if x:
                        was.add(x[:2])
                if old:
                    t = self.tot[old[:2]]
                    t[0] -= old[2]
                    t[1] -= 1
                    del t[2][g.id]
                if new:
                    t = self.tot.setdefault(new[:2], [0.0, 0, {}])
                    t[0] += new[2]
                    t[1] += 1
                    t[2][g.id] = new[3]
                    self.spot[g.id] = new
                else:
                    self.spot.pop(g.id, None)
            for key in sorted(was):
                v, n, names = self.tot[key]
                self.where.add(self.d + 1, self.today, key[0], key[1], round(v, 2) if n else 0.0, n, "\n".join(t for _, t in sorted(set(names.values()))))

    def run(self, ctx=None):
        self.pending, self.tot = [], {}
        last = -99
        for d in range(self.days):
            self.d, self.today, self.moved = d, self.date(d), {}
            self.now = dict.fromkeys(self.sum, 0.0)
            for fn in self.later.pop(d, []):
                fn()
            n = len(self.cases)
            self.unchecked += 150
            self.honest()
            self.arrive()
            self.pending.extend(self.cases[n:])
            self.take()
            self.signs()
            for t in self.tasks:
                if d >= t["first"] and (d - int(t["first"])) % int(t["every"]) == 0:
                    self.card(int(t["line"]), t["kind"] or "routine", t["hours"], 28, 12000, title=t["title"], why=t["why"], each=3 if t["kind"] else 2)
            wages = 0.0
            if self.workday(d):
                for line, r in self.team.items():
                    people = r["capacity"] + (1 if line == 1 and d <= self.extra else 0)
                    self.work(line, people * r["hours"])
                    wages += people * r["hours"] * r["wage"]
            else:
                for line, r in self.team.items():
                    if r["weekend"] > 0:
                        self.work(line, r["weekend"], urgent=True)
                        wages += r["weekend"] * r["wage"]
            self.add("wages", wages)
            # two limits over four weeks; above one of them the second line has to act
            self.booked = [b for b in self.booked if b[0] > d - 56]
            self.hurt = [x for x in self.hurt if x > d - 28]
            loss, honest = sum(b[1] for b in self.booked if b[0] > d - 28), len(self.hurt)
            for about, v, limit in (("loss", loss, self.c["loss_limit"]), ("honest", honest, self.c["honest_limit"])):
                if limit and self.c["improve"] and v > limit and d - self.alarm.get(about, -99) >= 42:
                    self.alarm[about] = d
                    self.card(2, "alarm", 6, 7, 65000, title="Limit passed: loss" if about == "loss" else "Limit passed: honest customers", why=f"{self.usd(v) if about == 'loss' else v} in four weeks, the limit is {self.usd(limit) if about == 'loss' else round(limit)}", about=about, each=3)
            self.follow()
            if self.details:
                self.write()
                s = self.sum
                self.daily.add(d + 1, self.today, *[self.now[k] for k in ("lost", "stopped", "recovered", "wages", "building", "customers")], s["lost"] - s["recovered"] + s["wages"] + s["building"] + s["customers"], s["lost"], self.known, s["stopped"],
                               sum(c.kind == "case" for c in self.open), len(self.running), loss, honest, self.c["loss_limit"] or math.nan, self.c["honest_limit"] or math.nan, sum(x == "live" for x in self.state))
                if ctx is not None and hasattr(ctx, "report") and d - last >= 50:
                    last = d
                    ctx.report(steps_done=d, steps_total=self.days)

    def tables(self):
        s = self.sum
        total = s["lost"] - s["recovered"] + s["wages"] + s["building"] + s["customers"]
        out = Log(*[(k, NUMBER) for k in ("lost", "recovered", "wages", "building", "customers", "total_cost", "stopped", "cases", "honest_cases", "customers_left", "checks_live", "not_seen")])
        out.add(s["lost"], s["recovered"], s["wages"], s["building"], s["customers"], total, s["stopped"], len(self.cases), sum(h for _, h in self.verdict), self.left, sum(x == "live" for x in self.state), sum(g.lost for g in self.cases if g.seen is None))
        res = {"summary": out.batch()}
        if not self.details:
            return res
        checks = Log(("threat", STRING), ("what_happens", STRING), ("by", STRING), ("check", STRING), ("department", STRING), ("state", STRING), ("live_since_day", NUMBER), ("pattern_seen_by", STRING), ("cases", NUMBER), ("lost", NUMBER), ("stopped", NUMBER), ("real_cases_flagged", NUMBER), ("honest_cases_flagged", NUMBER))
        for k, t in enumerate(self.T):
            g = [x for x in self.cases if x.k == k]
            K = self.K[k]
            checks.add(t["threat"], t["how"], "Staff" if t["inside"] else "Outsiders", K["check"] if K else "", K["department"] if K else "", {"none": "no check"}.get(self.state[k], "temporary permission" if self.until[k] is not None else self.state[k]),
                       self.since[k] + 1 if self.state[k] == "live" else math.nan, self.by[k], len(g), sum(x.lost for x in g), sum(x.stopped for x in g), *self.verdict[k])
        cases = Log(("case", NUMBER), ("threat", STRING), ("region", STRING), ("start_day", NUMBER), ("seen_day", NUMBER), ("closed_day", NUMBER), ("lost", NUMBER), ("stopped", NUMBER), ("recovered", NUMBER), ("number", NUMBER))
        day = lambda x: math.nan if x is None else x + 1  # noqa: E731
        for g in self.cases:
            cases.add(g.id, self.T[g.k]["threat"], g.region, g.start + 1, day(g.seen), day(g.closed), g.lost, g.stopped, g.back or 0, self.name_of(g)[0])
        return {"days": self.daily.batch(), "cards": self.cards.batch(), "places": self.where.batch(), "cases": cases.batch(), "checks": checks.batch(), "log": self.log.batch(), **res}


def simulate(params, ctx, inputs=None):
    m = Model(params, inputs or {})
    m.run(ctx)
    return m.tables()
