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
//
// The form of a step as HTML (owner, 2026-12-23: click instead of type, for someone who does not
// know the terms). Every control carries data-pf (the setting) and data-kind, and readForm() in
// this file reads them back for readParams (step-check.js), so a value means the same as before.
// No inline styles (CSP): the classes are in ws.css. Pure strings but for readForm, which takes
// the form's element; tested in Node: tests/step-form.test.mjs.
import { human, isEmpty, needed, holds, nameOf } from "./step-options.js";
import { COLOURS } from "./charts.js";
import { rx } from "../locales/index.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const TAG = { number: "123", date: "Date", text: "Text" };
const example = (c) => (c.ex === null || c.ex === undefined ? "" : String(typeof c.ex === "number" ? Number(c.ex.toPrecision(6)) : c.ex).slice(0, 24));

// The first sentence of an explanation; the rest opens with a click.
export function firstLine(t) {
  const s = String(t ?? ""), open = (n) => s.slice(0, n).split("(").length > s.slice(0, n).split(")").length;
  let i = -1;
  for (const m of s.matchAll(/[.;](\s|$)/g)) if (!open(m.index)) { i = m.index; break; }
  if (i >= 0 && i <= 150) return `${s.slice(0, i)}.`;
  return s.length > 150 ? `${s.slice(0, s.lastIndexOf(" ", 140))} …` : s;
}
const helpHTML = (f) => {
  // "trim: remove spaces; upper: capitals": the line about what is chosen now.
  const h = f.help ?? "", mine = f.options && !isEmpty(f.value ?? f.default) ? h.split(/[;.]\s+/).find((x) => x.toLowerCase().startsWith(`${String(f.value ?? f.default).toLowerCase()}:`)) : null;
  if (f.optNames && f.options && !mine) return `<details class="fhelp small muted" data-open="?${esc(f.key)}"><summary><span class="lk">Explain</span></summary>${esc(h)} <span class="mono">(${esc(f.key)}${isEmpty(f.value ?? f.default) ? "" : `: ${esc(f.value ?? f.default)}`})</span></details>`;
  const a = mine ? `${mine.replace(/\.$/, "")}.` : firstLine(h);
  if (!h) return "";
  return a.replace(/ …$|\.$/, "") === h.replace(/\.$/, "") ? `<div class="help small muted">${esc(h)}</div>` : `<details class="fhelp small muted" data-open="?${esc(f.key)}"><summary>${esc(a)} <span class="lk">Explain more</span></summary>${esc(h)} <span class="mono">(${esc(f.key)})</span></details>`;
};
const optText = (f, o) => f.optNames?.[o] ?? (o === "" ? f.none ?? "Automatic" : human(o));

// A value in a few words, for the closed state and the list of settings.
export function valueText(f, v = f.value) {
  if (f.kind === "bool") return v ? "Yes" : "No";
  if (isEmpty(v) && !isEmpty(f.default) && f.kind !== "rows") v = f.default;
  if (isEmpty(v)) return f.required ? "Still to choose" : f.none ?? (f.kind === "enum" || f.kind === "number" ? "Automatic" : "None");
  if (f.kind === "rows") return `${v.length} ${v.length === 1 ? "row" : "rows"}`;
  if (f.kind === "enum") return optText(f, v);
  if (Array.isArray(v)) return v.map((x) => (typeof x === "object" ? JSON.stringify(x) : String(x))).join(", ");
  return typeof v === "object" ? "Filled in" : String(v).slice(0, 80);
}

const choice = (type, name, value, on, text, extra = "") => `<label class="opt${on ? " on" : ""}"><input type="${type}" name="${esc(name)}" value="${esc(value)}"${on ? " checked" : ""}> <span class="ol">${esc(text)}</span>${extra}</label>`;
// A column with a readable name (column-names.js) shows that name, with its own name behind it.
const shownAs = (c) => c?.label ?? c?.name;
const ownName = (c) => (c?.label && !c.label.includes(`(${c.name})`) ? `<span class="cname mono">${esc(c.name)}</span>` : "");
const inList = (c, x) => (ownName(c) ? `${c.label} (${x})` : shownAs(c) ?? x);
const colInfo = (c) => `${c?.type ? `<span class="ctag t-${c.type}">${TAG[c.type]}</span>` : ""}${c && example(c) ? `<span class="cex">${esc(example(c))}</span>` : ""}`;

