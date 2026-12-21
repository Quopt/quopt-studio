// Copyright (C) 2026 Quopt IT Services B.V.
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
//
// This file is part of Quopt Studio. It is dual licensed. You may use it
// under the terms of:
//   - the GNU Affero General Public License, version 3, as published by the
//     Free Software Foundation (see the LICENSE file), or
//   - a commercial licence agreement with Quopt IT Services B.V. (see LICENSING.md).
//
// This program is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
// FOR A PARTICULAR PURPOSE. See the GNU Affero General Public License for details.
//
// Scenario sets (ADR-0011, SPEC-003): one base workflow plus variations,
// expanded into plain SPEC-002 workflows, one task each for the worker pool.
//
//   const tasks = expandScenarioSet(set);   // [{id, label, value, workflow}]
//   const replies = await Promise.all(tasks.map((t) => pool.runWorkflow(t.workflow, { label: t.label })));
//   const merged = mergeResults(set, tasks, replies);
//
// Exactly one kind of variation per set:
//   partition:   { step, column, values: [...] }      one task per value; adds
//                {column, op: "==", value} to the step's `where`
//   scenarios:   [{ id, title, overrides: { <step id>: { params: {...} } } }]
//                parameters merged into the base (objects merged, arrays and
//                other values replaced)
//   monte_carlo: { n, seed, step, draws: { "<param path>": distribution }, include_base }
//                n draws from a seeded generator; the drawn values are written
//                into the workflow, so every task is reproducible and has its
//                own fingerprint (ADR-0007: randomness only with a seed).
// Distributions: {dist: "uniform", min, max}, {dist: "normal", mean, sd},
// {dist: "triangular", min, mode, max}, {dist: "choice", values: [...]}.

export const SET_KINDS = ["partition", "scenarios", "monte_carlo"];

export function checkScenarioSet(set) {
  const errors = [];
  if (!set || typeof set !== "object") return ["a scenario set must be a JSON object"];
  if (set.type !== "scenario_set") errors.push('"type" must be "scenario_set"');
  if (set.schema_version !== "0.1") errors.push('"schema_version" must be "0.1"');
  const steps = set.base?.steps;
  if (!Array.isArray(steps) || !steps.length) errors.push('"base" must be a workflow with steps');
  const kinds = SET_KINDS.filter((k) => k in set);
  if (kinds.length !== 1) errors.push(`exactly one of ${SET_KINDS.join(", ")} is needed (found: ${kinds.join(", ") || "none"})`);
  const hasStep = (id) => Array.isArray(steps) && steps.some((s) => s.id === id);
  if (set.partition) {
    const p = set.partition;
    if (!hasStep(p.step)) errors.push(`partition.step ${JSON.stringify(p.step)} is not a step of the base`);
    if (typeof p.column !== "string" || !p.column) errors.push("partition.column must be a column name");
    if (!Array.isArray(p.values) || !p.values.length) errors.push("partition.values must be a non-empty list");
  }
  if (set.scenarios) {
    if (!Array.isArray(set.scenarios) || !set.scenarios.length) errors.push("scenarios must be a non-empty list");
    else {
      const ids = new Set();
      set.scenarios.forEach((s, i) => {
        if (!s.id) errors.push(`scenarios[${i}] needs an id`);
        if (ids.has(s.id)) errors.push(`scenario id ${s.id} is used twice`);
        ids.add(s.id);
        for (const stepId of Object.keys(s.overrides ?? {})) {
          if (!hasStep(stepId)) errors.push(`scenarios[${i}].overrides: ${stepId} is not a step of the base`);
        }
      });
    }
  }
  if (set.monte_carlo) {
    const m = set.monte_carlo;
    if (!Number.isInteger(m.n) || m.n < 1 || m.n > 100000) errors.push("monte_carlo.n must be a whole number from 1 to 100000");
    if (!Number.isInteger(m.seed)) errors.push("monte_carlo.seed must be a whole number (results must be reproducible)");
    if (!hasStep(m.step)) errors.push(`monte_carlo.step ${JSON.stringify(m.step)} is not a step of the base`);
    for (const [path, d] of Object.entries(m.draws ?? {})) {
      const why = checkDist(d);
      if (why) errors.push(`monte_carlo.draws.${path}: ${why}`);
    }
    if (!Object.keys(m.draws ?? {}).length) errors.push("monte_carlo.draws is empty");
  }
  return errors;
}

