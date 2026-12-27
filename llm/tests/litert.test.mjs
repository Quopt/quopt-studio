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
// The LiteRT-LM adapter without a GPU or a model: the schemas of the app as tools and back, and
// the engine against a Worker that answers by script. Run: node app/llm/tests/litert.test.mjs
import assert from "node:assert/strict";
import { schemaTools, callText, jsonInText, toLiteRT, misfit, filled } from "../litert-schema.js";
import { createLiteRTEngine, errorOf } from "../litert-engine.js";
import { checkWebGPU, LanguageModel } from "../llm-client.js";
import { callSchema, chooseSchema } from "../../workspace/agent.js";

// ---- every form a schema of the app takes
const plain = (s) => { // only what the chat template can hold
  assert.equal(typeof s.type, "string"); assert.ok(!s.anyOf);
  if (s.enum) { assert.equal(s.type, "string"); assert.ok(s.enum.every((x) => typeof x === "string")); }
  for (const [k, v] of Object.entries(s.properties ?? {})) { assert.match(k, /^[A-Za-z_]\w*$/); plain(v); }
  if (s.items) plain(s.items);
};
const round = (schema, call) => { const t = schemaTools(schema); t.forEach((x) => plain(x.tool.parameters)); return JSON.parse(callText(t, [{ type: "function", function: call }])); };

const pick = { type: "object", properties: { recipe: { enum: ["rfm", "none"] }, why: { type: "string" } }, required: ["recipe", "why"] };
assert.deepEqual(round(pick, { name: "write_json", arguments: { recipe: "rfm", why: "x" } }), { recipe: "rfm", why: "x" });

const roles = { type: "object", properties: { roles: { type: "object", properties: { "sales.date": { enum: ["order date", null] }, "sales.keys": { type: "array", items: { enum: ["a", "b"] } }, sales_date: { enum: ["z", null] } }, required: ["sales.date", "sales.keys"] } }, required: ["roles"] };
const tr = schemaTools(roles)[0].tool.parameters.properties.roles;
assert.deepEqual(Object.keys(tr.properties), ["sales_date", "sales_keys", "sales_date_"], "names stay different");
assert.equal(tr.properties.sales_date.description, "sales.date", "the model reads the name of the prompt");
assert.deepEqual(round(roles, { name: "write_json", arguments: { roles: { sales_date: "null", sales_keys: ["a"], sales_date_: "z" } } }), { roles: { "sales.date": null, "sales.keys": ["a"], sales_date: "z" } });

const chosen = [{ name: "read_result", parameters: { type: "object", properties: { key: { type: "string" }, row: { type: ["string", "number"] }, n: { type: "integer" } }, required: ["key"] } }];
const calls = callSchema(chosen, ["read_result", "read_series"]);
assert.deepEqual(schemaTools(calls).map((x) => x.tool.name), ["read_result", "more_tools", "ask_user", "answer"]);
assert.deepEqual(round(calls, { name: "read_result", arguments: { key: "a.b", n: 3 } }), { tool: "read_result", args: { key: "a.b", n: 3 } });
assert.deepEqual(round(calls, { name: "answer", arguments: { text: "Hi" } }), { tool: "answer", text: "Hi" });
assert.deepEqual(round(calls, { name: "more_tools", arguments: { names: ["read_series", "x", "y"] } }), { tool: "more_tools", names: ["read_series", "x"] }, "maxItems is kept by the adapter");
assert.deepEqual(round(chooseSchema(["a", "b"]), { name: "write_json", arguments: { tools: ["a"] } }), { tools: ["a"] });
assert.equal(callText(schemaTools(pick), [{ function: { name: "other", arguments: {} } }]), null);
assert.equal(callText(schemaTools(pick), []), null);
assert.equal(schemaTools({ anyOf: [{ type: "string" }] }), null);
assert.equal(toLiteRT({ enum: [1, 2] }).enum[0], "1");
assert.deepEqual(round({ type: "object", properties: { n: { enum: [1, 2] } } }, { name: "write_json", arguments: { n: "2" } }), { n: 2 });
assert.equal(jsonInText('```json\n{"a": 1}\n```'), '{"a":1}');
assert.equal(jsonInText("no"), null); assert.equal(jsonInText("{a}"), null);

