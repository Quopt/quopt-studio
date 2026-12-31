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
// How a model is calculated, as a document (ROADMAP A80): per step what it does in plain
// words, the formula, the same with the figures of the last run, and the outcome. The
// words and formulas of a step type are in steps/<name>/explain.json; the figures come
// from the calculation log the step wrote (python/qstudio/calclog.py). Every formula that
// is filled in is worked out here as well and compared with the result of the step; one
// that does not match is not shown with figures. Pure functions; the page is formulas-ui.js.

import { parse, evaluate, toText, toMath, mathTag, num, symbol, same, namesIn, canWorkOut, esc } from "./formula.js";

// A year has no comma in it.
const at_ = (v) => num(v).replace(/,/g, "");
const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const list = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const SMALL_MODEL = 12; // a simulation with at most this many variables is worked out whole

// ------------------------------------------------------------ a step of statistics
const fits = (when, facts) => Object.entries(when ?? {}).every(([k, v]) => list(v).includes(facts[k]));
const pick = (t, facts) => (Array.isArray(t) ? t.find((x) => typeof x === "string" || fits(x.when, facts)) : t);
const said = (t, facts) => { const x = pick(t, facts); return isObj(x) ? x.text : x ?? ""; };

function words(text, facts, values) {
  return String(text ?? "").replace(/\{(\w+)( percent)?\}/g, (m, k, pc) => {
    const v = Object.hasOwn(values, k) && (pc || typeof facts[k] !== "string") ? values[k] : facts[k];
    return pc && isNum(v) ? `${num(Number((v * 100).toPrecision(3)))}%` : isNum(v) ? num(v) : Array.isArray(v) ? v.join(", ") : v ?? m;
  });
}
const cellAt = (tables, step, at, check, facts) => {
  const c = typeof check === "string" ? { column: check } : check, t = tables?.[`${step}.${c.output ?? at.output}`];
  const j = t?.columns.indexOf(c.column) ?? -1;
  if (j < 0) return undefined;
  const row = c.row === undefined ? t.rows[at.row] : c.row === "other" ? t.rows.find((r) => r[0] !== facts.name) : t.rows.find((r) => r[0] === c.row);
  return row?.[j];
};

function rowsTable(cols, rows, facts, values, name, all) {
  const at = Object.fromEntries(rows.columns.map((c, i) => [c, i])), asts = cols.map(([, e]) => parse(e));
  const out = rows.rows.map((r) => { const v = { ...values, ...Object.fromEntries(Object.entries(at).map(([c, i]) => [c.toLowerCase(), r[i]])) }; return asts.map((a) => evaluate(a, v)); });
  const totals = cols.map(([, , t], j) => (t ? { value: values[t.toLowerCase()], shown: name(t), sum: out.reduce((s, r) => s + r[j], 0) } : null)), whole = rows.rows.length === rows.of;
  const wrong = whole && totals.some((t) => t && !same(t.sum, t.value, Math.abs(t.value)));
  return wrong ? null : { columns: cols.map(([t]) => words(t, facts, {})), rows: out, of: rows.of, whole, totals: totals.map((t) => (t ? { text: t.shown.text, value: t.value } : null)), all };
}

