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
// The assistant in the workspace (ROADMAP 7g, ADR-0015/0017 carried over from
// the retired question page). It turns a question into an analysis pipeline
// and, from size S, explains the computed result in words. The language model
// only writes a short JSON form; the modules compute every number, and a number
// in an explanation that is not in the result is not shown (number-check.js, ADR-0012).
//
// Size (XS..M) belongs to this computer, not to the model (owner, 2026-12-20).
// The model loads on the first question that needs it, not
// when the page opens; "summary" and "first N rows" never need it.
//
// Pure helpers are exported for the Node tests; the Assistant class holds the
// loaded model, the GPU budget shared by all tabs and the kept conversation.

import { llmConfig } from "../config.js";
import { checkWebGPU, LanguageModel, reloaded } from "../llm/llm-client.js";
import { GpuBudget } from "../llm/gpu-budget.js";
import { gpuMemoryError } from "../llm/size-gate.js";
import { GpuTry } from "../llm/gpu-try.js";
import { pruneWeights, firstLoad } from "../llm/weights-cache.js";
import * as P from "../llm/workflow-prompt.js";
import { fixedAnswer } from "../locales/index.js";
import { asksFigure } from "./calc-order.js";
import { digitsIn, TokenCounter, fitMessages, promptLimit, historyLimit, thinkingBudget, ANSWER_RESERVE, digest } from "../llm/context-budget.js";
import { runAgent } from "./agent.js";
import { LOOKUPS } from "./tool-meta.js";
import { knownFacts, tablesIn, onlyKnown, onlyLinks, urlsIn, madeUp } from "./number-check.js";
import { addRequest, noCost } from "./answer-cost.js";

export const TIER = { XS: 1, S: 2, M: 3 };
// Typical seconds to prepare a size for a dataset (compile the answer format,
// answer one test question) on a fast GPU: drives the progress bar.
export const PREP_SECONDS = { 1: 6, 2: 15, 3: 20 };

// The language model for a size (config.js tier).
export function modelForSize(size) {
  return { model: llmConfig.models.find((m) => m.tier === (TIER[size] ?? 1)), size };
}
// May the language model of this size look things up and choose build recipes (config.js tools)?
export const usesTools = (size) => modelForSize(size).model?.tools === true;
// It may only look things up on the internet (config.js tools: "internet").
export const onlyLooksUp = (size) => modelForSize(size).model?.tools === "internet";

// The model's data sources as the prompt code wants them: the dataset record
// (modelDatasets) plus the assistant hints a model file may carry per source
// (data.<name>.assistant: form, examples, keywords, notes, ...; SPEC-004 §2c).
// Only sources with known columns can be asked about.
// stepFor(d): the step that reads this kind of source ({module, version, params}), for toModelPipeline.
export function promptDatasets(model, list, stepFor = null) {
  return list.map((d) => {
    const a = model?.data?.[d.name]?.assistant ?? {};
    return { ...d, ...a, ...(stepFor ? { step: stepFor(d) } : {}), id: d.name, name: d.name, title: d.title, path: d.path, format: d.format ?? "csv", delimiter: d.delimiter ?? ",",
      notes: a.notes ?? (d.notes?.length ? d.notes : d.description ? [d.description] : []) };
  }).filter((d) => d.columns?.length);
}

// A workflow written for a dataset (path in its source step) as a pipeline of
// this model (the source names the data; runnable() puts the path back).
// The language model and the forms write io.csv_source for every source; the step of the
// dataset's own kind takes its place, because only that one gives the columns the question
// was asked with (an SDMX answer has OBS_VALUE, io.sdmx_source makes it value).
const TAKES_COLUMNS = ["io.csv_source", "io.parquet_source", "io.excel_source", "io.stat_file_source"];
export function toModelPipeline(wf, ds, question) {
  const out = JSON.parse(JSON.stringify(wf));
  for (const s of out.steps ?? []) {
    if (!TAKES_COLUMNS.includes(s.module)) continue;
    const { path, ...rest } = s.params ?? {}; // eslint-disable-line no-unused-vars
    if (ds.step?.module && ds.step.module !== s.module) {
      Object.assign(s, { module: ds.step.module, version: ds.step.version });
      s.params = { data: ds.name, ...ds.step.params, ...(TAKES_COLUMNS.includes(s.module) && rest.columns ? { columns: rest.columns } : {}) };
    } else s.params = { data: ds.name, ...rest };
  }
  out.id = String(out.id || "question").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").slice(0, 48) || "question";
  if (question) out.description = `From the question: ${question.trim()}`;
  return out;
}

// What a question asks for, before any model is involved.
//   explain  : explain the result that is there (EXPLAIN words and a result)
//   nodata   : no source the assistant can read
//   pick     : a dataset must be chosen (by words, or by the model)
export function route(question, datasets, hasResult) {
  if (P.EXPLAIN.test(question) && hasResult) return { kind: "explain" };
  if (!datasets.length) return { kind: "nodata" };
  const byWords = P.datasetsByKeywords(datasets, question);
  if (byWords.length) return { kind: "pick", ds: byWords[0].ds, how: `words in the question: ${byWords[0].hits.join(", ")}`, others: byWords.slice(1).map((x) => x.ds) };
  if (datasets.length === 1) return { kind: "pick", ds: datasets[0], how: "the only data source in this model", others: [] };
  return { kind: "pick", ds: null, how: "", others: [] };
}

// The answer format for a size: XS writes the short form when the dataset has
// one, every other size the question form (app/llm/workflow-prompt.js).
export function answerFormat(ds, tier) {
  if (tier <= 1 && ds.form?.simple) {
    return {
      name: "simple", schema: P.simpleFormSchema(ds),
      msgs: (q, h) => P.simpleFormMessages(ds, q, h),
      repair: (q, raw, problems, h) => P.simpleFormRepairMessages(ds, q, raw, problems, h),
      toWorkflow: (obj, q) => { const s = P.simpleToForm(obj, ds, q); const b = P.formToWorkflow(s.form, ds, q); return { workflow: b.workflow, notes: [...s.notes, ...b.notes], checks: b.checks }; },
    };
  }
  return {
    name: "form", schema: P.formSchema(ds),
    msgs: (q, h) => P.formMessages(ds, q, h),
    repair: (q, raw, problems, h) => P.formRepairMessages(ds, q, raw, problems, h),
    toWorkflow: (obj, q) => P.formToWorkflow(obj, ds, q),
  };
}

// Result tables small enough to explain (World3's 147 columns are not).
export function explainTables(tables) {
  return Object.fromEntries(Object.entries(tables ?? {}).filter(([, t]) => t?.schema?.length <= 40).slice(0, 3));
}

// ------------------------------------------------------------ why (7k)
// "Population falls after 2030. Why?" The app finds the causes, the language
// model tells the story. A model whose solver has an explain module (a module
// definition with "explains": <solver module>) gets a why-analysis: the same
// pipeline without its charts plus that step, which computes the turning
// point, the flows and the inputs that changed most (python/qstudio/explain.py).

const strip = (s) => String(s).replace(/\s*\[[^\]]*\]\s*$/, "").trim().toLowerCase();
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The variable a question names: a readable title (with or without its unit),
// a word from the model's aliases, or the variable's own name. Longest match wins.
export function whyTarget(question, labels, aliases = {}) {
  const q = ` ${String(question).toLowerCase()} `;
  const cands = [];
  for (const { name, title } of labels) {
    for (const s of [String(title ?? "").toLowerCase(), strip(title ?? "")]) if (s.length >= 3) cands.push([s, name]);
    if (name.length >= 3) cands.push([name.toLowerCase(), name]);
  }
  for (const [word, name] of Object.entries(aliases)) cands.push([word.toLowerCase(), name]);
  const hits = cands.filter(([s]) => new RegExp(`(^|[^\\p{L}\\d])${escRe(s)}($|[^\\p{L}\\d])`, "u").test(q));
  if (!hits.length) return null;
  hits.sort((a, b) => b[0].length - a[0].length);
  const name = hits[0][1];
  return { name, title: labels.find((l) => l.name === name)?.title ?? name, matched: hits[0][0] };
}

