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
// Which assistant size this computer gets (owner, 2026-12-20; careful since 2026-12-22).
// The app starts with a size it is sure of: a black screen (GPU memory full while loading) is
// worse than a small model. S is the default (owner, 2026-12-26) and XS is for a computer that may not
// hold S. It never goes up by itself; when a size runs smoothly it may offer a larger one. A person may pick any size: it is tried, up to TRIES times (ws.js), and after that
// the app goes back to the size it recommends. A size the app picked itself goes one lower at the
// first failure. Under SLOW_TPS tokens per second the app shows progress.
// Pure functions: ws.js feeds them the GPU check, the browser's memory hint and the
// speeds kept on this computer (localStorage qs.speed).

export const SIZES = ["XS", "S", "M"];
export const SLOW_TPS = 5; // under this: visible progress, "slow on this computer"
export const FLOOR_TPS = 1; // under this: "very slow"
export const SMOOTH_TPS = 10; // from this: the next size is offered (it writes at about half the speed)
export const TRIES = 3; // failed attempts of a size a person picked, before the app goes back
export const AUTO_MAX = "S"; // the largest size the app picks itself: the default (owner, 2026-12-26)

const at = (i) => SIZES[Math.max(0, Math.min(SIZES.length - 1, i))];
const atMost = (z, max) => at(Math.min(SIZES.indexOf(z), SIZES.indexOf(max)));

// The platform, for its memory rules: windows, mac, ios, android, linux or other.
// iPadOS presents itself as a Mac; a Mac with a touch screen is an iPad. Android with "desktop
// site" on presents itself as Linux: its processor (navigator.platform) and touch screen tell.
export function platformOf({ uaPlatform = "", userAgent = "", touchPoints = 0, cpu = "" } = {}) {
  const p = `${uaPlatform} ${userAgent}`.toLowerCase();
  if (/iphone|ipad|ipod/.test(p) || (/mac/.test(p) && touchPoints > 1)) return "ios";
  if (/android/.test(p)) return "android";
  if (/win/.test(p)) return "windows";
  if (/mac/.test(p)) return "mac";
  if (/linux|x11/.test(p) && !/cros/.test(p) && touchPoints > 1 && /arm|aarch/i.test(cpu)) return "android";
  if (/linux|x11|cros/.test(p)) return "linux";
  return "other";
}

// A phone or tablet: the browser gives a tab far less memory than on a computer.
export const isHandheld = (platform) => platform === "ios" || platform === "android";

// GPU memory each size needs (config.js gpuGB).
export const GPU_GB = { XS: 1.3, S: 2.9, M: 7.4 };
// A web page cannot read a card's memory, but the browser gives the card's name (llm-client.js).
// The memory each card comes with; where one name covers several, the smallest (nvidia.com,
// amd.com, Intel and Wikipedia tables, 2026-12-23). The first line that fits counts. Null: not known.
const CARDS = [
  [/\bgt 7[13]0\b|\bgtx (650|750)\b(?! ti)/, 1],
  [/\bmx\d{3}\b|\bgt 1030\b|\bgtx 1050\b(?! ti)|\brx 6300m?\b/, 2],
  [/\bgtx 16[35]0\b|\brtx 2050\b|\brtx 3050( ti| a)?( 4gb)? laptop/, 4],
  [/\bgtx 1660\b|\brtx 2060\b(?! super)|\brtx 3050\b|\brtx 3060\b.*laptop|\brtx 4050\b/, 6],
  [/\brtx (3080 ti|4090|5080)\b.*laptop/, 16],
  [/\brtx 5090\b.*laptop/, 24],
  [/\brtx (4080|5070 ti)\b.*laptop/, 12],
  [/\brtx (3080|4070|5070)\b.*laptop/, 8],
  [/\brtx 2080 ti\b/, 11],
  [/\brtx 3080\b(?! ti)/, 10],
  [/\brtx (3080 ti|4070|5070)\b(?! ti)/, 12],
  [/\brtx 4070 ti\b/, 12],
  [/\brtx (4080|5070 ti|5080)\b/, 16],
  [/\brtx (3090|4090)\b/, 24],
  [/\brtx 5090\b/, 32],
  [/\brtx (20[678]0|30[67]0|4060|50[56]0)\b/, 8],
  [/\brx (6400|6450m|6500|6500m|6550[ms]|6600s)\b/, 4],
  [/\brx (6700|6700m|6750 gre)\b(?! xt)/, 10],
  [/\brx (6[78]50m|6[78]00m|6[78]50|6700|7700) xt\b|\brx (6800m|7800m)\b|\brx 9070 gre\b/, 12],
  [/\brx (6[89][05]0|7[89]00|7900m|9070)\b|\brx 7600 xt\b/, 16],
  [/\brx (66[05]0[ms]?|6[78]00s|7400|76[05]0[ms]?|7700s?|90[56]0)\b/, 8],
  [/\barc\S* (a310|a350m|a370m|a530m|a570m)\b/, 4],
  [/\barc\S* a380\b/, 6],
  [/\barc\S* (a550m|a580|a750|a770)\b/, 8],
  [/\barc\S* b570\b/, 10],
  [/\barc\S* (a730m|b580)\b/, 12],
  [/\barc\S* a770m\b/, 16],
];
// Built-in GPUs that count as modern (owner, 2026-12-23), by the name the browser gives: Intel
// Iris Xe and Intel Arc, AMD Radeon 680M and newer with 8 or more compute units. Small ones
// (Intel UHD, "Intel(R) Graphics", Radeon 660M/740M/840M) and names that say nothing
// ("AMD Radeon(TM) Graphics") do not count.
const MODERN = /\biris\S* xe\b|\barc\S* (graphics|1[34]0[tv]|b3[79]0)\b|\bradeon\S* (680m|7[68]0m|8[689]0m|80[456]0s)\b/;
export const modernBuiltIn = (name) => MODERN.test(String(name ?? "").toLowerCase());
// The largest size a card holds with room to spare for Windows and other programs (owner, 2026-12-23).
const cardSize = (gb) => (gb > 8 ? "M" : gb >= 4 ? "S" : "XS");
export function cardMemoryGB(name) {
  const n = String(name ?? "").toLowerCase();
  return CARDS.find(([re]) => re.test(n))?.[1] ?? null;
}