// Pick one column or several by clicking. f.want puts the fitting columns first.
function pickHTML(f, id, columns, many, open) {
  const vals = many ? (Array.isArray(f.value) ? f.value : []) : isEmpty(f.value) ? [] : [f.value], one = many && f.one;
  const shown = isEmpty(f.value) && !isEmpty(f.default) && !many ? [f.default] : vals; // the default of the step, when nothing is chosen
  const known = new Map(columns.map((c) => [c.name, c])), fits = (c) => !f.want || c.type === f.want || (f.want === "text" && c.type === "date") || (f.want === "date" && c.type === "number" && rx("{time_col}").test(c.name));
  const list = [...columns.filter(fits), ...columns.filter((c) => !fits(c))], lost = vals.filter((v) => !known.has(v));
  const missing = shown.filter((v) => !known.has(v)), todo = needed(f) || (f.must && !shown.length) || missing.length;
  const head = shown.length ? shown.slice(0, one ? 1 : undefined).map((v) => `<b>${esc(shownAs(known.get(v)) ?? v)}</b>${known.has(v) ? (shown.length === 1 || one ? ownName(known.get(v)) + colInfo(known.get(v)) : "") : ` <span class="perr small">not in the table</span>`}`).join(`<span class="muted">, </span>`)
    : `<b>${todo ? (many && !one ? "Pick columns" : "Pick a column") : esc(f.none ?? "None")}</b>`;
  const type = many && !one ? "checkbox" : "radio", on = (n) => (one ? vals[0] === n : shown.includes(n));
  const opts = [...(!many && !f.required && !f.must ? [choice(type, id, "", !shown.length, f.none ?? "None")] : []), ...list.map((c) => choice(type, id, c.name, on(c.name), shownAs(c), ownName(c) + colInfo(c))), ...lost.map((v) => choice(type, id, v, on(v), v, `<span class="cex">not in the table</span>`))].join("");
  return `<details class="slot${todo ? " todo" : ""}" id="${id}" data-pf="${esc(f.key)}" data-kind="${many ? "cols" : "col"}"${one ? ` data-one="1"` : ""} data-was="${esc(JSON.stringify(vals))}" data-open="${esc(f.key)}"${open ? " open" : ""}>
    <summary aria-label="${esc(f.name)}: ${esc(shown.map((v) => (known.has(v) ? inList(known.get(v), v) : v)).join(", ") || "nothing chosen")}"><span class="sv">${head}</span><span class="lk">${shown.length ? "Change" : "Choose"}</span></summary>
    <div class="opts" role="${type === "radio" ? "radiogroup" : "group"}" aria-label="${esc(f.name)}">${opts}</div>
    <div class="slotfoot"><label class="small muted">Another name <input data-other></label>${many && !one ? `<button type="button" data-slotdone>Done</button>` : ""}</div></details>`;
}

// One row of a list: each setting under its own name.
function rowHTML(def, f, o, columns, n) {
  const props = def?.params?.properties?.[f.key]?.items?.properties ?? {};
  const cell = (sf, v) => {
    const a = `data-sub="${esc(sf.key)}" aria-label="${esc(nameOf(def, sf.key, true))}"`, isCol = holds(def, sf.key, props[sf.key], true) === "column" || (sf.kind === "text" && sf.options?.length);
    const names = f.subOptions?.[sf.key] ?? (isCol ? columns.map((c) => c.name) : []);
    if (sf.kind === "bool") return `<input type="checkbox" ${a}${(v ?? sf.default ?? false) ? " checked" : ""}>`;
    if (sf.kind === "enum") return `<select ${a}>${sf.required || sf.default === undefined ? `<option value=""${v === undefined ? " selected" : ""}>${sf.required ? "Choose" : "Automatic"}</option>` : ""}${sf.options.map((x) => `<option value="${esc(x)}"${String(x) === String(v ?? sf.default ?? "") ? " selected" : ""}>${esc(human(x))}</option>`).join("")}</select>`;
    const val = v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    if (sf.kind === "text" && names.length) return `<select ${a} data-colsel><option value=""${val ? "" : " selected"}>${sf.required ? "Choose a column" : "None"}</option>${[...names, ...(val && !names.includes(val) ? [val] : [])].map((x) => `<option value="${esc(x)}"${x === val ? " selected" : ""}>${esc(inList(columns.find((c) => c.name === x), x))}</option>`).join("")}<option value="\u0000">Another name…</option></select>`;
    return `<input ${a} value="${esc(val)}"${sf.kind === "number" ? ` inputmode="decimal"` : ""}${sf.default !== undefined && sf.default !== null && sf.default !== "" ? ` placeholder="${esc(String(sf.default))}"` : ""}>`;
  };
  return `<div class="rowcard" data-row>${f.subs.map((sf) => `<label class="rc${sf.kind === "bool" ? " rb" : ""}"${sf.help ? ` title="${esc(sf.help)}"` : ""}><span>${esc(nameOf(def, sf.key, true))}${sf.required ? ` <span class="req">*</span>` : ""}</span>${cell(sf, o[sf.key])}</label>`).join("")}<button type="button" class="rowdel" data-rowdel title="Remove this row" aria-label="Remove row ${n}">×</button></div>`;
}

