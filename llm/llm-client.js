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
// Quopt Studio language-model client (MVP step 3): WebGPU check, loading the model
// in its own Worker (llm-worker.js), and asking it for a workflow under a JSON
// Schema, so it can only produce JSON of the right shape (ADR-0012, ADR-0015).

import { llmConfig, VENDOR_URL } from "../config.js";
import { createLiteRTEngine } from "./litert-engine.js";
import { schemaTools } from "./litert-schema.js";
import { weightsCached, storageRoom, firstLoad } from "./weights-cache.js";

// Is WebGPU there, and which GPU does the browser offer? Never throws.
export async function checkWebGPU() {
  if (!globalThis.isSecureContext) {
    return { ok: false, reason: "WebGPU needs a secure page. Open the app as http://localhost:8000/app/ (not via an IP address or file://)." };
  }
  if (!("gpu" in navigator)) {
    return { ok: false, reason: "This browser has no WebGPU (navigator.gpu is missing). Use a recent Chrome or Edge (version 113 or later) on Windows or macOS, or Firefox 141 or later on Windows." };
  }
  let adapter = null;
  try {
    // Ask for the fast GPU. Chrome and Edge on Windows ignore this
    // (crbug.com/369219127): there the Windows graphics setting decides.
    adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  } catch (err) {
    return { ok: false, reason: `WebGPU is present but asking for a GPU failed: ${err.message}` };
  }
  if (!adapter) {
    return { ok: false, reason: "WebGPU is present, but the browser offers no GPU adapter. The GPU or its driver may be blocked; in Chrome or Edge, open chrome://gpu (edge://gpu) and look at the WebGPU line." };
  }
  const info = adapter.info ?? {};
  // After the GPU's driver crashed, Chrome can hand out a GPU made of software (SwiftShader, on
  // the processor): far too slow for a language model, so the GPU is not back (2026-12-23).
  // hasCard: this computer does have a GPU, the browser only does not use it now.
  if (softwareGpu(adapter)) {
    const card = cardName();
    return { ok: false, software: true, card, hasCard: !!card && !SOFTWARE.test(card),
      reason: "The browser runs WebGPU in software on the processor, not on a GPU, which is too slow for a language model. After a GPU crash: refresh the page, or close the browser and open it again." };
  }
  return {
    ok: true,
    f16: adapter.features.has("shader-f16"),
    gpu: [info.vendor, info.architecture, info.description].filter(Boolean).join(" ") || "unknown GPU",
    maxBufferMB: Math.round(adapter.limits.maxBufferSize / 2 ** 20),
    maxStorageMB: Math.round(adapter.limits.maxStorageBufferBindingSize / 2 ** 20),
    card: cardName(),
    litertOff: litertOff(),
  };
}

// Why this browser cannot run a model on LiteRT-LM (config.js litert), or "". The app has one build
// of that library, which needs WebAssembly that can wait for the GPU (JSPI) and relaxed SIMD. And
// without Storage Buckets the library keeps no model: gigabytes to download at every start.
// Chrome and Edge have all three from version 137.
const RELAXED_SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 15, 1, 13, 0, 65, 1, 253, 15, 65, 2, 253, 15, 253, 128, 2, 11]);
export function litertOff({ wasm = globalThis.WebAssembly, buckets = globalThis.navigator?.storageBuckets } = {}) {
  return wasm && "Suspending" in wasm && wasm.validate(RELAXED_SIMD) && buckets ? "" : "It needs Chrome or Edge, version 137 or later";
}

const SOFTWARE = /swiftshader|basic render|llvmpipe|softpipe/i;
// Does the browser offer a GPU made of software? isFallbackAdapter moved from the adapter to its info.
export function softwareGpu(adapter) {
  const info = adapter.info ?? {};
  return !!(info.isFallbackAdapter ?? adapter.isFallbackAdapter) || SOFTWARE.test([info.vendor, info.architecture, info.device, info.description].join(" "));
}

// The graphics card's name, as WebGL gives it ("ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 Ti
// Direct3D11 ...)"); WebGPU itself only tells the maker and family ("nvidia turing"). The
// name tells how much memory some cards have (size-gate.js). "" when the browser hides it.
function cardName() {
  try {
    const gl = new OffscreenCanvas(1, 1).getContext("webgl", { powerPreference: "high-performance" });
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? "") : "";
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return name;
  } catch { return ""; }
}

export function defaultModel(gpu) {
  return llmConfig.models.find((m) => !m.needsF16 || gpu.f16) ?? llmConfig.models[0];
}

