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
// A name with a slip of the finger (owner, 2026-12-28): “Schiermonikoog” is Schiermonnikoog. The app reads the one name
// of the data that was clearly meant and says so, asks when two names fit, and leaves the rest alone. Without a language
// model, so the same for every size. Codes, numbers and names of less than five letters must be right as they are.
import { bareWords, columnsOf } from "./result-lookup.js";

const fold = (s) => bareWords(s).join(" ");
const letters = (s) => (s.match(/\p{L}/gu) ?? []).length;
const digits = (s) => s.replace(/\D+/g, " ").trim();
const bareName = (s) => String(s).replace(/\s*\([^)]*\)/g, "").trim(); // “Laren” is Laren (NH.)

// How far two names are apart: a letter more, less or another one counts 1; two letters swapped, or a double letter
// written once (or the other way round), half: that is how a known name goes wrong most.
export function slipsApart(a, b) {
  const d = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  const add = (s, i) => (i > 1 && s[i - 1] === s[i - 2] ? 0.5 : 1);
  for (let i = 1; i <= a.length; i++) d[i][0] = d[i - 1][0] + 1;
  for (let j = 1; j <= b.length; j++) d[0][j] = d[0][j - 1] + 1;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + add(a, i), d[i][j - 1] + add(b, j), d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 0.5);
  }
  return d[a.length][b.length];
}

// The names of rows as a person writes them, by their folded form: {“schiermonnikoog”: “Schiermonnikoog”}.
export function nameList(values) {
  const out = new Map();
  for (const v of new Set(values)) {
    if (typeof v !== "string" || v.length > 60 || !/\p{L}/u.test(v)) continue;
    for (const x of [v, bareName(v)]) { const k = fold(x); if (k && k.split(" ").length <= 5 && letters(k) >= 5 && !out.has(k)) out.set(k, x); }
  }
  return out;
}
// What was meant with a name that is not there: {name} when it is clear, {maybe: [names]} when more than one fits, else null.
export function nameMeant(asked, names) {
  const w = fold(asked), long = letters(w);
  if (long < 5 || names.has(w)) return null;
  const limit = long < 12 ? 1 : 2, near = [];
  for (const [k, name] of names) {
    if (Math.abs(k.length - w.length) > limit + 1 || digits(k) !== digits(w)) continue;
    const d = slipsApart(w, k);
    if (d <= limit + 1 && (d <= 1 || k[0] === w[0])) near.push({ k, name, d });
  }
  near.sort((a, b) => a.d - b.d || a.k.length - b.k.length);
  const [first, ...rest] = near;
  if (!first || first.d > limit) return null;
  const others = rest.filter((x) => bareName(x.name) !== bareName(first.name) && x.d <= first.d + 1);
  if (others.length) return { maybe: [first, ...others].slice(0, 4).map((x) => x.name) };
  return first.k[0] === w[0] ? { name: first.name } : { maybe: [first.name] };
}

// The note of a tool that read a name that way.
export const readAs = ({ said, name }) => `There is no “${said}” in the data; it is read as “${name}”.`;

// The names in the text columns of tables, and every word that stands in them: {names, words}.
export function namesIn(tables, texts = []) {
  const values = new Set(), known = new Set(texts.flatMap((x) => bareWords(String(x ?? "").replace(/_/g, " "))));
  for (const t of tables) {
    for (const x of [t.title, ...columnsOf(t)]) for (const w of bareWords(String(x ?? "").replace(/_/g, " "))) known.add(w);
    for (const r of t.rows ?? []) for (const v of r) if (typeof v === "string") values.add(v);
  }
  for (const v of values) for (const w of bareWords(v)) known.add(w);
  const proper = [...values].filter((v) => /(?:^|[^\p{L}\p{N}])\p{Lu}/u.test(v) && !/[_[\]/]/.test(v)); // “infected” and “start_sat” are words of the model, no names
  return { names: nameList(values), proper: nameList(proper), words: known };
}
// The question with its slips repaired: {question, read: [{said, name}], ask: {said, choices} or null}. Careful, because most
// words of a question are no names: a word counts when it has a capital inside the sentence, or eight letters or more, when it
// stands nowhere in the data, and when it is no other form of a name (“apartments”, “Amsterdams”). Only names with a capital are read.
export function readNames(question, { proper: names, words }) {
  const q = String(question ?? ""), tokens = [...q.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].map((m) => ({ at: m.index, end: m.index + m[0].length, text: m[0] })), read = [];
  const most = Math.min(5, Math.max(1, ...[...names.keys()].map((k) => k.split(" ").length))), taken = new Set();
  let ask = null;
  for (let n = most; n > 0; n--) for (let i = 0; i + n <= tokens.length; i++) {
    const part = tokens.slice(i, i + n), said = q.slice(part[0].at, part.at(-1).end), w = fold(said);
    if (part.some((x) => taken.has(x)) || /[.?!;:,]\s/.test(said) || w.split(" ").length !== n || w.split(" ").every((x) => words.has(x))) continue;
    const starts = part[0].at === 0 || /[.?!]\s*$/.test(q.slice(0, part[0].at)), capital = /^\p{Lu}/u.test(said) && !starts;
    if (!capital && letters(w) < 8) continue;
    const parts = w.split(" "), own = n > 1 ? new Map([...names].filter(([k]) => { const x = k.split(" "); return x.length === n && x.every((y, j) => y === parts[j] || letters(y) >= 5); })) : names, hit = nameMeant(said, own);
    if (!hit) continue;
    const other = (name) => { const k = fold(name); return /^(?:e|n|en|s|es|se)$/.test(w.startsWith(k) ? w.slice(k.length) : k.startsWith(w) ? k.slice(w.length) : ""); };
    if (hit.name ? other(hit.name) : hit.maybe.length < 2 || !capital || hit.maybe.some(other)) continue;
    part.forEach((x) => taken.add(x));
    if (hit.name) read.push({ said, name: hit.name, at: part[0].at, end: part.at(-1).end });
    else ask ??= { said, choices: hit.maybe };
  }
  let out = q;
  for (const x of [...read].sort((a, b) => b.at - a.at)) {
    const lead = /^[^\p{L}\p{N}]+/u.exec(x.name)?.[0] ?? "", from = lead && out.slice(0, x.at).endsWith(lead) ? x.at - lead.length : x.at; // the quote of 's-Gravenhage once
    out = out.slice(0, from) + x.name + out.slice(x.end);
  }
  return { question: out, read: read.sort((a, b) => a.at - b.at).map(({ said, name }) => ({ said, name })), ask };
}
