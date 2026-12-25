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
// A minus straight before a power, without brackets: "-z ^ 2" (owner, 2026-12-25). Formula languages
// read it in two ways: (-z) ^ 2 in the system dynamics step and in SQL, -(z ^ 2) in Python and in
// XMILE. This file finds such a minus and says how the step reads it; no calculation changes.
// It works on the words and signs of the formula, not on its text: names, numbers, calls, brackets,
// texts and comments are told apart, so "a - b ^ 2" and "2 ^ -1" are left alone.
// python/modules/power_sign.py holds the same rule for the import and export of XMILE models.

// How a formula language writes a power and reads a minus before it, and the words after which a minus is a sign.
const words = (s) => new Set(s.split(" "));
const LANGUAGES = {
  sd: { pow: ["^"], minusFirst: true, before: words("if then else and or not") },
  sql: { pow: ["^", "**"], minusFirst: true, before: words("select distinct all where and or not on having by when then else case in between like ilike is limit offset values set returning using as from") },
  python: { pow: ["**"], minusFirst: false, before: words("and or not in is if elif else return yield lambda assert del while for print await raise from") },
};
const TOKENS = {
  sd: /\s+|(?<num>(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)|(?<name>[\p{L}_][\p{L}\p{N}_.]*)|(?<op><=|>=|<>|[\s\S])/uy,
  sql: /\s+|--[^\n]*|\/\*[\s\S]*?\*\/|(?<text>'(?:[^']|'')*'|\$\$[\s\S]*?\$\$)|(?<name>"(?:[^"]|"")*"|[\p{L}_][\p{L}\p{N}_$]*)|(?<num>(?:\d[\d_]*\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)|(?<op>::|\*\*|->>|->|<=|>=|<>|!=|\|\||[\s\S])/uy,
  python: /\\\r?\n|(?<line>\r?\n)|[^\S\n]+|#[^\n]*|(?<text>(?:[rRbBuUfF]{1,2})?(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'))|(?<name>`[^`]*`|[\p{L}_][\p{L}\p{N}_]*)|(?<num>(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][-+]?\d+)?[jJ]?)|(?<op>\*\*=|\/\/=|\*\*|\/\/|->|:=|<=|>=|==|!=|[-+*\/%&|^@]=|<<|>>|[\s\S])/uy,
};
const OPEN = { "(": ")", "[": "]", "{": "}" };

function tokens(text, lang) {
  const re = new RegExp(TOKENS[lang].source, "uy"), out = [];
  let depth = 0;
  for (let m; re.lastIndex < text.length && (m = re.exec(text)); ) {
    const g = m.groups, kind = g.num !== undefined ? "num" : g.name !== undefined ? "name" : g.text !== undefined ? "text" : g.op !== undefined ? "op" : g.line !== undefined && !depth ? "line" : null;
    if (kind === "op") depth = Math.max(0, depth + (OPEN[m[0]] ? 1 : [")", "]", "}"].includes(m[0]) ? -1 : 0));
    if (kind) out.push({ kind, s: m[0], from: m.index, to: re.lastIndex });
  }
  return out;
}
const isOp = (t, ...s) => t?.kind === "op" && s.includes(t.s);
// The place after the bracket that closes the one at i; null when it is never closed.
function closed(ts, i) {
  const stack = [];
  for (let k = i; k < ts.length; k++) {
    if (ts[k].kind !== "op") continue;
    if (OPEN[ts[k].s]) stack.push(OPEN[ts[k].s]);
    else if (")]}".includes(ts[k].s)) { if (stack.pop() !== ts[k].s) return null; if (!stack.length) return k + 1; }
  }
  return null;
}
// The place after one value: a number, a name, a call, brackets, and what hangs on them.
function valueEnd(ts, i, lang) {
  const t = ts[i];
  let k;
  if (!t) return null;
  if (t.kind === "name") { if (LANGUAGES[lang].before.has(t.s.toLowerCase())) return null; k = i + 1; }
  else if (t.kind === "num" || t.kind === "text") k = i + 1;
  else if (isOp(t, "(") || (lang !== "sd" && isOp(t, "["))) k = closed(ts, i);
  else return null;
  while (k !== null && k < ts.length) {
    if (isOp(ts[k], "(") && (t.kind === "name" || lang === "python")) k = closed(ts, k);
    else if (lang === "sd") break;
    else if (isOp(ts[k], "[")) k = closed(ts, k);
    else if (isOp(ts[k], ".") && ts[k + 1]?.kind === "name") k += 2;
    else if (lang === "sql" && isOp(ts[k], "::") && ts[k + 1]?.kind === "name") k += 2;
    else if (lang === "sql" && ts[k].kind === "name" && /^(?:over|filter)$/i.test(ts[k].s) && isOp(ts[k + 1], "(")) k = closed(ts, k + 1);
    else break;
  }
  return k;
}
// A minus at i is a sign, not a subtraction, when no value stands before it.
function isSign(ts, i, lang) {
  const p = ts[i - 1];
  if (!p || p.kind === "line") return true;
  if (p.kind === "num" || p.kind === "text") return false;
  if (p.kind === "name") return LANGUAGES[lang].before.has(p.s.toLowerCase());
  return ![")", "]", "}"].includes(p.s);
}

