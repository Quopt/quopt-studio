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
"""sim.world3 1.0.0: World3 rebuilt as a Quopt Studio model (ADR-0020).

World3 is the system dynamics model of *Dynamics of Growth in a Finite World*
(Meadows et al., 1974). This file is Quopt Studio's own implementation, written
from the published model structure (the DYNAMO equations in the book). No
code of PyWorld3 is used; PyWorld3 only serves as a reference in the tests.

What is code and what is data
- Code (this file): the equations of the five sectors and a small engine that
  steps them through time.
- Data (the model file world3.qs, ADR-0019): the 65 constants and the 46 lookup
  tables. They reach this module as two tables, `constants` and `tables`, from
  the steps that read them. A scenario changes data, never code.

Numerics, chosen so that the standard run equals the reference run
(WORLD3_VALIDATION W1)
- Euler steps of `dt` years. A level at step k is the level at k-1 plus dt
  times its net rate at k-1.
- SMOOTH (first order) and DLINF3 (third-order information delay) start at
  their input and follow it with the input of the previous step.
- DELAY3 (third-order material delay, persistent pollution) starts with each of
  its three stages holding the input value as a stock, so its outflow starts at
  3/delay times the input, as the reference does.
- All delays are computed as the rates leaving their stages, with the delay
  time of the step being computed. This matters only when a delay time
  changes during the run (PPTD and ALAI after the policy year).
- Three smoothed levels feed back into their own input at the first step:
  agricultural inputs (AI), perceived food ratio (PFR) and the delayed labour
  utilisation fraction (LUFD). At t0 the auxiliaries use their published
  initial values (AI 5e9, PFR 1, LUFD 1); the stored value at t0 is then the
  input, as for every other smooth (and CUF at t0 is reported from it).
- Lookup tables interpolate linearly and hold their end values outside the
  table (DYNAMO TABHL).
- A switch "x2 after the policy year" uses the second value when
  time > switch year.

The sectors are coupled in every time step, so they are computed together
(ADR-0020). Each sector still has its own result table.
"""
import math

import numpy as np

from qstudio.table import NUMBER, Batch, Field, Schema

SECTORS = ("population", "capital", "agriculture", "pollution", "resource")

# Variables per sector, in a fixed order (also the column order of the results).
SECTOR_VARIABLES = {
    "population": [
        "pop", "p1", "p2", "p3", "p4", "d1", "d2", "d3", "d4", "mat1", "mat2", "mat3", "m1", "m2", "m3", "m4",
        "d", "cdr", "b", "cbr", "le", "lmf", "hsapc", "ehspc", "lmhs", "lmhs1", "lmhs2", "fpu", "cmi", "lmc", "lmp",
        "tf", "mtf", "fm", "dtf", "cmple", "ple", "dcfs", "sfsn", "diopc", "frsn", "fie", "aiopc", "nfc", "fsafc",
        "fcapc", "fcfpc", "fce",
    ],
    "capital": [
        "io", "iopc", "ic", "icir", "icdr", "icor", "alic", "fioai", "fioac", "fioacc", "fioacv", "sc", "scir", "scdr",
        "alsc", "scor", "so", "sopc", "isopc", "isopc1", "isopc2", "fioas", "fioas1", "fioas2", "j", "pjis", "jpicu",
        "pjss", "jpscu", "pjas", "jph", "lf", "luf", "lufd", "cuf",
    ],
    "agriculture": [
        "al", "pal", "lfc", "f", "fpc", "ifpc", "ifpc1", "ifpc2", "tai", "fioaa", "fioaa1", "fioaa2", "ldr", "dcph",
        "cai", "ai", "alai", "aiph", "lymc", "ly", "lyf", "lymap", "lymap1", "lymap2", "fiald", "mpld", "mpai",
        "mlymc", "all", "llmy", "llmy1", "llmy2", "ler", "uilpc", "uilr", "lrui", "uil", "lfert", "lfdr", "lfd",
        "lfr", "lfrt", "falm", "fr", "pfr",
    ],
    "pollution": ["ppol", "ppolx", "ppgr", "ppgio", "ppgao", "ppgf", "pptd", "ppapr", "ppasr", "ahl", "ahlm"],
    "resource": ["nr", "nrfr", "nrur", "nruf", "pcrum", "fcaor", "fcaor1", "fcaor2"],
}
VARIABLES = [v for s in SECTORS for v in SECTOR_VARIABLES[s]]
SECTOR_OF = {v: s for s, vs in SECTOR_VARIABLES.items() for v in vs}

