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
// Runs a model on LiteRT-LM (@litert-lm/core) with WebGPU, for litert-engine.js. A classic
// Worker, not a module: in a module Worker the library falls back to eval() to start its
// WebAssembly, which the Content-Security-Policy forbids; importScripts() is allowed.
"use strict";

// Signs of life and a lost GPU device, as llm-worker.js reports them to llm-client.js.
const devices = [];
let lastBeat = 0, net = 0; // net: the model is coming in over the network
function beat() {
  const now = performance.now();
  if (now - lastBeat < 1000) return;
  lastBeat = now;
  self.postMessage({ kind: "qs-beat", net });
}
// The library uploads all weights before its first submit(), and Firefox keeps a copy of every upload
// until one: Gemma 4 12B then filled the memory of a computer with 32 GB (2026-12-27). So while a model
// loads, an empty submit() follows every 256 MB of uploads. Answers are left alone.
const FLUSH_BYTES = 256 * 2 ** 20;
let loading = false;
function flushUploads(queue) {
  let since = 0;
  const count = (name, bytesOf) => {
    const run = queue[name].bind(queue);
    queue[name] = (...a) => {
      const r = run(...a);
      if (loading && (since += bytesOf(...a)) >= FLUSH_BYTES) { since = 0; queue.submit([]); }
      return r;
    };
  };
  count("writeBuffer", (b, at, data, from = 0, size) => (size ?? data.byteLength / (data.BYTES_PER_ELEMENT ?? 1) - from) * (data.BYTES_PER_ELEMENT ?? 1));
  count("writeTexture", (to, data, layout, size) => (layout.bytesPerRow ?? 0) * (layout.rowsPerImage ?? size.height ?? size[1] ?? 1) * (size.depthOrArrayLayers ?? size[2] ?? 1));
}
// The library hands a long question to the GPU in pieces of about 250 submits at once, and then only waits:
// half a minute with M on a built-in GPU, longer when something else uses it too, close to the time after
// which llm-client.js ends a request (2026-12-27). So work that the GPU finishes is a sign of life too: every
// 8th submit is followed, over the whole piece. A GPU that hangs finishes nothing, and is still noticed.
const FOLLOW_EVERY = 8, FOLLOW_MOST = 512;
function followWork(queue) {
  const submit = queue.submit.bind(queue);
  let n = 0, open = 0;
  queue.submit = (...a) => {
    submit(...a);
    if (n++ % FOLLOW_EVERY || open >= FOLLOW_MOST || !queue.onSubmittedWorkDone) return;
    open++;
    queue.onSubmittedWorkDone().then(() => { open--; beat(); }, () => { open--; });
  };
}
const adapterProto = self.GPUAdapter?.prototype;
if (adapterProto?.requestDevice) {
  const requestDevice = adapterProto.requestDevice;
  adapterProto.requestDevice = async function (...args) {
    const device = await requestDevice.apply(this, args);
    devices.push(device);
    const watch = (o, name) => { const run = o[name].bind(o); o[name] = (...a) => { beat(); return run(...a); }; };
    for (const name of ["submit", "writeBuffer"]) watch(device.queue, name);
    for (const name of ["createComputePipeline", "createComputePipelineAsync"]) watch(device, name);
    flushUploads(device.queue);
    followWork(device.queue);
    device.lost.then((info) => self.postMessage({ kind: "qs-gpu-lost", reason: String(info?.reason ?? "unknown"), message: String(info?.message ?? "") }));
    return device;
  };
}

// The library stores a download section by section, and waits while the browser writes one to the disk.
// The weights of Gemma 4 12B are one section that ends at 97% of the file: there the download stands
// still, on a slow or busy disk for minutes. The text then says why, and signs of life keep
// llm-client.js from ending the load. Not for ever: a copy that hangs still ends.
const KEEP_FROM = 0.95, KEEP_QUIET_MS = 2000, KEEP_MS = 30 * 60_000;
let coming = null; // the download: {done: part of the file, at: time of the last progress, timer}
function follow(done, say) {
  coming ??= { timer: setInterval(() => {
    const quiet = performance.now() - coming.at;
    if (coming.done < KEEP_FROM || quiet < KEEP_QUIET_MS || quiet > KEEP_MS) return;
    beat();
    say(coming.done, `Loading GPU shaders and weights: keeping the model on this computer for the next time (${Math.round(quiet / 1000)} s)`);
  }, 1000) };
  Object.assign(coming, { done, at: performance.now() });
}
function arrived() { clearInterval(coming?.timer); coming = null; }