// Every minus before a power without brackets, in the order of the text:
// {from, to, base, power, minus}: the places of the whole part and its text in both spellings.
export function signedPowers(text, lang = "sd") {
  const src = String(text ?? ""), L = LANGUAGES[lang];
  if (!L || !L.pow.some((p) => src.includes(p)) || !src.includes("-")) return [];
  const ts = tokens(src, lang), out = [], isPow = (t) => isOp(t, ...L.pow);
  for (let i = 0; i < ts.length; i++) {
    if (!isOp(ts[i], "-", "+") || !isSign(ts, i, lang) || (i && isOp(ts[i - 1], "-", "+") && isSign(ts, i - 1, lang))) continue;
    let j = i, minus = false;
    for (; isOp(ts[j], "-", "+"); j++) minus ||= ts[j].s === "-";
    const end = valueEnd(ts, j, lang);
    if (!minus || end === null || !isPow(ts[end])) continue;
    let k = end, last = null, n = 0;
    while (isPow(ts[k])) { // the whole chain of powers: z ^ 2 ^ 3
      let e = k + 1;
      while (isOp(ts[e], "-", "+")) e++;
      const stop = valueEnd(ts, e, lang);
      if (stop === null) break;
      last = ts.slice(k + 1, stop).map((t) => t.s).join(""); k = stop; n++;
    }
    if (!n) continue;
    if (n === 1 && /^\d*[13579]$/.test(last)) continue; // a power of 3: both readings give the same
    const at = (a, b) => src.slice(ts[a].from, ts[b - 1].to);
    const sign = at(i, j).replace(/\s+/g, "");
    out.push({ from: ts[i].from, to: ts[k - 1].to, text: at(i, k), first: `(${sign}${at(j, end)})${src.slice(ts[end - 1].to, ts[k - 1].to)}`, after: `${sign}(${at(j, k)})` });
  }
  return out;
}
// What a person reads about it: one sentence per place, with both spellings.
export function powerWarnings(text, lang = "sd") {
  const { minusFirst } = LANGUAGES[lang] ?? {}, short = (s) => { const x = s.replace(/\s+/g, " "); return x.length > 60 ? `${x.slice(0, 57)}…` : x; };
  return [...new Map(signedPowers(text, lang).map((p) => [p.text, `${short(p.text)} is read here as ${short(minusFirst ? p.first : p.after)}. Write ${short(p.first)} or ${short(p.after)}.`])).values()];
}

// The formulas of one step with such a minus, for the step's panel and the tools: ["in expr: -z ** 2 is …"].
// equations: the rows of the equations table of a system dynamics step, [{name, equation}].
const TEXTS = { "data.sql": { query: "sql" }, "stats.explain_contribution": { expr: "python" } }; // texts their step type does not mark as a formula
export function formulaWarnings(step, def, equations = []) {
  const out = [], add = (where, text, lang) => { if (typeof text === "string") for (const w of powerWarnings(text, lang)) out.push(`${where}: ${w}`); };
  for (const [k, p] of Object.entries(def?.params?.properties ?? {})) {
    const v = step?.params?.[k], lang = TEXTS[step?.module]?.[k] ?? (["expression", "code"].includes(p.format) ? "python" : null);
    if (lang) add(k, v, lang);
    const parts = Object.entries(p.items?.properties ?? {}).filter(([, x]) => x.format === "expression");
    if (parts.length && Array.isArray(v)) v.forEach((row, i) => parts.forEach(([key]) => add(row?.name || `${k} ${i + 1}`, row?.[key], "python")));
  }
  for (const r of equations) add(r.name, r.equation, "sd");
  return out;
}
