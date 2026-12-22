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
// worse than a small model. It never goes up by itself; when a size runs smoothly it offers the
// next one. A person may pick any size: it is tried, up to TRIES times (ws.js), and after that
// the app goes back to the size it recommends. A size the app picked itself goes one lower at the
// first failure. Under SLOW_TPS tokens per second the app shows progress.
// Pure functions: ws.js feeds them the GPU check, the browser's memory hint and the
// speeds kept on this computer (localStorage qs.speed).

export const SIZES = ["XS", "S", "M", "L", "XL"];
export const SLOW_TPS = 5; // under this: visible progress, "slow on this computer"
export const FLOOR_TPS = 1; // under this: "very slow"
export const SMOOTH_TPS = 10; // from this: the next size is offered (it writes at about half the speed)
export const TRIES = 3; // failed attempts of a size a person picked, before the app goes back
export const AUTO_MAX = "L"; // the largest size the app picks or offers itself

const at = (i) => SIZES[Math.max(0, Math.min(SIZES.length - 1, i))];

// The platform, for its memory rules: windows, mac, ios, android, linux or other.
// iPadOS presents itself as a Mac; a Mac with a touch screen is an iPad.
export function platformOf({ uaPlatform = "", userAgent = "", touchPoints = 0 } = {}) {
  const p = `${uaPlatform} ${userAgent}`.toLowerCase();
  if (/iphone|ipad|ipod/.test(p) || (/mac/.test(p) && touchPoints > 1)) return "ios";
  if (/android/.test(p)) return "android";
  if (/win/.test(p)) return "windows";
  if (/mac/.test(p)) return "mac";
  if (/linux|x11|cros/.test(p)) return "linux";
  return "other";
}

// GPU memory each size needs (config.js gpuGB of the 16-bit models).
export const GPU_GB = { XS: 2.0, S: 3.4, M: 5.7, L: 6.4, XL: 6.9 };
// A web page cannot read a card's memory, but the browser gives the card's name (llm-client.js).
// The memory each card comes with; where one name covers several, the smallest (nvidia.com
// comparison tables and Wikipedia's Radeon tables, 2026-12-22). Null: not known.
const CARDS = [
  [/\bgtx 16[35]0\b|\brtx 2050\b|\brtx 3050( ti| a)?( 4gb)? laptop/, 4],
  [/\bgtx 1660\b|\brtx 2060\b(?! super)|\brtx 3050\b|\brtx 3060\b.*laptop|\brtx 4050\b/, 6],
  [/\brtx (20[678]0|30[6-9]0|40[6-9]0|50[5-9]0)\b/, 8],
  [/\brx (6400|6450m|6500|6500m|6550[ms]|6600s)\b/, 4],
  [/\brx (6[6-9][05]0[ms]?|7[6-9]00[ms]?|90[67]0)\b/, 8],
];
export function cardMemoryGB(name) {
  const n = String(name ?? "").toLowerCase();
  return CARDS.find(([re]) => re.test(n))?.[1] ?? null;
}