export const WHY_RE = P.WHY;

export const whyYear = (question) => {
  const m = String(question).match(/\b(1[5-9]\d\d|2[0-4]\d\d)\b/);
  return m ? Number(m[1]) : null;
};

// The explain module for a model's pipeline, and the solver step it explains.
export function whySolver(pipeline, defs) {
  for (const d of defs ?? []) {
    if (!d.explains) continue;
    const step = (pipeline?.steps ?? []).find((s) => s.module === d.explains);
    if (step) return { def: d, step };
  }
  return null;
}

// The why-analysis: the model's steps without charts, plus the explain step.
export function whyPipeline(pipeline, defs, target, year, question, extra = {}) {
  const found = whySolver(pipeline, defs);
  if (!found) return null;
  const { def, step } = found;
  const viz = new Set((defs ?? []).filter((d) => d.kind === "visualization" || String(d.id).startsWith("viz.")).map((d) => d.id));
  // The explain step runs the model itself: charts and the solver step are left out.
  const gone = new Set([step.id]);
  const steps = JSON.parse(JSON.stringify(pipeline.steps.filter((s) => {
    // a step that reads the solver's result (a replication or a scenario step after it) goes too
    if (viz.has(s.module) || gone.has(s.id) || Object.values(s.inputs ?? {}).some((v) => gone.has(String(v).split(".")[0]))) { gone.add(s.id); return false; }
    return true;
  })));
  const labels = pipeline.steps.map((s) => s.inputs?.labels).find(Boolean);
  const keep = new Set(Object.keys(def.params?.properties ?? {}));
  const params = Object.fromEntries(Object.entries(step.params ?? {}).filter(([k]) => keep.has(k)));
  steps.push({
    id: "why", title: `Why: ${target.title}`, module: def.id, version: def.version,
    inputs: { ...step.inputs, ...(labels && def.inputs?.some((i) => i.name === "labels") ? { labels } : {}) },
    params: { ...params, target: target.name, year, ...extra },
  });
  return { ...JSON.parse(JSON.stringify({ ...pipeline, steps: [] })), id: "why", title: `Why: ${strip(target.title)}${year ? ` (${year})` : ""}`,
    description: question ? `From the question: ${question.trim()}` : "", steps };
}

// Said to the language model when its text has numbers that are nowhere in the facts: one more try.
export const NOT_KNOWN = (bad, lang) => `These numbers in your answer are not in the facts, or belong to something else there: ${bad.slice(0, 8).join(", ")}. Write the whole answer again in ${lang}, in the same form. Use only numbers that stand in the facts, next to the name or year they belong to; leave out what the facts do not say, and compute nothing. If the facts do not hold the figure that was asked for, say so.`;

// Dutch names for the variables in the lines, from the model's aliases
// (assistant.aliases: word -> code): the first word per code whose title
// (labels: [{name, title}]) or [code] occurs in the lines.
export function glossary(lines, aliases = {}, labels = []) {
  const text = lines.join("\n");
  const title = Object.fromEntries(labels.map((l) => [l.name, l.title]));
  const out = {};
  for (const [word, code] of Object.entries(aliases)) {
    if (out[code]) continue;
    const t = title[code];
    if ((t && text.includes(t)) || text.includes(`[${code}]`)) out[code] = `${t ?? code} = ${word}`;
  }
  return Object.values(out);
}
// Sentences in a text: a rough count for the length rule (4-6 sentences).
export function sentenceCount(text) {
  return String(text ?? "").replace(/\d+[.,]\d+/g, "0").split(/[.!?]+(?:\s|$)/).filter((x) => x.trim().length > 1).length;
}
export const MIN_SENTENCES = 4;
const STORY_RULES = (lang) => [
  `Write a story of four to six sentences in ${lang}, correct and natural, without formatting, lists or headings.`,
  "Tell it as a chain from cause to effect: start with the deepest cause and end with the quantity asked about and the year.",
  `Name quantities in plain ${lang} words, not with codes${lang === "Dutch" ? "; the Dutch names are in the list of names" : ""}. Do not invent compound words.`,
  "Name the feedback loops that appear in the data by their name, and say whether they are reinforcing or balancing. Do not invent loops.",
  "Use only causes and numbers that appear in the data (rounding is fine) and do not compute anything yourself.",
];
const namesBlock = (lines, aliases, loopNames = {}, labels = [], lang = "English") => {
  const g = lang === "Dutch" ? glossary(lines, aliases, labels) : [];
  const loops = Object.entries(loopNames ?? {}).filter(([k]) => lines.some((l) => String(l).includes(k.split(" -> ")[0])));
  return `${g.length ? `\n\nNames: ${g.join("; ")}` : ""}${loops.length ? `\n\nKnown loops: ${loops.slice(0, 8).map(([k, n]) => `${n} (${k})`).join("; ")}` : ""}`;
};

export function whyMessages(question, lines, aliases = {}, loopNames = {}, labels = []) {
  const lang = P.answerLanguage(question);
  return [
    { role: "system", content: [
      "You explain why a quantity in a simulation model changes. The model computed the causes itself; you tell the story.",
      "You get a chain of causes: per variable its value at the turning point and later, the change, and which part of the change of the variable above it comes from it. Indented lines are causes of the line above.",
      ...STORY_RULES(lang),
    ].join("\n") },
    { role: "user", content: `Question: ${String(question).trim()}\n\nComputed chain:\n${lines.join("\n")}${namesBlock(lines, aliases, loopNames, labels, lang)}\n\nAnswer in ${lang}.` },
  ];
}
const TOO_SHORT = (n, lang) => `Your story has ${n} sentence(s). Write it again in four to six sentences in ${lang}, with the same facts.`;

// The tools of the explain step (from size M): the language model picks them,
// the app computes.
export const WHY_TOOLS = ["causes", "loops", "loop_score", "compare", "dominance"];
export const MAX_TOOL_STEPS = 3;

// answer false: the first step must be a tool. Ministral 3 14B answered at once without
// looking at anything (0 tool steps on the World3 why-question, 2026-12-21); the Qwen models
// took 2 or 3 steps anyway.
export function toolSchema({ answer = true } = {}) {
  return {
    type: "object",
    properties: {
      step: { type: "string", enum: answer ? [...WHY_TOOLS, "answer"] : [...WHY_TOOLS] },
      variable: { type: "string" },
      from: { type: "integer" },
      to: { type: "integer" },
      loop: { type: "string" },
      text: { type: "string" },
      loop_names: { type: "array", items: { type: "object", properties: { loop: { type: "string" }, name: { type: "string" } }, required: ["loop", "name"] } },
    },
    required: ["step"],
  };
}