function checkDist(d) {
  const num = (x) => typeof x === "number" && Number.isFinite(x);
  switch (d?.dist) {
    case "uniform":
      return num(d.min) && num(d.max) && d.max >= d.min ? null : "uniform needs min <= max";
    case "normal":
      return num(d.mean) && num(d.sd) && d.sd >= 0 ? null : "normal needs mean and sd >= 0";
    case "triangular":
      return num(d.min) && num(d.mode) && num(d.max) && d.min <= d.mode && d.mode <= d.max ? null : "triangular needs min <= mode <= max";
    case "choice":
      return Array.isArray(d.values) && d.values.length ? null : "choice needs a list of values";
    default:
      return `unknown distribution ${JSON.stringify(d?.dist)} (uniform, normal, triangular, choice)`;
  }
}

// Small, fast, seeded generator (mulberry32). Same seed, same numbers, in every browser.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function draw(d, u) {
  switch (d.dist) {
    case "uniform":
      return d.min + (d.max - d.min) * u();
    case "normal": {
      const u1 = Math.max(u(), Number.EPSILON);
      const u2 = u();
      return d.mean + d.sd * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    }
    case "triangular": {
      const x = u();
      const c = d.max > d.min ? (d.mode - d.min) / (d.max - d.min) : 0;
      return x < c ? d.min + Math.sqrt(x * (d.max - d.min) * (d.mode - d.min)) : d.max - Math.sqrt((1 - x) * (d.max - d.min) * (d.max - d.mode));
    }
    case "choice":
      return d.values[Math.min(d.values.length - 1, Math.floor(u() * d.values.length))];
  }
}

const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);

export function deepMerge(base, over) {
  if (!isObj(base) || !isObj(over)) return structuredClone(over);
  const out = structuredClone(base);
  for (const [k, v] of Object.entries(over)) out[k] = isObj(v) && isObj(out[k]) ? deepMerge(out[k], v) : structuredClone(v);
  return out;
}

function setPath(obj, path, value) {
  const keys = path.split(".");
  let o = obj;
  for (const k of keys.slice(0, -1)) {
    if (!isObj(o[k])) o[k] = {};
    o = o[k];
  }
  o[keys.at(-1)] = value;
}

function variant(base, id, title, stepParams) {
  const wf = structuredClone(base);
  wf.id = id;
  wf.title = title;
  for (const step of wf.steps) {
    const over = stepParams[step.id];
    if (over) step.params = deepMerge(step.params ?? {}, over);
  }
  return wf;
}

const slug = (v) => String(v).replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 40);

