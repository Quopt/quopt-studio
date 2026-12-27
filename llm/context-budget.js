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
// The context budget of the language model (owner, 2026-12-20). A model in the
// browser reads 4096 tokens at most (WebLLM's context_window_size for these
// Qwen builds), the answer included. Four rules:
//   1. One token counter, calibrated on what WebLLM reports (usage.prompt_tokens)
//      per model, instead of two guesses (characters / 3.2 and / 2.7).
//   2. A prompt that is too long is shortened, never refused: tables become a
//      summary, older turns one line, long tool results their first lines.
//   3. Each task keeps its own room for the answer (a tool call needs ~100
//      tokens, a story ~400), not always 1024.
//   4. Fixed parts first (system rules, the tool catalogue), so WebLLM's prefix
//      cache reads them once; older tool results are replaced by one line.
// Pure, no DOM; tested in Node: tests/context-budget.test.mjs.

// Room for the answer per task, in tokens.
export const ANSWER_RESERVE = { choose: 120, tool: 200, answer: 450, story: 450, explain: 450, form: 600, suggest: 160, default: 600 };
export const DEFAULT_CONTEXT = 4096;
// Tokens a chat message costs beyond its text (role markers of the Qwen chat template).
export const MESSAGE_OVERHEAD = 8;

// Characters per token, learnt per model from WebLLM's own count. Starts at a
// value measured on the app's prompts (English with numbers and JSON: ~3.2).
// These models read every digit as a token of its own (the \p{N} in their tokenizer.json), so
// a table of long numbers holds far more tokens than its length says: 7,978 tokens in a prompt
// estimated under 3,463 (vaccination.qs at size S, 2026-12-22). Digits are counted one by one.
export const digitsIn = (s) => (String(s ?? "").match(/\d/g) ?? []).length;

export class TokenCounter {
  constructor(ratio = 3.2) { this.ratio = ratio; this.samples = 0; }
  text(s) { const d = digitsIn(s); return Math.ceil((String(s ?? "").length - d) / this.ratio + d); }
  messages(msgs) { return (msgs ?? []).reduce((n, m) => n + this.text(m.content) + MESSAGE_OVERHEAD, 0); }
  // After a call: the characters sent and the prompt tokens WebLLM counted.
  // A moving average, so one odd prompt does not throw the estimate off.
  calibrate(chars, promptTokens, digits = 0) {
    if (!(chars > 200) || !(promptTokens > 50)) return this.ratio;
    const r = (chars - digits) / Math.max(1, promptTokens - digits);
    if (r < 1.5 || r > 6) return this.ratio; // not a plausible tokenisation: ignore
    this.samples += 1;
    const w = Math.max(0.2, 1 / this.samples);
    this.ratio = this.ratio * (1 - w) + r * w;
    return this.ratio;
  }
}

// The largest prompt for a task: the context minus the answer's room and a
// small margin for the estimate.
export function promptLimit(task = "default", context = DEFAULT_CONTEXT) {
  const reserve = ANSWER_RESERVE[task] ?? ANSWER_RESERVE.default;
  return Math.floor((context - reserve) * 0.95);
}

// Extra thinking (config.js thinking; owner, 2026-12-27): only for a request in which the language
// model chooses or calculates. A request that words an answer goes without. How many tokens it may
// think: the model's budget, or less when the prompt and the answer leave less room; under
// THINK_MIN it does not think at all.
export const THINKING_TASKS = ["choose", "tool", "form"];
export const THINK_MIN = 100;
export function thinkingBudget(task, { budget = 0, context = DEFAULT_CONTEXT, prompt = 0, answer = ANSWER_RESERVE.default } = {}) {
  if (!THINKING_TASKS.includes(task)) return 0;
  const room = Math.floor(context * 0.95 - prompt - answer); // the same margin for the estimate as promptLimit
  const n = Math.min(budget, room);
  return n >= THINK_MIN ? n : 0;
}