// ---- the engine: streaming, a tool call, text instead of one, an error, a stop
function fakeWorker(script) {
  const on = [], asked = [];
  const say = (data) => on.forEach((f) => f({ data }));
  return { asked, addEventListener: (_, f) => on.push(f), postMessage: (m) => { asked.push(m); queueMicrotask(() => script(m, (x) => say({ kind: "qs-litert", id: m.id, ...x }), say)); } };
}
const usage = () => ({ prompt_tokens: 100, completion_tokens: 5, extra: {} });
const make = async (chat) => { const seen = []; const w = fakeWorker((m, re, say) => { if (m.op === "load") { say({ kind: "qs-litert-progress", progress: 0.5, text: "half" }); re({ result: true }); } else if (m.op === "chat") chat(m, re); else if (m.op !== "stop") re({ result: true }); }); return { w, seen, e: await createLiteRTEngine(w, { lib: "l/", model: "m", maxNumTokens: 3072, onProgress: (p) => seen.push(p) }) }; };
const collect = async (s) => { const out = { text: "" }; for await (const c of s) { out.text += c.choices[0]?.delta?.content ?? ""; out.finish = c.choices[0]?.finish_reason ?? out.finish; out.usage = c.usage ?? out.usage; } return out; };
const req = (x) => ({ messages: [{ role: "system", content: "s" }, { role: "user", content: "q" }], max_tokens: 50, stream: true, ...x });
const rf = { type: "json_object", schema: JSON.stringify(pick) };

{ const { e, w, seen } = await make((m, re) => { re({ delta: "He" }); re({ delta: "llo" }); re({ result: { text: "Hello", toolCalls: [], finishReason: "stop", usage: usage() } }); });
  const r = await collect(await e.chat.completions.create(req()));
  assert.equal(r.text, "Hello"); assert.equal(r.finish, "stop"); assert.equal(r.usage.prompt_tokens, 100); assert.equal(seen[0].progress, 0.5);
  assert.equal(w.asked[0].maxNumTokens, 3072); assert.equal(w.asked[1].tools, null); assert.equal(w.asked[1].thinking, false);
  e.interruptGenerate(); assert.equal(w.asked.at(-1).op, "stop"); assert.equal(await e.unload(), true); }
{ const { e, w } = await make((m, re) => re({ result: { text: "", toolCalls: [{ function: { name: "write_json", arguments: { recipe: "rfm", why: "w" } } }], finishReason: "stop", usage: usage() } }));
  const r = await collect(await e.chat.completions.create(req({ response_format: rf })));
  assert.equal(r.text, '{"recipe":"rfm","why":"w"}'); assert.equal(r.usage.extra.json, "tool"); assert.equal(w.asked[1].tools[0].name, "write_json");
  const once = await e.chat.completions.create({ ...req({ response_format: rf }), stream: false });
  assert.equal(once.choices[0].message.content, '{"recipe":"rfm","why":"w"}'); }
{ const { e } = await make((m, re) => { re({ delta: "```" }); re({ result: { text: '```json\n{"recipe":"none","why":"w"}\n```', toolCalls: [], finishReason: "stop", usage: usage() } }); });
  const r = await collect(await e.chat.completions.create(req({ response_format: rf })));
  assert.equal(r.text, '{"recipe":"none","why":"w"}'); assert.equal(r.usage.extra.json, "text"); }
