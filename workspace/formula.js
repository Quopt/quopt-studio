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
// Formulas a person can read and check (ROADMAP A79). One line of text, such as
// "r = Sxy / sqrt(Sxx * Syy)", gives four things: the formula as mathematics (MathML,
// which every browser draws itself) and as plain text, the same with the numbers of a
// run filled in, and its value. So what a reader sees and what is checked are the same.
// The language is that of the System dynamics step (steps/sim_system_dynamics/step.py),
// with the same order of operations: a minus before a value goes before a power.
// Pure functions; nothing is run as code. Tests in tests/formula.test.mjs.

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const TOKEN = /\s*(?:(\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?)|([A-Za-z_][A-Za-z0-9_.]*)|(<=|>=|<>|[-+*/^(),<>=]))/y;

export function parse(text) {
  if (typeof text === "number") return ["num", text];
  const src = String(text), toks = [];
  for (let at = 0; at < src.length;) {
    if (!src.slice(at).trim()) break;
    TOKEN.lastIndex = at;
    const m = TOKEN.exec(src);
    if (!m) throw new Error(`cannot read “${src.slice(at, at + 12)}”`);
    toks.push(m[1] ? ["num", Number(m[1])] : m[2] ? ["name", m[2].toLowerCase()] : ["op", m[3]]);
    at = TOKEN.lastIndex;
  }
  let i = 0;
  const is = (v, k = "op") => toks[i]?.[0] === k && toks[i][1] === v, eat = (v, k) => { if (!is(v, k)) throw new Error(`expected ${v} in “${src}”`); i += 1; };
  const word = (v) => is(v, "name");
  const expr = () => {
    if (!word("if")) return or();
    i += 1; const c = expr(); eat("then", "name"); const a = expr(); eat("else", "name");
    return ["if", c, a, expr()];
  };
  const or = () => { let e = and(); while (word("or")) { i += 1; e = ["or", e, and()]; } return e; };
  const and = () => { let e = not(); while (word("and")) { i += 1; e = ["and", e, not()]; } return e; };
  const not = () => { if (word("not")) { i += 1; return ["not", not()]; } return cmp(); };
  const cmp = () => { const e = sum(), t = toks[i]; if (t?.[0] === "op" && ["<", "<=", ">", ">=", "=", "<>"].includes(t[1])) { i += 1; return ["cmp", t[1], e, sum()]; } return e; };
  const sum = () => { let e = prod(); while (is("+") || is("-")) { const o = toks[i++][1]; e = ["bin", o, e, prod()]; } return e; };
  const prod = () => { let e = power(); while (is("*") || is("/")) { const o = toks[i++][1]; e = ["bin", o, e, power()]; } return e; };
  const power = () => { const e = unary(); if (is("^")) { i += 1; return ["bin", "^", e, power()]; } return e; };
  const unary = () => { if (is("-")) { i += 1; return ["neg", unary()]; } if (is("+")) { i += 1; return unary(); } return atom(); };
  const atom = () => {
    const t = toks[i++];
    if (!t) throw new Error(`“${src}” ends too soon`);
    if (t[0] === "num") return t;
    if (t[0] === "op") { if (t[1] !== "(") throw new Error(`unexpected ${t[1]} in “${src}”`); const e = expr(); eat(")"); return e; }
    if (!is("(")) return ["var", t[1]];
    i += 1; const args = [];
    if (!is(")")) { args.push(expr()); while (is(",")) { i += 1; args.push(expr()); } }
    eat(")");
    return ["call", t[1], args];
  };
  const e = expr();
  if (i !== toks.length) throw new Error(`unexpected ${toks[i][1]} in “${src}”`);
  return e;
}

export function namesIn(n, out = new Set()) {
  if (n[0] === "var") out.add(n[1]);
  for (const x of n[0] === "call" ? n[2] : n.slice(1)) if (Array.isArray(x)) namesIn(x, out);
  return out;
}

// What can be worked out from the values of one moment. A delay or a lookup table needs more.
const KNOWN = { sqrt: (a) => Math.sqrt(a), abs: Math.abs, exp: Math.exp, ln: Math.log, min: Math.min, max: Math.max };
export const canWorkOut = (n) => (n[0] === "call" ? Object.hasOwn(KNOWN, n[1]) && n[2].every(canWorkOut) : n.slice(1).every((x) => !Array.isArray(x) || canWorkOut(x)));