// How long a conversation may grow before a fresh one starts: at4096 (config.js historyTokens) for
// a context of 4096, the same share of any other context.
export const historyLimit = (at4096, context = DEFAULT_CONTEXT) => Math.floor((at4096 * context) / DEFAULT_CONTEXT);

// The first and last lines of a text, with a line that says how many were left out.
export function shortenLines(text, maxLines) {
  const lines = String(text ?? "").split("\n");
  if (lines.length <= maxLines) return String(text ?? "");
  const head = Math.max(1, Math.ceil(maxLines * 0.7)), tail = Math.max(0, maxLines - head - 1);
  return [...lines.slice(0, head), `… (${lines.length - head - tail} line(s) left out)`, ...(tail ? lines.slice(-tail) : [])].join("\n");
}

// A text cut to about n tokens, at a line end where possible.
export function shortenText(text, maxTokens, counter = new TokenCounter()) {
  const s = String(text ?? "");
  if (counter.text(s) <= maxTokens) return s;
  const maxChars = Math.max(40, Math.floor((s.length * maxTokens) / counter.text(s)) - 40);
  const cut = s.slice(0, maxChars), nl = cut.lastIndexOf("\n");
  return `${nl > maxChars * 0.6 ? cut.slice(0, nl) : cut} … (shortened: ${s.length - maxChars} more characters)`;
}