// x: {id, title, module, does, params, def, text (explain.json), calc, tables}; part: which pair, column or term.
export function explainStep(x, { part = 0 } = {}) {
  const calc = x.calc && !x.calc.failed ? x.calc : null, parts = calc?.parts ?? [], p = parts[Math.min(Math.max(0, part), Math.max(0, parts.length - 1))] ?? null;
  const T = x.text, defaults = Object.fromEntries(Object.entries(x.def?.params?.properties ?? {}).map(([k, v]) => [k, v.default]));
  const own = p ? Object.fromEntries(Object.entries(p).filter(([, v]) => typeof v === "string")) : {}, params = Object.fromEntries(Object.entries({ ...defaults, ...x.params }).filter(([, v]) => v !== null && v !== undefined));
  const facts = { ...params, ...(p?.values ?? {}), ...own };
  if (x.module === "stats.t_test") { facts.unit = params.type === "paired" ? "differences" : "values"; if (!p) facts.equal = true; }
  if (x.module === "stats.linear_regression") {
    const predictors = list(params.predictors);
    if (!p) Object.assign(facts, { simple: predictors.length === 1, constant: false, weighted: !!params.weight, name: predictors[0] ?? "x", normal: (params.errors ?? "ordinary") !== "ordinary" });
    const own_ = String(facts.name).split("="); facts.isgroup = own_.length > 1 && !predictors.includes(facts.name); if (facts.isgroup) { facts.column = own_[0]; facts.group = own_.slice(1).join("="); }
    facts.groups = (calc?.shared_rows?.terms ?? []).some((t) => t.name.includes("=") && !predictors.includes(t.name));
    facts.xname = calc?.shared_rows?.terms.find((t) => t.name !== "(constant)")?.name ?? predictors[0] ?? "x";
  }
  const values = Object.fromEntries(Object.entries(p?.values ?? {}).filter(([, v]) => isNum(v)).map(([k, v]) => [k.toLowerCase(), v])), scale = Math.max(1, ...Object.values(values).map(Math.abs));
  const S = Object.fromEntries(Object.entries(T.symbols ?? {}).map(([k, v]) => [k.toLowerCase(), { key: k, ...v }]));
  const name = (n) => { const k = n.toLowerCase(); return symbol(S[k] ? said(S[k].show, facts) || S[k].key : n); };
  if (x.module === "stats.linear_regression") facts["q name"] = name("q").text;
  const fill = (t) => words(said(t, facts), facts, values).replaceAll("{q name}", facts["q name"] ?? "");
  const used = new Set(), told = new Set(), checks = { equal: 0, wrong: 0 };
  const count = (v, want) => { if (want === undefined) return true; const ok = isNum(want) && same(v, want, 0); checks[ok ? "equal" : "wrong"] += 1; return ok; };
  for (const [k, c] of Object.entries(p ? T.given ?? {} : {})) count(values[k.toLowerCase()], cellAt(x.tables, x.id, p.at, c, facts) ?? undefined);

  const direction = (k) => { const v = values[k]; if (isNum(v)) { facts.size = Math.abs(v); facts.more = v < 0 ? "lower" : "higher"; facts.above = v < 0 ? "below" : "above"; } };
  const items = [];
  for (const f of T.formulas ?? []) {
    if (!fits(f.when, facts) || (f.above && p && !(values[f.above[0].toLowerCase()] > f.above[1]))) continue;
    const it = { title: fill(f.title), say: fill(f.say), lines: [], ...(f.note ? { note: fill(f.note) } : {}) };
    for (const [i, m] of list(f.math).entries()) {
      const [, , left, right] = parse(m), key = left[1], shown = name(key), names = [...namesIn(right)];
      used.add(key); names.forEach((n) => used.add(n));
      const line = { text: `${shown.text} = ${toText(right, { name })}`, math: `<mrow>${shown.math}<mo>=</mo>${toMath(right, { name })}</mrow>` };
      if (p && canWorkOut(right) && names.every((n) => isNum(values[n]))) {
        const v = evaluate(right, values);
        if (isNum(v)) {
          const check = list(f.check)[i], ok = count(v, check ? cellAt(x.tables, x.id, p.at, check, facts) ?? undefined : undefined);
          values[key] = v;
          if (ok) Object.assign(line, { value: v, filledText: `${shown.text} = ${toText(right, { name, values })} = ${num(v)}`, filledMath: `<mrow>${shown.math}<mo>=</mo>${toMath(right, { name, values })}<mo>=</mo><mn class="fout">${esc(num(v))}</mn></mrow>` });
          else line.wrong = true;
        } else line.none = "The numbers of this run give no answer here (a division by 0, for example).";
      } else if (p && !canWorkOut(right) && isNum(values[key])) Object.assign(line, { value: values[key], filledText: `${shown.text} = ${num(values[key])}`, filledMath: `<mrow>${shown.math}<mo>=</mo><mn class="fout">${esc(num(values[key]))}</mn></mrow>`, added: true });
      it.lines.push(line);
    }
    if (f.text) it.lines.push({ text: f.text, math: `<mtext>${esc(f.text)}</mtext>` });
    if (f.look) {
      const v = p ? cellAt(x.tables, x.id, p.at, f.look, facts) : undefined;
      if (isNum(v)) values[f.look] = v;
      it.look = { name: S[f.look] ? name(f.look).text : f.look, ...(f.is ? { is: f.is } : {}), from: fill(f.from), ...(isNum(v) ? { value: v, shown: f.look === "p" ? pText(v) : num(v) } : {}) };
      if (S[f.look]) used.add(f.look);
    }
    const table = (cols, given, all) => { const rows = given && facts.xname ? { ...given, columns: given.columns.map((c) => (c === facts.xname && c !== "y" ? "x" : c)) } : given, t = rows?.rows.length ? rowsTable(cols, rows, facts, values, name, all) : null; if (rows?.rows.length && !t) checks.wrong += 1; return t; };
    it.tables = [];
    if (p && f.rows) it.tables.push(table(f.rows, p.rows));
    if (p && f.samples) for (const [i, s] of (p.samples ?? []).entries()) { const k = i ? "b" : "a"; const t = table([["value", "x"], ["distance", `x - mean_${k}`], ["squared", `(x - mean_${k}) ^ 2`, `S_${k}`]], s); if (t) it.tables.push({ ...t, title: s.name }); }
    if (p && f.shared) it.tables.push(table(f.shared, calc.shared_rows));
    it.tables = it.tables.filter(Boolean);
    if (f.prediction) {
      const terms = calc?.shared_rows?.terms, row = calc?.shared_rows?.rows[0], cols = calc?.shared_rows?.columns;
      if (terms?.length <= 9) {
        const at = (t) => row[cols.indexOf(t.name)], sum = (of) => terms.map((t, i) => (t.name === "(constant)" ? of.c(t, i) : of.t(t, i))).join(" + ");
        const v = terms.reduce((s, t) => s + t.b * at(t), 0), n = (q) => (q < 0 ? `(${num(q)})` : num(q)), names = sum({ c: () => "constant", t: (t) => `coefficient of ${t.name} × ${t.name}` });
        const ok = count(v, row[cols.indexOf("fitted")]), figures = sum({ c: (t) => n(t.b), t: (t) => `${n(t.b)} × ${n(at(t))}` });
        it.lines.push({ text: `ŷ = ${names}`, math: `<mrow><mi>ŷ</mi><mo>=</mo><mtext>${esc(names)}</mtext></mrow>`, long: true, ...(ok ? { value: v, filledText: `ŷ = ${figures} = ${num(v)}`, filledMath: `<mrow><mi>ŷ</mi><mo>=</mo><mtext>${esc(figures)}</mtext><mo>=</mo><mn class="fout">${esc(num(v))}</mn></mrow>` } : { wrong: true }) });
        if (ok) it.after = `The real value in that row is ${num(row[cols.indexOf("y")])}, so the prediction is ${num(Math.abs(v - row[cols.indexOf("y")]))} too ${v > row[cols.indexOf("y")] ? "high" : "low"}.`;
      } else it.lines.push({ text: "ŷ = constant + coefficient × value + coefficient × value + …", math: "<mtext>ŷ = constant + coefficient × value + coefficient × value + …</mtext>" });
    }
    if (f.prediction) used.add("fitted");
    it.where = [...used].filter((k) => S[k] && !told.has(k)); it.where.forEach((k) => told.add(k));
    items.push(it);
  }
  const symbols = [...used].filter((k) => S[k]).map((k) => ({ key: k, ...name(k), means: fill(S[k].text), ...(isNum(values[k]) && !["x", "y", "d"].includes(k) ? { value: values[k] } : {}) }));
  const row = Object.fromEntries(symbols.map((s) => [s.key, s]));
  for (const it of items) it.where = it.where.map((k) => row[k]).filter(Boolean);
  const blocks = p?.blocks?.length > 1 ? { columns: ["after block", ...Object.keys(p.blocks[0]).slice(1)], shown: ["after block", ...Object.keys(p.blocks[0]).slice(1).map((k) => name(k).text)], rows: p.blocks.map((b) => Object.values(b)), of: calc.blocks } : null;
  // The outcome in words: four digits are enough there, and whether 0 lies inside the interval.
  const readingOf = () => {
    direction(["diff", "b", "r", "tau"].find((k) => isNum(values[k])));
    if (isNum(values.low) && isNum(values.high)) facts.zero = values.low > 0 || values.high < 0 ? "0 lies outside it, so chance alone does not explain this well." : "0 lies inside it, so chance alone could explain this.";
    const short = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, isNum(v) && !Number.isInteger(v) ? Number(v.toPrecision(4)) : v]));
    return words(said(T.reading, facts), short(facts), short(values));
  };
  return { kind: "formulas", id: x.id, title: x.title, module: x.module, what: fill(T.what), why: fill(T.why), one: T.one, parts: parts.map((q) => q.name), part: p ? parts.indexOf(p) : 0, more_parts: calc?.more_parts ?? 0,
    items, symbols, reading: p && T.reading ? readingOf() : "", rows_text: rowsOf(x, p?.values), assumptions: (T.assumptions ?? []).filter((a) => typeof a === "string" || fits(a.when, facts)).map((a) => words(typeof a === "string" ? a : a.text, facts, values)),
    settings: settingsOf(x), blocks, checks, state: p ? "worked" : x.calc?.failed ? "failed" : "no figures", ...(x.calc?.failed ? { failed: x.calc.failed } : {}) };
}
// How many rows came in and how many the figures rest on: what is left out is said.
function rowsOf(x, v) {
  const n = (q) => q.toLocaleString("en-US"), read = x.rows?.rows_in, used = v?.n_a ? v.n_a + v.n_b : v?.n, out = x.rows?.rows_out;
  if (!read) return "";
  if (used === undefined && /^(viz|out)\./.test(x.module)) return `${n(read)} rows came in.`;
  if (used === undefined) return !x.text && out !== undefined && out !== null ? `${n(read)} rows came in, ${n(out)} came out.` : "";
  if (v.missing !== undefined) return v.missing ? `These figures rest on ${n(used)} values; ${n(v.missing)} more are missing and left out.` : `These figures rest on ${n(used)} values; none is missing.`;
  return used < read ? `${n(read)} rows came in and ${n(used)} are used. ${read - used === 1 ? "The other one is" : `The other ${n(read - used)} are`} left out, because a value is missing${v.n_a ? " or they belong to neither group" : ""}.` : `All ${n(read)} rows are used.`;
}
const pText = (v) => (v < 0.0001 ? "less than 0.0001" : num(Number(v.toPrecision(3))));