// The size the app starts with, before any speed is measured (owner, 2026-12-22):
//   a graphics card known by name: S with 4 GB, M with 6 GB, L with 8 GB or more;
//   a built-in GPU, or a GPU that is not recognised: XS, however much memory is free. It also
//     draws the screen, so a job that takes too long is seen at once;
//   Apple silicon: by its shared memory (its GPU is fast enough);
//   iPhone, iPad and Android: XS, or what a third of the memory holds.
export function estimateSize(g, { deviceMemory = 8, platform = "other", gpuGB = GPU_GB } = {}) {
  if (!g?.ok) return { size: "XS", why: "no WebGPU in this browser", budgetGB: 0, xsOnly: true };
  if (!g.f16) return { size: "XS", why: "this GPU has no 16-bit floats", budgetGB: 0, xsOnly: true };
  const gpu = String(g.gpu ?? "").toLowerCase();
  let ram = deviceMemory || 8;
  // The card's name counts only when WebGPU runs on that maker's GPU: a laptop with two GPUs
  // may give the browser the built-in one.
  const maker = ["nvidia", "amd"].find((m) => gpu.includes(m));
  const cardGB = maker && (maker === "nvidia") === /nvidia|geforce/i.test(g.card ?? "") ? cardMemoryGB(g.card) : null;
  if (cardGB) return { size: cardGB >= 8 ? "L" : cardGB >= 6 ? "M" : "S", why: `a graphics card with ${cardGB} GB${cardGB >= 8 ? " or more" : ""}`, budgetGB: cardGB, cardGB };
  let budgetGB, why;
  if (platform === "ios") return { size: "XS", why: "iPhone or iPad: a strict memory limit per tab", budgetGB: 3.5 };
  if (platform === "android") { budgetGB = ram * 0.35; why = `Android: about a third of ${ram} GB, Android closes background work`; }
  else if (platform === "mac" && /apple/.test(gpu)) {
    // Metal's largest buffer is about half of the memory, and the WebGPU limit follows it where
    // the browser passes it on: a hint above the 8 GB of deviceMemory. To be checked on real
    // Macs (ASSISTANT_SIZES); a failed load falls back anyway.
    if (g.maxBufferMB >= 4096) ram = Math.max(ram, Math.round((g.maxBufferMB / 1024) * 2));
    budgetGB = ram * 0.7 - 1; why = `a Mac: about 70 % of ${ram} GB shared memory for the GPU, minus what else is open`;
  } else return { size: "XS", why: maker || !gpu.includes("intel") ? "a built-in GPU, or a graphics card this app does not know" : "a built-in GPU, which also draws the screen", budgetGB: null };
  // XL is never the first estimate (owner, 2026-12-21): a person chooses it.
  const fit = SIZES.filter((z) => SIZES.indexOf(z) <= SIZES.indexOf(AUTO_MAX) && gpuGB[z] <= budgetGB);
  return { size: fit.length ? fit[fit.length - 1] : "XS", why, budgetGB: Math.round(budgetGB * 10) / 10 };
}

// The gate: the recommended size (the estimate, lowered by measured speeds and failures, never
// raised), per size what a person should know before picking it, and the size to offer next.
//   est     estimateSize() result
//   speeds  { size: tokens per second } measured on this computer
//   noRoom  the smallest size that failed here, or null
//   crashed that size made the GPU (or the page) stop, instead of a plain "out of memory"
//   size    the size in use now, for the offer
export function sizeGate({ est, speeds = {}, noRoom = null, crashed = false, size = null }) {
  let e = SIZES.indexOf(est?.size ?? "XS");
  let why = est?.why ?? "";
  const f32Only = !!est?.xsOnly, failed = noRoom ? SIZES.indexOf(noRoom) : SIZES.length;
  for (const z of [...SIZES].reverse()) {
    if (Number.isFinite(speeds[z]) && speeds[z] < SLOW_TPS && SIZES.indexOf(z) <= e) { e = Math.max(0, SIZES.indexOf(z) - 1); why = `${z} measured ${fmt(speeds[z])} tokens/s here`; }
  }
  if (failed <= e) { e = Math.max(0, failed - 1); why = crashed ? `${noRoom} made the GPU stop here` : `${noRoom} did not fit in the GPU memory`; }
  const sizes = {};
  for (const z of SIZES) {
    const i = SIZES.indexOf(z), tps = speeds[z], known = Number.isFinite(tps);
    const reason = f32Only && i > 0 ? `This computer runs only XS (${est.why})` : "";
    const warn = reason ? "" : i === failed ? (crashed ? `${z} made this computer's GPU stop` : `${z} did not fit in this computer's GPU memory`)
      : i > failed ? `larger than ${noRoom}, which failed here`
      : known && tps < FLOOR_TPS ? "very slow here"
      : known && tps < SLOW_TPS ? "slow here"
      : i > e && !known ? "larger than recommended: it may be slow or make the screen go black for a moment" : "";
    sizes[z] = { allowed: !reason, reason, warn, tps: known ? round(tps) : null, slow: known && tps < SLOW_TPS, above: i > e && !reason };
  }
  // Smooth with the size in use: offer the next one, if it is not known here yet.
  const i = SIZES.indexOf(size ?? at(e)), next = SIZES[i + 1];
  const offer = !f32Only && next && i + 1 <= SIZES.indexOf(AUTO_MAX) && i + 1 < failed && speeds[SIZES[i]] >= SMOOTH_TPS && !Number.isFinite(speeds[next]) ? next : null;
  return { estimate: at(e), why, max: f32Only ? "XS" : SIZES[SIZES.length - 1], sizes, offer };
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