// One setting. ctx: {pre, columns: [{name, type, ex}], known, isOpen(key)}.
export function fieldHTML(def, f, i, ctx = {}) {
  const id = `${ctx.pre ?? ""}pf-${i}`, key = esc(f.key), columns = (ctx.columns ?? []).filter((c) => !f.only || f.only.includes(c.name)), what = f.holds ?? "";
  const name = f.name ?? human(f.key), todo = needed(f) || (f.must && isEmpty(f.value) && isEmpty(f.default));
  const head = `<div class="fhead"><label${/^(number|text|json)$/.test(f.kind) && what !== "column" ? ` for="${id}"` : ""} title="${key}">${esc(name)}</label>${todo ? `<span class="todo">Still to choose</span>` : ""}</div>`;
  let ctl;
  if (f.kind === "data") {
    ctl = `<div class="seg opts row1" data-pf="data" data-kind="col" role="radiogroup" aria-label="Dataset">${[...(f.missing ? [f.value] : []), ...f.options].map((o) => choice("radio", id, o, o === f.value, f.missing && o === f.value ? `${o} (missing)` : o)).join("") || `<span class="small muted">No data in this model yet: add it on the Data page.</span>`}</div>`;
  } else if (f.kind === "enum" && f.options.length <= 6) {
    ctl = `<div class="seg opts row1" id="${id}" data-pf="${key}" data-kind="col" role="radiogroup" aria-label="${esc(name)}">${f.options.map((o, k) => choice("radio", id, o, String(o) === String(f.value), optText(f, o)).replace("<input ", k ? "<input " : `<input id="${id}-0" `)).join("")}</div>`;
  } else if (f.kind === "enum") {
    ctl = `<select id="${id}" data-pf="${key}" aria-label="${esc(name)}">${f.options.map((o) => `<option value="${esc(o)}"${String(o) === String(f.value) ? " selected" : ""}>${esc(optText(f, o))}</option>`).join("")}</select>`;
  } else if (f.kind === "bool") {
    ctl = `<div class="seg opts row1" id="${id}" data-pf="${key}" data-kind="yesno" role="radiogroup" aria-label="${esc(name)}">${choice("radio", id, "1", !!f.value, "Yes")}${choice("radio", id, "", !f.value, "No")}</div>`;
  } else if (f.kind === "number") {
    const lim = f.min !== undefined && f.max !== undefined ? `${f.min} to ${f.max}` : f.min !== undefined ? `At least ${f.min}` : f.max !== undefined ? `At most ${f.max}` : "";
    ctl = `<div class="numrow"><input id="${id}" data-pf="${key}" inputmode="decimal" value="${isEmpty(f.value) ? "" : esc(String(f.value))}" placeholder="${isEmpty(f.default) ? (f.required ? "Type a number" : "Automatic") : esc(String(f.default))}">${lim ? `<span class="small muted">${esc(lim)}</span>` : ""}</div>`;
  } else if (f.kind === "looks") { // own names or colours per shown column, or per part of a pie
    ctl = f.looks === "colour" ? `<div class="looks" data-pf="${key}" data-kind="colours" data-was="${esc(JSON.stringify(f.value))}">${f.items.map((n, k) => { const cur = f.value.find((x) => x.name === n)?.colour ?? ""; return `<div class="lookrow" data-name="${esc(n)}"><span class="ln1">${esc(f.titles?.[n] ?? n)}</span><span class="sw" role="radiogroup" aria-label="Colour of ${esc(n)}">${choice("radio", `${id}-${k}`, "", !cur, "Auto")}${COLOURS.map((c, j) => `<label class="swatch kc${j}${c === cur ? " on" : ""}" title="${c}"><input type="radio" name="${id}-${k}" value="${c}" aria-label="${c}"${c === cur ? " checked" : ""}></label>`).join("")}</span></div>`; }).join("") || `<span class="small muted">Pick what to show first.</span>`}</div>`
      : `<div class="looks" data-pf="${key}" data-kind="names" data-was="${esc(JSON.stringify(f.value))}">${f.items.map((n) => `<label class="lookrow" data-name="${esc(n)}"><span class="ln1">${esc(n)}</span><input value="${esc(f.value.find((x) => x.column === n)?.name ?? "")}" placeholder="${esc(f.titles?.[n] ?? n)}"></label>`).join("") || `<span class="small muted">Pick what to show first.</span>`}</div>`;
  } else if (f.kind === "columns" && what === "list" && f.itemOptions?.length) {
    ctl = `<div class="seg opts row1" id="${id}" data-pf="${key}" data-kind="cols" data-was="${esc(JSON.stringify(f.value))}" role="group" aria-label="${esc(name)}">${f.itemOptions.map((o) => choice("checkbox", id, o, (f.value.length ? f.value : f.default ?? []).includes(o), human(o))).join("")}</div>`;
  } else if (f.kind === "columns" && what === "columns" && columns.length) ctl = pickHTML(f, id, columns, true, ctx.isOpen?.(f.key));
  else if (f.kind === "columns") {
    ctl = `<input id="${id}" data-pf="${key}" value="${esc(f.value.join(", "))}" placeholder="${what === "columns" ? "Names of columns, separated by commas" : "Separate with commas"}">${what === "columns" ? unknownHTML(ctx) : ""}`;
  } else if (f.kind === "rows") {
    const row = (o, n) => rowHTML(def, f, o, columns, n);
    ctl = `<div class="prows" id="${id}" data-pf="${key}" data-kind="rows" role="group" aria-label="${esc(name)}"><div class="rlist">${(f.value.length ? f.value : [{}]).map((o, n) => row(o, n + 1)).join("")}</div><template>${row({}, "")}</template><button type="button" class="small" data-rowadd>+ Add a row</button>${f.subs.some((sf) => holds(def, sf.key, def?.params?.properties?.[f.key]?.items?.properties?.[sf.key], true) === "column") && !columns.length ? unknownHTML(ctx) : ""}</div>`;
  } else if (f.kind === "text" && what === "column" && columns.length) ctl = pickHTML(f, id, columns, false, ctx.isOpen?.(f.key));
  else if (f.kind === "text" && f.expr) {
    ctl = `<textarea class="mono expr" id="${id}" data-pf="${key}" spellcheck="false" rows="${f.code ? 14 : 2}">${esc(f.value)}</textarea>${!f.code && columns.length ? `<div class="chips" role="group" aria-label="Put a column in the formula">${columns.map((c) => `<button type="button" class="chip" data-into="${id}" data-ins="${esc(/^[A-Za-z_][A-Za-z0-9_]*$/.test(c.name) ? c.name : `\`${c.name}\``)}" title="Put this column in the formula">${esc(shownAs(c))}${ownName(c)}</button>`).join("")}</div>` : ""}`;
  } else if (f.kind === "text") {
    ctl = `<input id="${id}" data-pf="${key}" value="${esc(f.value)}" placeholder="${isEmpty(f.default) ? (f.required ? "Type here" : f.none ?? "") : esc(String(f.default))}">${what === "column" ? unknownHTML(ctx) : ""}`;
  } else {
    ctl = `<textarea class="mono" id="${id}" data-pf="${key}" spellcheck="false" rows="3">${f.value === undefined ? "" : esc(JSON.stringify(f.value, null, 2))}</textarea>`;
  }
  return `<div class="pfield" data-field="${key}">${head}${ctl}${helpHTML(f)}<div class="perr small" data-err="${key}" role="alert"></div></div>`;
}
const unknownHTML = (ctx) => (ctx.canPeek ? `<div class="small"><button type="button" data-getcols>Show me the columns</button> <span class="muted">Runs the steps above this one.</span></div>` : "");