export function toolMessages(question, chain, aliases = {}, loopNames = {}, labels = []) {
  const lang = P.answerLanguage(question);
  return [
    { role: "system", content: [
      "You investigate why a quantity in a simulation model changes. The model computes; you choose what you want to know and then tell the story.",
      "You get the computed chain of causes. After that you may take at most three steps. Write one JSON object each time (keep the keys and step names exactly as shown):",
      '- {"step":"causes","variable":...,"from":year,"to":year}: the direct influences on a variable and their part of the change.',
      '- {"step":"loops","variable":...,"from":year,"to":year}: the strongest feedback loops through a variable, reinforcing or balancing.',
      '- {"step":"loop_score","variable":...,"loop":"a -> b -> ... -> a","from":year,"to":year}: how strong one loop is over time. Copy the loop exactly from a result.',
      '- {"step":"compare","variable":...,"from":year,"to":year}: the chain of causes between two years.',
      '- {"step":"dominance","variable":...,"from":year,"to":year}: which feedback loops through a variable dominate in which period (Loops That Matter), and how much of the strength is reinforcing.',
      `- {"step":"answer","text":...,"loop_names":[{"loop":...,"name":...}]}: your answer. Give every loop you mention a short name in ${lang} in loop_names (for example "resource depletion"); use a known name if there is one.`,
      'A variable is the title or the code in [brackets] from a result. Take at least one step before you answer: look at the feedback with "loops" if it is not in the chain yet, otherwise check the largest cause with "causes". After that, do not take a step that adds nothing.',
      "For the text of your answer:",
      ...STORY_RULES(lang).map((r) => `- ${r}`),
    ].join("\n") },
    { role: "user", content: `Question: ${String(question).trim()}\n\nComputed chain:\n${chain.slice(0, 18).join("\n")}${namesBlock(chain, aliases, loopNames, labels, lang)}\n\nAnswer in ${lang}.` },
  ];
}