# Constants whose value only matters after the policy year (checkpoints, ADR-0014).
POST_PYEAR = frozenset({"icor2", "scor2", "alic2", "alsc2", "fioac2", "alai2", "lyf2", "pptd2", "nruf2", "ppgf2"})

# Initial values used for the first time step only (see the module notes).
FIRST_STEP = {"ai": 5e9, "pfr": 1.0, "lufd": 1.0}


class _Table:
    __slots__ = ("x", "y")

    def __init__(self, x, y):
        self.x = np.asarray(x, dtype=float)
        self.y = np.asarray(y, dtype=float)
        if len(self.x) < 2 or len(self.x) != len(self.y) or np.any(np.diff(self.x) <= 0):
            raise ValueError("a lookup table needs at least two points with increasing x")

    def __call__(self, v):
        x, y = self.x, self.y
        if v <= x[0]:
            return float(y[0])
        if v >= x[-1]:
            return float(y[-1])
        i = int(np.searchsorted(x, v)) - 1
        return float(y[i] + (y[i + 1] - y[i]) * (v - x[i]) / (x[i + 1] - x[i]))


def read_constants(batch):
    """{name: value} from a table with columns `name` and `value`."""
    return {str(n): float(v) for n, v in zip(batch["name"], batch["value"])}


def read_tables(batch):
    """{table name: lookup} from a long table with columns `table`, `x`, `y` (points in x order)."""
    pts = {}
    for t, x, y in zip(batch["table"], batch["x"], batch["y"]):
        pts.setdefault(str(t).upper(), ([], []))
        pts[str(t).upper()][0].append(float(x))
        pts[str(t).upper()][1].append(float(y))
    return {k: _Table(*v) for k, v in pts.items()}