export function evaluate(n, values) {
  const ev = (x) => evaluate(x, values), b = (x) => ev(x) !== 0;
  switch (n[0]) {
    case "num": return n[1];
    case "var": { const v = Object.hasOwn(values, n[1]) ? values[n[1]] : undefined; if (typeof v !== "number") throw new Error(`no value for ${n[1]}`); return v; }
    case "neg": return -ev(n[1]);
    case "bin": { const x = ev(n[2]), y = ev(n[3]); return n[1] === "+" ? x + y : n[1] === "-" ? x - y : n[1] === "*" ? x * y : n[1] === "/" ? x / y : x ** y; }
    case "cmp": { const x = ev(n[2]), y = ev(n[3]); return Number({ "<": x < y, "<=": x <= y, ">": x > y, ">=": x >= y, "=": x === y, "<>": x !== y }[n[1]]); }
    case "not": return Number(!b(n[1]));
    case "and": return Number(b(n[1]) && b(n[2]));
    case "or": return Number(b(n[1]) || b(n[2]));
    case "if": return b(n[1]) ? ev(n[2]) : ev(n[3]);
    case "call": if (Object.hasOwn(KNOWN, n[1])) return KNOWN[n[1]](...n[2].map(ev)); throw new Error(`${n[1]} needs more than these values`);
    default: throw new Error("cannot work this out");
  }
}

// ------------------------------------------------------------ numbers
// Six digits that count, and whole numbers in full: enough to do the sum again on a calculator.
export function num(v) {
  if (typeof v !== "number" || !Number.isFinite(v)) return "–";
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-4 || a >= 1e15)) { const [m, e] = v.toExponential(4).split("e"); return `${minus(String(Number(m)))} × 10^${minus(String(Number(e)))}`; }
  return minus(v.toLocaleString("en-US", Number.isInteger(v) || a >= 1e5 ? { maximumFractionDigits: 1 } : { maximumSignificantDigits: 6 }));
}
const minus = (s) => s.replace(/^-/, "−");
const numML = (v) => { const s = num(v), m = /^(.*) × 10\^(.*)$/.exec(s); return m ? `<mrow><mn>${m[1]}</mn><mo>×</mo><msup><mn>10</mn><mn>${m[2]}</mn></msup></mrow>` : `<mn>${s}</mn>`; };

// ------------------------------------------------------------ the formula as text and as MathML
const OPS = { "+": "+", "-": "−", "*": "×", "/": "/" }, CMP = { "<=": "≤", ">=": "≥", "<>": "≠" };
const rank = (n) => (n[0] === "bin" ? { "+": 4, "-": 4, "*": 5, "/": 5, "^": 7 }[n[1]] : { if: 0, or: 1, and: 2, not: 2.5, cmp: 3, neg: 6 }[n[0]] ?? 9);
// Where brackets are needed for the text: (a + b) × c, a − (b − c), (−3) ^ 2.
const inner = (n, x, right) => { const p = rank(n), q = rank(x); if (n[1] === "^" && n[0] === "bin") return right ? q < 7 : q < 9; return q < p || (right && q === p && ["-", "/"].includes(n[1])); };

// how: {name(n), values}. With values a name becomes its number; a name without one stays.
const valueOf = (name, how) => (how.values && Object.hasOwn(how.values, name) && typeof how.values[name] === "number" ? how.values[name] : null);
const low = (n, how) => (n[0] === "var" && valueOf(n[1], how) < 0) || (n[0] === "num" && n[1] < 0) || (n[0] === "var" && valueOf(n[1], how) !== null && num(valueOf(n[1], how)).includes("^"));

export function toText(n, how = {}, first = true) {
  const t = (x, f = false) => toText(x, how, f), wrap = (x, right) => (inner(n, x, right) ? `(${t(x, true)})` : t(x, !right && first));
  switch (n[0]) {
    case "num": return num(n[1]);
    case "var": { const v = valueOf(n[1], how); return v === null ? how.name?.(n[1])?.text ?? n[1] : low(n, how) && !first ? `(${num(v)})` : num(v); }
    case "neg": return `−${["bin"].includes(n[1][0]) ? `(${t(n[1], true)})` : t(n[1])}`;
    case "bin": { const base = n[1] === "^" ? (inner(n, n[2]) ? `(${t(n[2], true)})` : t(n[2])) : ""; return n[1] === "^" ? n[3][0] === "num" && [2, 3].includes(n[3][1]) ? `${base}${n[3][1] === 2 ? "²" : "³"}` : `${base}^${wrap(n[3], true)}` : `${wrap(n[2])} ${OPS[n[1]]} ${wrap(n[3], true)}`; }
    case "cmp": return `${t(n[2], true)} ${CMP[n[1]] ?? n[1]} ${t(n[3], true)}`;
    case "not": return `not (${t(n[1], true)})`;
    case "and": case "or": return `${wrap(n[1])} ${n[0]} ${wrap(n[2], true)}`;
    case "if": return `if ${t(n[1], true)} then ${t(n[2], true)} else ${t(n[3], true)}`;
    case "call": { const a = n[2].map((x) => t(x, true)); return n[1] === "sqrt" ? `√(${a[0]})` : n[1] === "sum" ? `Σ ${n[2][0][0] === "var" || rank(n[2][0]) >= 7 ? a[0] : `(${a[0]})`}` : n[1] === "abs" ? `|${a[0]}|` : `${how.name?.(n[1])?.call ?? n[1]}(${a.join(", ")})`; }
    default: return "";
  }
}