// The variable a tool step names: a code, a title, or a word of the aliases.
export function resolveVariable(arg, labels, aliases = {}) {
  const a = String(arg ?? "").trim();
  if (!a) return null;
  const code = a.match(/\[([a-z0-9_]+)\]/i)?.[1] ?? a;
  const byName = labels.find((l) => l.name.toLowerCase() === code.toLowerCase());
  if (byName) return byName.name;
  const byTitle = labels.find((l) => strip(l.title) === strip(a) || String(l.title).toLowerCase() === a.toLowerCase());
  if (byTitle) return byTitle.name;
  return whyTarget(a, labels, aliases)?.name ?? null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Whether an answer says anything: "{}" or "..." is no answer (owner, 2026-12-23), a number or one word is.
export const hasWords = (t) => /[\p{L}\p{N}]/u.test(String(t ?? ""));

// WebLLM keeps every answer format it has seen, and after about a hundred different ones in one
// session that part (WebAssembly) aborts. Until the model loads again, in a new Worker, every
// answer in a fixed format then fails: M started no build recipes any more (regression test, 2026-12-24).
export const grammarStopped = (e) => /GrammarMatcherInitError[^]*Aborted\(/.test(`${e?.name ?? ""} ${e?.message ?? e}`);

// Failures that end a question, whatever the model was doing.
const STOPS = ["gpu_memory", "other_tab", "reloaded", "stalled", "gpu_blocked"];

export class Assistant {
  // engine / gpuCheck: a fake language model for the page tests.
  constructor({ log = () => {}, progress = () => {}, engine = null, gpuCheck = null } = {}) {
    this.log = log;
    this.spent = noCost(); // of the question at work: ws.js ask starts it again (answer-cost.js)
    this.progress = progress; // ({phase:"load"|"prepare", label, frac}) while busy; null when done
    this.llm = engine ?? new LanguageModel();
    this.gpuCheck = gpuCheck ?? checkWebGPU;
    this.budget = new GpuBudget(llmConfig.gpuBudgetGB, { exclusive: llmConfig.oneAssistantTab !== false });
    // Another tab says "Use it here": let go of the language model there (one tab holds it).
    this.budget.onReleaseRequest = async () => {
      const id = this.llm.modelId;
      await this.unload();
      this.log("INFO", `the assistant moved to another Quopt Studio tab: ${id ?? "the language model"} was unloaded here`);
      this.onMoved?.();
    };
    this.conv = { key: null, turns: [] };
    this.counters = new Map(); // model id -> TokenCounter, calibrated on WebLLM's count (context-budget.js)
    this.thinking = false; // extra thinking, the person's choice (ws.js); onThinking(on) says when the model thinks
    this.roomToThink = false; // this computer has room for the longer context of extra thinking (size-gate.js)
    this.longFailed = false; // that context did not load here
    this.contextOverride = null; // ?ctx=N: another context window for this page (measuring)
    this.gpuInfo = null;
    this.creep = null;
    // The GPU stopped (llm-client.js) while a model loaded or wrote, or while it was idle.
    // ws.js sets onGpuLost({size, busy, reason, message}) and goes one size lower.
    this.gpuTry = new GpuTry(); // notes the size at work, for when the whole page goes down
    this.gpuLostAt = null;
    this.aborts = 0;
    this.llm.onLost = (x) => {
      this.gpuLostAt = performance.now();
      this.onGpuLost?.({ size: this.#sizeOf(x.modelId), busy: x.busy, reason: x.reason, message: x.message });
    };
  }

  async gpu() {
    this.gpuInfo ??= await this.gpuCheck();
    return this.gpuInfo;
  }

  #sizeOf(modelId) {
    const tier = llmConfig.models.find((m) => m.id === modelId)?.tier;
    return Object.keys(TIER).find((z) => TIER[z] === tier) ?? null;
  }

  // Hard reset before a model loads after another one, or after the GPU stopped (owner,
  // 2026-12-23): wait, then ask the browser for the GPU until it gives it. Chrome gives none to a
  // site that lost it twice, until the person refreshes the page (a reload by the page itself does
  // not count) or some time has passed; onGpuBlocked says so on the page.
  async #gpuBack(size) {
    if (this.gpuLostAt === null && (this.llm.endedAt ?? null) === null) return;
    const aborts = this.aborts;
    this.#bar("load", `Resetting the GPU before ${size} loads`, 0);
    try {
      const rest = this.gpuLostAt === null ? 0 : (this.llm.resetMs ?? 0) - (performance.now() - this.gpuLostAt);
      await Promise.all([this.llm.settle?.(), sleep(Math.max(0, rest))]);
      for (let i = 0; ; i++) {
        const g = await this.gpuCheck();
        if (aborts !== this.aborts) throw reloaded(); // another size was chosen, or ↻
        if (g.ok) { this.gpuInfo = g; break; }
        if (i === 2) {
          this.onGpuBlocked?.();
          throw Object.assign(new Error("the browser blocks the GPU after it stopped. Refresh the page yourself (F5) to use the language model again"), { cause: "gpu_blocked" });
        }
        await sleep(2000);
      }
      this.gpuLostAt = null;
    } finally {
      this.#barDone();
    }
  }

  // Does the browser give the GPU again?
  async gpuFree() { return (await this.gpuCheck()).ok; }

  get modelId() { return this.llm.loaded ? this.llm.modelId : null; }

  #bar(phase, label, frac = null, expectSeconds = 0) {
    clearInterval(this.creep);
    if (frac !== null) { this.progress({ phase, label, frac }); return; }
    const t0 = performance.now();
    const tick = () => this.progress({ phase, label, frac: Math.min(0.97, 1 - Math.exp(-(performance.now() - t0) / 1000 / (expectSeconds || 10))) });
    tick();
    this.creep = setInterval(tick, 250);
  }
  #barDone() { clearInterval(this.creep); this.creep = null; this.progress(null); }

  // WebLLM 0.2.89 sometimes loses its grammar state ("Cannot pass deleted object as a pointer
  // of type GrammarMatcher"; seen with L on the World3 why-chain, 2026-12-19). The engine is
  // then reloaded from the stored weights (a few seconds) and the question asked once more.
  // The token counter of the loaded model.
  counter() {
    const id = this.llm.modelId ?? "none";
    if (!this.counters.has(id)) this.counters.set(id, new TokenCounter());
    return this.counters.get(id);
  }
  // The context window of the loaded model, in tokens.
  get contextTokens() { return this.llm.contextTokens ?? 4096; }

  // A request to the loaded model. When it makes no progress for a minute (llm-client.js) the
  // model loads again by itself and the request runs once more (owner, 2026-12-22). So it does when
  // the part of WebLLM that makes answers in a fixed format stopped (grammarStopped, owner, 2026-12-24).
  async #again(fn) {
    const id = this.llm.modelId;
    try {
      return await fn();
    } catch (e) {
      const full = grammarStopped(e);
      if (!full && e?.cause !== "stalled") throw e;
      if (full) { this.log("WARN", `${id}: the part that makes answers in a fixed format stopped (${String(e?.message ?? e).slice(0, 160)}); it loads again by itself`); this.onReloading?.("no progress"); }
      else this.#stalled(id, e);
      try {
        await this.#gpuBack(this.#sizeOf(id) ?? id);
        await this.llm.load(id, { onProgress: (r) => this.#bar("load", `Loading ${this.#sizeOf(id) ?? id} again · ${r.text ?? ""}`, r.progress ?? 0), contextTokens: this.#contextFor(id) });
        this.#barDone();
        return await fn();
      } catch (e2) {
        this.#barDone();
        this.#hung(this.#sizeOf(id), e2);
        if (!this.llm.loaded) await this.budget.release();
        throw e2;
      }
    }
  }
  // It hung and the browser does not give the GPU back: that was a crash of the GPU, although
  // nobody reported the device as lost.
  #hung(size, e) {
    if (e?.cause === "gpu_blocked") this.onGpuLost?.({ size, busy: true, blocked: true, reason: "no answer", message: "the browser does not give the GPU back" });
  }
  #stalled(id, e) {
    this.log("WARN", `${id}: ${e.message}; it loads again by itself`);
    this.onReloading?.("no progress");
  }

  // One request. The prompt is made to fit the context (context-budget.js): older
  // turns and long tables are shortened, never refused; opts.task sets the room
  // for the answer. After the request the counter learns from WebLLM's own count.
  async #complete(msgs, schema, opts = {}) {
    const task = opts.task ?? (schema ? "form" : "explain");
    const counter = this.counter(), form = this.llm.schemaText?.(schema) ?? ""; // what the schema adds to the prompt (LiteRT-LM)
    const limit = opts.limit ?? promptLimit(task, this.contextTokens) - counter.text(form), fit = fitMessages(msgs, limit, counter);
    if (!fit.fits) throw Object.assign(new Error(`this question is about ${fit.tokens} tokens long even when shortened; ${this.llm.modelId} reads at most ${this.contextTokens} in this browser`), { cause: "too_long" });
    if (fit.trimmed) this.log("INFO", `the prompt was shortened to fit the context (${fit.tokens} of ${limit} tokens)`);
    msgs = fit.msgs;
    opts = { ...opts, maxTokens: opts.maxTokens ?? ANSWER_RESERVE[task] ?? llmConfig.maxTokens };
    // Extra thinking (thinks()): room for the thoughts on top of the answer. Without it the request is opts itself.
    const think = schema && opts.thinks !== false && this.thinks() ? thinkingBudget(task, { budget: this.thinks().budget, context: this.contextTokens, prompt: fit.tokens + counter.text(form), answer: opts.maxTokens }) : 0;
    const request = think ? { ...opts, maxTokens: opts.maxTokens + think, thinking: think } : opts;
    // After thinking the engine counts only the last part it read, so the token counter does not learn from that.
    if (think) this.onThinking?.(true);
    this.gpuTry.begin(this.#sizeOf(this.llm.modelId), "writing");
    const learn = (res) => { if (!think && res?.usage?.prompt_tokens) counter.calibrate(msgs.reduce((n, x) => n + String(x.content ?? "").length, form.length), res.usage.prompt_tokens, msgs.reduce((n, x) => n + digitsIn(x.content), digitsIn(form))); addRequest(this.spent, res?.usage); this.#speed(res?.usage?.extra?.decode_tokens_per_s, res?.usage?.completion_tokens); return res; };
    try {
      return learn(await this.#again(() => this.llm.complete(msgs, schema, request)));
    } catch (e) {
      // The estimate was too low: WebLLM says how long the prompt really is. Once more, shorter by that much.
      const real = Number(/number of prompt tokens: (\d+)/.exec(String(e?.message ?? e))?.[1]);
      if (real && !opts.limit) {
        this.log("INFO", `the prompt has ${real} tokens, more than estimated (${fit.tokens}): shortened and asked again`);
        return await this.#complete(msgs, schema, { ...opts, task, limit: Math.floor((limit * fit.tokens * 0.9) / real) });
      }
      // With Qwen3.5 the grammar of a JSON answer breaks this way, and a reload in the same
      // page then fails on its shaders (2026-12-19). Plain text still works: the caller falls
      // back to an answer without a JSON format (see "grammar" in ws.js).
      if (schema && /GrammarMatcher/.test(String(e?.message ?? e))) { this.llm.broken = false; throw Object.assign(new Error(String(e?.message ?? e)), { cause: "grammar" }); }
      // The GPU ran out of memory while writing (or lost the device): no reload of the same
      // size, which would end the same way; the caller falls back to a smaller size.
      if (gpuMemoryError(e)) {
        const id = this.llm.modelId;
        await this.llm.unload().catch(() => {});
        await this.budget.release();
        throw Object.assign(new Error(`${id} ${e?.gpuLost ? "made the GPU stop" : "ran out of GPU memory"} while writing: ${String(e?.message ?? e).slice(0, 160)}`), { cause: "gpu_memory", gpuLost: !!e?.gpuLost });
      }
      if (!this.llm.broken || !this.llm.modelId) throw e;
      const id = this.llm.modelId;
      this.log("WARN", `the language model lost its state (${String(e?.message ?? e).slice(0, 80)}): reloading ${id} and asking again`);
      await this.llm.unload();
      await this.#gpuBack(this.#sizeOf(id) ?? id);
      await this.llm.load(id, { onProgress: () => {}, contextTokens: this.#contextFor(id) });
      return learn(await this.llm.complete(msgs, schema, request));
    } finally {
      if (think) this.onThinking?.(false);
      this.gpuTry.end();
    }
  }

  // The writing speed of the loaded model, for the size gate (size-gate.js): ws.js sets onSpeed.
  // Very short answers (under 16 tokens) say little about the speed and are skipped.
  #speed(tps, tokens) {
    if (!Number.isFinite(tps) || tps <= 0 || (Number.isFinite(tokens) && tokens < 16)) return;
    this.lastSpeed = { modelId: this.llm.modelId, tps };
    try { this.onSpeed?.(this.llm.modelId, tps); } catch { /* a listener never breaks an answer */ }
  }

  // Extra thinking (owner, 2026-12-27; off by default, ws.js keeps the choice): what config.js says
  // about it for the loaded model, or for the model of a size; null when off or when it cannot think.
  thinks(id = this.llm.modelId) { return (this.thinking && llmConfig.models.find((x) => x.id === id)?.thinking) || null; }

  // The context window to load a model with: ?ctx=N, else the longer one of extra thinking on a
  // computer with room for it (roomToThink, ws.js; not after it failed here), else config.js per
  // size; null = WebLLM's own.
  #contextFor(id) {
    const m = llmConfig.models.find((x) => x.id === id);
    const n = this.contextOverride ?? (this.roomToThink && !this.longFailed ? this.thinks(id)?.contextTokens : null) ?? llmConfig.contextTokens?.[m?.tier ?? 0] ?? null;
    return n && n !== 4096 ? n : null;
  }

  // Load the language model for a size (once; again only when the size changes).
  async ensure(size) {
    // ?failLoad=M: loading M fails as if it did not fit in the GPU memory, before anything
    // is loaded (the regression test of the fallback; a real too-large model can hang a GPU).
    if (this.failLoad && this.failLoad === size) throw Object.assign(new Error(`GPUOutOfMemoryError: ${size} simulated as not fitting (?failLoad)`), { cause: "gpu_memory" });
    const g = await this.gpu();
    if (!g.ok) throw new Error(`No language model in this browser: ${g.reason}`);
    const off = this.modelOff?.(); // a card with 1 GB, until a person picks a size (ws.js)
    if (off) throw new Error(off);
    const pick = modelForSize(size);
    const m = pick.model;
    // Extra thinking switched on or off: the model loads again only when it gets another context window.
    const sameContext = !m.thinking || !this.llm.contextTokens || this.llm.contextTokens === (this.#contextFor(m.id) ?? 4096);
    if (this.llm.loaded && this.llm.modelId === m.id && !this.llm.broken && sameContext) return pick;
    if (this.llm.loaded || this.llm.broken) {
      await this.llm.unload();
      await this.budget.release();
    }
    await this.#gpuBack(size);
    const room = await this.budget.reserve(m);
    if (!room.ok && room.otherTab) throw Object.assign(new Error(`The assistant is in use in another Quopt Studio tab (${room.others[0]?.model ?? "a language model"}). One tab holds it at a time, so two models never share the GPU. Choose “Use it here” to move it to this tab.`), { cause: "other_tab" });
    if (!room.ok) throw new Error(`Not enough GPU memory left for ${size} (${m.gpuGB} GB): other Quopt Studio tabs use ${room.usedGB.toFixed(1)} of ${this.budget.budgetGB} GB. Close one of those tabs or choose a smaller size.`);
    const t0 = performance.now();
    this.#bar("load", `Loading ${size} · ${m.id}`, 0);
    const load = () => this.llm.load(m.id, { onProgress: (r) => {
      // On the GPU now. With the WebLLM patch A (fetch_vendor.py) shards go onto the GPU while the rest
      // downloads, so "Fetching param cache" counts as loading too.
      if (/^(Loading (model from cache|GPU shader)|Fetching param cache)/.test(r.text ?? "")) this.gpuTry.begin(size, "loading");
      this.#bar("load", `Loading ${size} · ${r.text ?? ""}`, r.progress ?? 0);
    }, contextTokens: this.#contextFor(m.id) });
    const storageFull = (e) => /\bCache\b|quota/i.test(String(e?.message ?? e));
    try {
      try {
        await load().catch(async (e) => {
          // The longer context of extra thinking does not fit: once more with the usual one, before any smaller size.
          // Not after the GPU stopped: a second stop makes Chrome block it (ws.js gpuFailed goes a size lower).
          const usual = llmConfig.contextTokens?.[m.tier];
          if (!gpuMemoryError(e) || e?.gpuLost || this.contextOverride || !this.thinks(m.id) || this.#contextFor(m.id) === usual || this.longFailed) throw e;
          this.longFailed = true;
          this.log("WARN", `${size} did not load with a context of ${this.thinks(m.id).contextTokens} tokens (${String(e?.message ?? e).slice(0, 120)}): trying again with ${usual}`);
          await this.llm.unload().catch(() => {});
          await this.#gpuBack(size);
          return load();
        }).catch((e) => { if (e?.cause !== "stalled") throw e; this.#stalled(m.id, e); return this.#gpuBack(size).catch((b) => { this.#hung(size, b); throw b; }).then(load); });
      } catch (e) {
        // The browser's storage for this site is full ("Failed to execute 'add' on 'Cache'",
        // QuotaExceededError): drop the weights of the other sizes and try once more
        // (owner, 2026-12-19: M stopped loading after S was cached).
        if (!storageFull(e) || !globalThis.caches) throw e;
        await this.llm.unload();
        const r = await pruneWeights(globalThis.caches, [m]);
        this.log("WARN", `the browser's storage for this site was full while loading ${size}: removed ${r.removed.length} stored file(s) of other sizes, trying again`);
        try {
          await load();
        } catch (e2) {
          if (!storageFull(e2)) throw e2;
          const est = await navigator.storage?.estimate?.().catch(() => null);
          const gb = (x) => (x / 1e9).toFixed(1);
          throw new Error(`the browser has no room to store the ${size} weights (${m.downloadGB} GB${m.litert ? `, and ${gb(m.downloadGB * firstLoad(m) * 1e9)} GB of free disk space while it downloads` : ""}${est?.quota ? `; this site may use ${gb(est.quota)} GB and uses ${gb(est.usage)} GB` : ""}). Choose a smaller size, or free space: in Chrome, Settings → Privacy and security → Site data, remove the data of other localhost addresses`, { cause: "storage" });
        }
      }
    } catch (e) {
      this.#barDone();
      await this.llm.unload().catch(() => {});
      await this.budget.release();
      // Too large for the GPU memory (out of memory, or the device lost on Linux and some
      // drivers): the caller falls back to a smaller size (size-gate.js, owner 2026-12-20).
      if (gpuMemoryError(e)) throw Object.assign(new Error(`${size} ${e?.gpuLost ? "made the GPU stop while loading" : "does not fit in this computer's GPU memory"} (${m.gpuGB} GB needed): ${String(e?.message ?? e).slice(0, 160)}`), { cause: "gpu_memory", gpuLost: !!e?.gpuLost });
      throw e?.message ? e : new Error(String(e));
    } finally {
      this.gpuTry.end();
      this.spent.loading += (performance.now() - t0) / 1000;
    }
    this.#barDone();
    this.conv = { key: null, turns: [] };
    this.log("INFO", `language model ${m.id} loaded in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    return pick;
  }

  // Compile the answer format for this dataset and answer one test question
  // (also measures the device); the test turn starts the kept conversation, so
  // the first real question only adds its own words (prefix cache).
  async #prepare(ds, fmt, tier) {
    if (this.llm.isWarm(fmt.schema)) return;
    const testQ = ds.form?.simple?.examples?.[0]?.question ?? ds.form?.examples?.[0]?.question ?? ds.examples?.[0]?.question ?? `Average of ${ds.columns.find((c) => c.type === "number")?.name ?? "the first column"}`;
    this.#bar("prepare", `Preparing for ${ds.title}`, null, PREP_SECONDS[tier] ?? 15);
    this.gpuTry.begin(this.#sizeOf(this.llm.modelId), "writing");
    try {
      const form = this.llm.schemaText?.(fmt.schema) ?? "", counter = this.counter(); // a schema in the prompt (LiteRT-LM): made to fit, as in #complete
      const msgs = form ? fitMessages(fmt.msgs(testQ, []), promptLimit("form", this.contextTokens) - counter.text(form), counter).msgs : fmt.msgs(testQ, []);
      const pr = await this.#again(() => this.llm.prepare(msgs, fmt.schema));
      this.log("INFO", `prepared ${this.llm.modelId} for ${ds.name} (${fmt.name}) in ${pr.seconds.toFixed(1)} s`);
      this.#speed(pr.decodePerSecond, pr.answerTokensSeen);
      if (pr.finishReason === "stop" && pr.text) this.conv = { key: `${this.llm.modelId}|${ds.name}|${fmt.name}`, turns: [{ role: "user", content: testQ }, { role: "assistant", content: pr.text }] };
    } finally {
      this.gpuTry.end();
      this.#barDone();
    }
  }

  #conversation(key) {
    const chars = this.conv.turns.reduce((a, t) => a + String(t.content).length, 0);
    if (this.conv.key !== key || chars / 2.7 > historyLimit(llmConfig.historyTokens, this.contextTokens) * 0.6) this.conv = { key, turns: [] };
    return this.conv;
  }

  // One round: generate, parse, complete, lint, validate (Python, in a Worker).
  async #attempt(ds, fmt, msgs, question, modules, validate, onText) {
    const res = await this.#complete(msgs, fmt.schema, { onText });
    this.log("INFO", `answer in ${res.seconds.toFixed(1)} s${res.usage ? `: ${res.usage.prompt_tokens} prompt, ${res.usage.completion_tokens} answer tokens` : ""}`);
    const parsed = P.parseModelOutput(res.text);
    if (parsed.error) return { error: parsed.error, raw: res.text };
    const built = fmt.toWorkflow(parsed.workflow, question);
    const { workflow, notes } = P.complete(built.workflow, ds, modules);
    notes.unshift(...(built.notes ?? []));
    const warnings = P.lint(workflow, ds);
    const { errors } = await validate(workflow);
    return { workflow, raw: res.text, notes, checks: built.checks ?? [], warnings, errors, score: errors.length * 100 + warnings.length };
  }

  // Question -> workflow for one dataset of the model.
  // ctx: {size, datasets, modules, validate(wf) -> {errors}, onStatus(text), onText(text)}
  async ask(question, ctx) {
    const { datasets, modules, validate, onStatus = () => {}, onText = () => {} } = ctx;
    let r = route(question, datasets, false);
    if (r.kind === "nodata") return { kind: "none", text: "This model has no data source the assistant can read. Add a CSV or Parquet source on the Data page, or take a set from another model file (.qs). After a run you can ask the assistant to explain the result." };
    let pick = null;
    // "Summarise this dataset" and "first N rows": a fixed workflow, no model.
    const intent = P.detectIntent(question);
    if (!r.ds && !intent) {
      pick = await this.ensure(ctx.size);
      onStatus("Choosing the data source…");
      const res = await this.#complete(P.datasetChoiceMessages(datasets, question), P.datasetChoiceSchema(datasets), { task: "choose" });
      const parsed = P.parseModelOutput(res.text);
      const ids = parsed.error ? [] : parsed.workflow.datasets ?? [];
      const chosen = ids.map((id) => datasets.find((d) => d.id === id)).filter(Boolean);
      r = { kind: "pick", ds: chosen[0] ?? datasets[0], how: chosen.length ? "chosen by the language model" : "the first data source (the model named none)", others: chosen.slice(1) };
    }
    const ds = r.ds ?? datasets[0];
    if (intent) {
      const fixed = P.intentWorkflow(intent, ds);
      const { workflow, notes } = P.complete(fixed.workflow, ds, modules);
      const { errors } = await validate(workflow);
      return { kind: "workflow", ds, how: r.how, fixed: true, workflow: toModelPipeline(workflow, ds, question), notes: ["Answered without the language model: a fixed pipeline for this kind of question.", ...fixed.notes, ...notes], warnings: [], errors };
    }
    if (!P.questionFitsDataset(ds, question)) {
      return { kind: "none", reason: "unrelated", text: `This question has no word that belongs to “${ds.title}”, so the language model was not asked (it would guess). Ask about the columns of this source, or ask for “a summary of this dataset” or “the first 100 rows”.` };
    }
    pick ??= await this.ensure(ctx.size);
    const tier = TIER[pick.size] ?? 1;
    const fmt = answerFormat(ds, tier);
    await this.#prepare(ds, fmt, tier);
    onStatus(`The language model is writing (${pick.size}, ${ds.title})…`);
    const c = this.#conversation(`${this.llm.modelId}|${ds.name}|${fmt.name}`);
    const history = [...c.turns];
    let best = await this.#attempt(ds, fmt, fmt.msgs(question, history), question, modules, validate, onText);
    const turns = [{ role: "user", content: question.trim() }, { role: "assistant", content: best.raw ?? "" }];
    if (!best.error && best.score > 0) {
      onStatus("The language model is correcting its answer…");
      const msgs = fmt.repair(question, best.raw, [...best.errors, ...best.warnings], history);
      const second = await this.#attempt(ds, fmt, msgs, question, modules, validate, onText);
      turns.push(msgs.at(-1), { role: "assistant", content: second.raw ?? "" });
      if (!second.error && second.score < best.score) best = { ...second, repaired: true };
    }
    c.turns.push(...turns);
    if (best.error) return { kind: "none", text: `The language model gave no usable answer: ${best.error}` };
    const partial = r.others.map((o) => `The question also needs “${o.title}”; combining two sources is not possible yet, so only “${ds.title}” is used.`);
    return {
      kind: "workflow", ds, how: r.how, fixed: false, size: pick.size, workflow: toModelPipeline(best.workflow, ds, question),
      notes: [...(best.repaired ? ["The language model corrected its first answer after seeing the problems."] : []), ...best.notes],
      warnings: [...partial, ...best.checks, ...best.warnings], errors: best.errors,
    };
  }

  // Explain a computed result in words (S and up). tables: {key: {schema, rows, num_rows}}.
  // simulation: the tables come from a simulation run with its structure, so a
  // why-question can be answered from them (a table of a dataset cannot).
  // basis: what the app computed for the question (ws.js addWhyFacts): "computed" (a
  // why-analysis), "made" (how the result came about) or "source" (figures straight from a
  // source: what they show, no causes). With one the question is answered, not refused.
  async explain(question, ds, title, tables, wf, { size, simulation = false, basis = null, onText = () => {} } = {}) {
    const t = explainTables(tables);
    // Facts in words alone (a step, a dataset, a Help page) are enough to word an answer from.
    if (!Object.keys(t).length && !ds?.notes?.length) return { kind: "none", text: "This result is too wide to explain in words; its charts and tables are in the notebook." };
    await this.ensure(size);
    const msgs = P.explainMessages(question, ds, title, t, { simulation, basis });
    let out = await this.#complete(msgs, null, { onText: (x) => onText(P.parseAnswer(x).before) });
    let a = P.parseAnswer(out.text);
    // A small model sometimes answers with nothing (XS, the bathtub, 2026-12-19): once more.
    if (!hasWords(a.before)) { out = await this.#complete(msgs, null, { onText: (x) => onText(P.parseAnswer(x).before) }); a = P.parseAnswer(out.text); }
    if (!hasWords(a.before) && a.kind === "not_answerable" && !basis) return { kind: "none", text: fixedAnswer("cannot_answer", question) }; // only that word, twice: said in a sentence
    if (!hasWords(a.before)) { this.log("WARN", `empty answer; the model wrote: ${JSON.stringify(String(out.text ?? "").slice(0, 300))}`); throw new Error("empty answer"); }
    let refused = false;
    if (basis && a.kind === "not_answerable") { // the facts are there: once more, and else the app's own answer stands
      const again = [...msgs, { role: "assistant", content: out.text }, { role: "user", content: P.ANSWER_FROM_FACTS }];
      out = await this.#complete(again, null, { onText: (x) => onText(P.parseAnswer(x).before) });
      const b = P.parseAnswer(out.text);
      if (hasWords(b.before) && b.kind !== "not_answerable") a = b; else refused = true;
    }
    let kind = a.kind;
    if (!simulation && !basis && P.WHY.test(question) && kind !== "not_answerable") kind = "not_answerable"; // a table shows how, not why
    // Only the rows the model read count as known: in thousands of rows nearly every number occurs somewhere.
    const shown = Object.fromEntries(Object.entries(t).map(([k, x]) => [k, { ...x, rows: x.rows.slice(0, 40) }]));
    const facts = knownFacts({ tables: shown, texts: [title, ds?.title, ...[].concat(ds?.notes ?? [])], question, numbers: P.workflowNumbers(wf) });
    const known = await this.#known([a.before, a.after], facts, async (bad) => {
      const b = P.parseAnswer((await this.#complete([...msgs, { role: "assistant", content: out.text }, { role: "user", content: NOT_KNOWN(bad, P.answerLanguage(question)) }], null, { onText: (x) => onText(P.parseAnswer(x).before) })).text);
      return [b.before, b.after];
    }, facts.urls);
    let [before, after] = known.parts;
    if (!hasWords(before)) [before, after] = [after, ""];
    const hasNumbers = /\d/.test(`${before} ${after}`);
    this.log(known.first.length ? "WARN" : "INFO", `explanation (${kind}) in ${out.seconds.toFixed(1)} s${known.said}`);
    // Nothing is left, or not the figure that was asked for: the app says that it is not sure.
    if (!hasWords(before) || (known.left.length && !hasNumbers && asksFigure(question))) return { kind: "none", unsure: true, text: fixedAnswer("not_sure", question), left_out: known.left };
    return { kind, before, after, bad: [], hasNumbers, ...(known.left.length ? { left_out: known.left } : {}), ...(basis ? { basis } : {}), ...(refused ? { refused } : {}) };
  }

  // The number check on what the language model wrote (number-check.js), the same for every size
  // and every route: with a number that is not known it writes once more (again: bad -> parts),
  // and then the sentences that still have one are left out. Links the app does not know go too.
  // -> {parts, left: numbers left out, first: those of the first try, said: for the log}
  async #known(parts, facts, again = null, urls = []) {
    const look = (ps) => ps.map((p) => onlyKnown(p, facts)), bad = (rs) => [...new Set(rs.flatMap((r) => r.bad))];
    let r = look(parts);
    const first = bad(r);
    if (first.length && again) {
      this.log("INFO", `numbers not in the facts: ${first.join(", ")}; the language model writes it once more`);
      const next = await again(first).catch((e) => { if (STOPS.includes(e?.cause)) throw e; this.log("WARN", `no second answer: ${String(e?.message ?? e).split("\n")[0]}`); return null; });
      if (next?.some(hasWords)) { const r2 = look(next); if (bad(r2).length <= first.length) r = r2; }
    }
    const left = bad(r), links = r.map((x) => onlyLinks(x.text, urls ?? [])), gone = links.flatMap((x) => x.removed);
    return { parts: links.map((x) => x.text), left, first, said: `${first.length ? `; numbers not in the facts: ${first.join(", ")}` : ""}${left.length ? `; left out with their sentence: ${left.join(", ")}` : first.length ? "; the second answer has none" : ""}${gone.length ? `; links that no source gave, taken out: ${gone.join(", ")}` : ""}` };
  }

  // Tell the computed why-chain as a short story (S and up); a number that is not in the
  // chain is not shown.
  async why(question, lines, { size, aliases = {}, loopNames = {}, labels = [], onText = () => {} } = {}) {
    await this.ensure(size);
    const msgs = whyMessages(question, lines, aliases, loopNames, labels);
    const clean = (t) => String(t ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    let out = await this.#complete(msgs, null, { onText, task: "story" });
    let text = clean(out.text);
    if (text && sentenceCount(text) < MIN_SENTENCES) { // one more try for a story that is too short
      msgs.push({ role: "assistant", content: out.text }, { role: "user", content: TOO_SHORT(sentenceCount(text), P.answerLanguage(question)) });
      out = await this.#complete(msgs, null, { onText, task: "story" });
      text = clean(out.text) || text;
    }
    if (!hasWords(text)) throw new Error("empty answer");
    const known = await this.#known([text], knownFacts({ texts: lines, question }), async (bad) => [clean((await this.#complete([...msgs, { role: "assistant", content: text }, { role: "user", content: NOT_KNOWN(bad, P.answerLanguage(question)) }], null, { onText, task: "story" })).text)]);
    this.log(known.first.length ? "WARN" : "INFO", `why-explanation in ${out.seconds.toFixed(1)} s${known.said}`);
    return this.#story(known, question);
  }

  #story(known, question) {
    const text = known.parts[0], left = known.left.length ? { left_out: known.left } : {};
    return hasWords(text) ? { kind: "why", before: text, after: "", bad: [], hasNumbers: /\d/.test(text), ...left } : { kind: "none", unsure: true, text: fixedAnswer("not_sure", question), ...left };
  }

  // From size M: the language model investigates with the explain step's tools
  // (at most MAX_TOOL_STEPS), then answers. runTool(params) -> lines runs one
  // tool in a Worker. A number that is not in the chain or a tool result is not
  // shown; loop names it suggests are offered to the user.
  async investigate(question, chain, { size, labels = [], aliases = {}, loopNames = {}, runTool, onStatus = () => {}, onText = () => {} } = {}) {
    await this.ensure(size);
    const schema = toolSchema();
    const firstSchema = toolSchema({ answer: false });
    const msgs = toolMessages(question, chain, aliases, loopNames, labels);
    const steps = [];
    const seen = [...chain];
    let retried = false, warned = false;
    for (let i = 0; i <= MAX_TOOL_STEPS; i++) {
      if (i === MAX_TOOL_STEPS) msgs.push({ role: "user", content: 'No more steps. Write your answer now: {"step":"answer",...}.' });
      // Older tool results shrink to one line; the latest stays whole (context budget, rule 4).
      const lastRes = msgs.map((x) => /^Result of /.test(x.content)).lastIndexOf(true);
      for (let k = 2; k < lastRes; k++) if (/^Result of /.test(msgs[k].content) && msgs[k].content.includes("\n")) msgs[k] = { role: "user", content: `${msgs[k].content.split("\n")[0]} ${digest(msgs[k].content.split("\n").slice(1).join("\n"))}` };
      const out = await this.#complete(msgs, steps.length === 0 && i < MAX_TOOL_STEPS ? firstSchema : schema, { onText, task: "answer" });
      const parsed = P.parseModelOutput(out.text);
      const call = parsed.error ? null : parsed.workflow;
      msgs.push({ role: "assistant", content: out.text });
      if (!call?.step) { msgs.push({ role: "user", content: `That was not a valid JSON object (${parsed.error ?? "no step"}). Try again.` }); continue; }
      if (call.step === "answer" || i === MAX_TOOL_STEPS) {
        const text = String(call.text ?? "").trim();
        if (!text) throw new Error("empty answer");
        if (!retried && sentenceCount(text) < MIN_SENTENCES) { // one more try for a story that is too short
          retried = true;
          msgs.push({ role: "user", content: `${TOO_SHORT(sentenceCount(text), P.answerLanguage(question))} Write {"step":"answer",...}.` });
          i -= 1;
          continue;
        }
        const facts = knownFacts({ texts: seen, question }), bad = onlyKnown(text, facts).bad;
        if (bad.length && !warned) { // once more, with what is wrong; it may look something up first
          warned = true;
          msgs.push({ role: "user", content: `${NOT_KNOWN(bad, P.answerLanguage(question))} Write {"step":"answer",...}.` });
          i -= 1;
          continue;
        }
        const known = await this.#known([text], facts);
        const names = (call.loop_names ?? []).filter((x) => x?.loop && x?.name && seen.some((l) => l.includes(String(x.loop).trim())))
          .map((x) => ({ loop: String(x.loop).trim(), name: String(x.name).trim().slice(0, 60) }));
        this.log(warned ? "WARN" : "INFO", `why-investigation: ${steps.length} tool step(s)${known.said}`);
        return { ...this.#story(known, question), steps, loopNames: names };
      }
      const variable = resolveVariable(call.variable, labels, aliases);
      const tool = WHY_TOOLS.includes(call.step) ? call.step : null;
      let lines;
      if (!variable) lines = [`Unknown variable “${call.variable ?? ""}”. Use a title or a code in [brackets] from the chain or a result.`];
      else {
        onStatus(`The language model asks: ${tool ?? call.step} ${variable}${call.from ? ` ${call.from}` : ""}${call.to ? `–${call.to}` : ""}…`);
        try {
          lines = (await runTool({ tool, target: variable, from: call.from ?? null, to: call.to ?? null, loop: call.loop ?? null })).slice(0, 14);
          seen.push(...lines);
        } catch (e) {
          lines = [`Error: ${String(e?.message ?? e).split("\n")[0]}`];
        }
      }
      steps.push({ step: call.step, tool: tool ?? call.step, variable, from: call.from ?? null, to: call.to ?? null, loop: call.loop ?? null, lines });
      msgs.push({ role: "user", content: `Result of ${call.step}:\n${lines.join("\n")}\n\n${MAX_TOOL_STEPS - i - 1} step(s) left. Next step or your answer.` });
    }
    throw new Error("no answer");
  }

  // The tool loop (owner, 2026-12-20; ADR-0035 layer 3), for the models with tools (usesTools): the
  // language model chooses tools of the intent registry, the app runs them
  // (runTool, which asks the person before a change), the model answers.
  // tools: the registry entries the loop may offer ({name, description, parameters, changes}).
  // A number in the answer that no tool result, no fact on screen and not the question holds is
  // not shown; the model hears of it once and may look it up. urls: the pages the web tools gave.
  async agent(question, { size, tools, card = "", recent = "", prefer = [], asksChange = false, asksLookup = false, asksData = false, hasChanged, runTool, shape, askInstead, onStatus = () => {}, onStep = () => {}, onText = () => {} } = {}) {
    await this.ensure(size);
    const lang = P.answerLanguage(question), facts = (seen) => {
      const read = seen.map(tablesIn);
      return knownFacts({ texts: [...read.map((x) => x.rest), card, recent], question, tables: Object.assign({}, ...read.map((x, i) => Object.fromEntries(Object.entries(x.tables).map(([k, t]) => [k + "·".repeat(i), t] /* the same result read twice */)))) });
    };
    const r = await runAgent({
      question, lang, card, recent, prefer, asksChange, asksLookup, asksData, lookups: LOOKUPS, hasChanged, tools, runTool, shape, askInstead, onStatus, onStep,
      unknown: (text, seen) => onlyKnown(text, facts(seen)).bad, madeUp: (name, args, changes, seen) => madeUp(name, args, { changes, facts: facts(seen) }),
      counter: this.counter(), context: this.contextTokens,
      complete: (msgs, schema, opts) => this.#complete(msgs, schema, { ...opts, onText }),
    });
    const known = await this.#known([r.text], facts(r.seen), null, urlsIn([...r.seen, question])), text = known.parts[0], hasNumbers = /\d/.test(text);
    const asked = r.asked ? { ...r.asked, question: text, options: r.asked.options.filter((x) => !onlyKnown(x, facts(r.seen)).bad.length) } : null;
    // A sentence with an unknown number was left out: it may have held the answer, and what stays then is another figure
    // ("How many people come from Leeds?": 9, all rows, while the sentence with 4 was left out; owner, 2026-12-25).
    const unsure = !hasWords(text) || (known.left.length > 0 && !r.asked && asksFigure(question));
    this.log(known.first.length ? "WARN" : "INFO", `tool loop: ${r.steps.length} tool call(s) (${r.steps.map((x) => x.tool).join(", ") || "none"})${r.warned?.length ? `; told that these numbers are not in the results: ${r.warned.join(", ")}` : ""}${known.said}`);
    return { kind: "agent", before: unsure ? "" : text, after: "", bad: [], hasNumbers, ...(known.left.length ? { left_out: known.left } : {}), ...(unsure ? { unsure } : {}), steps: r.steps, asked, chosen: r.chosen, grammar: r.grammar, changed: !!r.changed, refused: !!r.refused };
  }

  // Load a size and prepare it for one dataset now, before any question (a
  // size chosen on the page loads at once, with its progress bar).
  async prepareFor(ds, size) {
    const pick = await this.ensure(size);
    const tier = TIER[pick.size] ?? 1;
    if (ds?.columns?.length) await this.#prepare(ds, answerFormat(ds, tier), tier);
    return pick;
  }

  // Thinking along after a run (ADR-0028): the app found the events; the
  // language model only words a question per event, within ms milliseconds.
  // Never loads a model: without one loaded the app's own questions stay.
  async suggest(events, { size, ms = 4000 } = {}) {
    if (!this.modelId || !events.length) return null;
    const schema = { type: "object", properties: { questions: { type: "array", items: { type: "string" } } }, required: ["questions"] };
    const msgs = [
      { role: "system", content: "You write short research questions about events in a simulation. For each event write exactly one question in correct English, at most twelve words, starting with 'Why' or 'What' and ending with a question mark. Use plain words for the quantity. Answer as JSON: {\"questions\":[...]} in the same order." },
      { role: "user", content: events.map((e, i) => `${i + 1}. ${e.kind} of ${e.quantity} in ${e.year}`).join("\n") },
    ];
    let timer;
    const timeout = new Promise((_, rej) => { timer = setTimeout(() => { this.stop(); rej(new Error("timebox")); }, ms); });
    try {
      const out = await Promise.race([this.#complete(msgs, schema, { task: "suggest" }), timeout]);
      const parsed = P.parseModelOutput(out.text);
      const qs = parsed.error ? null : parsed.workflow?.questions;
      if (!Array.isArray(qs) || qs.length !== events.length) return null;
      const facts = knownFacts({ texts: events.map((e) => `${e.quantity} ${e.year}`) });
      if (qs.some((q) => onlyKnown(q, facts).bad.length)) return null; // another year than the app found
      return qs.map((q) => String(q).trim()).every((q) => q.length >= 8 && q.length <= 140 && q.endsWith("?")) ? qs.map((q) => String(q).trim()) : null;
    } finally { clearTimeout(timer); }
  }

  // A small JSON job of the build recipes (recipe.js AI_JOBS: check the
  // columns, pick a recipe, a rule from words): one short request; the caller
  // checks the answer and keeps its form when this fails (SPEC-006).
  async json(msgs, schema, { size, task = "form", thinks = true } = {}) {
    await this.ensure(size);
    const out = await this.#complete(msgs, schema, { task, ...(thinks ? {} : { thinks }) });
    const parsed = P.parseModelOutput(out.text), misfit = /^The answer cannot be used: (.*)\.$/s.exec(out.text)?.[1]; // the engine's own words (litert-engine.js)
    if (misfit) throw Object.assign(new Error(`the assistant's answer did not have the form that was asked for: ${misfit}`), { cause: "misfit", why: misfit });
    if (parsed.error) throw new Error(`the assistant's answer was not valid JSON (${parsed.error}); use the form`);
    return parsed.workflow;
  }

  stop() { this.llm.stop?.(); }

  // "Use it here": the tab that holds the assistant lets go of it. True when it did.
  async takeOver() { return this.budget.requestRelease(); }
  // Where the assistant is now: "here", "other tab" or "none".
  where() { return this.llm.loaded ? "here" : this.budget.othersHold() ? "other tab" : "none"; }

  async unload() {
    await this.llm.unload();
    await this.budget.release();
  }

  // Reload language model: let go of the model at once, also when it no longer answers.
  async abort() {
    this.aborts++;
    this.llm.abort();
    this.#barDone();
    this.gpuTry.end();
    this.conv = { key: null, turns: [] };
    await this.budget.release();
  }
}