// No progress for this long while a model loads or writes: it hangs (owner, 2026-12-22).
export const STALL_MS = 60_000;
export const STALL_NET_MS = 300_000; // while a file downloads: a large one on a slow line takes minutes

// Hard reset (owner, 2026-12-23): between the end of one model and the start of the next, so that
// the driver has freed the memory and the browser has started its GPU process again.
export const RESET_MS = 5000;
const END_MS = 1000; // a Worker gets this long to give the GPU back before it is stopped

export const reloaded = () => Object.assign(new Error("the language model was loaded again while it was at work"), { cause: "reloaded" });

export class LanguageModel {
  resetMs = RESET_MS;
  endedAt = null; // when the last Worker ended, until the next load
  #aborts = 0; // a load that has no Worker yet sees by this that it was ended
  stallMs = STALL_MS;
  stallNetMs = STALL_NET_MS;
  #engine = null;
  #worker = null;
  #warm = new Set(); // JSON Schemas whose grammar WebLLM has compiled
  #gpu = null; // the watch on this Worker's GPU device: {error, promise, reject}
  #busy = 0; // loads and requests running now
  onLost = null; // ({modelId, busy, reason, message}) when the GPU device is lost, not by unload()

  constructor() {
    this.modelId = null;
  }

  get loaded() {
    return this.#engine !== null && !this.#gpu?.error; // a lost GPU device: gone
  }