// An answer that does not fit is asked for once more as text; what then still does not fit holds
// no JSON at all, so that no caller can take it for a change to make.
const answers = (...list) => { let n = 0; return (m, re) => { const x = list[Math.min(n++, list.length - 1)]; re(x.error ? { error: { message: x.error } } : { result: { text: x.text ?? "", toolCalls: x.call ? [{ function: { name: x.name ?? "write_json", arguments: x.call } }] : [], finishReason: x.finish ?? "stop", usage: usage() } }); }; };
const chats = (w) => w.asked.filter((m) => m.op === "chat");
const ask = async (list, schema = pick) => { const { e, w } = await make(answers(...list)); return { r: await collect(await e.chat.completions.create(req({ response_format: { type: "json_object", schema: JSON.stringify(schema) } }))), chats: chats(w) }; };
for (const [why, first] of [["not one of the choices", { call: { recipe: "made up", why: "w" } }], ["a field missing", { call: { recipe: "rfm" } }], ["no JSON", { text: "nothing" }], ["broken JSON", { text: '{"recipe": "rfm", ' }], ["the call broke in the library", { error: "Failed to parse tool calls: x" }]]) {
  let { r, chats: c } = await ask([first, { text: '{"recipe":"rfm","why":"w"}' }]);
  assert.equal(r.text, '{"recipe":"rfm","why":"w"}', why); assert.equal(r.usage.extra.json, "text again", why);
  assert.equal(c.length, 2); assert.equal(c[1].tools, null); assert.match(c[1].messages.at(-1).content, /Write only the JSON object/);
  ({ r, chats: c } = await ask([first, { text: '{"recipe":"wrong {x}","why":"w"}' }]));
  assert.equal(c.length, 2, "once more, not forever"); assert.equal(r.usage.extra.json, "invalid again");
  assert.match(r.text, /^The answer cannot be used: /); assert.ok(!/[{}]/.test(r.text), why); assert.equal(jsonInText(r.text), null);
}
{ // the tool loop: a sentence without JSON is its answer, marked plain; thoughts and broken JSON are not
  const loop = { anyOf: [{ type: "object", properties: { tool: { type: "string", enum: ["answer"] }, text: { type: "string" } }, required: ["tool", "text"] }, { type: "object", properties: { tool: { type: "string", enum: ["ask_user"] }, question: { type: "string" } }, required: ["tool", "question"] }] };
  assert.deepEqual(JSON.parse((await ask([{ text: "There are 32 towns with more people." }], loop)).r.text), { tool: "answer", text: "There are 32 towns with more people.", plain: true });
  assert.match((await ask([{ text: '{"tool": "answer", "text": "There are' }], loop)).r.text, /^The answer cannot be used: /);
}
{ const { r, chats: c } = await ask([{ text: '{"recipe": "r', finish: "length" }]); // cut off: asking again gives the same
  assert.equal(c.length, 1); assert.equal(r.finish, "length"); assert.equal(r.usage.extra.json, "invalid"); }
{ const { r, chats: c } = await ask([{ text: "I do not know" }], calls); // the tool loop asks again itself
  assert.equal(c.length, 1); assert.equal(jsonInText(r.text), null); }
{ const two = { type: "object", properties: { v: { anyOf: [{ type: "string" }, { type: "object", properties: { a: { type: "integer" } } }] } }, required: ["v"] };
  const { r, chats: c } = await ask([{ text: '{"v":{"a":1}}' }], two); // a form no tool can hold: asked as text at once
  assert.equal(c.length, 1); assert.equal(c[0].tools, null); assert.equal(r.text, '{"v":{"a":1}}'); }
{ const { e } = await make((m, re) => re({ error: { message: "GPU device was lost" } })); // any other error is not hidden
  await assert.rejects(async () => collect(await e.chat.completions.create(req({ response_format: rf }))), /device was lost/); }