// One line for an older tool result in a conversation: its first line.
export function digest(text, maxChars = 160) {
  const lines = String(text ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
  const first = lines[0] ?? "";
  return `${first.length > maxChars ? `${first.slice(0, maxChars - 1)}…` : first}${lines.length > 1 ? ` (+${lines.length - 1} line(s), shortened)` : ""}`;
}

// A table the model may read: at most maxRows rows, and when rows were left
// out the rows with the lowest and highest value of the first numeric column,
// so the extremes are still there to talk about. t: {schema|columns, rows, num_rows}.
export function shrinkTable(t, maxRows = 12) {
  const cols = (t.schema ?? t.columns ?? []).map((c) => (typeof c === "string" ? c : c.name));
  const rows = t.rows ?? [];
  if (rows.length <= maxRows) return { ...t, shown: rows.length };
  const k = cols.findIndex((_, i) => rows.some((r) => typeof r[i] === "number"));
  const keep = new Set(rows.slice(0, Math.max(1, maxRows - 2)).map((_, i) => i));
  if (k >= 0) {
    let lo = -1, hi = -1;
    rows.forEach((r, i) => { const v = r[k]; if (typeof v !== "number") return; if (lo < 0 || v < rows[lo][k]) lo = i; if (hi < 0 || v > rows[hi][k]) hi = i; });
    if (lo >= 0) keep.add(lo);
    if (hi >= 0) keep.add(hi);
  }
  const idx = [...keep].sort((a, b) => a - b).slice(0, maxRows);
  return { ...t, rows: idx.map((i) => rows[i]), num_rows: t.num_rows ?? rows.length, shown: idx.length,
    note: `${idx.length} of ${t.num_rows ?? rows.length} rows shown${k >= 0 ? `, with the lowest and highest ${cols[k]}` : ""}` };
}

// Make a conversation fit: system message and the last user message stay; first
// older turns become one line each (oldest first), then the longest message is
// cut by lines, then by characters. Returns {msgs, tokens, trimmed, fits}.
export function fitMessages(msgs, limit, counter = new TokenCounter()) {
  let out = msgs.map((m) => ({ ...m }));
  let tokens = counter.messages(out);
  if (tokens <= limit) return { msgs: out, tokens, trimmed: false, fits: true };
  const last = out.length - 1;
  // 1. Older turns (not the system message, not the last message) to one line.
  for (let i = 1; i < last && tokens > limit; i++) {
    if (out[i].role === "system") continue;
    const d = digest(out[i].content);
    if (d.length < String(out[i].content).length) { out[i] = { ...out[i], content: d }; tokens = counter.messages(out); }
  }
  // 2. The longest message by lines, then by characters, until it fits.
  for (let round = 0; round < 6 && tokens > limit; round++) {
    let j = 0;
    out.forEach((m, i) => { if (String(m.content).length > String(out[j].content).length) j = i; });
    const over = tokens - limit, have = counter.text(out[j].content);
    const target = Math.max(60, have - over - 20);
    const lines = String(out[j].content).split("\n").length;
    const byLines = lines > 8 ? shortenLines(out[j].content, Math.max(6, Math.floor((lines * target) / have))) : out[j].content;
    out[j] = { ...out[j], content: counter.text(byLines) <= target ? byLines : shortenText(byLines, target, counter) };
    tokens = counter.messages(out);
  }
  return { msgs: out, tokens, trimmed: true, fits: tokens <= limit };
}

// A tool's answer as short text for the language model: a fact block
// ({text, notes, tables}) or any JSON value, at most maxTokens. Rows are
// shown as "a | b | c" lines, arrays as their first items, so a small model
// reads it easily and the number check can find every number.
export function toolText(value, maxTokens = 300, counter = new TokenCounter()) {
  const lines = [];
  const cell = (v) => (v === null || v === undefined ? "" : typeof v === "number" ? String(Math.round(v * 1e6) / 1e6) : typeof v === "object" ? JSON.stringify(v) : String(v));
  const table = (key, t) => {
    const s = shrinkTable(t, t.all ? 16 : 10); // all: a row for every group; the twelve provinces are not cut to eight
    const cols = (s.schema ?? s.columns ?? []).map((c) => (typeof c === "string" ? c : c.name));
    lines.push(`Table ${key} (${s.num_rows ?? s.rows.length} rows${s.note ? `; ${s.note}` : ""}):`, cols.join(" | "), ...s.rows.map((r) => r.map(cell).join(" | ")));
  };
  const walk = (v, depth = 0) => {
    if (v === null || v === undefined) return;
    if (typeof v !== "object") { lines.push(cell(v)); return; }
    if (Array.isArray(v)) {
      const show = v.slice(0, 12);
      for (const x of show) {
        if (x && typeof x === "object" && !Array.isArray(x)) lines.push(`- ${Object.entries(x).filter(([, y]) => y !== null && y !== undefined && y !== "").map(([k, y]) => `${k}: ${typeof y === "object" ? JSON.stringify(y).slice(0, 120) : cell(y)}`).join("; ")}`);
        else lines.push(`- ${cell(x)}`);
      }
      if (v.length > show.length) lines.push(`(${v.length - show.length} more; ask with offset ${show.length})`);
      return;
    }
    if (typeof v.text === "string" || v.tables) {
      if (v.text) lines.push(v.text);
      for (const n of v.notes ?? []) lines.push(`- ${n}`);
      for (const [k, t] of Object.entries(v.tables ?? {})) if (t?.rows) table(k, t);
      return;
    }
    for (const [k, x] of Object.entries(v)) {
      if (x === null || x === undefined || x === "") continue;
      if (Array.isArray(x) && !x.length) { lines.push(`${k}: none`); continue; }
      if (x && typeof x === "object" && Array.isArray(x.rows) && (x.schema || x.columns)) { table(k, x); continue; }
      if (typeof x === "object" && depth < 1) { lines.push(`${k}:`); walk(x, depth + 1); continue; }
      lines.push(`${k}: ${typeof x === "object" ? JSON.stringify(x).slice(0, 200) : cell(x)}`);
    }
  };
  walk(value);
  if (!lines.length) lines.push(Array.isArray(value) ? "Nothing found (an empty list)." : "Done; the tool returned nothing to read.");
  // By its length alone, digits included: a table of numbers keeps its rows. The whole prompt is
  // still made to fit with the digits counted (fitMessages).
  return shortenText(lines.join("\n"), maxTokens, { text: (s) => Math.ceil(String(s ?? "").length / counter.ratio) });
}
