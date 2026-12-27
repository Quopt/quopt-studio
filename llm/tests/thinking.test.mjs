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
// Extra thinking (owner, 2026-12-27), without a GPU or a model: the budget, off by default and then
// nothing changes, once more without thinking when it gives no usable answer, and thoughts that never
// count as an answer. Run: node app/llm/tests/thinking.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { llmConfig } from "../../config.js";
import { thinkingBudget, ANSWER_RESERVE } from "../context-budget.js";
import { createLiteRTEngine, withoutThoughts, strayThought } from "../litert-engine.js";
import { estimateSize, roomToThink } from "../size-gate.js";
import { Assistant } from "../../workspace/assistant.js";
import { toolList } from "../../workspace/intents.js";
import { loopAllows } from "../../workspace/tool-meta.js";

globalThis.addEventListener ??= () => {}; // a page has these (gpu-budget.js)
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const M = llmConfig.models.find((m) => m.thinking), S = llmConfig.models.find((m) => m.tier === 2), XS = llmConfig.models.find((m) => m.tier === 1);
assert.deepEqual(llmConfig.models.filter((m) => m.thinking).map((m) => m.tier), [3], "only M thinks");

// ---- the budget
const B = (task, prompt, more = {}) => thinkingBudget(task, { budget: 300, context: 3072, prompt, answer: ANSWER_RESERVE[task], ...more });
for (const t of ["choose", "tool", "form"]) assert.equal(B(t, 1000), 300, t);
for (const t of ["answer", "story", "explain", "suggest"]) assert.equal(B(t, 100), 0, `${t} words an answer`);
assert.equal(B("tool", 2918 - 200 - 150), 150, "less room, a smaller budget");
assert.equal(B("tool", 2918 - 200 - 100), 100); assert.equal(B("tool", 2918 - 200 - 99), 0, "under 100 tokens it does not think");
assert.equal(B("tool", 5000), 0); assert.equal(thinkingBudget("tool"), 0);

// ---- which computer gets the longer context
const pc = (card, gpu, ram) => roomToThink(estimateSize({ ok: true, gpu, card }, { deviceMemory: ram, platform: "windows" }), { deviceMemory: ram, card });
assert.equal(pc("NVIDIA GeForce RTX 4060 Laptop GPU", "nvidia", 32), false, "8 GB");
assert.equal(pc("NVIDIA GeForce RTX 4070", "nvidia", 16), true, "12 GB");
assert.equal(pc("AMD Radeon 890M Graphics", "amd", 32), true); assert.equal(pc("AMD Radeon 890M Graphics", "amd", 16), false);
assert.equal(pc("Some card", "nvidia", 32), false, "not known"); assert.equal(roomToThink(null), false);

// ---- the engine
const schema = { type: "object", properties: { recipe: { type: "string", enum: ["rfm", "none"] } }, required: ["recipe"] };
const messages = [{ role: "system", content: "s" }, { role: "user", content: "q" }];
const usage = () => ({ prompt_tokens: 100, completion_tokens: 20, extra: {} });
async function engineOf(...answers) {
  let stopped = false; const on = [], chats = [], w = { addEventListener: (_, f) => on.push(f), postMessage(m) {
    if (m.op === "stop") { stopped = true; return; }
    if (m.op === "chat") { chats.push(m); stopped = false; }
    queueMicrotask(() => { const a = m.op === "chat" ? answers.shift() ?? {} : null; if (a?.during) a.during();
      for (const delta of a?.pieces ?? []) { if (stopped) break; a.text = (a.text ?? "") + delta; on.forEach((f) => f({ data: { kind: "qs-litert", id: m.id, delta } })); }
      if (a?.pieces && stopped) a.finish = "abort";
      on.forEach((f) => f({ data: { kind: "qs-litert", id: m.id, ...(a?.error ? { error: { message: a.error } } : { result: a ? { text: a.text ?? "", toolCalls: a.call ? [{ function: { name: "write_json", arguments: a.call } }] : [], finishReason: a.finish ?? "stop", usage: usage() } : true }) } })); });
  } };
  return { e: await createLiteRTEngine(w, { lib: "l/", model: "m", maxNumTokens: 3072 }), chats };
}
const request = (thinking, more = {}) => ({ messages, max_tokens: 200 + (thinking ? 300 : 0), temperature: 0, stream: false, response_format: { type: "json_object", schema: JSON.stringify(schema) }, extra_body: thinking ? { enable_thinking: true, thinking_budget: 300 } : { enable_thinking: false }, ...more });
const send = async (req, ...answers) => { const x = await engineOf(...answers), r = await x.e.chat.completions.create(req); return { text: r.choices[0].message.content, finish: r.choices[0].finish_reason, json: r.usage.extra.json, chats: x.chats }; };
const good = { call: { recipe: "rfm" } }, bare = ({ id, ...m }) => m; // eslint-disable-line no-unused-vars

