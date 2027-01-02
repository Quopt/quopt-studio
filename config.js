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
// The map in a story (owner, 2026-12-29): MapLibre GL JS (BSD-3-Clause), loaded when a map opens.
export const MAPLIBRE_VERSION = "6.23.1";
export const MAPLIBRE_URL = `${VENDOR_URL}maplibre-gl/${MAPLIBRE_VERSION}/`;
export const llmConfig = {
  litertURL: `${VENDOR_URL}litert-lm/${LITERT_VERSION}/`,
  webllmURL: `${VENDOR_URL}web-llm/${WEBLLM_VERSION}/index.js?build=${WEBLLM_BUILD}`,
  // Three sizes, XS to M (owner, 2026-12-26: Qwen3 8B, then size M, is gone, and Gemma 4 12B, then L,
  // is M; why there is no XL: Docs/01-architecture/AI_TOOLS.md). S is the default (owner, 2026-12-26;
  // which computer starts with XS: llm/size-gate.js). S and M answer with the extended question form
  // and take a free question. tier: 1 XS (any recent laptop), 2 S (fast integrated GPU), 3 M
  // (dedicated GPU with more than 8 GB; 8 GB, such as an RTX 4060, is tight). M was Qwen3.5 9B until
  // 2026-12-24, as L. XS and S are Gemma 4 E2B and E4B since that day (owner); they were Qwen3 1.7B
  // and 4B. A larger size is one line below, plus its name in SIZES (size-gate.js, model-file.js,
  // recipe.js), TIER (assistant.js) and LOOP (tool-meta.js).
  // needsF16: only runs on a GPU with 16-bit floats (shader-f16). The Gemma models run without, as
  // fast and in the same memory (measured 2026-12-24).
  // tools: this model may look things up and choose build recipes (the tool loop). E4B answers
  // better with it, E2B does not (measured 2026-12-24): "internet" gives it only the tools that look
  // something up on the internet, and those that read the data (owner, 2026-12-25, 2026-12-27; tool-meta.js looksUp, readsData). Qwen3 normally
  // writes a "thinking" block first; noThinking switches that off (WebLLM
  // enable_thinking: false).
  // repo and revision: where the file is on Hugging Face, for a copy of the site without weights of its
  // own (weightsURL below). The same as LITERT_MODELS in app/tools/fetch_vendor.py (tests/weights-source.test.mjs).
  // test: the share of right answers (%) in our own test, of how many questions and when. A new
  // measurement is an edit here only (owner, 2026-12-27); without it the app says "not measured yet".
  models: [
    // gpuGB of the Gemma models measured on an RTX 4060 (2026-12-24): E2B and E4B with 4096 tokens, 12B with 3072.
    { id: "gemma-4-E2B-it-litert-lm", tier: 1, format: "simple", test: { right: 78, questions: 293, date: "2026-12-26" }, label: "XS · Gemma 4 E2B: choose a dataset, short question", downloadGB: 2.4, gpuGB: 1.3, noThinking: true, tools: "internet", litert: { file: "gemma-4-E2B-it-gpu.litertlm", repo: "litert-community/gemma-4-E2B-it-litert-lm", revision: "c6a1202a829ddd234650c1adaebfa7215c935c8b" } },
    { id: "gemma-4-E4B-it-litert-lm", tier: 2, format: "form", test: { right: 86, questions: 293, date: "2026-12-26" }, label: "S · Gemma 4 E4B: free question (default)", downloadGB: 3.4, gpuGB: 2.9, noThinking: true, tools: true, litert: { file: "gemma-4-E4B-it-gpu.litertlm", repo: "litert-community/gemma-4-E4B-it-litert-lm", revision: "b36a48015f01c40eb6f973fc4dd3b7e67d1f734e" } },
    { id: "gemma-4-12B-it-litert-lm", tier: 3, format: "form", test: { right: 88, questions: 293, date: "2026-12-26" }, label: "M · Gemma 4 12B: free question (dedicated GPU, more than 8 GB)", downloadGB: 6.4, gpuGB: 7.4, noThinking: true, tools: true, litert: { file: "gemma-4-12B-it-gpu.litertlm", repo: "litert-community/gemma-4-12B-it-litert-lm", revision: "605165c0f60f56592983fdf2a4a46af608ff37a0" } },
    // (maxPromptTokens on a model hands a longer question to the next smaller size.)
    // ?advanced only: candidates to replace XS and S. Only Apache-2.0 models (ADR-0025).
    { id: "Qwen3.5-2B-q4f16_1-MLC", format: "simple", label: "Comparison: Qwen3.5 2B (candidate for XS)", downloadGB: 1.3, gpuGB: 2.2, needsF16: true, noThinking: true },
    { id: "Qwen3.5-4B-q4f16_1-MLC", format: "form", label: "Comparison: Qwen3.5 4B (candidate for S)", downloadGB: 2.6, gpuGB: 3.9, needsF16: true, noThinking: true },
  ],
  answerTokens: 260, // typical length of a workflow answer, used for the time estimate
  oneAssistantTab: true, // one tab holds the assistant (owner, 2026-12-21); another tab offers "Use it here" (gpu-budget.js)
  gpuBudgetGB: 7.5, // all tabs together (gpu-budget.js, ADR-0017): one M (7.4 GB) or up to five XS (1.3 GB each); ?gpuBudget=N overrides
  slowSeconds: 20, // later answers above this (or a first answer above 3x): the page suggests a smaller model
  historyTokens: 3200, // start a fresh conversation when it grows beyond this with a context of 4096; the same share of another context (2400 of 3072 for M)
  // Context window per size (tokens). WebLLM builds these Qwen models with 4096; a larger
  // window costs GPU memory (Qwen3 8B: ~150 MB per 1000 tokens). ?ctx=N tries another value
  // for one page. Measured 2026-12-20 on an 8 GB RTX 4060 (test/poc/ctx_measure.mjs): M at 8192
  // reset the GPU driver on the World3 question, L at 8192 gained nothing; so 4096 stays.
  // (That M was Qwen3 8B and that L Qwen3.5 9B.) Gemma 4 12B gets 3072: with 4096 it needs 7.6 GB, more than Windows
  // gives a program on an 8 GB card, and 3.5 GB more memory of the computer at once; it then loaded
  // in 1 of 3 tries with 5 GB of memory free, with 3072 in 3 of 3 (2026-12-24).
  contextTokens: { 1: 4096, 2: 4096, 3: 3072 },
  maxTokens: 1024, // a workflow is 300-500 tokens
};