// The main settings, then the others in groups that open with a click.
export function formHTML(def, lay, ctx = {}, at = 0) {
  let i = at;
  const one = (f) => fieldHTML(def, f, i++, ctx), changed = (g) => g.fields.filter((f) => f.kind !== "bool" && !isEmpty(f.value) && String(f.value) !== String(f.default ?? "")).length;
  return `${lay.main.map(one).join("")}${lay.groups.map((g) => `<details class="fgroup" data-open="@${esc(g.id)}"${ctx.isOpen?.(`@${g.id}`) ? " open" : ""}><summary><b>${esc(g.title)}</b><span class="small muted">${esc(g.note ?? `${g.fields.length} ${g.fields.length === 1 ? "option" : "options"}${changed(g) ? `, ${changed(g)} filled in` : ""}`)}</span></summary><div class="fgbody">${g.fields.map(one).join("")}</div></details>`).join("")}`;
}

// The same for a list of rows of which one was changed, added or taken away: the other rows keep what they had.
function keepRows(now, form, was) {
  const isRow = (r) => r && typeof r === "object" && !Array.isArray(r), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (![now, form, was].every(Array.isArray) || form.length !== was.length || ![...now, ...was].every(isRow)) return now;
  return now.map((r, i) => {
    const k = same(r, form[i]) ? i : form.findIndex((f) => same(f, r));
    if (k >= 0) return was[k];
    if (now.length !== form.length) return r;
    return Object.fromEntries(Object.entries(r).map(([c, v]) => [c, same(v, form[i][c]) && c in was[i] ? was[i][c] : v]));
  });
}

