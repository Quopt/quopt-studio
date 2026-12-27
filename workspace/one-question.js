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
// Two different things in one question: "How many penguins are on Biscoe, and what is the mean weight on Dream?".
// Often only one of them was answered, and nothing said so (owner, 2026-12-27). The app looks before the language
// model does and asks for one thing at a time, the same with every model. In doubt it is one question: a refused
// good question is worse than what happened before. The words per language stand in locales/.
import { rx, words } from "../locales/index.js";
import { asksFigure, edgeOf } from "./calc-order.js";

const END = "(?![\\p{L}\\d])";
const LEAD = "(?:(?:{ask_lead}|{tell_lead}|{figure_lead})(?![\\p{L}\\d])[ ,:]*)*";
const starts = (s) => rx(`^${LEAD}{ask_word}${END}`, "iu").test(s);
const main = (s) => rx(`^${LEAD}(?:{how_much}${END}|(?<={tell_lead}\\s+)(?!{ask_word}${END})|{ask_word}${END}.*(?<![\\p{L}\\d]){main_verb}${END})`, "iu").test(s); // "and what they spend" is a part of the same question
const bare = (s) => s.replace(rx(`^${LEAD}`, "iu"), "");
const inner = (s) => rx(`\\S\\s+{question_part}${END}`, "iu").test(bare(s)); // "how does it depend on how much …": what follows may belong to that
const own = (s) => { // the words that say what it is about
  const plain = new Set(words("question_words"));
  return (s.toLowerCase().match(/[\p{L}\p{N}]+(?:[.,]\p{N}+)*/gu) ?? []).filter((w) => !plain.has(w) && !rx(`^(?:{main_verb}|{same_thing}|{same_figure}|{ask_word}|{figure_lead})$`, "iu").test(w));
};
// Does the second part go on about the first ("and how many are there?", "and what does that mean?")?
function goesOn(first, second) {
  const said = new Set(own(first)), fresh = own(second).filter((w) => !said.has(w));
  if (!fresh.length) return true;
  if (edgeOf(second) && fresh.length === 1) return true; // "at minute 30, and how much at the end": both moments are calculated
  return fresh.length === 1 && !rx(`^${LEAD}{how_much}${END}`, "iu").test(second) && rx(`(?<![\\p{L}\\d]){same_thing}${END}`, "iu").test(second);
}
// -> [first, second], or null when it is one question.
export function twoQuestions(text) {
  const q = String(text ?? "").trim().replace(/[“"«][^”"»]*[”"»]/g, (m) => m.replace(/[?.,!]/g, " ")).replace(/\s+/g, " ");
  const parts = [];
  for (const sentence of q.split(/(?<=[?!.;])\s+/)) {
    const s = sentence.replace(/[?!.;\s]+$/, "");
    if (!starts(s)) { // "And on Biscoe?" after a question; a sentence that only tells something is no question
      if (parts.length && /\?$/.test(sentence) && s.split(" ").length > 1) parts.push(s);
      continue;
    }
    let rest = s;
    for (const m of [...s.matchAll(rx(`(?:\\s*,)?\\s+(?:{and_also}|{also_word})(?:\\s+{also_word})?\\s+(?=(?:{tell_lead}|{ask_word})${END})|\\s*,\\s+(?={ask_word}${END})`, "giu"))]) {
      const at = rest.length - (s.length - m.index), before = rest.slice(0, at), after = rest.slice(at + m[0].length);
      if (at <= 0 || !starts(before) || inner(before) || rx(`(?<![\\p{L}\\d]){compares}${END}`, "iu").test(before) || !main(after)) continue;
      if (/^\s*,\s+$/.test(m[0]) && !(asksFigure(before) && main(before))) continue; // "When it rains, how many bikes are rented?"
      parts.push(before); rest = after;
    }
    parts.push(rest);
  }
  if (parts.length < 2 || !parts.some(asksFigure)) return null;
  const second = parts.slice(1).find((p) => !goesOn(parts[0], p));
  return second ? [parts[0], second] : null;
}