// A missing or unusable part gets the default of its schema; without a default it stays wrong.
{
  const s = { type: "object", properties: { do: { type: "string" }, pick: { type: "string", enum: ["all", "highest"], default: "all" }, n: { type: "integer", default: 1 } }, required: ["do", "pick", "n"] };
  assert.deepEqual(filled(s, { do: "sum", pick: null }), { do: "sum", pick: "all", n: 1 });
  assert.deepEqual(filled(s, { do: "sum", pick: "highest", n: 3 }), { do: "sum", pick: "highest", n: 3 });
  assert.equal(misfit(s, filled(s, { n: 1 })), "do is missing"); assert.ok(!("default" in toLiteRT(s).properties.n));
}
// X or null, and what misfit() sees.
const orNull = { type: "object", properties: { row: { anyOf: [{ type: "string", enum: ["a"] }, { type: "null" }] } }, required: ["row"] };
assert.deepEqual(round(orNull, { name: "write_json", arguments: { row: "null" } }), { row: null });
assert.equal(misfit(orNull, { row: "a" }), null); assert.ok(misfit(orNull, { row: "b" }));
assert.ok(misfit({ type: "array", minItems: 1, items: { type: "string" } }, [])); assert.ok(misfit({ type: "array", items: { type: "string" } }, [1]));
assert.ok(misfit({ type: "integer" }, 1.5)); assert.equal(misfit({ type: "integer" }, 2), null); assert.ok(misfit({ type: "object" }, []));
// The tools are part of the prompt: a long list of choices stays out, and the app counts the rest.
{ const many = Array.from({ length: 200 }, (_, i) => `some_tool_${i}`), all = callSchema(chosen, many), more = schemaTools(all).find((x) => x.tool.name === "more_tools");
  assert.equal(more.tool.parameters.properties.names.items.enum, undefined);
  assert.deepEqual(round(all, { name: "more_tools", arguments: { names: ["some_tool_7"] } }), { tool: "more_tools", names: ["some_tool_7"] });
  assert.deepEqual(round(all, { name: "more_tools", arguments: { names: "some_tool_7" } }), { tool: "more_tools", names: ["some_tool_7"] });
  const lm = new LanguageModel(); lm.modelId = "gemma-4-12B-it-litert-lm";
  assert.ok(lm.schemaText(all).includes("read_result") && lm.schemaText(all).length < 2000, `${lm.schemaText(all).length} characters`);
  assert.equal(lm.schemaText(null), "");
  lm.modelId = "Qwen3-8B-q4f16_1-MLC"; assert.equal(lm.schemaText(all), "", "WebLLM's grammar costs no tokens"); }
// No language model here: the browser is too old, or the graphics card cannot do it.
{ const secure = globalThis.isSecureContext, gpu = Object.getOwnPropertyDescriptor(navigator, "gpu") ?? Object.getOwnPropertyDescriptor(Object.getPrototypeOf(navigator), "gpu");
  globalThis.isSecureContext = true;
  if (!("gpu" in navigator)) { const r = await checkWebGPU(); assert.ok(!r.ok && r.cause === "browser" && /too old.*Update the browser/.test(r.reason), r.reason); }
  Object.defineProperty(navigator, "gpu", { value: { requestAdapter: async () => null }, configurable: true });
  const r = await checkWebGPU(); assert.ok(!r.ok && r.cause === "gpu" && /new enough, but this computer's graphics card cannot run/.test(r.reason), r.reason);
  Object.defineProperty(navigator, "gpu", { value: { requestAdapter: async () => ({ info: { vendor: "nvidia" }, features: new Set(), limits: { maxBufferSize: 1, maxStorageBufferBindingSize: 1 } }) }, configurable: true });
  const ok = await checkWebGPU(); assert.ok(ok.ok && ok.f16 === false, "a card without 16-bit floats is fine");
  if (gpu) Object.defineProperty(navigator, "gpu", gpu); else delete navigator.gpu;
  globalThis.isSecureContext = secure; }
{ const { e } = await make((m, re) => { re({ delta: "a" }); re({ error: { message: "boom" } }); });
  await assert.rejects(async () => collect(await e.chat.completions.create(req())), /boom/); }
assert.match(errorOf({ message: "INVALID_ARGUMENT: Input token ids are too long. Exceeding the maximum number of tokens allowed: 5000 >= 4096" }).message, /number of prompt tokens: 5000/);
// Leaving the page gives the GPU back: the Worker is told to end, and the model is gone.
{ const sent = [], keep = { Worker: globalThis.Worker, fetch: globalThis.fetch, add: globalThis.addEventListener }, leave = [];
  globalThis.Worker = class extends EventTarget { postMessage(m) { sent.push(m.kind === "qs-end" ? "end" : m.op); if (m.op === "load") queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data: { kind: "qs-litert", id: m.id, result: true } }))); } terminate() {} };
  globalThis.fetch = async () => new Response("", { headers: { "Content-Length": "10" } });
  globalThis.addEventListener = (name, fn) => { if (name === "pagehide") leave.push(fn); };
  const lm = new LanguageModel(); lm.resetMs = 0;
  await lm.load("gemma-4-12B-it-litert-lm", { contextTokens: 3072 });
  assert.ok(lm.loaded && leave.length === 1);
  // The first load needs more disk than it keeps: said, not checked, because no browser tells a page how full the disk is.
  globalThis.fetch = async () => new Response("", { headers: { "Content-Length": "6400000000" } });
  const storage = Object.getOwnPropertyDescriptor(navigator, "storage"), quota = (gb) => Object.defineProperty(navigator, "storage", { value: { estimate: async () => ({ quota: gb * 1e9, usage: 0 }) }, configurable: true });
  const small = new LanguageModel(); small.resetMs = 0; quota(5);
  await assert.rejects(small.load("gemma-4-12B-it-litert-lm"), /quota leaves 5\.0 GB .* needs 6\.4 GB, and 13\.1 GB of free disk space while it downloads/);
  sent.length = 0; quota(10.7); await small.load("gemma-4-12B-it-litert-lm"); assert.deepEqual(sent, ["load"]); small.abort();
  if (storage) Object.defineProperty(navigator, "storage", storage); else delete navigator.storage;
  sent.splice(0, sent.length, "load");
  leave[0]();
  assert.equal(lm.loaded, false); assert.deepEqual(sent, ["load", "end"]);
  Object.assign(globalThis, { Worker: keep.Worker, fetch: keep.fetch, addEventListener: keep.add }); }
