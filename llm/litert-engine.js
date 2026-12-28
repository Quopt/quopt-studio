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

// Every request goes without thinking. Should a thought stand in the text after all, it is taken
// out: never part of an answer.
const withoutThoughts = (text) => String(text ?? "").replace(/<\|channel>thought[\s\S]*?(<channel\|>|$)/g, "").replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim();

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

  // One request: {text, finishReason, usage}. usage.extra.json says how a JSON answer came:
  // "tool", "text" (the model wrote it as text) or "invalid", with "again" when it was asked twice.
  async function run({ messages, max_tokens, temperature = 0, response_format, extra_body }, onText) {
    const chat = (msgs, tools, onDelta) => ask("chat", { messages: msgs, maxTokens: max_tokens, temperature, thinking: extra_body?.enable_thinking === true, tools: tools?.map((x) => x.tool) ?? null }, onDelta);
    if (!response_format?.schema) return chat(messages, null, onText);
    const schema = JSON.parse(response_format.schema), tools = schemaTools(schema), choice = isToolChoice(schema);
    const asText = () => chat(messages.map((m, i) => (i === messages.length - 1 ? { ...m, content: `${m.content}\n\n${PLAIN}` } : m)), null);
    // The JSON of an answer, or why there is none.
    const read = (r) => {
      const call = tools && callText(tools, r.toolCalls), raw = call ?? jsonInText(r.text) ?? plainAnswer(r), text = raw === null || choice ? raw : JSON.stringify(filled(schema, JSON.parse(raw)));
      const bad = text === null ? "it is not one JSON object" : choice ? null : misfit(schema, JSON.parse(text));
      return { text, bad, way: call ? "tool" : "text" };
    };
    // A sentence instead of the tool answer: handed on as that, marked plain; agent.js takes it once a tool gave something.
    const plainAnswer = (r) => { const t = withoutThoughts(r.text).replace(/^answer:\s*/i, ""); return choice && tools?.some((x) => x.tool.name === "answer") && r.finishReason === "stop" && t.length > 20 && !/[{}<>]|```/.test(t) ? JSON.stringify({ tool: "answer", text: t, plain: true }) : null; };
    let r, again = false;
    if (!tools) r = await asText();
    else {
      try { r = await chat(messages, tools); } catch (e) {
        if (!/constraint|llguidance|parse .*tool call|tool call/i.test(e.message)) throw e;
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
    interruptGenerate() { worker.postMessage({ kind: "qs-litert", id: 0, op: "stop" }); },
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