const off = await send(request(false), good);
assert.deepEqual(Object.keys(off.chats[0]), ["kind", "id", "op", "messages", "maxTokens", "temperature", "thinking", "tools"], "off: the message to the Worker as it always was");
assert.equal(off.chats[0].thinking, false); assert.equal(off.chats[0].maxTokens, 200);
const on = await send(request(true), good);
assert.equal(on.text, '{"recipe":"rfm"}'); assert.equal(on.chats.length, 1);
assert.deepEqual([on.chats[0].thinking, on.chats[0].thinkingBudget, on.chats[0].maxTokens], [true, 300, 500]);
assert.deepEqual({ ...on.chats[0], id: 0, thinking: false, maxTokens: 200, thinkingBudget: undefined }, { ...off.chats[0], id: 0, thinkingBudget: undefined }, "nothing else differs");
// No usable answer: once more, and that request is the one without thinking.
for (const [why, first] of [["nothing", {}], ["cut off in the thoughts", { finish: "length" }], ["not a choice", { call: { recipe: "x" } }], ["text", { text: "I think rfm" }],
  ["only thoughts, with JSON in them", { text: '<|channel>thought\n{"recipe":"none"}' }], ["the call broke", { error: "Failed to parse tool calls: x" }]]) {
  const r = await send(request(true), first, good);
  assert.equal(r.text, '{"recipe":"rfm"}', why); assert.equal(r.chats.length, 2, why); assert.deepEqual(bare(r.chats[1]), bare(off.chats[0]), why);
}
await assert.rejects(send(request(true), { error: "GPU device was lost" }), /device was lost/, "another error is not hidden");
// A stop by the person ends it.
{ const r = await send(request(true), { finish: "abort" }, good); assert.equal(r.chats.length, 1); assert.equal(r.finish, "abort"); assert.ok(!/[{}]/.test(r.text)); }
{ let e; const x = await engineOf({ text: "", during: () => e.interruptGenerate() }, good); e = x.e; const r = await e.chat.completions.create(request(true)); assert.equal(x.chats.length, 1, "stopped just as it ended"); assert.equal(r.choices[0].finish_reason, "abort"); }
// Thoughts in the text are no answer.
assert.equal(withoutThoughts('<|channel>thought\nmaybe {"recipe":"none"}<channel|>{"recipe":"rfm"}'), '{"recipe":"rfm"}');
assert.equal(withoutThoughts("<think>a</think> b"), "b"); assert.equal(withoutThoughts('{"a":1}'), '{"a":1}');
{ const r = await send(request(true), { text: '<|channel>thought\n{"recipe":"none"}<channel|>{"recipe":"rfm"}' }); assert.equal(r.text, '{"recipe":"rfm"}'); assert.equal(r.chats.length, 1); }

// A thought that goes on in the answer, after the limit (M on an RTX 4060, 2026-12-27): stopped at once, nothing of it is read, once more without thinking.
const J = '{"recipe":"none"}', late = [J, "</div>`", "\n\n * `recipe`: none (Correct).", "<channel|>", '{"recipe":"none"}'];
{ const first = { pieces: [...late] }, r = await send(request(true), first, good);
  assert.equal(r.text, '{"recipe":"rfm"}'); assert.equal(r.chats.length, 2); assert.deepEqual(bare(r.chats[1]), bare(off.chats[0]));
  assert.equal(first.text, `${J}</div>\``, "stopped at the first piece that is no answer"); }