// The size the app starts with, before any speed is measured (owner, 2026-12-22, 23 and 26; the
// table with the reasons: Docs/01-architecture/AI_TOOLS.md):
//   a graphics card known by name: no model with 1 GB (noModel: the default prompts, until a
//     person picks a size), XS with 2 GB, S with 4 GB or more;
//   a modern built-in GPU in a computer that reports 16 GB of memory or more: S;
//   any other built-in GPU, or a GPU that is not recognised: XS;
//   Apple silicon: XS or S, by its shared memory (its GPU is fast enough);
//   iPhone and iPad: XS; Android: XS or S, by a third of the memory.
// holds: the largest size that fits with room to spare, which may be larger than the first size: M
// answers slightly better than S and takes longer, so a person chooses it (comparison of 2026-12-26).
// deviceMemory: Chrome and Edge report up to 32 GB from version 147; before that at most 8,
// and Firefox and Safari report nothing. Then "16 GB or more" is not known: XS.
export function estimateSize(g, { deviceMemory = 8, platform = "other", gpuGB = GPU_GB } = {}) {
  if (!g?.ok) return { size: "XS", why: g?.cause === "gpu" ? "this graphics card cannot run a language model" : "no WebGPU in this browser", budgetGB: 0, xsOnly: true };
  const gpu = String(g.gpu ?? "").toLowerCase(), name = String(g.card ?? "");
  // The card's name counts only when WebGPU runs on that maker's GPU: a laptop with two GPUs
  // may give the browser the built-in one.
  const maker = ["nvidia", "amd", "intel"].find((m) => gpu.includes(m));
  const same = !!maker && { nvidia: /nvidia|geforce/i, amd: /amd|radeon/i, intel: /intel/i }[maker].test(name);
  const cardGB = same ? cardMemoryGB(name) : null;
  if (cardGB === 1) return { size: "XS", why: "a graphics card with 1 GB, too little for a language model", budgetGB: 1, cardGB, noModel: true };
  let ram = deviceMemory || 8;
  if (cardGB) return { size: atMost(cardSize(cardGB), AUTO_MAX), holds: cardSize(cardGB), why: `a graphics card with ${cardGB} GB`, budgetGB: cardGB, cardGB };
  let budgetGB, why;
  if (platform === "ios") return { size: "XS", why: "iPhone or iPad: a strict memory limit per tab", budgetGB: 3.5 };
  if (platform === "android") { budgetGB = ram * 0.35; why = `Android: about a third of ${ram} GB, Android closes background work`; }
  else if (platform === "mac" && /apple/.test(gpu)) {
    // Metal's largest buffer is about half of the memory, and the WebGPU limit follows it where
    // the browser passes it on: a hint above the 8 GB of deviceMemory. To be checked on real
    // Macs (AI_TOOLS.md); a failed load falls back anyway.
    if (g.maxBufferMB >= 4096) ram = Math.max(ram, Math.round((g.maxBufferMB / 1024) * 2));
    budgetGB = ram * 0.7 - 1; why = `a Mac: about 70 % of ${ram} GB shared memory for the GPU, minus what else is open`;
  } else if (same && modernBuiltIn(name)) return ram >= 16 ? { size: "S", why: `a modern built-in GPU, and ${ram} GB of memory or more`, budgetGB: null }
    : { size: "XS", why: "a modern built-in GPU, but the browser does not report 16 GB of memory or more", budgetGB: null };
  else return { size: "XS", why: maker === "intel" ? "a small or older built-in GPU" : "a built-in GPU, or a graphics card this app does not know", budgetGB: null };
  const holds = SIZES.filter((z) => gpuGB[z] <= budgetGB).at(-1) ?? "XS";
  return { size: atMost(holds, AUTO_MAX), holds, why, budgetGB: Math.round(budgetGB * 10) / 10 };
}