class Run:
    """One World3 run. `values[name]` is a NumPy array over time."""

    def __init__(self, constants, tables, year_min=1900, year_max=2100, dt=0.5, pyear=1975, iphst=1940):
        self.c = dict(constants)
        self.t = tables
        self.dt = float(dt)
        self.pyear, self.iphst = float(pyear), float(iphst)
        self.n = int(round((year_max - year_min) / dt)) + 1
        self.time = year_min + np.arange(self.n) * self.dt
        self.values = {v: np.full(self.n, np.nan) for v in VARIABLES}
        self._busy = set()
        self.k = 0
        self._delays = {}
        self.aux = self._equations()

    # -------------------------------------------------------------- helpers
    def clip(self, after, before, year, k):
        """DYNAMO CLIP: `after` once time has passed the switch year, else `before`."""
        return after() if self.time[k] > year else before()

    def tab(self, name, x):
        try:
            return self.t[name.upper()](x)
        except KeyError:
            raise ValueError(f"lookup table {name.upper()} is missing from the tables data") from None

    def g(self, name, k):
        v = self.values[name][k]
        if not math.isnan(v):
            return v
        if k == 0 and name in FIRST_STEP and name not in self.aux:
            return FIRST_STEP[name]
        if name in self._busy:
            raise RuntimeError(f"equation loop at {name}")
        self._busy.add(name)
        try:
            v = self.aux[name](k)
        finally:
            self._busy.discard(name)
        self.values[name][k] = v
        return v

    # ------------------------------------------------------------ equations
    def _equations(self):
        c, g, tab, clip = self.c, self.g, self.tab, self.clip
        py, hs = self.pyear, self.iphst
        e = {}
        # ---- population: four age cohorts (0-14, 15-44, 45-64, 65+)
        for i, (span, nxt) in enumerate([(15, "mat1"), (30, "mat2"), (20, "mat3"), (None, None)], start=1):
            e[f"m{i}"] = (lambda i: lambda k: tab(f"m{i}", g("le", k)))(i)
            e[f"d{i}"] = (lambda i: lambda k: g(f"p{i}", k) * g(f"m{i}", k))(i)
            if span:
                e[nxt] = (lambda i, span: lambda k: g(f"p{i}", k) * (1 - g(f"m{i}", k)) / span)(i, span)
        e["pop"] = lambda k: g("p1", k) + g("p2", k) + g("p3", k) + g("p4", k)
        # Total deaths and the crude rates report the flow of the last time step
        # (DYNAMO's JK convention): deaths and births of step k-1 per population at k.
        last = lambda k: k - 1 if k else 0  # noqa: E731
        e["d"] = lambda k: sum(g(f"d{i}", last(k)) for i in (1, 2, 3, 4))
        e["cdr"] = lambda k: 1000 * g("d", k) / g("pop", k)
        e["le"] = lambda k: c["len"] * g("lmf", k) * g("lmhs", k) * g("lmp", k) * g("lmc", k)
        e["lmf"] = lambda k: tab("lmf", g("fpc", k) / c["sfpc"])
        e["hsapc"] = lambda k: tab("hsapc", g("sopc", k))
        e["lmhs1"] = lambda k: tab("lmhs1", g("ehspc", k))
        e["lmhs2"] = lambda k: tab("lmhs2", g("ehspc", k))
        e["lmhs"] = lambda k: clip(lambda: g("lmhs2", k), lambda: g("lmhs1", k), hs, k)
        e["fpu"] = lambda k: tab("fpu", g("pop", k))
        e["cmi"] = lambda k: tab("cmi", g("iopc", k))
        e["lmc"] = lambda k: 1 - g("cmi", k) * g("fpu", k)
        e["lmp"] = lambda k: tab("lmp", g("ppolx", k))
        e["b"] = lambda k: clip(lambda: g("d", k), lambda: g("tf", k) * g("p2", k) * 0.5 / c["rlt"], c["pet"], k)
        e["cbr"] = lambda k: 1000 * g("b", last(k)) / g("pop", k)
        e["tf"] = lambda k: min(g("mtf", k), g("mtf", k) * (1 - g("fce", k)) + g("dtf", k) * g("fce", k))
        e["mtf"] = lambda k: c["mtfn"] * g("fm", k)
        e["fm"] = lambda k: tab("fm", g("le", k))
        e["dtf"] = lambda k: g("dcfs", k) * g("cmple", k)
        e["cmple"] = lambda k: tab("cmple", g("ple", k))
        e["dcfs"] = lambda k: clip(lambda: 2.0, lambda: c["dcfsn"] * g("frsn", k) * g("sfsn", k), c["zpgt"], k)
        e["sfsn"] = lambda k: tab("sfsn", g("diopc", k))
        e["frsn"] = lambda k: tab("frsn", g("fie", k))
        e["fie"] = lambda k: (g("iopc", k) - g("aiopc", k)) / g("aiopc", k)
        e["nfc"] = lambda k: g("mtf", k) / g("dtf", k) - 1
        e["fsafc"] = lambda k: tab("fsafc", g("nfc", k))
        e["fcapc"] = lambda k: g("fsafc", k) * g("sopc", k)
        e["fce"] = lambda k: clip(lambda: 1.0, lambda: tab("fce_toclip", g("fcfpc", k)), c["fcest"], k)
        # ---- capital: industry, services, jobs
        e["io"] = lambda k: g("ic", k) * (1 - g("fcaor", k)) * g("cuf", k) / g("icor", k)
        e["iopc"] = lambda k: g("io", k) / g("pop", k)
        e["icor"] = lambda k: clip(lambda: c["icor2"], lambda: c["icor1"], py, k)
        e["alic"] = lambda k: clip(lambda: c["alic2"], lambda: c["alic1"], py, k)
        e["icdr"] = lambda k: g("ic", k) / g("alic", k)
        e["icir"] = lambda k: g("io", k) * g("fioai", k)
        e["fioai"] = lambda k: 1 - g("fioaa", k) - g("fioas", k) - g("fioac", k)
        e["fioacc"] = lambda k: clip(lambda: c["fioac2"], lambda: c["fioac1"], py, k)
        e["fioacv"] = lambda k: tab("fioacv", g("iopc", k) / c["iopcd"])
        e["fioac"] = lambda k: clip(lambda: g("fioacv", k), lambda: g("fioacc", k), c["iet"], k)
        e["isopc1"] = lambda k: tab("isopc1", g("iopc", k))
        e["isopc2"] = lambda k: tab("isopc2", g("iopc", k))
        e["isopc"] = lambda k: clip(lambda: g("isopc2", k), lambda: g("isopc1", k), py, k)
        e["fioas1"] = lambda k: tab("fioas1", g("sopc", k) / g("isopc", k))
        e["fioas2"] = lambda k: tab("fioas2", g("sopc", k) / g("isopc", k))
        e["fioas"] = lambda k: clip(lambda: g("fioas2", k), lambda: g("fioas1", k), py, k)
        e["scir"] = lambda k: g("io", k) * g("fioas", k)
        e["alsc"] = lambda k: clip(lambda: c["alsc2"], lambda: c["alsc1"], py, k)
        e["scdr"] = lambda k: g("sc", k) / g("alsc", k)
        e["scor"] = lambda k: clip(lambda: c["scor2"], lambda: c["scor1"], py, k)
        e["so"] = lambda k: g("sc", k) * g("cuf", k) / g("scor", k)
        e["sopc"] = lambda k: g("so", k) / g("pop", k)
        e["jpicu"] = lambda k: tab("jpicu", g("iopc", k))
        e["pjis"] = lambda k: g("ic", k) * g("jpicu", k)
        e["jpscu"] = lambda k: tab("jpscu", g("sopc", k))
        e["pjss"] = lambda k: g("sc", k) * g("jpscu", k)
        e["jph"] = lambda k: tab("jph", g("aiph", k))
        e["pjas"] = lambda k: g("jph", k) * g("al", k)
        e["j"] = lambda k: g("pjis", k) + g("pjas", k) + g("pjss", k)
        e["lf"] = lambda k: (g("p2", k) + g("p3", k)) * c["lfpf"]
        e["luf"] = lambda k: g("j", k) / g("lf", k)
        e["cuf"] = lambda k: tab("cuf", g("lufd", k))
        # ---- agriculture: land, food, fertility of the land
        e["lfc"] = lambda k: g("al", k) / c["palt"]
        e["f"] = lambda k: g("ly", k) * g("al", k) * c["lfh"] * (1 - c["pl"])
        e["fpc"] = lambda k: g("f", k) / g("pop", k)
        e["ifpc1"] = lambda k: tab("ifpc1", g("iopc", k))
        e["ifpc2"] = lambda k: tab("ifpc2", g("iopc", k))
        e["ifpc"] = lambda k: clip(lambda: g("ifpc2", k), lambda: g("ifpc1", k), py, k)
        e["tai"] = lambda k: g("io", k) * g("fioaa", k)
        e["fioaa1"] = lambda k: tab("fioaa1", g("fpc", k) / g("ifpc", k))
        e["fioaa2"] = lambda k: tab("fioaa2", g("fpc", k) / g("ifpc", k))
        e["fioaa"] = lambda k: clip(lambda: g("fioaa2", k), lambda: g("fioaa1", k), py, k)
        e["ldr"] = lambda k: g("tai", k) * g("fiald", k) / g("dcph", k)
        e["dcph"] = lambda k: tab("dcph", g("pal", k) / c["palt"])
        e["cai"] = lambda k: g("tai", k) * (1 - g("fiald", k))
        e["alai"] = lambda k: clip(lambda: c["alai2"], lambda: c["alai1"], py, k)
        e["aiph"] = lambda k: g("ai", k) * (1 - g("falm", k)) / g("al", k)
        e["lymc"] = lambda k: tab("lymc", g("aiph", k))
        e["ly"] = lambda k: g("lyf", k) * g("lfert", k) * g("lymc", k) * g("lymap", k)
        e["lyf"] = lambda k: clip(lambda: c["lyf2"], lambda: c["lyf1"], py, k)
        e["lymap1"] = lambda k: tab("lymap1", g("io", k) / c["io70"])
        e["lymap2"] = lambda k: tab("lymap2", g("io", k) / c["io70"])
        e["lymap"] = lambda k: clip(lambda: g("lymap2", k), lambda: g("lymap1", k), py, k)
        e["fiald"] = lambda k: tab("fiald", g("mpld", k) / g("mpai", k))
        e["mpld"] = lambda k: g("ly", k) / (g("dcph", k) * c["sd"])
        e["mpai"] = lambda k: g("alai", k) * g("ly", k) * g("mlymc", k) / g("lymc", k)
        e["mlymc"] = lambda k: tab("mlymc", g("aiph", k))
        e["llmy1"] = lambda k: tab("llmy1", g("ly", k) / c["ilf"])
        e["llmy2"] = lambda k: tab("llmy2", g("ly", k) / c["ilf"])
        e["llmy"] = lambda k: clip(lambda: g("llmy2", k), lambda: g("llmy1", k), py, k)
        e["all"] = lambda k: c["alln"] * g("llmy", k)
        e["ler"] = lambda k: g("al", k) / g("all", k)
        e["uilpc"] = lambda k: tab("uilpc", g("iopc", k))
        e["uilr"] = lambda k: g("uilpc", k) * g("pop", k)
        e["lrui"] = lambda k: max(0.0, g("uilr", k) - g("uil", k)) / c["uildt"]
        e["lfdr"] = lambda k: tab("lfdr", g("ppolx", k))
        e["lfd"] = lambda k: g("lfert", k) * g("lfdr", k)
        e["lfrt"] = lambda k: tab("lfrt", g("falm", k))
        e["lfr"] = lambda k: (c["ilf"] - g("lfert", k)) / g("lfrt", k)
        e["falm"] = lambda k: tab("falm", g("pfr", k))
        e["fr"] = lambda k: g("fpc", k) / c["sfpc"]
        # ---- persistent pollution
        e["ppgio"] = lambda k: g("pcrum", k) * g("pop", k) * c["frpm"] * c["imef"] * c["imti"]
        e["ppgao"] = lambda k: g("aiph", k) * g("al", k) * c["fipm"] * c["amti"]
        e["ppgf"] = lambda k: clip(lambda: c["ppgf2"], lambda: c["ppgf1"], py, k)
        e["ppgr"] = lambda k: (g("ppgio", k) + g("ppgao", k)) * g("ppgf", k)
        e["pptd"] = lambda k: clip(lambda: c["pptd2"], lambda: c["pptd1"], py, k)
        e["ppolx"] = lambda k: g("ppol", k) / c["ppol70"]
        e["ahlm"] = lambda k: tab("ahlm", g("ppolx", k))
        e["ahl"] = lambda k: c["ahl70"] * g("ahlm", k)
        e["ppasr"] = lambda k: g("ppol", k) / (1.4 * g("ahl", k))
        # ---- nonrenewable resources
        e["nruf"] = lambda k: clip(lambda: c["nruf2"], lambda: c["nruf1"], py, k)
        e["pcrum"] = lambda k: tab("pcrum", g("iopc", k))
        e["nrur"] = lambda k: g("pop", k) * g("pcrum", k) * g("nruf", k)
        e["nrfr"] = lambda k: g("nr", k) / c["nri"]
        e["fcaor1"] = lambda k: tab("fcaor1", g("nrfr", k))
        e["fcaor2"] = lambda k: tab("fcaor2", g("nrfr", k))
        e["fcaor"] = lambda k: clip(lambda: g("fcaor2", k), lambda: g("fcaor1", k), py, k)
        return e

    # Levels: (initial value, net rate). Rates are read at the previous step.
    LEVELS = {
        "p1": ("p1i", lambda g, k: g("b", k) - g("d1", k) - g("mat1", k)),
        "p2": ("p2i", lambda g, k: g("mat1", k) - g("d2", k) - g("mat2", k)),
        "p3": ("p3i", lambda g, k: g("mat2", k) - g("d3", k) - g("mat3", k)),
        "p4": ("p4i", lambda g, k: g("mat3", k) - g("d4", k)),
        "ic": ("ici", lambda g, k: g("icir", k) - g("icdr", k)),
        "sc": ("sci", lambda g, k: g("scir", k) - g("scdr", k)),
        "al": ("ali", lambda g, k: g("ldr", k) - g("ler", k) - g("lrui", k)),
        "pal": ("pali", lambda g, k: -g("ldr", k)),
        "uil": ("uili", lambda g, k: g("lrui", k)),
        "lfert": ("lferti", lambda g, k: g("lfr", k) - g("lfd", k)),
        "ppol": ("ppoli", lambda g, k: g("ppapr", k) - g("ppasr", k)),
        "nr": ("nri", lambda g, k: -g("nrur", k)),
    }
    # Delays: kind, input, delay time (constant name or variable).
    DELAYS = {
        "ehspc": ("smooth", "hsapc", "hsid"),
        "aiopc": ("smooth", "iopc", "ieat"),
        "lufd": ("smooth", "luf", "lufdt"),
        "pfr": ("smooth", "fr", "fspd"),
        "ai": ("smooth", "cai", "alai"),
        "diopc": ("dlinf3", "iopc", "sad"),
        "ple": ("dlinf3", "le", "lpd"),
        "fcfpc": ("dlinf3", "fcapc", "hsid"),
        "ppapr": ("delay3", "ppgr", "pptd"),
    }

    def _delay_time(self, d, k):
        return self.c[d] if d in self.c else self.g(d, k)

    def step(self, k):
        """Fill every variable at step k (levels first, then the rest)."""
        g, dt = self.g, self.dt
        if k == 0:
            for name, (init, _) in self.LEVELS.items():
                self.values[name][0] = self.c[init]
        else:
            for name, (_, rate) in self.LEVELS.items():
                self.values[name][k] = self.values[name][k - 1] + dt * rate(g, k - 1)
            for name, (kind, inp, d) in self.DELAYS.items():
                # Every delay is written as the rates leaving its stages; the
                # delay time is the one of the step being computed.
                st = self._delays[name]
                x, f = g(inp, k - 1), dt / self._delay_time(d, k)
                if kind == "smooth":
                    st[0] += f * (x - st[0])
                else:  # dlinf3 and delay3: three stages of a third of the delay
                    a, b2, c3 = st
                    st[0] = a + 3 * f * (x - a)
                    st[1] = b2 + 3 * f * (a - b2)
                    st[2] = c3 + 3 * f * (b2 - c3)
                self.values[name][k] = st[-1]
        if k == 0:
            # Delays without a first-step value start at their input.
            for name, (kind, inp, d) in self.DELAYS.items():
                if name in FIRST_STEP:
                    continue
                x = g(inp, 0)
                if kind == "delay3":
                    r = x * 3 / self._delay_time(d, 0)
                    self._delays[name] = [r, r, r]
                    self.values[name][0] = r
                else:
                    self._delays[name] = [x] * (1 if kind == "smooth" else 3)
                    self.values[name][0] = x
        for name in VARIABLES:
            g(name, k)
        if k == 0:
            for name in FIRST_STEP:
                x = g(self.DELAYS[name][1], 0)
                self._delays[name] = [x]
                self.values[name][0] = x
            # The reference reports capacity utilisation at t0 from the settled LUFD.
            self.values["cuf"][0] = self.aux["cuf"](0)
        self.k = k

    def run(self, until=None, progress=None, every=20):
        last = self.n - 1 if until is None else until
        first = 0 if math.isnan(self.values["pop"][0]) else self.k + 1
        for k in range(first, last + 1):
            self.step(k)
            if progress and k % every == 0:
                progress(k, self.n)
        return self

    # -------------------------------------------------------- checkpoints
    def snapshot(self):
        return {"k": self.k, "values": {n: a[: self.k + 1].copy() for n, a in self.values.items()},
                "delays": {n: list(s) for n, s in self._delays.items()}}

    def restore(self, snap):
        k = snap["k"]
        for n, a in snap["values"].items():
            self.values[n][: k + 1] = a
        self._delays = {n: list(s) for n, s in snap["delays"].items()}
        self.k = k