// The model file stays out of the browser's HTTP cache: Chrome and Edge end a part of more than 2 GB
// that a server allows them to cache at 2,147,483,647 bytes, without an error, and S and M then never
// load (Chrome 159, 2026-12-27). The library keeps its own copy (load, below), so nothing is lost.
const plainFetch = self.fetch?.bind(self);
self.fetch = (input, init) => (/\.litertlm(?:$|[?#])/.test(input?.url ?? String(input)) ? plainFetch(input, { ...init, cache: "no-store" }) : plainFetch(input, init));

let L = null, engine = null, conv = null, stopped = false;

async function load({ lib, model, maxNumTokens }) {
  L = await import(`${lib}dist/index.js`);
  // The library picks one of its four builds: with or without WebAssembly that can wait for the
  // GPU (JSPI), and with or without relaxed SIMD.
  await L.loadLiteRtLm(`${lib}wasm/`);
  // Without Storage Buckets (Firefox, Safari) the library keeps no model by itself, and would
  // download it at every start. The browser's Cache Storage keeps it there (weights-cache.js).
  const keep = self.navigator.storageBuckets ? {} : { modelCache: (await import(`${lib}dist/model_cache/index.js`)).createCacheApiModelCache() };
  const say = (progress, text) => self.postMessage({ kind: "qs-litert-progress", progress, text });
  say(0, "Loading GPU shaders and weights");
  loading = true;
  try { engine = await L.Engine.create({
    model, maxNumTokens,
    // The library keeps the model in the browser's storage while it goes onto the GPU, and reads it
    // from there the next time (weights-cache.js finds it and removes it).
    persistentStorage: false,
    ...keep,
    benchmarkEnabled: true, // counts the tokens and the speed of a turn
    onModelLoadProgress: (p) => {
      const got = p.loadedBytes ?? p.loaded ?? 0, all = p.totalBytes ?? p.total ?? 0;
      net = p.source === "network" ? 1 : 0;
      beat();
      say(all ? got / all : 0, `Loading GPU shaders and weights${net ? ", downloading" : ""}: ${(got / 1e9).toFixed(1)}${all ? ` of ${(all / 1e9).toFixed(1)}` : ""} GB`);
      if (net && all) follow(got / all, say);
    },
  }); } finally { arrived(); loading = false; }
  net = 0;
  return true;
}

// Text as parts: the chat template of the model reads only those.
const wire = (m) => ({ role: m.role, content: [{ type: "text", text: String(m.content ?? "") }] });
const textOf = (c) => (typeof c === "string" ? c : (c ?? []).map((x) => (x.type === "text" ? x.text : "")).join(""));

// A new conversation per request: the app sends the whole history each time.
async function chat({ messages, maxTokens, temperature, thinking, thinkingBudget, tools }, onDelta) {
  stopped = false;
  await conv?.close();
  conv = null;
  const t0 = performance.now();
  conv = await engine.createConversation({
    initialMessages: messages.slice(0, -1).map(wire),
    ...(tools ? { tools, automaticToolCalling: false, enableConstrainedDecoding: true } : {}),
    samplerConfig: temperature > 0 ? { temperature } : { type: L.SamplerType.GREEDY ?? L.SamplerType.TOP_K, k: 1, temperature: 0 },
    sessionConfig: { maxOutputTokens: maxTokens },
    // Thoughts come apart from the answer (channels, not content) and are not read here.
    thinkingConfig: { enableThinking: thinking, ...(thinking && thinkingBudget ? { thinkingTokenBudget: thinkingBudget } : {}) },
  });
  let text = "", toolCalls = [], end = null, first = null, pieces = 0;
  try {
    if (!stopped) {
      const reader = conv.sendMessageStream(wire(messages.at(-1))).getReader();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        first ??= performance.now();
        if (value.finish_reason) end = value;
        const piece = textOf(value.content);
        if (piece) { text += piece; pieces++; onDelta(piece); }
        if (value.tool_calls?.length) toolCalls = toolCalls.concat(value.tool_calls);
      }
    }
  } catch (e) {
    if (!stopped) throw e; // a stopped request ends with "Task cancelled"
  }
  const b = stopped ? null : await conv.getBenchmarkInfo().catch(() => null);
  const total = stopped ? null : await conv.getTokenCount().catch(() => null);
  const completion = b?.lastDecodeTokenCount || pieces;
  const seconds = (performance.now() - (first ?? t0)) / 1000;
  const finishReason = stopped ? "abort" : end?.finish_reason === "max_tokens" || completion >= maxTokens ? "length" : "stop";
  return { text, toolCalls, finishReason, usage: {
    prompt_tokens: b?.lastPrefillTokenCount || (total ? Math.max(0, total - completion) : 0),
    completion_tokens: completion,
    extra: {
      time_to_first_token_s: ((first ?? performance.now()) - t0) / 1000,
      decode_tokens_per_s: b?.lastDecodeTokensPerSecond || (seconds > 0 ? completion / seconds : 0),
      prefill_tokens_per_s: b?.lastPrefillTokensPerSecond || null,
      counted: b?.lastDecodeTokenCount ? "by the library" : "estimated",
    },
  } };
}

async function unload() {
  await conv?.close().catch(() => {});
  await engine?.close();
  conv = engine = null;
  return true;
}

const giveBack = () => { for (const d of devices.splice(0)) { try { d.destroy(); } catch { /* lost already */ } } };
let work = Promise.resolve(); // one thing at a time: a request waits until the stopped one has ended
self.addEventListener("message", (ev) => {
  const m = ev.data;
  if (m?.kind === "qs-end") { giveBack(); self.close(); return; } // llm-client.js, hard reset; the page may be gone before it can stop this Worker
  if (m?.kind !== "qs-litert") return;
  if (m.op === "stop" || m.op === "unload") { stopped = true; try { conv?.cancel(); } catch { /* it had ended */ } }
  if (m.op === "stop") return;
  const answer = (x) => self.postMessage({ kind: "qs-litert", id: m.id, ...x });
  work = work.then(async () => {
    try {
      answer({ result: m.op === "load" ? await load(m) : m.op === "chat" ? await chat(m, (delta) => answer({ delta })) : await unload() });
    } catch (e) {
      answer({ error: { message: String(e?.message ?? e), name: e?.name } });
    }
  });
});
