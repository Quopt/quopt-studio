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
// The engine of a model on LiteRT-LM (@litert-lm/core, Apache-2.0), with the part of WebLLM's
// interface that llm-client.js uses: chat.completions.create(), interruptGenerate(), unload().
// The model runs in litert-worker.js. Which models use it: the field litert in config.js.
//
// The library cannot force an answer into a JSON format, as WebLLM does; about 1 in 12 answers of
// the tool loop was not valid at first (Gemma 4 12B, 2026-12-24). So every JSON answer is checked
// here. One that is not valid is asked once more, and what is then still not valid comes back as a
// sentence without JSON: every caller takes that as "no answer", never as a change to make.
import { schemaTools, callText, jsonInText, isToolChoice, misfit, filled } from "./litert-schema.js";

const PLAIN = "Write only the JSON object, nothing else."; // as agent.js asks without a grammar
const BROKEN_CALL = /constraint|llguidance|parse .*tool call|tool call/i; // a call that broke in the library

// The library keeps thoughts apart from the answer. Should they stand in the text after all, they
// are taken out: never part of an answer, never read as JSON.
export const withoutThoughts = (text) => String(text ?? "").replace(/<\|channel>thought[\s\S]*?(<channel\|>|$)/g, "").replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim();

// At the limit of its thoughts the model may go on thinking in the answer itself (seen with M, 2026-12-27).
// So after thinking only one JSON object counts, bare or in a code block: anything before or after it is a
// thought, and nothing of that text is read. Also right while the text is still coming in.
export function strayThought(text) {
  let t = String(text ?? "").trimStart();
  if (t.startsWith("<|channel>")) { if (!t.includes("<channel|>")) return false; t = withoutThoughts(t); }
  if (["<|channel>", "```json"].some((x) => x.startsWith(t))) return false;
  t = t.replace(/^```(?:json)?\s*/, "");
  if (!t) return false;
  if (t[0] !== "{") return true;
  let depth = 0, quoted = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) { if (c === "\\") i++; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return !/^\s*`{0,3}\s*$/.test(t.slice(i + 1));
  }
  return /<\|channel>|<channel\|>/.test(t);
}