const plain = (v) => (Array.isArray(v) ? v.map(plain).join(v.some(isObj) ? "; " : ", ") : isObj(v) ? Object.entries(v).map(([k, x]) => `${k} ${plain(x)}`).join(", ") : String(v));
// Every setting, also those the maker left as they were: they are choices too.
function settingsOf(x) {
  const all = x.def?.params?.properties ?? {};
  return Object.entries(all).filter(([k]) => !["table", "title", "batch_rows"].includes(k)).map(([k, d]) => {
    const set = x.params?.[k] !== undefined, v = set ? x.params[k] : d.default;
    if (v === undefined || v === null || v === "" || (typeof v === "object" && !Object.keys(v).length)) return null;
    return { name: k, value: plain(v).slice(0, 300), standard: !set };
  }).filter(Boolean);
}

// ------------------------------------------------------------ a simulation
const TABLE_NOTE = "The maker gave this relation as a table of points, not as a formula. Between two points the app draws a straight line.";
// focus: the variable to follow; at: which moment of the log.
export function explainSimulation(x, { focus = null, at = null } = {}) {
  const T = x.text, calc = x.calc && !x.calc.failed ? x.calc : null, st = x.tables?.[`${x.id}.structure`];
  const vars = {};
  if (st) { const c = (n) => st.columns.indexOf(n); for (const r of st.rows) vars[String(r[c("name")]).toLowerCase()] = { name: r[c("name")], kind: r[c("kind")], unit: r[c("units")], doc: r[c("doc")], equation: r[c("equation")] }; }
  const keys = Object.keys(vars).filter((k) => vars[k].kind !== "constant"), stocks = keys.filter((k) => vars[k].kind === "stock"), small = keys.length <= SMALL_MODEL;
  const moments = calc?.moments ?? [], mi = Math.min(at ?? (moments.length > 1 ? 1 : 0), Math.max(0, moments.length - 1)), M = moments[mi];
  const valueAt = (g) => { const x = Math.min(Math.max(g.x, g.x0), g.x1); return g.x1 === g.x0 ? g.y0 : g.y0 + ((x - g.x0) * (g.y1 - g.y0)) / (g.x1 - g.x0); };
  const values = M ? { ...calc.constants, ...M.now, time: M.time, dt: calc.dt } : {};
  for (const [k, list_] of Object.entries(M?.points ?? {})) list_.forEach((g, i) => { values[`${k}~${i + 1}`] = valueAt(g); });
  const name = (n) => symbol(n.includes("~") ? `table ${reads[n.split("~")[0]][n.split("~")[1] - 1].table}` : vars[n]?.name ?? (n === "dt" ? "Δt" : n), { word: n !== "dt" });
  // A table read inside an equation becomes a name of its own (~1, ~2, …), the innermost first,
  // in the order of the log.
  const reads = {};
  const tabled = (k, n) => {
    if (!Array.isArray(n)) return n;
    if (n[0] === "call" && n[1] === "lookup") { const input = tabled(k, n[2][1]); (reads[k] ??= []).push({ table: n[2][0][1], input }); return ["var", `${k}~${reads[k].length}`]; }
    return n.map((x) => (Array.isArray(x) ? tabled(k, x) : x));
  };
  const asts = Object.fromEntries(keys.map((k) => { try { return [k, tabled(k, parse(vars[k].equation === "" ? "0" : vars[k].equation))]; } catch { return [k, null]; } }));
  const readsOf = (k) => (vars[k].kind === "stock" ? [...(calc?.flows[k]?.in ?? []), ...(calc?.flows[k]?.out ?? [])] : asts[k] ? [...new Set([asts[k], ...(reads[k] ?? []).map((q) => q.input)].flatMap((q) => [...namesIn(q)]))].filter((n) => n !== k && vars[n] && vars[n].kind !== "constant") : []);
  const want = focus && keys.includes(String(focus).toLowerCase()) ? String(focus).toLowerCase() : keys.includes(x.main?.toLowerCase()) ? x.main.toLowerCase() : stocks[0] ?? keys[0];
  const inView = small ? keys : [...new Set([want, ...readsOf(want)])].slice(0, SMALL_MODEL);
  // what is read comes before what reads it
  const order = [], seen = new Set(), visit = (k) => { if (seen.has(k)) return; seen.add(k); if (vars[k].kind === "stock") return; readsOf(k).filter((n) => inView.includes(n)).forEach(visit); order.push(k); };
  inView.filter((k) => vars[k].kind !== "stock").forEach(visit);
  const checks = { equal: 0, wrong: 0 }, count = (v, wantV, scale) => { const ok = isNum(wantV) && same(v, wantV, scale); checks[ok ? "equal" : "wrong"] += 1; return ok; };
  const unit = (k) => (vars[k]?.unit ? `\u00a0${vars[k].unit}` : "");
  const line = (shown, ast, vals, expected, k) => {
    const l = { text: `${shown.text} = ${toText(ast, { name })}`, math: `<mrow>${shown.math}<mo>=</mo>${toMath(ast, { name })}</mrow>` };
    if (!M) return l;
    if (!canWorkOut(ast) || ![...namesIn(ast)].every((n) => isNum(vals[n]))) return { ...l, ...(isNum(expected) ? { value: expected, filledText: `${shown.text} = ${num(expected)}${unit(k)}`, filledMath: `<mrow>${shown.math}<mo>=</mo><mn class="fout">${esc(num(expected))}</mn><mi mathvariant="normal">${esc(unit(k))}</mi></mrow>`, none: "This equation looks back in time (a delay or an average over time), so one moment is not enough to work it out. The figure comes from the run." } : {}) };
    const v = evaluate(ast, vals), scale = Math.max(...[...namesIn(ast)].map((n) => Math.abs(vals[n])), 0);
    if (!count(v, expected, scale)) return { ...l, wrong: true };
    if (!namesIn(ast).size || ast[0] === "var") return { ...l, value: v, ...(namesIn(ast).size ? { filledText: `${shown.text} = ${num(v)}${unit(k)}`, filledMath: `<mrow>${shown.math}<mo>=</mo><mn class="fout">${esc(num(v))}</mn><mi mathvariant="normal">${esc(unit(k))}</mi></mrow>` } : {}) };
    return { ...l, value: v, filledText: `${shown.text} = ${toText(ast, { name, values: vals })} = ${num(v)}${unit(k)}`, filledMath: `<mrow>${shown.math}<mo>=</mo>${toMath(ast, { name, values: vals })}<mo>=</mo><mn class="fout">${esc(num(v))}</mn><mi mathvariant="normal">${esc(unit(k))}</mi></mrow>` };
  };
  const items = [];
  const nowIn = inView.filter((k) => vars[k].kind === "stock");
  for (const k of order) {
    if (!asts[k]) { items.push({ title: vars[k].name, say: vars[k].doc, lines: [{ text: `${vars[k].name} = ${vars[k].equation}`, math: `<mtext>${esc(`${vars[k].name} = ${vars[k].equation}`)}</mtext>` }], tables: [], variable: k }); continue; }
    const whole = asts[k][0] === "var" && asts[k][1].startsWith(`${k}~`), lines = [], notes = [];
    for (const [i, q] of [...(reads[k] ?? []), ...(vars[k].kind === "table" ? [{ table: vars[k].name, input: asts[k] }] : [])].entries()) {
      const g = M?.points[k]?.[i], last = whole || (vars[k].kind === "table" && i === (reads[k]?.length ?? 0)), what = last ? name(k) : symbol(`table ${q.table}`, { word: true });
      const input = `input of table ${q.table}`;
      lines.push({ text: `${input} = ${toText(q.input, { name })}`, math: `<mrow><mi mathvariant="normal">${esc(input)}</mi><mo>=</mo>${toMath(q.input, { name })}</mrow>`, ...(g ? { value: g.x, filledText: `${input} = ${num(g.x)}`, filledMath: `<mrow><mi mathvariant="normal">${esc(input)}</mi><mo>=</mo><mn class="fout">${esc(num(g.x))}</mn></mrow>` } : {}) });
      if (!g) { notes.push(TABLE_NOTE); continue; }
      const inX = Math.min(Math.max(g.x, g.x0), g.x1), v = valueAt(g), flat = inX !== g.x || g.x1 === g.x0, f = parse("y0 + (x - x0) * (y1 - y0) / (x1 - x0)"), vals = { ...g, x: inX };
      if (last && !count(v, M.now[k], Math.max(Math.abs(g.y0), Math.abs(g.y1)))) { lines.push({ text: what.text, math: what.math, wrong: true }); continue; }
      lines.push({ text: `${what.text} = ${flat ? num(v) : toText(f, { values: vals })}${flat ? "" : ` = ${num(v)}`}${last ? unit(k) : ""}`, math: `<mrow>${what.math}<mo>=</mo>${flat ? "" : `${toMath(f, { values: vals })}<mo>=</mo>`}<mn class="fout">${esc(num(v))}</mn><mtext>${esc(last ? unit(k) : "")}</mtext></mrow>`, value: v, figures: true });
      notes.push(`${TABLE_NOTE} ${inX !== g.x ? `Here the input ${num(g.x)} lies outside the table, so the end value ${num(v)} stays.` : `Here the input lies between the points (${num(g.x0)}, ${num(g.y0)}) and (${num(g.x1)}, ${num(g.y1)}).`}`);
    }
    if (lines.length) { if (!whole && vars[k].kind !== "table") lines.push(line(name(k), asts[k], values, M?.now[k], k)); items.push({ title: vars[k].name, say: vars[k].doc, lines, note: [...new Set(notes)].join(" "), tables: [], variable: k }); continue; }
    items.push({ title: vars[k].name, say: vars[k].doc, lines: [line(name(k), asts[k], values, M?.now[k], k)], tables: [], variable: k });
  }
  for (const k of nowIn) {
    const fl = calc?.flows[k], sum = fl ? [...fl.in.map((f, i) => (i ? ` + ${f}` : f)), ...fl.out.map((f) => ` - ${f}`)].join("") || "0" : null;
    const ast = sum ? parse(`${k} + dt * (${sum})`) : null, next = `${vars[k].name} one step later`, shown = symbol(next, { word: true });
    items.push({ title: `${vars[k].name}: one step ahead`, say: `${vars[k].doc ? `${vars[k].doc}. ` : ""}What there is now, plus what flows in and minus what flows out during one time step.`, variable: k, stock: true, tables: [],
      lines: ast ? [line(shown, ast, values, M?.next[k], k)] : [{ text: `${next} = ${vars[k].name} + Δt × (what flows in − what flows out)`, math: `<mtext>${esc(`${next} = ${vars[k].name} + Δt × (what flows in − what flows out)`)}</mtext>` }] });
  }
  const names = [...new Set([...inView, ...order.flatMap((k) => (asts[k] ? [asts[k], ...(reads[k] ?? []).map((q) => q.input)].flatMap((q) => [...namesIn(q)]) : []))])].filter((n) => n !== "time" && !n.includes("~"));
  const symbols = [...names, "dt"].map((n) => ({ key: n, ...name(n), means: n === "dt" ? "the time step" : vars[n]?.doc || (Object.hasOwn(calc?.constants ?? {}, n) ? x.constantDocs?.[n] || "a constant, chosen by the maker" : "another variable of the model"), ...(isNum(values[n]) ? { value: values[n] } : {}), unit: vars[n]?.unit || "" }));
  const told = new Set(), bySymbol = Object.fromEntries(symbols.map((s) => [s.key, s]));
  for (const it of items) { const k = it.variable, uses = it.stock ? [k, "dt", ...(calc?.flows[k]?.in ?? []), ...(calc?.flows[k]?.out ?? [])] : asts[k] ? [asts[k], ...(reads[k] ?? []).map((q) => q.input)].flatMap((q) => [...namesIn(q)]) : []; it.where = [...new Set(uses)].filter((n) => !told.has(n) && bySymbol[n] && !seen.has(n) && n !== k).map((n) => bySymbol[n]); uses.forEach((n) => told.add(n)); }
  // the repetition: a few moments of the whole run
  const d = x.tables?.[`${x.id}.data`], few = (small ? keys : inView).slice(0, 5), rows = d?.rows ?? [];
  const cols = d ? ["time", ...few.map((k) => vars[k].name)].map((c) => d.columns.findIndex((y) => y.toLowerCase() === c.toLowerCase())) : [];
  const pickRows = [...new Set([0, 1, 2, 3, 4, 5, 6].map((i) => Math.round((i * (rows.length - 1)) / 6)))].filter((i) => i >= 0);
  const course = d && !cols.includes(-1) ? { columns: ["time", ...few.map((k) => vars[k].name)], rows: pickRows.map((i) => cols.map((j, k) => (k ? rows[i][j] : at_(rows[i][j])))), cut: d.num_rows > rows.length } : null;
  const main = vars[want], first = course && rows[0]?.[cols[few.indexOf(want) + 1]], last = course && !course.cut && rows.at(-1)?.[cols[few.indexOf(want) + 1]];
  // Between the start and the end it may have been higher or lower: that is said too.
  const short = (v) => num(Number(v.toPrecision(4))), way = isNum(first) && isNum(last) ? rows.map((r) => [r[cols[0]], r[cols[few.indexOf(want) + 1]]]).filter(([, v]) => isNum(v)) : [];
  const top = way.reduce((m, r) => (r[1] > m[1] ? r : m), way[0] ?? []), low = way.reduce((m, r) => (r[1] < m[1] ? r : m), way[0] ?? []), clear = Math.abs(top[1] - low[1]) * 0.01;
  const turn = [top[1] > Math.max(first, last) + clear ? `the highest value is ${short(top[1])} at time ${at_(top[0])}` : "", low[1] < Math.min(first, last) - clear ? `the lowest value is ${short(low[1])} at time ${at_(low[0])}` : ""].filter(Boolean).join("; ").replace(/^(.+)$/, " In between, $1.");
  return { kind: "simulation", id: x.id, title: x.title, module: x.module, what: T.what, why: T.why, assumptions: T.assumptions, items, symbols, settings: settingsOf(x), small, focus: main?.name ?? null, variables: keys.map((k) => vars[k].name),
    stocks: nowIn.map((k) => ({ name: vars[k].name, value: M?.now[k], unit: vars[k].unit })), moment: M ? { time: M.time, next: M.next_time, step: M.step } : null, moments: moments.map((m) => m.time), at: mi, asked: !!calc?.asked, dt: calc?.dt, start: calc?.start, stop: calc?.stop, steps: calc?.steps,
    course, reading: main && isNum(first) && isNum(last) ? `${main.name} starts at ${short(first)}${unit(want)} and ends at ${short(last)}${unit(want)}.${turn}` : "",
    all: small ? [] : keys.map((k) => ({ name: vars[k].name, text: vars[k].kind === "stock" ? `${vars[k].name} changes by ${[...(calc?.flows[k]?.in ?? []).map((f) => `+ ${vars[f]?.name ?? f}`), ...(calc?.flows[k]?.out ?? []).map((f) => `− ${vars[f]?.name ?? f}`)].join(" ")} per unit of time; it starts at ${vars[k].equation}` : vars[k].kind === "table" ? `${vars[k].name} = read from a table at ${vars[k].equation}` : `${vars[k].name} = ${vars[k].equation}`, doc: vars[k].doc })),
    checks, state: M ? "worked" : x.calc?.failed ? "failed" : "no figures", ...(x.calc?.failed ? { failed: x.calc.failed } : {}) };
}

