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
// node app/workspace/tests/chat.test.mjs — what the assistant asks back, and which text answers it (chat.js).
import assert from "node:assert/strict";
import { backOf, wordsOf, waiting, replyTo, inOwnWords } from "../chat.js";
const name = { nameAsk: { q: "Which kind is Laarn?", said: "Laarn", choices: ["Baarn", "Laren"] }, text: "“Laarn” is not in this model. Which one do you mean?\n\n1. Baarn\n2. Laren" };
const calc = { calcAsk: { q: "How much is it?", choices: ["price", "cost"] }, text: "Which?" };
assert.deepEqual(backOf(name), { kind: "name", choices: ["Baarn", "Laren"] });
assert.equal(backOf(calc).kind, "calc");
assert.deepEqual(backOf({ answer: { before: "Which?", asked: { question: "Which?", options: ["a"] } } }), { kind: "agent", choices: ["a"] });
assert.deepEqual(backOf({ asksBack: true, text: "One at a time." }), { kind: "own", choices: [] });
assert.equal(backOf({ text: "The mean is 3." }), null, "an answer is no question back");
assert.equal(wordsOf(name, ["Baarn", "Laren"]), "“Laarn” is not in this model. Which one do you mean?", "the numbered lines are buttons");
assert.equal(wordsOf({ text: "1. Baarn" }), "1. Baarn", "without choices the text stays whole");
assert.ok(wordsOf({ text: "word ".repeat(2000) }).length <= 1502);
const turn = { kind: "name", choices: ["Baarn", "Laren"], text: "" }, free = { kind: "agent", choices: [], text: "" };
assert.equal(waiting([{ turns: [turn] }]), turn);
assert.equal(waiting([{ turns: [turn] }, { turns: [] }]), null, "only the last question waits");
assert.equal(waiting([{ turns: [{ ...turn, said: "Laren" }] }]), null);
assert.equal(waiting([{ turns: [{ ...turn, kind: "own" }] }]), null);
assert.deepEqual(replyTo(turn, "2"), { i: 1, said: "Laren" });
assert.deepEqual(replyTo(turn, "Baarn"), { i: 0, said: "Baarn" });
assert.equal(replyTo(turn, "How many towns are there?"), null, "a question of its own");
assert.deepEqual(replyTo(free, "the blue one"), { i: -1, said: "the blue one" });
assert.equal(replyTo(free, "What is the mean?"), null);
assert.equal(replyTo(null, "2"), null);
assert.equal(inOwnWords(turn, name, "Utrecht"), "Which kind is Utrecht?");
assert.equal(inOwnWords({ kind: "calc" }, calc, "the total"), "How much is it? (the total)");
assert.equal(inOwnWords(free, null, "blue"), "blue");
console.log("chat: questions back, their choices and their answers");