export function expandScenarioSet(set) {
  const errors = checkScenarioSet(set);
  if (errors.length) throw new Error(`invalid scenario set: ${errors.join("; ")}`);
  const baseId = set.base.id ?? set.id ?? "workflow";
  const baseTitle = set.base.title ?? set.title ?? baseId;
  if (set.partition) {
    const { step, column, values } = set.partition;
    const where = set.base.steps.find((s) => s.id === step).params?.where ?? [];
    return values.map((value) => ({
      id: `${baseId}-${slug(value)}`,
      label: `${column} = ${value}`,
      value,
      workflow: variant(set.base, `${baseId}-${slug(value)}`, `${baseTitle} (${column} = ${value})`, {
        [step]: { where: [...where, { column, op: "==", value }] },
      }),
    }));
  }
  if (set.scenarios) {
    return set.scenarios.map((s) => ({
      id: s.id,
      label: s.title ?? s.id,
      value: s.id,
      workflow: variant(set.base, `${baseId}-${slug(s.id)}`, s.title ?? `${baseTitle} (${s.id})`,
        Object.fromEntries(Object.entries(s.overrides ?? {}).map(([k, v]) => [k, v.params ?? {}]))),
    }));
  }
  const m = set.monte_carlo;
  const u = rng(m.seed);
  const paths = Object.keys(m.draws).sort();
  const tasks = [];
  if (m.include_base) tasks.push({ id: "base", label: "base", value: null, workflow: variant(set.base, `${baseId}-base`, `${baseTitle} (base)`, {}) });
  const width = String(m.n).length;
  for (let i = 0; i < m.n; i += 1) {
    const params = {};
    const value = {};
    for (const p of paths) {
      const v = draw(m.draws[p], u);
      value[p] = v;
      setPath(params, p, v);
    }
    const id = `mc${String(i + 1).padStart(width, "0")}`;
    tasks.push({ id, label: `#${i + 1}`, value, workflow: variant(set.base, `${baseId}-${id}`, `${baseTitle} (draw ${i + 1} of ${m.n}, seed ${m.seed})`, { [m.step]: params }) });
  }
  return tasks;
}

// Put the tables of all tasks under each other, with a first column that
// says which task a row came from (the partition column, or "scenario").
// replies[i] belongs to tasks[i]; replies with errors are skipped and listed.
export function mergeResults(set, tasks, replies) {
  const col = set.partition ? set.partition.column : "scenario";
  const tables = {};
  const failed = [];
  tasks.forEach((t, i) => {
    const r = replies[i];
    if (!r || r.errors) return failed.push({ id: t.id, label: t.label, errors: r?.errors ?? ["no result"] });
    for (const [key, tab] of Object.entries(r.tables ?? {})) {
      const hasCol = tab.schema.some((f) => f.name === col);
      const value = set.partition ? t.value : t.id;
      let out = tables[key];
      if (!out) {
        out = tables[key] = { schema: hasCol ? tab.schema : [{ name: col, type: typeof value === "number" ? "number" : "string" }, ...tab.schema], rows: [], num_rows: 0, prefixed: !hasCol };
      }
      for (const row of tab.rows) out.rows.push(out.prefixed ? [value, ...row] : row);
      out.num_rows += tab.num_rows;
    }
  });
  for (const t of Object.values(tables)) delete t.prefixed;
  return { tables, failed };
}

// Percentiles per time step over many runs of one time series table (e.g.
// World3 `world3.series`): {time: [...], bands: {var: {p5: [...], p50: [...], ...}}}.
export function percentileBands(replies, tableKey, variables, ps = [5, 25, 50, 75, 95]) {
  const tabs = replies.filter((r) => r && !r.errors && r.tables?.[tableKey]).map((r) => r.tables[tableKey]);
  if (!tabs.length) return null;
  const names = tabs[0].schema.map((f) => f.name);
  const ti = names.indexOf("time");
  const time = tabs[0].rows.map((r) => r[ti]);
  const bands = {};
  for (const v of variables) {
    const vi = names.indexOf(v);
    if (vi < 0) continue;
    const out = Object.fromEntries(ps.map((p) => [`p${p}`, new Array(time.length)]));
    const col = new Float64Array(tabs.length);
    for (let k = 0; k < time.length; k += 1) {
      let n = 0;
      for (const t of tabs) {
        const x = t.rows[k]?.[vi];
        if (x != null && Number.isFinite(x)) col[n++] = x;
      }
      const sorted = col.subarray(0, n).sort();
      for (const p of ps) out[`p${p}`][k] = n ? quantile(sorted, p / 100) : null;
    }
    bands[v] = out;
  }
  return { time, bands, runs: tabs.length };
}

// Linear interpolation between closest ranks (NumPy's default "linear").
export function quantile(sorted, q) {
  const h = (sorted.length - 1) * q;
  const lo = Math.floor(h);
  const hi = Math.ceil(h);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (h - lo);
}