// The Worker itself, with a library that waits at 97% of the download while the browser writes it to the
// disk: it says so and gives signs of life. Told to end, it gives the GPU back and stops by itself.
{ const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../litert-worker.js", import.meta.url), "utf8").replace(/await import\(/g, "await fakeLib(");
  const posted = []; let on = null, closed = 0, stored = null;
  const self = { postMessage: (m) => posted.push(m), addEventListener: (_, fn) => { on = fn; }, close: () => { closed++; }, navigator: {} };
  const kept = {}, wasm = [], lib = async (url) => (/model_cache/.test(url) ? { createCacheApiModelCache: () => kept } : { loadLiteRtLm: async (dir) => { wasm.push(dir); }, Engine: { create: async ({ onModelLoadProgress, modelCache }) => { assert.equal(modelCache, kept, "without Storage Buckets the model goes to Cache Storage"); onModelLoadProgress({ source: "network", loadedBytes: 6.21e9, totalBytes: 6.41e9 }); await new Promise((r) => { stored = r; }); return {}; } } });
  new Function("self", "fakeLib", src)(self, lib);
  on({ data: { kind: "qs-litert", id: 1, op: "load", lib: "", model: "m", maxNumTokens: 3072 } });
  const said = () => posted.filter((m) => /keeping the model on this computer for the next time/.test(m.text ?? "")).length;
  for (let i = 0; i < 80 && (said() < 2 || posted.filter((m) => m.kind === "qs-beat").length < 2); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(said() >= 1 && posted.filter((m) => m.kind === "qs-beat").length >= 2, "says that it keeps the model, with signs of life");
  assert.ok(!posted.some((m) => m.kind === "qs-litert"), "not ready before the model is kept");
  stored(); await new Promise((r) => setTimeout(r, 50));
  assert.equal(posted.at(-1).result, true);
  assert.deepEqual(wasm, ["wasm/"], "the library picks the build for this browser");
  const n = said(); await new Promise((r) => setTimeout(r, 1100)); assert.equal(said(), n, "quiet once it is loaded");
  on({ data: { kind: "qs-end" } }); assert.equal(closed, 1); }
// The model file never comes from or goes into the browser's HTTP cache, which cut it off at 2^31 - 1
// bytes (2026-12-27); other files, and what the library asks for with a request, stay as they are.
{ const { readFileSync } = await import("node:fs"), asked = [];
  const self = { postMessage() {}, addEventListener() {}, close() {}, navigator: {}, fetch: async (url, init) => { asked.push([url, init]); } };
  new Function("self", readFileSync(new URL("../litert-worker.js", import.meta.url), "utf8").replace(/await import\(/g, "await self.lib("))(self);
  const init = { headers: { Range: "bytes=0-9" }, credentials: "same-origin" };
  await self.fetch("https://x.test/vendor/models/a/b-gpu.litertlm", init); await self.fetch(new URL("https://huggingface.co/a/b.litertlm?download=1")); await self.fetch("https://x.test/vendor/a.wasm", init);
  assert.deepEqual(asked.map(([, i]) => i?.cache), ["no-store", "no-store", undefined]);
  assert.deepEqual(asked[0][1], { ...init, cache: "no-store" }); assert.equal(asked[2][1], init); }
// While a model loads, an empty submit after every 256 MB of uploads, by writeTexture and writeBuffer
// together (Firefox keeps a copy of each upload until a submit); none once it is loaded.
{ const { readFileSync } = await import("node:fs"), MB = 2 ** 20; let on = null, submits = [], q = null;
  class GPUAdapter { async requestDevice() { return { queue: { submit: (x) => { submits.push(x); }, writeBuffer() {}, writeTexture() {} }, createComputePipeline() {}, createComputePipelineAsync() {}, lost: new Promise(() => {}) }; } }
  const upload = () => { q.writeTexture({}, null, { bytesPerRow: MB }, { width: 1, height: 200 }); q.writeBuffer({}, 0, { byteLength: 100 * MB, BYTES_PER_ELEMENT: 4 }, 0, 10 * MB); q.writeBuffer({}, 0, { byteLength: 20 * MB }); };
  const lib = async () => ({ loadLiteRtLm: async () => {}, createCacheApiModelCache: () => ({}), Engine: { create: async () => { q = (await new GPUAdapter().requestDevice()).queue; upload(); assert.equal(submits.length, 1, "260 MB: one submit"); upload(); return {}; } } });
  let loaded; const done = new Promise((r) => { loaded = r; });
  const self = { GPUAdapter, postMessage: (m) => { if (m.kind === "qs-litert") loaded(m); }, addEventListener: (_, fn) => { on = fn; }, close() {}, navigator: {} };
  new Function("self", "fakeLib", readFileSync(new URL("../litert-worker.js", import.meta.url), "utf8").replace(/await import\(/g, "await fakeLib("))(self, lib);
  on({ data: { kind: "qs-litert", id: 1, op: "load", lib: "", model: "m", maxNumTokens: 3072 } });
  const m = await done; assert.equal(m.error, undefined); assert.ok(submits.length >= 1 && submits.every((x) => x.length === 0));
  const n = submits.length; upload(); upload(); upload(); assert.equal(submits.length, n, "no submit of its own after the load"); }
// A long question goes to the GPU at once; then only finished work shows that the model is busy. Each piece
// the GPU finishes is a sign of life, at most one a second; work that hangs or fails gives none.
{ const { readFileSync } = await import("node:fs"), beats = [], ends = []; let clock = 5000, asked = 0;
  class GPUAdapter { async requestDevice() { return { queue: { submit() {}, writeBuffer() {}, writeTexture() {}, onSubmittedWorkDone: () => { asked++; return new Promise((ok, no) => ends.push({ ok, no })); } }, createComputePipeline() {}, createComputePipelineAsync() {}, lost: new Promise(() => {}) }; } }
  const self = { GPUAdapter, postMessage: (m) => { if (m.kind === "qs-beat") beats.push(clock); }, addEventListener() {}, close() {}, navigator: {} };
  new Function("self", "performance", readFileSync(new URL("../litert-worker.js", import.meta.url), "utf8").replace(/await import\(/g, "await self.lib("))(self, { now: () => clock });
  const { queue } = await new GPUAdapter().requestDevice(), turn = () => new Promise((r) => setTimeout(r, 0));
  for (let i = 0; i < 250; i++) queue.submit([]);
  assert.equal(beats.length, 1, "handing over: one sign"); assert.equal(asked, 32, "every 8th is followed, to the end of the piece");
  clock += 60000; await turn(); assert.equal(beats.length, 1, "nothing finished: no sign of life");
  ends[0].ok(); await turn(); assert.equal(beats.length, 2, "a finished piece is one");
  clock += 1500; ends[1].no(new Error("lost")); await turn(); assert.equal(beats.length, 2, "failed work is not");
  for (const e of ends.slice(2)) { clock += 1500; e.ok(); await turn(); } assert.equal(beats.length, 32, "signs of life to the end of the piece");
  for (let i = 0; i < 8000; i++) queue.submit([]); assert.equal(asked, 32 + 512, "not without end when nothing finishes"); }
console.log("litert: ok");
