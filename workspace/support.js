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

// Browser support and minimum requirements (ROADMAP A32). detectEnv() reads
// what this browser offers; supportReport() decides, without touching the
// browser, whether Quopt Studio runs fully, runs with limits, or cannot run,
// and says what is missing and what still works. The matrix is in
// Docs/01-architecture/BROWSER_SUPPORT.md.

// Minimum versions (first version with module Workers, OPFS and WebAssembly
// BigInt; WebGPU is extra, for the assistant's model in the browser).
export const MINIMUM = { chrome: 113, edge: 113, firefox: 128, safari: 17 };
export const WEBGPU_FROM = { chrome: 113, edge: 113, firefox: 141, safari: 26 };

export function browserOf(ua = "") {
  let m;
  if ((m = /Edg\/(\d+)/.exec(ua))) return { name: "edge", version: +m[1] };
  if ((m = /Firefox\/(\d+)/.exec(ua))) return { name: "firefox", version: +m[1] };
  if ((m = /(?:Chrome|Chromium|CriOS)\/(\d+)/.exec(ua))) return { name: "chrome", version: +m[1] };
  if ((m = /Version\/(\d+)[\d.]* .*Safari\//.exec(ua))) return { name: "safari", version: +m[1] };
  return { name: "other", version: null };
}

const NAMES = { chrome: "Chrome", edge: "Edge", firefox: "Firefox", safari: "Safari", other: "this browser" };

/** What the page can see of the browser. */
export function detectEnv(w = globalThis) {
  const n = w.navigator ?? {};
  let moduleWorkers = false;
  try {
    const probe = { get type() { moduleWorkers = true; return "module"; } };
    // A same-origin script, not a blob: the CSP allows Workers from 'self' only.
    // The browser reads `type` from the options before it loads anything.
    new w.Worker(new URL("./support.js", import.meta.url), probe).terminate();
  } catch { /* no Workers at all, or the probe was enough */ }
  return {
    userAgent: n.userAgent ?? "",
    wasm: typeof w.WebAssembly === "object" && typeof w.WebAssembly.instantiate === "function",
    bigint: typeof w.BigInt64Array === "function",
    workers: typeof w.Worker === "function",
    moduleWorkers,
    opfs: typeof n.storage?.getDirectory === "function",
    webgpu: !!n.gpu,
    memoryGB: n.deviceMemory ?? null,
    cores: n.hardwareConcurrency ?? null,
    width: Math.min(w.innerWidth ?? Infinity, w.screen?.width ?? Infinity) === Infinity ? null : Math.min(w.innerWidth ?? Infinity, w.screen?.width ?? Infinity), // the screen: a page may be laid out wider than a phone
    touch: (n.maxTouchPoints ?? 0) > 0,
    secure: w.isSecureContext !== false,
  };
}

/** detectEnv(), plus whether WebGPU gives an adapter: navigator.gpu exists in
 * browsers that switched WebGPU off or have no usable GPU, and then gives none. */
export async function detectEnvAsync(w = globalThis, ms = 2000) {
  const env = detectEnv(w);
  if (env.webgpu) {
    const adapter = await Promise.race([w.navigator.gpu.requestAdapter().catch(() => null), new Promise((r) => setTimeout(() => r("slow"), ms))]);
    env.webgpu = adapter === "slow" || !!adapter; // a slow answer is no proof of absence
  }
  return env;
}

/**
 * level: "full" (everything works), "limited" (works, but some parts not) or
 * "unsupported" (cannot run). missing: [{feature, effect}]; works: [text].
 */
export function supportReport(env) {
  const b = browserOf(env.userAgent);
  const name = NAMES[b.name];
  const blocking = [];
  const limits = [];
  if (!env.wasm || !env.bigint) blocking.push({ feature: "WebAssembly", effect: "The computations run in WebAssembly (Python in the browser); without it nothing can run." });
  if (!env.workers || !env.moduleWorkers) blocking.push({ feature: "module Workers", effect: "Models run in background Workers loaded as modules; without them nothing can run." });
  if (!env.secure) blocking.push({ feature: "a secure page (https)", effect: "Browsers only give Workers, storage and WebGPU to pages served over https or from localhost." });
  if (!env.opfs) limits.push({ feature: "the private file system (OPFS)", effect: "Unsaved work, downloaded data and the last results are not kept when you reload the page; save the model file yourself." });
  if (!env.webgpu) limits.push({ feature: "WebGPU", effect: `The assistant's language model cannot run in ${name}. The commands, the slash menu, the step menus and everything else work.${WEBGPU_FROM[b.name] ? ` ${name} has WebGPU from version ${WEBGPU_FROM[b.name]}${b.name === "firefox" ? " (on Windows)" : ""}.` : ""}` });
  if (env.memoryGB != null && env.memoryGB < 4) limits.push({ feature: "memory", effect: `The browser reports ${env.memoryGB} GB. Small models and data run; large data sets (millions of rows) and the larger assistant sizes may not fit.` });
  if (env.width != null && env.width < 768) limits.push({ feature: "a larger screen", effect: "Quopt Studio is made for a laptop or desktop. On a phone you can open, read and run models and ask the assistant; building pipelines is cramped." });
  const old = b.version != null && MINIMUM[b.name] && b.version < MINIMUM[b.name];
  if (old) limits.unshift({ feature: `${name} ${MINIMUM[b.name]} or later`, effect: `This is ${name} ${b.version}; Quopt Studio is tested from version ${MINIMUM[b.name]}. Update the browser if something does not work.` });
  if (b.name === "other") limits.unshift({ feature: "a tested browser", effect: "Quopt Studio is tested in Chrome, Edge, Firefox and Safari; this browser may work, but is not tested." });
  const level = blocking.length ? "unsupported" : limits.length ? "limited" : "full";
  const works = level === "unsupported" ? [] : [
    "opening, building and running models and pipelines",
    "data from files and from statistical offices",
    ...(env.opfs ? ["keeping your work and results across reloads"] : []),
    ...(env.webgpu ? ["the assistant's language model in the browser"] : []),
  ];
  return { level, browser: { ...b, label: b.version ? `${name} ${b.version}` : name }, missing: [...blocking, ...limits], blocking: blocking.length, works,
    memoryGB: env.memoryGB, cores: env.cores, small_screen: env.width != null && env.width < 768 };
}

/** One short line for the start banner. */
export function supportLine(r) {
  if (r.level === "full") return "";
  if (r.level === "unsupported") return `Quopt Studio cannot run in ${r.browser.label}: it needs ${r.missing.filter((m, i) => i < r.blocking).map((m) => m.feature).join(" and ")}. Use a recent Chrome, Edge, Firefox or Safari.`;
  return `Quopt Studio runs with limits in ${r.browser.label}. Missing: ${r.missing.map((m) => m.feature).join("; ")}.`;
}
