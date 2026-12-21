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
// Reading what was saved before ROADMAP A6c (ADR-0035). The protocol with the
// language model and the notebook cells used Dutch names then; today they are
// English. Notebook cells kept in the browser or in a model file, and answers
// from a model that still writes the old labels, are read through these maps.
// The only place where those old names are allowed in code (the language
// test in tests/language.test.mjs skips this file).
export const OLD_KINDS = { met_cijfers: "with_numbers", zonder_cijfers: "in_words", niet_te_beantwoorden: "not_answerable" };
export const OLD_LABELS = { answer: "ANTWOORD", before: "VOOR", after: "NA" };
export const OLD_TOOLS = { oorzaken: "causes", lussen: "loops", lusscore: "loop_score", vergelijk: "compare", dominantie: "dominance", antwoord: "answer" };

// An answer object of any age in today's fields: {kind, before, after, ...}.
export function normAnswer(a) {
  if (!a || typeof a !== "object") return a;
  const out = { ...a, kind: OLD_KINDS[a.kind] ?? a.kind };
  if (a.voor !== undefined && a.before === undefined) { out.before = a.voor; out.after = a.na ?? ""; delete out.voor; delete out.na; }
  return out;
}
// A step of a why-answer in today's fields: {step, tool, ...}.
export function normStep(s) {
  if (!s || typeof s !== "object" || s.stap === undefined) return s;
  const { stap, ...rest } = s;
  return { ...rest, step: OLD_TOOLS[stap] ?? stap, tool: s.tool ?? OLD_TOOLS[stap] ?? stap };
}
// A notebook cell of any age.
export function normCell(c) {
  if (!c || typeof c !== "object" || !c.answer) return c;
  const answer = normAnswer(c.answer);
  if (Array.isArray(answer.steps)) answer.steps = answer.steps.map(normStep);
  return { ...c, answer };
}