// The gate: the recommended size (the estimate, lowered by measured speeds and failures, never
// raised), per size what a person should know before picking it, and the size to offer next: S after
// XS, and a larger one only where the computer holds it.
//   est     estimateSize() result
//   speeds  { size: tokens per second } measured on this computer
//   noRoom  the smallest size that failed here, or null
//   crashed that size made the GPU (or the page) stop, instead of a plain "out of memory"
//   size    the size in use now, for the offer
//   off     { size: why its language model cannot run here } (ws.js, a GPU without 16-bit floats)
export function sizeGate({ est, speeds = {}, noRoom = null, crashed = false, size = null, off = {} }) {
  let e = SIZES.indexOf(est?.size ?? "XS"), room = SIZES.indexOf(est?.holds ?? est?.size ?? "XS"); // room: up to here without a warning
  let why = est?.why ?? "";
  const xsOnly = !!est?.xsOnly, failed = noRoom ? SIZES.indexOf(noRoom) : SIZES.length;
  for (const z of [...SIZES].reverse()) {
    if (Number.isFinite(speeds[z]) && speeds[z] < SLOW_TPS) room = Math.min(room, Math.max(0, SIZES.indexOf(z) - 1));
    if (Number.isFinite(speeds[z]) && speeds[z] < SLOW_TPS && SIZES.indexOf(z) <= e) { e = Math.max(0, SIZES.indexOf(z) - 1); why = `${z} measured ${fmt(speeds[z])} tokens/s here`; }
  }
  if (failed <= e) { e = Math.max(0, failed - 1); why = crashed ? `${noRoom} made the GPU stop here` : `${noRoom} did not fit in the GPU memory`; }
  while (e > 0 && off[SIZES[e]]) { why = `${why}; ${SIZES[e]} cannot run here`; e--; }
  const sizes = {};
  for (const z of SIZES) {
    const i = SIZES.indexOf(z), tps = speeds[z], known = Number.isFinite(tps);
    const reason = xsOnly && i > 0 ? `This computer runs only XS (${est.why})` : off[z] ?? "";
    const warn = reason ? "" : i === failed ? (crashed ? `${z} made this computer's GPU stop` : `${z} did not fit in this computer's GPU memory`)
      : i > failed ? `larger than ${noRoom}, which failed here`
      : known && tps < FLOOR_TPS ? "very slow here"
      : known && tps < SLOW_TPS ? "slow here"
      : est?.noModel && !known ? "more than this graphics card holds: it may be slow or make the screen go black for a moment"
      : i > room && !known ? "larger than recommended: it may be slow or make the screen go black for a moment" : "";
    sizes[z] = { allowed: !reason, reason, warn, tps: known ? round(tps) : null, slow: known && tps < SLOW_TPS, above: i > e && !reason };
  }
  // Smooth with the size in use: offer a larger one, if it is not known here yet.
  const i = SIZES.indexOf(size ?? at(e)), next = SIZES[i + 1];
  const offer = !xsOnly && next && (next === AUTO_MAX || i + 1 <= room) && i + 1 < failed && !off[next] && speeds[SIZES[i]] >= SMOOTH_TPS && !Number.isFinite(speeds[next]) ? next : null;
  return { estimate: at(e), why, max: xsOnly ? "XS" : [...SIZES].reverse().find((z) => !off[z]) ?? "XS", sizes, offer };
}

const round = (x) => Math.round(x * 10) / 10;
const fmt = (x) => String(round(x));

// The progress line for a slow size: speed, tokens written and time so far.
export function slowNote(tps, seconds, tokens = null) {
  const parts = [`slow on this computer, about ${fmt(tps)} tokens/s`];
  if (Number.isFinite(tokens) && tokens > 0) parts.push(`${tokens} tokens written`);
  parts.push(`${Math.round(seconds)} s so far`);
  return parts.join(" · ");
}

// Keep a measured speed: a running mean that leans on the newest answers.
export function keepSpeed(speeds, size, tps) {
  if (!SIZES.includes(size) || !Number.isFinite(tps) || tps <= 0) return speeds;
  const old = speeds[size];
  return { ...speeds, [size]: round(Number.isFinite(old) ? old * 0.6 + tps * 0.4 : tps) };
}

// Is this error the GPU running out of memory (or losing the device, which on Linux and
// with some drivers is how a too-large model ends)? Not the browser's storage (that is
// "Cache" / quota, handled by the weights cache).
export function gpuMemoryError(e) {
  const m = String(e?.message ?? e ?? "");
  if (/on 'Cache'|quota/i.test(m)) return false;
  return /out ?of ?memory|OutOfMemory|\bOOM\b|device (was |is )?lost|DeviceLost|valid external Instance|failed to allocate|cannot allocate|insufficient memory|allocation failed/i.test(m);
}