// A setting nobody touched stays exactly as it was in the model: not filled in with its default,
// and "03" stays text. drawn: {form: what the form gave when it was drawn, params: the settings then}.
export function keepUntouched(params, drawn) {
  for (const k of new Set([...Object.keys(params), ...Object.keys(drawn.form), ...Object.keys(drawn.params)])) {
    if (JSON.stringify(params[k]) !== JSON.stringify(drawn.form[k])) { params[k] = keepRows(params[k], drawn.form[k], drawn.params[k]); continue; }
    if (k in drawn.params) params[k] = drawn.params[k]; else delete params[k];
  }
  const was = Object.keys(drawn.params).filter((k) => k in params); // and in the order they had
  return Object.fromEntries([...was, ...Object.keys(params).filter((k) => !was.includes(k))].map((k) => [k, params[k]]));
}

// The values of the form, in the shape readParams takes.
export function readForm(box) {
  const raw = {};
  box.querySelectorAll("[data-pf]").forEach((el) => {
    const k = el.dataset.pf, kind = el.dataset.kind, was = () => { try { return JSON.parse(el.dataset.was ?? "[]"); } catch { return []; } };
    const other = kind === "col" || kind === "cols" ? el.querySelector("[data-other]")?.value.trim() : "";
    if (kind === "col") raw[k] = other || (el.querySelector("input:checked")?.value ?? (was()[0] ?? ""));
    else if (kind === "yesno") raw[k] = el.querySelector("input:checked")?.value === "1";
    else if (kind === "cols") {
      let on = [...el.querySelectorAll("input:checked")].map((x) => x.value);
      if (other) on = el.dataset.one ? [other] : [...on, other];
      if (el.dataset.one) raw[k] = [...on, ...was().filter((x) => !on.includes(x))]; // the first is shown; the rest is kept for another chart type
      else raw[k] = [...was().filter((x) => on.includes(x)), ...on.filter((x) => !was().includes(x))]; // in the order they were clicked
    } else if (kind === "rows") raw[k] = [...el.querySelectorAll(".rlist > [data-row]")].map((tr) => Object.fromEntries([...tr.querySelectorAll("[data-sub]")].map((x) => [x.dataset.sub, x.type === "checkbox" ? x.checked : x.value === "\u0000" ? "" : x.value])));
    else if (kind === "colours" || kind === "names") {
      const rows = [...el.querySelectorAll("[data-name]")], names = new Set(rows.map((r) => r.dataset.name)), own = kind === "colours" ? "name" : "column";
      raw[k] = [...was().filter((x) => !names.has(x[own])), ...rows.map((r) => (kind === "colours" ? { name: r.dataset.name, colour: r.querySelector("input:checked")?.value ?? "" } : { column: r.dataset.name, name: r.querySelector("input").value.trim() })).filter((x) => (kind === "colours" ? x.colour : x.name))];
    } else if (el.type === "checkbox") raw[k] = el.checked;
    else raw[k] = el.value;
  });
  return raw;
}