  // onProgress({progress: 0..1, text}) while downloading and compiling.
  async load(modelId, { onProgress = () => {}, contextTokens = null } = {}) {
    const aborts = this.#aborts;
    await this.unload();
    // The GPU frees the previous model's memory shortly after its Worker ends.
    // Loading at once made a larger model fail on an integrated GPU (seen
    // 2026-12-16 switching 1.7B -> 4B: the engine dropped at its first request).
    await this.settle();
    this.endedAt = null;
    const litert = llmConfig.models.find((m) => m.id === modelId)?.litert;
    if (litert) return this.#loadLiteRT(modelId, litert, { aborts, onProgress, contextTokens });
    const ready = await fetch(`${VENDOR_URL}models/${modelId}/resolve/main/mlc-chat-config.json`, { method: "HEAD" }).catch(() => null);
    if (!ready?.ok) throw new Error(`${modelId} is not in vendor/ on this server. Run python app/tools/fetch_vendor.py${modelId.startsWith("Ministral-3-14B") ? " --with-xl" : modelId.includes("8B") ? " --with-8b" : modelId.includes("q4f32") ? " --f32" : modelId.startsWith("Qwen3.5-") ? " --comparison" : ""} once, then reload.`);
    const webllm = await import(llmConfig.webllmURL);
    // WebLLM's own record for this model (context size, GPU memory, ...), with
    // weights and compiled code taken from this server instead of the internet.
    // Quopt's own builds (ownBuild on a model in config.js; none now) are not in that list: their record
    // is made here from the same facts.
    const own = llmConfig.models.find((m) => m.id === modelId)?.ownBuild;
    const rec = own ? { model_id: modelId, model: "", model_lib: own.modelLib, vram_required_MB: own.vramMB, low_resource_required: false, required_features: ["shader-f16"] }
      : webllm.prebuiltAppConfig.model_list.find((r) => r.model_id === modelId);
    if (!rec) throw new Error(`${modelId} is not in WebLLM's model list`);
    const appConfig = {
      ...webllm.prebuiltAppConfig,
      model_list: [{ ...rec, model: `${VENDOR_URL}models/${modelId}/`, model_lib: `${VENDOR_URL}model-libs/${rec.model_lib.split("/").pop()}`,
        // A larger context than WebLLM's 4096 (config.js contextTokens, or ?ctx=N to measure it).
        ...(contextTokens ? { overrides: { ...(rec.overrides ?? {}), context_window_size: contextTokens } } : {}) }],
    };
    this.contextTokens = contextTokens ?? rec.overrides?.context_window_size ?? 4096;
    if (aborts !== this.#aborts) throw reloaded();
    this.#worker = new Worker(new URL("./llm-worker.js", import.meta.url), { type: "module", name: "qs-llm" });
    const worker = this.#worker;
    this.#watchGpu(this.#worker, modelId);
    const failed = new Promise((_, reject) => {
      this.#worker.addEventListener("message", (ev) => {
        if (ev.data?.kind === "qs-load-error") reject(new Error(`the model Worker could not load WebLLM: ${ev.data.message}`));
      });
      this.#worker.addEventListener("error", (ev) => reject(new Error(`the model Worker failed: ${ev.message || "see the console"}`)));
    });
    this.#busy++;
    try {
      this.#engine = await this.#orLost(Promise.race([
        webllm.CreateWebWorkerMLCEngine(this.#worker, modelId, { appConfig, initProgressCallback: (r) => { if (this.#worker === worker) onProgress(r); } }),
        failed,
      ]));
    } catch (err) {
      const e = await this.#lostInstead(err);
      await this.unload();
      throw e;
    } finally {
      this.#busy--;
    }
    this.modelId = modelId;
  }

  // A model on LiteRT-LM (config.js litert): another engine in another Worker, with the same watch,
  // stop, reload and errors. The Worker is a classic one, see litert-worker.js.
  async #loadLiteRT(modelId, { file }, { aborts, onProgress, contextTokens }) {
    const off = litertOff();
    if (off) throw new Error(`${modelId} cannot run in this browser. ${off}.`);
    const model = `${VENDOR_URL}models/${modelId}/${file}`;
    const ready = await fetch(model, { method: "HEAD" }).catch(() => null);
    if (!ready?.ok) throw new Error(`${modelId} is not in vendor/ on this server. Run python app/tools/fetch_vendor.py --with-l once, then reload.`);
    // Too little storage: said before gigabytes are downloaded. The library would go on without
    // keeping the model. assistant.js makes room and tries again ("quota"). The temporary file of the
    // first load is outside that quota (firstLoad in weights-cache.js), so only the message names it.
    const bytes = Number(ready.headers.get("Content-Length")) || 0;
    if (!(await weightsCached(globalThis.caches, modelId))) {
      const room = await storageRoom();
      if (room !== null && room < bytes * 1.05) throw new Error(`the browser's storage quota leaves ${(room / 1e9).toFixed(1)} GB for this site; ${modelId} needs ${(bytes / 1e9).toFixed(1)} GB, and ${((bytes * firstLoad({ litert: true })) / 1e9).toFixed(1)} GB of free disk space while it downloads`);
    }
    this.contextTokens = contextTokens ?? 4096;
    if (aborts !== this.#aborts) throw reloaded();
    const worker = this.#worker = new Worker(new URL("./litert-worker.js", import.meta.url), { name: "qs-litert" });
    this.#watchGpu(worker, modelId);
    // On leaving the page the model gives the GPU back. Without this the browser kept its 7.5 GB while
    // the next page loaded the model again, which then took 9 GB of the computer's memory (2026-12-24).
    globalThis.addEventListener?.("pagehide", () => { if (this.#worker === worker) this.abort(); }, { once: true });
    const failed = new Promise((_, reject) => worker.addEventListener("error", (ev) => reject(new Error(`the model Worker failed: ${ev.message || "see the console"}`))));
    this.#busy++;
    try {
      this.#engine = await this.#orLost(Promise.race([
        createLiteRTEngine(worker, { lib: llmConfig.litertURL, model, maxNumTokens: this.contextTokens, onProgress: (r) => { if (this.#worker === worker) onProgress(r); } }),
        failed,
      ]));
    } catch (err) {
      const e = await this.#lostInstead(err);
      await this.unload();
      throw e;
    } finally {
      this.#busy--;
    }
    this.modelId = modelId;
  }

  // The GPU device of the model's Worker can be lost: out of memory, a driver reset, the
  // browser's GPU process crashed. llm-worker.js reports it. What runs then ends at once with
  // an error that says so (e.gpuLost), and the engine counts as broken.
  #watchGpu(worker, modelId) {
    const gpu = { error: null };
    gpu.promise = new Promise((_, reject) => { gpu.reject = reject; });
    gpu.promise.catch(() => {}); // nobody may be waiting
    this.#gpu = gpu;
    // Any message of the Worker is progress. The clock counts small steps of the timer, not the
    // time of day: a laptop that slept did not hang.
    let still = 0, net = 0, last = performance.now();
    const tick = Math.min(5000, this.stallMs / 4);
    const timer = setInterval(() => {
      const now = performance.now(), step = Math.min(now - last, tick * 1.5);
      last = now;
      if (this.#gpu !== gpu || gpu.error) { clearInterval(timer); return; }
      still = this.#busy > 0 ? still + step : 0;
      const limit = net > 0 ? this.stallNetMs : this.stallMs;
      if (still < limit) return;
      clearInterval(timer);
      this.abort(Object.assign(new Error(`the language model made no progress for ${Math.round(limit / 1000)} seconds`), { cause: "stalled" }));
    }, tick);
    worker.addEventListener("message", (ev) => {
      still = 0;
      if (ev.data?.kind === "qs-beat") { net = ev.data.net; ev.stopImmediatePropagation(); return; }
      if (ev.data?.kind !== "qs-gpu-lost") return;
      ev.stopImmediatePropagation(); // WebLLM's own listener refuses messages it does not know
      if (this.#gpu !== gpu || gpu.error) return; // unloaded by the page, or known already
      const { reason, message } = ev.data;
      gpu.error = Object.assign(new Error(`GPU device was lost (${reason}): ${message.slice(0, 160)}`), { gpuLost: true });
      this.broken = true;
      try { this.onLost?.({ modelId, busy: this.#busy > 0, reason, message }); } catch { /* a listener never breaks this */ }
      gpu.reject(gpu.error);
    });
  }

  // A promise that also ends when the GPU device is lost.
  #orLost(p) {
    if (!this.#gpu) return p;
    Promise.resolve(p).catch(() => {}); // it may still fail after the loss was reported
    return Promise.race([this.#gpu.promise, p]);
  }

  // Reload language model (owner, 2026-12-22): end the Worker now, also when it no longer
  // answers. unload() asks the Worker first and would wait for it forever. A load or request
  // at work ends at once with an error whose cause is "reloaded", or "stalled" (#watchGpu).
  abort(error = reloaded()) {
    this.#aborts++;
    const gpu = this.#gpu, worker = this.#worker;
    this.#gpu = null; // from here on a lost device is this abort
    this.#engine = null;
    this.#worker = null;
    this.#warm = new Set();
    this.broken = false;
    this.modelId = null;
    this.#end(worker);
    if (gpu && !gpu.error) {
      gpu.error = error;
      gpu.reject(gpu.error);
    }
  }

  // An error from WebLLM can arrive just before the report that the device is lost, which is
  // the real cause: wait a moment for it.
  async #lostInstead(err) {
    const gpu = this.#gpu;
    if (!gpu || err?.gpuLost || ["reloaded", "stalled"].includes(err?.cause)) return err;
    await Promise.race([gpu.promise.catch(() => {}), new Promise((r) => setTimeout(r, 300))]);
    return gpu.error ?? err;
  }

  // Generate a workflow. onText(fullTextSoFar) while tokens arrive.
  // Returns {text, usage, seconds, finishReason}.
  // followUp: true continues the previous conversation (WebLLM then reuses its
  // KV cache and only processes the new messages); false starts fresh.
  //
  // Note on responsiveness: the model and the browser's own drawing share the
  // GPU. On a laptop's integrated GPU the whole browser can freeze while the
  // model works. Measured 2026-12-16: no long JavaScript tasks and timers on
  // time, but frame gaps of 350 ms during generation and up to 4 s while the
  // prompt is processed. Pausing for a frame between tokens (tried) made it
  // slower without helping, so the fix is a dedicated GPU (README) or a
  // smaller model, not code here.
  async complete(messages, schema, { onText = () => {}, followUp = false, maxTokens = null } = {}) {
    if (!this.#engine) throw new Error("load the model first");
    const t0 = performance.now();
    // No explicit resetChat(): WebLLM starts afresh by itself when the messages
    // do not continue its current conversation, and an explicit reset after a
    // grammar was compiled breaks WebLLM 0.2.89 ("Cannot pass deleted object
    // as a pointer of type GrammarMatcher", seen 2026-12-16).
    void followUp;
    const stream = await this.#run(() => this.#engine.chat.completions.create({
      messages,
      temperature: 0, // deterministic: the same question gives the same workflow
      max_tokens: maxTokens ?? llmConfig.maxTokens, // each task its own room (context-budget.js ANSWER_RESERVE)
      stream: true,
      stream_options: { include_usage: true },
      ...(schema ? { response_format: { type: "json_object", schema: JSON.stringify(schema) } } : {}), // schema null: plain text
      ...this.#extra(),
    }));
    let text = "";
    let usage = null;
    let finishReason = null;
    this.#busy++;
    try {
      const chunks = stream[Symbol.asyncIterator]();
      for (;;) {
      const { value: chunk, done } = await this.#orLost(chunks.next());
      if (done) break;
      const choice = chunk.choices?.[0];
      if (choice?.delta?.content) {
        text += choice.delta.content;
        onText(text);
      }
      if (choice?.finish_reason) finishReason = choice.finish_reason;
      if (chunk.usage) usage = chunk.usage;
      }
    } catch (err) {
      await this.#run(() => Promise.reject(err)); // marks the engine as broken if it is that WebLLM error
    } finally {
      this.#busy--;
    }
    return { text, usage, finishReason, seconds: (performance.now() - t0) / 1000 };
  }

  // Qwen3 models answer without their "thinking" phase (config.js, noThinking).
  #extra() {
    const m = llmConfig.models.find((x) => x.id === this.modelId);
    return m?.noThinking ? { extra_body: { enable_thinking: false } } : {};
  }

  // Prepare the model for an answer format and measure this device, in one
  // request that ends normally (a full answer to a short test question).
  // WebLLM compiles the grammar for the schema and keeps it. Earlier this was a
  // one-token request plus a 24-token probe; requests cut off by max_tokens
  // ("length") made the next request fail now and then with "Cannot pass
  // deleted object as a pointer of type GrammarMatcher" (WebLLM 0.2.89).
  async prepare(messages, schema) {
    if (!this.#engine) throw new Error("load the model first");
    const key = JSON.stringify(schema);
    const t0 = performance.now();
    const r = await this.#run(() => this.#engine.chat.completions.create({
      messages,
      max_tokens: llmConfig.maxTokens,
      temperature: 0,
      response_format: { type: "json_object", schema: key },
      ...this.#extra(),
    }));
    this.#warm.add(key);
    const x = r.usage?.extra ?? {};
    const grammarSeconds = x.grammar_init_s ?? 0;
    return {
      text: r.choices?.[0]?.message?.content ?? "",
      finishReason: r.choices?.[0]?.finish_reason,
      seconds: (performance.now() - t0) / 1000,
      grammarSeconds,
      promptTokens: r.usage?.prompt_tokens,
      answerTokensSeen: r.usage?.completion_tokens,
      prefillSeconds: (x.time_to_first_token_s ?? NaN) - grammarSeconds,
      decodePerSecond: x.decode_tokens_per_s || NaN,
    };
  }

  // What the loaded model reads besides the messages for an answer in this format, as text: LiteRT-LM
  // puts the schema in the prompt as tools. WebLLM's grammar costs no tokens: "".
  schemaText(schema) {
    if (!schema || !llmConfig.models.find((m) => m.id === this.modelId)?.litert) return "";
    const tools = schemaTools(schema);
    return tools ? JSON.stringify(tools.map((x) => x.tool)) : "";
  }

  isWarm(schema) {
    return this.#warm.has(JSON.stringify(schema));
  }

  // WebLLM 0.2.89 sometimes loses its internal state ("deleted object",
  // "already been disposed"). Then the engine cannot answer any more; the
  // caller reloads the model (see workflow.js) instead of showing the error.
  broken = false;
  async #run(fn) {
    this.#busy++;
    try {
      return await this.#orLost(fn());
    } catch (e) {
      const err = await this.#lostInstead(e);
      if (/deleted object|already been disposed|GrammarMatcher/i.test(String(err?.message ?? err))) this.broken = true;
      throw err;
    } finally {
      this.#busy--;
    }
  }

  stop() {
    this.#engine?.interruptGenerate();
  }

  async unload() {
    const e = this.#gpu?.error ? null : this.#engine; // after a lost device only the Worker has to end
    this.#gpu = null; // from here on a lost device is this unload
    this.#engine = null;
    this.#warm = new Set();
    this.broken = false;
    this.modelId = null;
    const worker = this.#worker;
    this.#worker = null;
    // A Worker that hangs never answers: then it is ended without its goodbye.
    let timer;
    await Promise.race([Promise.resolve(e?.unload()).catch(() => { /* Worker may be gone already */ }), new Promise((r) => { timer = setTimeout(r, 2 * END_MS); })]);
    clearTimeout(timer);
    this.#end(worker);
  }

  // End a Worker: it destroys its GPU device first; one that hangs is stopped anyway.
  #end(worker) {
    if (!worker) return;
    this.endedAt = performance.now();
    worker.postMessage({ kind: "qs-end" });
    setTimeout(() => worker.terminate(), Math.min(END_MS, this.resetMs / 2));
  }

  // Wait until the GPU had its rest after the last model.
  async settle() {
    if (this.endedAt === null) return;
    await new Promise((r) => setTimeout(r, Math.max(0, this.resetMs - (performance.now() - this.endedAt))));
  }
}