export function toMath(n, how = {}, first = true) {
  const m = (x, f = false) => toMath(x, how, f), br = (h) => `<mrow><mo>(</mo>${h}<mo>)</mo></mrow>`, op = (o) => `<mo>${esc(o)}</mo>`, says = (w) => `<mtext>${w}</mtext>`;
  const wrap = (x, right) => (inner(n, x, right) && !(x[0] === "bin" && x[1] === "/") ? br(m(x, true)) : m(x, !right && first));
  switch (n[0]) {
    case "num": return numML(n[1]);
    case "var": { const v = valueOf(n[1], how); return v === null ? how.name?.(n[1])?.math ?? `<mi>${esc(n[1])}</mi>` : low(n, how) && !first ? br(numML(v)) : numML(v); }
    case "neg": return `<mrow>${op("−")}${n[1][0] === "bin" ? br(m(n[1], true)) : m(n[1])}</mrow>`;
    case "bin":
      if (n[1] === "/") return `<mfrac><mrow>${m(n[2], true)}</mrow><mrow>${m(n[3], true)}</mrow></mfrac>`;
      if (n[1] === "^") return `<msup><mrow>${rank(n[2]) < 9 || (n[2][0] === "var" && valueOf(n[2][1], how) < 0) ? br(m(n[2], true)) : m(n[2], true)}</mrow><mrow>${m(n[3], true)}</mrow></msup>`;
      return `<mrow>${wrap(n[2])}${op(OPS[n[1]])}${wrap(n[3], true)}</mrow>`;
    case "cmp": return `<mrow>${m(n[2], true)}${op(CMP[n[1]] ?? n[1])}${m(n[3], true)}</mrow>`;
    case "not": return `<mrow>${says("not\u00a0")}${br(m(n[1], true))}</mrow>`;
    case "and": case "or": return `<mrow>${wrap(n[1])}${says(`\u00a0${n[0]}\u00a0`)}${wrap(n[2], true)}</mrow>`;
    case "if": return `<mrow>${says("if\u00a0")}${m(n[1], true)}${says("\u00a0then\u00a0")}${m(n[2], true)}${says("\u00a0else\u00a0")}${m(n[3], true)}</mrow>`;
    case "call": {
      const a = n[2].map((x) => m(x, true));
      if (n[1] === "sqrt") return `<msqrt>${a[0]}</msqrt>`;
      if (n[1] === "sum") return `<mrow>${op("∑")}${rank(n[2][0]) < 7 ? br(a[0]) : a[0]}</mrow>`;
      if (n[1] === "abs") return `<mrow><mo>|</mo>${a[0]}<mo>|</mo></mrow>`;
      return `<mrow>${says(esc(how.name?.(n[1])?.call ?? n[1]))}<mo>(</mo>${a.join("<mo>,</mo>")}<mo>)</mo></mrow>`;
    }
    default: return "";
  }
}
export const mathTag = (html, text) => `<math display="block"><semantics><mrow>${html}</mrow><annotation encoding="text/plain">${esc(text)}</annotation></semantics></math>`;

// How a symbol is written: "S_xy" with xy below the line, "x̄" as it is; a name of a model is a word.
export function symbol(show, { word = false } = {}) {
  const s = String(show), i = word ? -1 : s.indexOf("_");
  if (i < 0) return { text: s, math: word ? `<mi mathvariant="normal">${esc(s)}</mi>` : `<mi>${esc(s)}</mi>`, call: s };
  return { text: s, math: `<msub><mi>${esc(s.slice(0, i))}</mi><mi>${esc(s.slice(i + 1))}</mi></msub>`, call: s };
}

// Equal but for the rounding of the computer. scale: the size of the numbers that went in.
export const same = (a, b, scale = 0) => Math.abs(a - b) <= Math.max(1e-6 * Math.max(Math.abs(a), Math.abs(b)), 1e-10 * scale, 1e-300);