// What a size can do and how good it is, in words: the size menu, Settings and read_assistant_size.
export const abilityOf = (model) => (model?.tools === "internet" ? "Answers questions and searches the internet. For changes to your model by the assistant, choose S or M."
  : model?.tools ? "Answers questions, searches the internet and changes your model when you allow it." : "Answers questions.");
const testMonth = (test) => new Date(`${test.date}T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
export const scoreOf = ({ test } = {}) => (test ? `Right answers in our test: ${test.right}% (${test.questions} questions, ${testMonth(test)})` : "Right answers in our test: not measured yet");
// The size menu has one short line per size, with what makes it different, and the share of right answers in a
// column of its own; how it was tested stands once, below the sizes (owner, 2026-12-29).
export const briefOf = (model) => (model?.tools === "internet" ? "Questions and internet; does not change your model"
  : model?.tools ? "Also changes your model when you allow it" : "Answers questions");
export const testedOf = (models) => [...new Set(models.filter((m) => m?.test).map((m) => `${m.test.questions} questions, ${testMonth(m.test)}`))].join("; ");
// The same in few words for the tool: the language model reads at most 300 tokens of a result.
export const factsOf = (m) => `${m?.tools === true ? "questions, internet, changes the model" : m?.tools ? "questions and internet, no changes to the model" : "questions"}; ${m?.test ? `${m.test.right}% right of ${m.test.questions} test questions, ${scoreOf(m).match(/, ([^,]+)\)$/)[1]}` : "not measured yet"}`;

// Where the browser gets the file of a LiteRT-LM model: from this server, or, when the site says so
// (site.json weights: "huggingface"), from Hugging Face. GitHub Pages has no room for gigabytes
// (ADR-0045; owner, 2026-12-26). The revision is a commit there, so the file is always the same one.
export const weightsURL = (model, weights = "") => (weights === "huggingface" && model.litert?.repo
  ? `https://huggingface.co/${model.litert.repo}/resolve/${model.litert.revision}/${model.litert.file}`
  : `${VENDOR_URL}models/${model.id}/${model.litert?.file}`);
let facts = null;
export const siteFacts = () => (facts ??= fetch(new URL("./site.json", import.meta.url), { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).then((j) => j ?? {}).catch(() => { facts = null; return {}; }));

// The facts of this installation for Help and the legal pages (A28, A35): who runs it
// (owner, the operator) and how to reach them. Empty here, so a copy of the source names
// no one (owner, 2026-12-21): a hosted site sets them with site.json next to
// workspace.html, which is written when the site is built (A26).
// Empty means "not filled in yet" in Help. The maker, Quopt IT Services B.V., is in help.js.
export const APP_VERSION = "1.1.0"; // raised only when the owner says so (CONTRIBUTING.md)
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
  weights: "", // "huggingface": the language models come from there, not from this server
  shareQuestions: false, // visitors may choose to share their questions about the examples with the operator (ADR-0051); the server must take them
  host: "", // "github": the site is on GitHub Pages, which keeps its own logs
};
