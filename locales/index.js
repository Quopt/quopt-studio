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
// The phrase packs together (ADR-0035). Code asks for a concept by key and
// gets a pattern that knows every language; it never spells a word itself.
import en from "./en.js";
import nl from "./nl.js";

export const PACKS = [en, nl];

// "(?:a|b|c)": the fragments of every pack for a concept.
export function alt(key) {
  const all = PACKS.flatMap((p) => p.words?.[key] ?? []);
  if (!all.length) throw new Error(`no phrases for "${key}"`);
  return `(?:${[...new Set(all)].join("|")})`;
}
// A pattern with {key} for a concept, e.g. rx("^{export}(?:\\s+{result})?$").
const cache = new Map();
export function rx(template, flags = "i") {
  const k = template + "\u0000" + flags;
  if (!cache.has(k)) cache.set(k, new RegExp(template.replace(/\{([a-z_]+)\}/g, (_, key) => alt(key)), flags));
  return cache.get(k);
}
// Every pack's whole-sentence patterns for a concept, with {WORD} filled in.
export function sentences(key, word) {
  return PACKS.flatMap((p) => p.sentences?.[key] ?? []).map((s) => new RegExp(s.replaceAll("{WORD}", word), "i"));
}
// The plain words of a concept (no patterns), e.g. stop words.
export const words = (key) => PACKS.flatMap((p) => p.words?.[key] ?? []);

// The language of a question: the pack with the most common words in it,
// English when no pack has more (ADR-0030: the answer follows the question).
export function language(text) {
  const q = String(text ?? "");
  let best = en, score = 0;
  for (const p of PACKS) {
    const n = q.match(new RegExp(`\\b(?:${p.detect.join("|")})\\b`, "gi"))?.length ?? 0;
    if (n > score) { best = p; score = n; }
  }
  return best;
}
// A word without the ending its language gives it before a noun ("rode" and "rood" are the same).
export const bareForm = (word, lang) => (lang.inflections ?? []).reduce((w, [from, to]) => w.replace(new RegExp(from, "u"), to), String(word));
// Words per concept that point to tools of the assistant's tool loop, every pack together.
export function toolWords() {
  const out = {};
  for (const p of PACKS) for (const [k, list] of Object.entries(p.tool_words ?? {})) (out[k] ??= []).push(...list);
  return out;
}
// A fixed answer in the language of the question: the pack whose phrases for the concept
// recognise it, else the pack with the most common words; English when a pack has none.
export function fixedAnswer(key, question, concept) {
  const p = PACKS.find((x) => (x.words?.[concept] ?? []).some((w) => new RegExp(w, "i").test(question))) ?? language(question);
  return p.answers?.[key] ?? en.answers[key];
}
// Example phrases per intent and pack: {intent: [{lang, text}]}.
export function examples() {
  const out = {};
  for (const p of PACKS) for (const [id, list] of Object.entries(p.examples ?? {})) for (const text of list) (out[id] ??= []).push({ lang: p.id, text });
  return out;
}
