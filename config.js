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
// Quopt Studio app configuration.
//
// Everything the app loads comes from this server: Pyodide, WebLLM, the
// compiled model code and the model weights live in vendor/ (filled once by
// python app/tools/fetch_vendor.py, not part of the source). serve.py sends
// a Content-Security-Policy that forbids every other address (ADR-0016), so the
// page and its Workers cannot send data anywhere else.
// Versions checked 2026-12-16: latest stable on npm. Keep them in step with
// app/tools/fetch_vendor.py.
export const PYODIDE_VERSION = "314.0.8";
export const VENDOR_URL = new URL("../vendor/", import.meta.url).href;
export const config = {
  indexURL: `${VENDOR_URL}pyodide/${PYODIDE_VERSION}/`,
};

// Language model for MVP step 3 (ADR-0015). WebLLM runs the model on the GPU
// through WebGPU, in its own Worker. The library is WebLLM's self-contained
// build (npm lib/index.js); the model list is WebLLM's own, with the addresses
// of weights and model code pointed at vendor/ (llm-client.js).
// Sizes: download from the Hugging Face repository listing, GPU memory from
// WebLLM's own model list (vram_required_MB).
export const WEBLLM_VERSION = "0.2.89";
// Raised whenever app/tools/fetch_vendor.py changes its patches to WebLLM's index.js: the server
// lets browsers keep vendor/ files for a year, so the address must change for them to load the new one.
export const WEBLLM_BUILD = 2; // 2: shards load as they download, one GPU wait per shard (2026-12-24)
// A second library for models WebLLM does not have (owner, 2026-12-24): LiteRT-LM, @litert-lm/core
// (Apache-2.0). A model with the field litert (its file in vendor/models/<id>/) runs on it, whatever
// its size: another model is one line below, and one in LITERT_MODELS of app/tools/fetch_vendor.py.
export const LITERT_VERSION = "0.21.0";
export const llmConfig = {
  litertURL: `${VENDOR_URL}litert-lm/${LITERT_VERSION}/`,
  webllmURL: `${VENDOR_URL}web-llm/${WEBLLM_VERSION}/index.js?build=${WEBLLM_BUILD}`,
  // Four sizes, XS to L (ADR-0015, addenda 3 and 6; a fifth, XL, was removed on 2026-12-24, owner:
  // Docs/01-architecture/ASSISTANT_SIZES.md). XS is the default; a larger
  // size answers with the extended question form (S) or takes a free question
  // without a dataset list (M, L). tier: 1 XS (any recent laptop), 2 S (fast
  // integrated GPU), 3 M (dedicated GPU), 4 L (dedicated GPU with more
  // than 8 GB; 8 GB, such as an RTX 4060, is tight). L was Qwen3.5 9B until 2026-12-24. Qwen3 normally
  // writes a "thinking" block first; noThinking switches that off (WebLLM
  // enable_thinking: false). Download sizes of 4B and 8B are approximate.
  models: [
    { id: "Qwen3-1.7B-q4f16_1-MLC", tier: 1, format: "simple", label: "XS · Qwen3 1.7B: choose a dataset, short question (default)", downloadGB: 0.98, gpuGB: 2.0, needsF16: true, noThinking: true },
    { id: "Qwen3-4B-q4f16_1-MLC", tier: 2, format: "form", label: "S · Qwen3 4B: choose a dataset, longer question", downloadGB: 2.3, gpuGB: 3.4, needsF16: true, noThinking: true },
    { id: "Qwen3-8B-q4f16_1-MLC", tier: 3, format: "form", label: "M · Qwen3 8B: free question (dedicated GPU)", downloadGB: 4.6, gpuGB: 5.7, needsF16: true, noThinking: true },
    // gpuGB measured on an RTX 4060 with a context of 3072 tokens (2026-12-24).
    { id: "gemma-4-12B-it-litert-lm", tier: 4, format: "form", label: "L · Gemma 4 12B: free question (dedicated GPU, more than 8 GB)", downloadGB: 6.4, gpuGB: 7.4, needsF16: true, noThinking: true, litert: { file: "gemma-4-12B-it-gpu.litertlm" } },
    // (maxPromptTokens on a model hands a longer question to the next smaller size.)
    { id: "Qwen3-1.7B-q4f32_1-MLC", tier: 1, format: "simple", label: "XS · Qwen3 1.7B (GPU without 16-bit floats): choose a dataset, short question", downloadGB: 1.0, gpuGB: 2.6, needsF16: false, noThinking: true },
    // ?advanced only: candidates to replace XS and S. Only Apache-2.0 models (ADR-0025).
    { id: "Qwen3.5-2B-q4f16_1-MLC", format: "simple", label: "Comparison: Qwen3.5 2B (candidate for XS)", downloadGB: 1.3, gpuGB: 2.2, needsF16: true, noThinking: true },
    { id: "Qwen3.5-4B-q4f16_1-MLC", format: "form", label: "Comparison: Qwen3.5 4B (candidate for S)", downloadGB: 2.6, gpuGB: 3.9, needsF16: true, noThinking: true },
  ],
  answerTokens: 260, // typical length of a workflow answer, used for the time estimate
  oneAssistantTab: true, // one tab holds the assistant (owner, 2026-12-21); another tab offers "Use it here" (gpu-budget.js)
  gpuBudgetGB: 7.5, // all tabs together (gpu-budget.js, ADR-0017): one M or L (5.7 / 7.4 GB) or up to three XS (2 GB each); ?gpuBudget=N overrides
  slowSeconds: 20, // later answers above this (or a first answer above 3x): the page suggests a smaller model
  historyTokens: 3200, // start a fresh conversation when it grows beyond this with a context of 4096; the same share of another context (2400 of 3072 for L)
  // Context window per size (tokens). WebLLM builds these Qwen models with 4096; a larger
  // window costs GPU memory (Qwen3-8B: ~150 MB per 1000 tokens). ?ctx=N tries another value
  // for one page. Measured 2026-12-20 on an 8 GB RTX 4060 (test/poc/ctx_measure.mjs): M at 8192
  // reset the GPU driver on the World3 question, L at 8192 gained nothing; so 4096 stays.
  // (That L was Qwen3.5 9B.) Gemma 4 12B gets 3072: with 4096 it needs 7.6 GB, more than Windows
  // gives a program on an 8 GB card, and 3.5 GB more memory of the computer at once; it then loaded
  // in 1 of 3 tries with 5 GB of memory free, with 3072 in 3 of 3 (2026-12-24).
  contextTokens: { 1: 4096, 2: 4096, 3: 4096, 4: 3072 },
  maxTokens: 1024, // a workflow is 300-500 tokens
};

// The facts of this installation for Help and the legal pages (A28, A35): who runs it
// (owner, the operator) and how to reach them. Empty here, so a copy of the source names
// no one (owner, 2026-12-21): a hosted site sets them with site.json next to
// workspace.html, which the container writes from the answers to install.sh (A26).
// Empty means "not filled in yet" in Help. The maker, Quopt IT Services B.V., is in help.js.
export const APP_VERSION = "1.0.0"; // raised only when the owner says so (CONTRIBUTING.md)
export const SITE = {
  owner: "",
  address: "",
  kvk: "",
  vat: "",
  support: "",
  source: "https://github.com/Quopt/quopt-studio", // where the project's source is (AGPL); a changed copy gives its own
  logDays: 14,
  // The installation's own web search engine for the assistant (web_search): an https URL
  // with {q}, e.g. a SearXNG with format=json. Empty: no such tool. Set from the container's
  // environment through site.json (owner, 2026-12-20).
  webSearch: "",
};