for (const text of [late.join(""), `Is it rfm? ${J}`, `${J} or is it rfm?`, `hm<channel|>${J}`, `\`\`\`json\n${J}\n\`\`\`\nWait`]) { const r = await send(request(true), { text }, good); assert.equal(r.text, '{"recipe":"rfm"}', text); assert.equal(r.chats.length, 2, text); }
{ const r = await send(request(true), { finish: "abort", during: null }, good); assert.equal(r.chats.length, 1, "a person's stop still ends it"); }
for (const text of [J, `\`\`\`json\n${J}\n\`\`\``, '{"a":{"b":"} <x> {"},"c":"\\"}"}', `<|channel>thought\nhm<channel|>${J}`]) for (let i = 0; i <= text.length; i++) assert.equal(strayThought(text.slice(0, i)), false, text.slice(0, i));

// ---- the Worker: what the library gets, and thoughts (channels) that it leaves out
{
  const src = readFileSync(new URL("../litert-worker.js", import.meta.url), "utf8").replace("await import(`${lib}dist/index.js`)", "self.L");
  const configs = [], sent = [], hear = [];
  const parts = [{ channels: { thought: 'hm {"recipe":"none"}' } }, { content: [{ type: "text", text: "Hi" }] }, { finish_reason: "stop" }];
  const conv = { sendMessageStream: () => { const list = [...parts]; return { getReader: () => ({ read: async () => (list.length ? { value: list.shift(), done: false } : { done: true }) }) }; }, getBenchmarkInfo: async () => ({}), getTokenCount: async () => 50, close: async () => {} };
  const self = { navigator: { storageBuckets: {} }, postMessage: (m) => sent.push(m), addEventListener: (_, f) => hear.push(f), L: { loadLiteRtLm: async () => {}, SamplerType: { TOP_K: 1 }, Engine: { create: async () => ({ createConversation: async (c) => { configs.push(c); return conv; } }) } } };
  new Function("self", src)(self);
  const post = (m) => hear.forEach((f) => f({ data: { kind: "qs-litert", ...m } })), base = { op: "chat", messages, maxTokens: 9, temperature: 0, tools: null };
  post({ id: 1, op: "load", lib: "l/", model: "m", maxNumTokens: 10 }); post({ id: 2, ...base, thinking: false }); post({ id: 3, ...base, thinking: true, thinkingBudget: 300 });
  for (let i = 0; i < 100 && !sent.some((m) => m.id === 3 && (m.result || m.error)); i++) await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(configs.map((c) => c.thinkingConfig), [{ enableThinking: false }, { enableThinking: true, thinkingTokenBudget: 300 }]);
  assert.deepEqual({ ...configs[0], thinkingConfig: 0 }, { ...configs[1], thinkingConfig: 0 });
  for (const id of [2, 3]) { assert.equal(sent.find((m) => m.id === id && m.result).result.text, "Hi"); assert.deepEqual(sent.filter((m) => m.id === id && m.delta).map((m) => m.delta), ["Hi"]); }
}