# Delay outputs and the variable each one follows (qstudio.explain).
DELAYS_OF = {name: inp for name, (_, inp, _) in Run.DELAYS.items()}


# ---------------------------------------------------------------- pipeline entry
# Checkpoints (ADR-0014): runs that share everything before the policy year
# share their past. The state at the last step at or before pyear is kept in
# the Worker's memory; a later run with the same past starts from it. A
# checkpoint never changes a result, only the time a run takes.
CHECKPOINT_SLOTS = 8
CHECKPOINTS_ENABLED = True
_checkpoints = {}  # key -> snapshot, oldest first


class _Store:
    """The checkpoint slots, shared with sim.world3_solve (world3_solve.py)."""

    slots = _checkpoints

    @property
    def enabled(self):
        return CHECKPOINTS_ENABLED


def checkpoint_store():
    return _Store()


def _fingerprint(obj):
    import hashlib
    import json

    return hashlib.sha256(json.dumps(obj, sort_keys=True, default=float).encode()).hexdigest()


def _checkpoint_key(p, consts, tables):
    pre = {k: v for k, v in consts.items() if k not in POST_PYEAR}
    tabs = {k: [t.x.tolist(), t.y.tolist()] for k, t in tables.items()}
    return _fingerprint({"run": [p["year_min"], p["dt"], p["pyear"], p["iphst"]], "constants": pre, "tables": tabs})