// Start the model in its Worker. onProgress({progress, text}) while it downloads and goes to the GPU.
export async function createLiteRTEngine(worker, { lib, model, maxNumTokens, onProgress = () => {} }) {
  const waiting = new Map();
  let ids = 0;
  worker.addEventListener("message", (ev) => {
    const m = ev.data;
    if (m?.kind === "qs-litert-progress") onProgress({ progress: m.progress, text: m.text });
    if (m?.kind !== "qs-litert") return;
    const w = waiting.get(m.id);
    if (!w) return;
    if (m.delta !== undefined) { w.onDelta?.(m.delta); return; }
    waiting.delete(m.id);
    if (m.error) w.reject(errorOf(m.error)); else w.resolve(m.result);
  });
  const ask = (op, data = {}, onDelta = null) => new Promise((resolve, reject) => {
    const id = ++ids;
    waiting.set(id, { resolve, reject, onDelta });
    worker.postMessage({ kind: "qs-litert", id, op, ...data });
  });
  await ask("load", { lib, model, maxNumTokens });

  // What a JSON answer must look like: read(r) gives its text, or bad: why there is none.
  function form(response_format) {
    const schema = JSON.parse(response_format.schema), tools = schemaTools(schema), choice = isToolChoice(schema);
    const read = (r) => {
      const call = tools && callText(tools, r.toolCalls), raw = call ?? jsonInText(r.text) ?? plainAnswer(r), text = raw === null || choice ? raw : JSON.stringify(filled(schema, JSON.parse(raw)));
      const bad = text === null ? "it is not one JSON object" : choice ? null : misfit(schema, JSON.parse(text));
      return { text, bad, way: call ? "tool" : "text" };
    };
    // A sentence instead of the tool answer: handed on as that, marked plain; agent.js takes it once a tool gave something.
    const plainAnswer = (r) => { const t = withoutThoughts(r.text).replace(/^answer:\s*/i, ""); return choice && tools?.some((x) => x.tool.name === "answer") && r.finishReason === "stop" && t.length > 20 && !/[{}<>]|```/.test(t) ? JSON.stringify({ tool: "answer", text: t, plain: true }) : null; };
    return { tools, choice, read };
  }
  const plainly = (messages) => messages.map((m, i) => (i === messages.length - 1 ? { ...m, content: `${m.content}\n\n${PLAIN}` } : m));

  // Extra thinking (owner, 2026-12-27): the model thinks first, at most thinking_budget tokens, which
  // max_tokens holds on top of the answer's own room. No usable answer (none, cut off, or in the wrong
  // form): the request goes once more, exactly as without thinking. A person's stop ends it.
  let stops = 0;
  async function think({ extra_body: { thinking_budget: n }, max_tokens, ...rest }, onText) {
    const without = { ...rest, max_tokens: max_tokens - n, extra_body: { enable_thinking: false } }, was = stops;
    if (!rest.response_format?.schema) return run(without, onText);
    const { tools, read } = form(rest.response_format);
    let r = null, out = null, sofar = "", strayed = false;
    const watch = (piece) => { // a thought in the answer: the rest is not waited for
      sofar += piece;
      if (!strayed && strayThought(sofar)) { strayed = true; worker.postMessage({ kind: "qs-litert", id: 0, op: "stop" }); }
    };
    try {
      r = await ask("chat", { messages: tools ? rest.messages : plainly(rest.messages), maxTokens: max_tokens, temperature: rest.temperature ?? 0, thinking: true, thinkingBudget: n, tools: tools?.map((x) => x.tool) ?? null }, watch);
      if (!strayed) out = read({ ...r, text: strayThought(r.text) ? "" : withoutThoughts(r.text) });
    } catch (e) {
      if (!BROKEN_CALL.test(e.message)) throw e;
    }
    const stopped = (r?.finishReason === "abort" && !strayed) || stops !== was;
    if (!stopped && (!out || out.bad)) return run(without, onText);
    const text = out && !out.bad ? out.text : "The answer cannot be used: it was stopped.";
    onText?.(text);
    const usage = r?.usage ?? { prompt_tokens: 0, completion_tokens: 0, extra: {} };
    usage.extra.json = `${out && !out.bad ? out.way : "invalid"} after thinking`;
    return { text, finishReason: stopped ? "abort" : r.finishReason, usage };
  }

  // One request: {text, finishReason, usage}. usage.extra.json says how a JSON answer came:
  // "tool", "text" (the model wrote it as text) or "invalid", with "again" when it was asked twice.
  async function run(req, onText) {
    if (req.extra_body?.enable_thinking === true && req.extra_body.thinking_budget > 0) return think(req, onText);
    const { messages, max_tokens, temperature = 0, response_format, extra_body } = req;
    const chat = (msgs, tools, onDelta) => ask("chat", { messages: msgs, maxTokens: max_tokens, temperature, thinking: extra_body?.enable_thinking === true, tools: tools?.map((x) => x.tool) ?? null }, onDelta);
    if (!response_format?.schema) return chat(messages, null, onText);
    const { tools, choice, read } = form(response_format), asText = () => chat(plainly(messages), null);
    let r, again = false;
    if (!tools) r = await asText();
    else {
      try { r = await chat(messages, tools); } catch (e) {
        if (!BROKEN_CALL.test(e.message)) throw e;
        r = await asText(); again = true; // the call broke in the library: once more without tools
      }
    }
    let out = read(r);
    // The tool loop asks again by itself, with what was wrong. A stopped or cut-off answer is not repeated.
    if (out.bad && !again && !choice && r.finishReason === "stop") { r = await asText(); again = true; out = read(r); }
    r.usage.extra.json = `${out.bad ? "invalid" : out.way}${again ? " again" : ""}`;
    const text = out.bad ? `The answer cannot be used: ${out.bad.replace(/[{}]/g, "")}.` : out.text;
    onText?.(text);
    return { text, finishReason: r.finishReason, usage: r.usage };
  }

  return {
    chat: { completions: { create: async (req) => {
      if (!req.stream) {
        const r = await run(req);
        return { choices: [{ message: { role: "assistant", content: r.text }, finish_reason: r.finishReason }], usage: r.usage };
      }
      return stream((onText) => run(req, onText));
    } } },
    interruptGenerate() { stops++; worker.postMessage({ kind: "qs-litert", id: 0, op: "stop" }); },
    unload: () => ask("unload"),
  };
}

// WebLLM's stream: pieces of text, then the finish reason, then the usage.
async function* stream(start) {
  const queue = [];
  let wake = () => {}, done = null, failed = null;
  start((piece) => { queue.push(piece); wake(); }).then((r) => { done = r; wake(); }, (e) => { failed = e; wake(); });
  for (;;) {
    while (queue.length) yield { choices: [{ delta: { content: queue.shift() }, finish_reason: null }] };
    if (failed) throw failed;
    if (done) break;
    await new Promise((r) => { wake = r; if (queue.length || done || failed) r(); });
  }
  yield { choices: [{ delta: {}, finish_reason: done.finishReason }] };
  yield { choices: [], usage: done.usage };
}

// A prompt that is too long: with the words of WebLLM, which the app knows (assistant.js asks
// again with a shorter one).
export function errorOf({ message, name }) {
  const n = /too long\. Exceeding the maximum number of tokens allowed: (\d+)/.exec(message)?.[1];
  return Object.assign(new Error(n ? `the prompt is too long, number of prompt tokens: ${n}` : message), { name: name ?? "Error" });
}