// ---- the assistant: off by default; on, only M and only where it chooses
const room = { reserve: async () => ({ ok: true }), release: async () => {} };
function assistantWith(id, { fail = 0, lost = false } = {}) {
  const asked = [], loads = [], llm = { loaded: false, modelId: null, broken: false, isWarm: () => true, schemaText: () => "",
    async load(m, { contextTokens }) { loads.push(contextTokens ?? 4096); if (loads.length <= fail) throw Object.assign(new Error("failed to allocate"), { gpuLost: lost }); this.loaded = true; this.modelId = m; this.contextTokens = contextTokens ?? 4096; },
    async unload() { this.loaded = false; }, async complete(msgs, s, opts) { asked.push({ msgs, s, opts }); return { text: '{"recipe":"rfm"}', seconds: 0.1, finishReason: "stop" }; } };
  const a = new Assistant({ engine: llm, gpuCheck: async () => ({ ok: true, f16: true }) });
  a.budget = room;
  return { a, asked, loads };
}
const job = (x, size, more = {}) => x.a.json(messages, schema, { size, ...more });
{ const x = assistantWith(); assert.equal(x.a.thinking, false, "off by default"); await job(x, "M");
  assert.deepEqual(x.asked[0].opts, { task: "form", maxTokens: 600 }); assert.deepEqual(x.loads, [3072]);
  const says = []; x.a.onThinking = (on) => says.push(on); x.a.thinking = true; await job(x, "M");
  assert.deepEqual(x.asked[1].opts, { task: "form", maxTokens: 900, thinking: 300 }); assert.deepEqual(x.asked[1].msgs, x.asked[0].msgs); assert.deepEqual(says, [true, false]);
  assert.deepEqual(x.loads, [3072], "no reload: the same context on this computer");
  await job(x, "M", { thinks: false }); assert.equal(x.asked[2].opts.thinking, undefined, "a job that only words something"); assert.equal(x.asked[2].opts.maxTokens, 600);
  await job(x, "M", { task: "answer" }); assert.equal(x.asked[3].opts.thinking, undefined); }
// The engine's count of the prompt is far too low after thinking: the token counter keeps its last estimate.
{ const x = assistantWith(), long = [{ role: "user", content: "word ".repeat(400) }], ask = () => x.a.json(long, schema, { size: "M" });
  x.a.llm.complete = async () => ({ text: '{"recipe":"rfm"}', seconds: 0.1, usage: { prompt_tokens: 500, completion_tokens: 20, extra: {} } });
  await ask(); const learnt = x.a.counter().ratio; assert.notEqual(learnt, 3.2, "off: it learns, as before");
  x.a.llm.complete = async () => ({ text: '{"recipe":"rfm"}', seconds: 0.1, usage: { prompt_tokens: 900, completion_tokens: 320, extra: {} } });
  x.a.thinking = true; await ask(); assert.equal(x.a.counter().ratio, learnt); assert.equal(x.a.counter().samples, 1);
  x.a.thinking = false; await ask(); assert.equal(x.a.counter().samples, 2); }
for (const z of ["XS", "S"]) { const x = assistantWith(); await job(x, z); x.a.thinking = x.a.roomToThink = true; await job(x, z); assert.deepEqual(x.asked[1], x.asked[0], `${z} asks the same with the choice on`); assert.deepEqual(x.loads, [4096]); }
// The longer context: where there is room, once more with the usual one when it fails, and back when it goes off.
{ const x = assistantWith(); x.a.thinking = x.a.roomToThink = true; await job(x, "M"); assert.deepEqual(x.loads, [8192]); x.a.thinking = false; await job(x, "M"); assert.deepEqual(x.loads, [8192, 3072]); await job(x, "M"); assert.equal(x.loads.length, 2); }
{ const x = assistantWith(null, { fail: 1 }); x.a.thinking = x.a.roomToThink = true; await job(x, "M"); await job(x, "M"); assert.deepEqual(x.loads, [8192, 3072]); assert.equal(x.asked[0].opts.thinking, 300); }
{ const x = assistantWith(null, { fail: 9 }); x.a.thinking = x.a.roomToThink = true; await assert.rejects(job(x, "M"), (e) => e.cause === "gpu_memory"); assert.deepEqual(x.loads, [8192, 3072], "then the usual way to a smaller size"); }
{ const x = assistantWith(null, { fail: 9, lost: true }); x.a.thinking = x.a.roomToThink = true; await assert.rejects(job(x, "M"), (e) => e.gpuLost); assert.deepEqual(x.loads, [8192], "a GPU that stopped is not tried again"); }

// ---- the tools: a language model that cannot think reads nothing about it
for (const z of ["XS", "S"]) for (const t of toolList().filter((x) => loopAllows(x.name, z))) assert.ok(!/extra.?thinking/i.test(JSON.stringify([t.name, t.description, t.parameters, t.examples])), `${z}: ${t.name}`);
assert.match(toolList().find((t) => t.name === "read_assistant_size").thinking, /extra_thinking/);
assert.ok(S && XS && M);
console.log("extra thinking tests passed");
process.exit(0);