def simulate(params, ctx, inputs=None):
    """Kind "simulation" with two small input tables: `constants` (name, value)
    and `tables` (table, x, y). Returns one table per sector, time first."""
    import time as _time

    if not inputs or "constants" not in inputs or "tables" not in inputs:
        raise ValueError("World3 needs its constants and lookup tables as inputs")
    t0 = _time.perf_counter()
    consts = read_constants(inputs["constants"])
    tables = read_tables(inputs["tables"])
    over = params.get("constants") or {}
    unknown = sorted(set(over) - set(consts))
    if unknown:
        raise ValueError(f"unknown World3 constants: {unknown}")
    consts.update({k: float(v) for k, v in over.items()})
    p = {k: float(params[k]) for k in ("year_min", "year_max", "dt", "pyear", "iphst")}
    if not p["year_min"] < p["year_max"]:
        raise ValueError("year_max must be after year_min")
    run = Run(consts, tables, **p)
    k_snap = int((p["pyear"] - p["year_min"]) / p["dt"] + 1e-9)
    key = _checkpoint_key(p, consts, tables) if CHECKPOINTS_ENABLED and 0 < k_snap < run.n - 1 else None
    info = {"checkpoint": "off" if not CHECKPOINTS_ENABLED else "none"}
    if key and key in _checkpoints:
        run.restore(_checkpoints[key])
        info.update(checkpoint="hit", resumed_from=float(run.time[k_snap]))
    progress = lambda k, n: ctx.report(steps_done=k, steps_total=n - 1)  # noqa: E731
    if key and key not in _checkpoints:
        run.run(until=k_snap, progress=progress, every=50)
        _checkpoints[key] = run.snapshot()
        while len(_checkpoints) > CHECKPOINT_SLOTS:
            _checkpoints.pop(next(iter(_checkpoints)))
        info["checkpoint"] = "stored"
    run.run(progress=progress, every=50)
    info["steps_computed"] = run.n - 1 - (k_snap if info["checkpoint"] == "hit" else 0)
    info["seconds"] = round(_time.perf_counter() - t0, 4)
    ctx.note(**info)
    out = {}
    for sector in SECTORS:
        names = ["time"] + SECTOR_VARIABLES[sector]
        cols = {"time": run.time.copy(), **{v: run.values[v].copy() for v in SECTOR_VARIABLES[sector]}}
        out[sector] = Batch(Schema([Field(n, NUMBER) for n in names]), cols)
    return out
