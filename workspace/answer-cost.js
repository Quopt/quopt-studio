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
// What an answer of the assistant cost (owner, 2026-12-28): how long the question took, how much of
// that was loading the language model, and how many tokens it wrote and how fast. The assistant adds
// up its requests (assistant.js spent), a question takes the sum (ws.js ask) and keeps it in its cell.

/** An empty sum. timed and writing: the tokens of which the writing time is known, and that time in seconds. */
export const noCost = () => ({ requests: 0, read: 0, written: 0, timed: 0, writing: 0, loading: 0 });

/** Add one request to the sum; usage as the engine gives it, or null when it gives none. */
export function addRequest(sum, usage) {
  const written = Number(usage?.completion_tokens) || 0, tps = Number(usage?.extra?.decode_tokens_per_s);
  sum.requests++;
  sum.read += Number(usage?.prompt_tokens) || 0;
  sum.written += written;
  if (written && tps > 0 && Number.isFinite(tps)) { sum.timed += written; sum.writing += written / tps; }
  return sum;
}

const tenth = (x) => Math.round(x * 10) / 10;
/** What the cell keeps, or null when the language model did nothing for this question. */
export function costOf(sum, seconds, size) {
  if (!sum?.requests) return null;
  return { size, seconds: tenth(seconds), loading_seconds: tenth(Math.min(sum.loading, seconds)), requests: sum.requests, tokens_read: sum.read, tokens_written: sum.written,
    tokens_per_second: sum.writing > 0 ? tenth(sum.timed / sum.writing) : null };
}

const span = (s) => (s < 10 ? `${tenth(s)} s` : s < 60 ? `${Math.round(s)} s` : `${Math.floor(Math.round(s) / 60)} min ${Math.round(s) % 60} s`);
/** In one short line: "12 s · 240 tokens · 18 tokens/s". "" for a cell without it (made before this, or without the language model). */
export function costText(c) {
  if (!c || !Number.isFinite(c.seconds)) return "";
  return [`${span(c.seconds)}${c.loading_seconds >= 1 ? ` (${span(c.loading_seconds)} loading the language model)` : ""}`,
    ...(c.tokens_written ? [`${c.tokens_written} tokens`] : []), ...(c.tokens_per_second ? [`${c.tokens_per_second} tokens/s`] : [])].join(" · ");
}
/** The whole story, for the tooltip and the tool read_cell. */
export const costDetail = (c) => (costText(c) ? `Size ${c.size}: ${span(c.seconds)} from the question to the answer${c.loading_seconds >= 1 ? `, of which ${span(c.loading_seconds)} loading the language model` : ""}; ${c.requests} request(s) to the language model, ${c.tokens_read} tokens read and ${c.tokens_written} written${c.tokens_per_second ? `, ${c.tokens_per_second} tokens per second while writing` : ""}.` : "");