// ------------------------------------------------------------ any step
export const SIMULATIONS = ["sim.system_dynamics"];
// The tables between the steps: which ones a step reads and which it makes, with the first rows.
// x.reads: [{step, output, title, n}]; x.makes: [{output, columns, rows, num_rows}] (rows: null before a run).
const FEW = 5;
export const tableId = (step, output) => `t-${`${step}-${output}`.replace(/[^\w-]/g, "_")}`;
export function explainAny(x, choice = {}) {
  return { ...explainOne(x, choice), reads: x.reads ?? [], makes: x.makes ?? [] };
}
function explainOne(x, choice) {
  if (!x.text) return { kind: "words", id: x.id, title: x.title, module: x.module, what: x.does, settings: settingsOf(x), items: [], rows_text: rowsOf(x), state: "words" };
  return SIMULATIONS.includes(x.module) ? explainSimulation(x, choice) : explainStep(x, choice);
}

// ------------------------------------------------------------ as a page, a file, and facts for the assistant
class Raw { constructor(v) { this.text = num(v).replace(/,/g, ""); } }
const cellText = (v) => (v instanceof Raw ? v.text : isNum(v) ? num(v) : v == null ? "" : (typeof v === "object" ? JSON.stringify(v) : String(v)).slice(0, 120));
const count_ = (n, w) => `${n.toLocaleString("en-US")} ${w}${n === 1 ? "" : "s"}`;
const sizeOf = (m) => (m?.num_rows === undefined || m.num_rows === null ? "" : `${count_(m.num_rows, "row")}${m.columns ? `, ${count_(m.columns.length, "column")}` : ""}`);
const nameOf = (d, m) => (d.makes.length > 1 ? `“${m.output}” of step ${d.n ?? d.id}` : `of step ${d.n ?? d.id}`);
const wrongText = "The figures are left out here: working out this formula did not give the figure of the step. Please report this.";
const tableHTML = (cols, rows, foot = "") => `<div class="ftw"><table><thead><tr>${cols.map((c) => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v) => `<td${isNum(v) || v instanceof Raw ? ' class="r"' : ""}>${esc(cellText(v))}</td>`).join("")}</tr>`).join("")}${foot}</tbody></table></div>`;
const rowsNote = (t) => (t.whole ? `These are all ${t.of} rows, so you can check the sum yourself.` : `The first ${t.rows.length} of ${t.of.toLocaleString("en-US")} rows. The sum below is over all of them.`);
const totalRow = (t) => t.columns.map((_, j) => (t.totals[j] ? t.totals[j].value : j ? "" : "all rows"));
const checkText = (d) => (d.checks.wrong ? `${d.checks.wrong} of the ${d.checks.wrong + d.checks.equal} figures compared did not match the outcome of the step.` : d.checks.equal ? `Worked out a second time from these formulas, ${d.checks.equal === 1 ? "the figure is" : `all ${d.checks.equal} figures compared are`} equal to the outcome of the step. So this is the calculation that was done. It does not prove that the data or the choice of method are right; you can check the sums with a calculator.` : "");
const ROUNDED = "The figures are shown rounded; the app calculates with all digits. If you do the sum with the figures you see here, the last digit can differ.";

const whereHTML = (list_) => (list_?.length ? `<ul class="fwhere">${list_.map((s) => `<li><math><mrow>${s.math}</mrow></math>: ${esc(s.means)}</li>`).join("")}</ul>` : "");
export function stepHTML(d, { tools = "", level = 3, more = null, open = false } = {}) {
  const h = (t, x = "") => `<h${level + 1}${x}>${esc(t)}</h${level + 1}>`, out = [];
  out.push(readsHTML(d));
  if (d.what) out.push(`<p class="fwhat">${esc(d.what)}</p>`);
  if (d.kind === "words") return `${out.join("")}${d.rows_text ? `<p>${esc(d.rows_text)}</p>` : ""}${settingsHTML(d)}${makesHTML(d, more, open)}`;
  if (d.why) out.push(`<p>${esc(d.why)}</p>`);
  out.push(tools);
  if (d.state === "no figures") out.push(`<p class="fnote">These are the formulas. The figures appear when the model has run.</p>`);
  if (d.state === "failed") out.push(`<p class="fnote">The figures of this step could not be written down: ${esc(d.failed)}</p>`);
  if (d.reading && d.kind === "formulas") out.push(`<p class="fread"><b>The outcome.</b> ${esc(d.reading)}</p>`);
  if (d.rows_text) out.push(`<p>${esc(d.rows_text)}</p>`);
  if (d.kind === "simulation" && d.moment) out.push(`<p>One step is worked out below, from time ${at_(d.moment.time)} to ${at_(d.moment.next)}.${d.stocks.length ? ` At time ${at_(d.moment.time)} the state is: ${d.stocks.map((s) => `<b>${esc(s.name)}</b> ${esc(num(s.value))}${s.unit ? ` ${esc(s.unit)}` : ""}`).join(", ")}.` : ""}</p>`);
  if (d.items.length) out.push(`<ol class="fitems">${d.items.map((it) => `<li>${h(it.title)}${it.say ? `<p>${esc(it.say)}</p>` : ""}${it.lines.map((l) => `<div class="fline">${l.figures ? mathTag(l.math, l.text).replace("<math ", '<math class="filled" ') : mathTag(l.math, l.text)}${l.filledMath && l.filledText !== l.text ? mathTag(l.filledMath, l.filledText).replace("<math ", '<math class="filled" ') : ""}${l.wrong ? `<p class="fwrong">${wrongText}</p>` : ""}${l.none ? `<p class="fnote">${esc(l.none)}</p>` : ""}</div>`).join("")}${whereHTML(it.where)}${it.look ? `<p class="fline flook">${esc(it.look.name)}${it.look.is ? ` = ${esc(it.look.is)}` : ""}${it.look.shown ? ` = <b>${esc(it.look.shown)}</b>` : ""} <span class="fnote">${it.look.is ? "worked out by the computer, where T follows" : "read from"} ${esc(it.look.from)}</span></p>` : ""}${it.after ? `<p>${esc(it.after)}</p>` : ""}${it.tables.map((t) => `${t.title ? `<p><b>${esc(t.title)}</b></p>` : ""}<p class="fnote">${esc(rowsNote(t))}</p>${tableHTML(t.columns, t.rows, `<tr class="ftot">${totalRow(t).map((v) => `<td${isNum(v) ? ' class="r"' : ""}>${esc(cellText(v))}</td>`).join("")}</tr>`)}`).join("")}${it.note ? `<p class="fnote">${esc(it.note)}</p>` : ""}</li>`).join("")}</ol>`);
  if (d.kind === "simulation" && d.steps) out.push(h("And then again"), `<p>The outcome is the new start, and the same step is done again: ${d.steps.toLocaleString("en-US")} times, from time ${at_(d.start)} to ${at_(d.stop)}, ${num(d.dt)} at a time. ${esc(d.reading)}</p>`, d.course ? tableHTML(d.course.columns, d.course.rows) : "");
  if (d.blocks) out.push(h("How the totals grew"), `<p>The app reads a large table in ${d.blocks.of.toLocaleString("en-US")} blocks. After each block it adds to the totals and forgets the rows.</p>`, tableHTML(d.blocks.shown, d.blocks.rows));
  if (d.symbols?.length) out.push(`<details class="fmore"><summary>All symbols with their values</summary><div class="ftw"><table><tbody>${d.symbols.map((s) => `<tr><th scope="row"><math><mrow>${s.math}</mrow></math></th><td>${esc(s.means)}</td><td class="r">${s.value === undefined ? "" : esc(`${num(s.value)}${s.unit ? ` ${s.unit}` : ""}`)}</td></tr>`).join("")}</tbody></table></div></details>`);
  if (d.assumptions?.length) out.push(h("What this takes for granted"), `<ul>${d.assumptions.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>`);
  if (d.all?.length) out.push(`<details class="fmore"><summary>All ${d.all.length} equations</summary><ul>${d.all.map((e) => `<li><code>${esc(e.text)}</code>${e.doc ? `<br><span class="fnote">${esc(e.doc)}</span>` : ""}</li>`).join("")}</ul></details>`);
  out.push(settingsHTML(d), makesHTML(d, more, open));
  if (d.state === "worked") out.push(`<p class="fnote${d.checks.wrong ? " fwrong" : ""}">${esc(checkText(d))} ${ROUNDED}</p>`);
  return out.join("\n");
}
const readsHTML = (d) => (d.reads.length ? `<p class="freads">Reads the table ${d.reads.map((r) => `<a href="#${tableId(r.step, r.output)}" data-ftable="${tableId(r.step, r.output)}">of step ${r.n}, ${esc(r.title)}</a>${r.output === "data" ? "" : ` (${esc(r.output)})`}${sizeOf(r) ? `: ${esc(sizeOf(r))}` : ""}`).join(", and the table ")}.</p>` : "");
// A figure of the data stands as it is in the data: a year or a code has no comma.
const plainRows = (m, n) => m.rows.slice(0, n).map((r) => r.map((v) => (isNum(v) ? new Raw(v) : v)));
export const rowsHTML = (m, n = FEW) => (m.rows ? tableHTML(m.columns, plainRows(m, n)) : "");
// more(d, m): the buttons of the page below a table.
const makesHTML = (d, more, open) => d.makes.map((m) => `<details class="fmore ftable" id="${tableId(d.id, m.output)}"${open ? " open" : ""}><summary>The table ${esc(nameOf(d, m))}${sizeOf(m) ? `: ${esc(sizeOf(m))}` : ""}</summary><div data-frows>${m.rows ? `${rowsHTML(m)}${m.num_rows > Math.min(FEW, m.rows.length) ? `<p class="fnote">The first ${Math.min(FEW, m.rows.length)} of ${esc(count_(m.num_rows, "row"))}.</p>` : ""}` : `<p class="fnote">${d.state === "no figures" || m.num_rows === undefined ? "The rows appear when the model has run." : "The rows of this table are not kept."}</p>`}</div>${more ? more(d, m) : ""}</details>`).join("");
const settingsHTML = (d) => (d.settings?.length ? `<details class="fmore"><summary>Settings of this step</summary><dl>${d.settings.map((s) => `<dt>${esc(s.name)}</dt><dd>${esc(s.value)}${s.standard ? ` <span class="fnote">(standard)</span>` : ""}</dd>`).join("")}</dl></details>` : "");

export const FORMULA_CSS = `.fitems>li{margin:0 0 18px}.fitems h4,.fitems h3{margin:0 0 4px}.fline{margin:6px 0;overflow-x:auto}.fline math{font-size:1.15em;margin:4px 0;display:block math;width:fit-content}.fwhere{list-style:none;padding:0;margin:4px 0 8px;color:#5b6570;font-size:14px}
.fline math.filled{color:#1f5fbf}.fline .fout{font-weight:700}.ftw{overflow-x:auto}.ftw table{border-collapse:collapse;font-size:13px;margin:4px 0 10px}.ftw th,.ftw td{padding:3px 9px;border-bottom:1px solid #d9dde3;text-align:left;vertical-align:top}.ftw td.r{text-align:right;font-variant-numeric:tabular-nums}
.ftot td{font-weight:700;border-top:2px solid #8a94a0}.fnote{color:#5b6570;font-size:13px}.fwrong{color:#b4231f}.freads{color:#5b6570}.fread{border-left:3px solid #1f5fbf;padding:4px 12px}.fmore{margin:8px 0}.fmore summary{cursor:pointer;font-weight:600}.fmore dl{display:grid;grid-template-columns:max-content 1fr;gap:2px 12px}.fmore dd{margin:0;overflow-wrap:anywhere}`;

// meta: {title, version, at, app, sources: [{title, source, licence}]}
export function docHTML(docs, meta) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(meta.title)}: how it is calculated</title>
<style>body{font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1d232b;background:#fff;margin:0;padding:32px}main{max-width:820px;margin:0 auto}h1{font-size:27px;margin:0 0 4px}h2{font-size:21px;margin:34px 0 6px;border-top:1px solid #d9dde3;padding-top:18px}h3{font-size:16px}
${FORMULA_CSS}
@media print{body{padding:0}li,table{break-inside:avoid}}</style></head><body><main>
<h1>${esc(meta.title)}: how it is calculated</h1>
<p class="fnote">${esc(metaLine(meta))}</p>
<p>${esc(introText(docs))}</p>
${meta.sources?.length ? `<h2>The data</h2><ul>${meta.sources.map((s) => `<li>${esc(sourceLine(s))}</li>`).join("")}</ul>` : ""}
${docs.map((d, i) => `<h2>${i + 1}. ${esc(d.title)}</h2>\n${partLine(d) ? `<p class="fnote">${esc(partLine(d))}</p>` : ""}${stepHTML(d, { level: 2, open: true }).replaceAll('<details class="fmore">', '<details class="fmore" open>')}`).join("\n")}
</main></body></html>
`;
}
export function introText(docs) {
  const n = docs.length, f = docs.filter((d) => d.kind !== "words").length, some = (k) => (k === n ? (n === 1 ? "The step has" : "Every step has") : `${k} of them ${k === 1 ? "has its" : "have their"}`);
  return `From the data to the outcome, in ${n} step${n === 1 ? "" : "s"}. ${f ? `${f === n ? `${some(f)} the formulas` : `${some(f)} formulas`} written out: with symbols first, and below that with the figures of the last run.${f < n ? " For the other steps you see what they do, how many rows go in and out, their settings and the tables between them." : ""}` : "No step in this model has its formulas written out yet; you see what each step does."}`;
}
const metaLine = (m) => `${m.at ? `Figures of the run of ${m.at}. ` : "Without figures: the model has not run. "}${m.made ? `Downloaded on ${m.made}. ` : ""}Made with Quopt Studio ${m.app ?? ""}.`;
const sourceLine = (s) => `${s.title}${s.source ? ` (${s.source})` : ""}${s.licence ? `. Licence: ${s.licence}` : ""}`;
export const partLine = (d) => (d.parts?.length > 1 || d.more_parts ? `Worked out for: ${d.parts[d.part]}. This step has ${d.parts.length + d.more_parts} ${d.one}s in all, each worked out in the same way.`.replace("pair of columnss", "pairs of columns").replace("version of the tests", "versions of the test") : "");

const mdCell = (v) => cellText(v).replace(/\|/g, "\\|").replace(/\n/g, " ");
const mdTable = (cols, rows) => [`| ${cols.map(mdCell).join(" | ")} |`, `|${cols.map(() => " --- ").join("|")}|`, ...rows.map((r) => `| ${r.map(mdCell).join(" | ")} |`)].join("\n");
export function stepMD(d) {
  const out = [d.reads?.length ? `Reads the table ${d.reads.map((r) => `[of step ${r.n}, ${r.title}](#${tableId(r.step, r.output)})${r.output === "data" ? "" : ` (${r.output})`}${sizeOf(r) ? `: ${sizeOf(r)}` : ""}`).join(", and the table ")}.` : "", d.what, d.why];
  if (d.state === "failed") out.push(`*The figures of this step could not be written down: ${d.failed}*`);
  if (d.reading && d.kind === "formulas") out.push(`**The outcome.** ${d.reading}`);
  if (d.rows_text) out.push(d.rows_text);
  if (d.moment) out.push(`One step is worked out below, from time ${at_(d.moment.time)} to ${at_(d.moment.next)}.${d.stocks.length ? ` At time ${at_(d.moment.time)} the state is: ${d.stocks.map((s) => `${s.name} ${num(s.value)}${s.unit ? ` ${s.unit}` : ""}`).join(", ")}.` : ""}`);
  for (const [i, it] of (d.items ?? []).entries()) {
    out.push(`**${i + 1}. ${it.title}**`, it.say);
    if (it.lines.length) out.push(`\`\`\`\n${it.lines.flatMap((l) => [l.text, ...(l.filledText && l.filledText !== l.text ? [l.filledText] : [])]).join("\n")}\n\`\`\``);
    for (const l of it.lines) { if (l.wrong) out.push(`*${wrongText}*`); if (l.none) out.push(`*${l.none}*`); }
    if (it.where?.length) out.push(it.where.map((s) => `- ${s.text}: ${s.means}`).join("\n"));
    if (it.look) out.push(`${it.look.name}${it.look.is ? ` = ${it.look.is}` : ""}${it.look.shown ? ` = ${it.look.shown}` : ""}, ${it.look.is ? "worked out by the computer, where T follows" : "read from"} ${it.look.from}`);
    if (it.after) out.push(it.after);
    for (const t of it.tables) out.push(`${t.title ? `${t.title}. ` : ""}${rowsNote(t)}`, mdTable(t.columns, [...t.rows, totalRow(t)]));
    if (it.note) out.push(it.note);
  }
  if (d.steps) out.push(`The outcome is the new start, and the same step is done again: ${d.steps.toLocaleString("en-US")} times, from time ${at_(d.start)} to ${at_(d.stop)}, ${num(d.dt)} at a time. ${d.reading}`, d.course ? mdTable(d.course.columns, d.course.rows) : "");
  if (d.blocks) out.push(`The app read the table in ${d.blocks.of} blocks:`, mdTable(d.blocks.shown, d.blocks.rows));
  if (d.symbols?.length) out.push("**All symbols with their values**", mdTable(["symbol", "meaning", "value"], d.symbols.map((s) => [s.text, s.means, s.value ?? ""])));
  if (d.assumptions?.length) out.push("**What this takes for granted**", d.assumptions.map((a) => `- ${a}`).join("\n"));
  if (d.all?.length) out.push(`**All ${d.all.length} equations**`, d.all.map((e) => `- \`${e.text}\``).join("\n"));
  if (d.settings?.length) out.push(`Settings: ${d.settings.map((s) => `${s.name} = ${s.value}${s.standard ? " (standard)" : ""}`).join("; ")}`);
  for (const m of d.makes ?? []) out.push(`<a id="${tableId(d.id, m.output)}"></a>**The table ${nameOf(d, m)}**${sizeOf(m) ? `: ${sizeOf(m)}` : ""}${m.rows && m.num_rows > FEW ? `. The first ${Math.min(FEW, m.rows.length)} rows:` : ""}`, m.rows ? mdTable(m.columns, plainRows(m, FEW)) : "");
  if (d.state === "worked") out.push(`*${checkText(d)} ${ROUNDED}*`);
  return out.filter(Boolean).join("\n\n");
}
export const docMD = (docs, meta) => [`# ${meta.title}: how it is calculated`, `*${metaLine(meta)}*`, introText(docs), ...(meta.sources?.length ? ["## The data", meta.sources.map((s) => `- ${sourceLine(s)}`).join("\n")] : []), ...docs.flatMap((d, i) => [`## ${i + 1}. ${d.title}`, partLine(d) ? `*${partLine(d)}*` : "", stepMD(d)])].filter(Boolean).join("\n\n") + "\n";

// Short lines for the language model: one part of one step at a time.
export function factsOf(d, { from = 1, rows = false } = {}) {
  const all = d.items.map((it, i) => `${i + 1} ${it.title}: ${[...it.lines.map((l) => l.filledText ?? l.text), ...(it.look ? [`${it.look.name} = ${it.look.shown ?? "?"} (from ${it.look.from})`] : [])].join("; ")}`);
  if (rows) { const t = d.items.flatMap((it) => it.tables)[0]; return t ? { step: d.id, ...(d.parts?.length ? { for: d.parts[d.part] } : {}), note: rowsNote(t), columns: t.columns, rows: t.rows.slice(0, 8).map((r) => r.map(cellText)), total: totalRow(t).map(cellText) } : { step: d.id, text: "This step wrote down no rows." }; }
  const out = { step: d.id, ...(from <= 1 && d.reads?.length ? { reads: d.reads.map((r) => `${r.step}.${r.output}${r.num_rows === undefined ? "" : `: ${r.num_rows} rows`}`) } : {}), ...(d.parts?.length ? { for: d.parts[d.part] } : {}), ...(d.focus && !d.small ? { variable: d.focus } : {}), ...(d.moment ? { time: d.moment.time, one_step: d.dt, steps: d.steps } : {}), ...(from <= 1 ? { does: d.what, ...(d.reading ? { outcome: d.reading } : {}) } : {}), ...(d.state === "no figures" ? { figures: "none yet: run the model" } : {}), ...(d.failed ? { figures: d.failed } : {}) };
  const lines = []; let size = JSON.stringify(out).length, i = Math.max(1, from) - 1;
  for (; i < all.length && (size + all[i].length < 780 || !lines.length); i++) { lines.push(all[i]); size += all[i].length + 4; }
  if (lines.length) out.worked = lines;
  if (i < all.length) out.more_from = i + 1;
  else if (d.checks?.wrong) out.warning = checkText(d);
  if (d.parts?.length > 1 && from <= 1) out.others = `${d.parts.length + d.more_parts} in all; part = 1 to ${d.parts.length}`;
  return out;
}
