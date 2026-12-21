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
// Which assistant sizes a person may pick on this computer (owner, 2026-12-20).
// The app estimates the size this computer handles well. The person may pick one
// size above it, to learn with a larger model, slowly. Larger sizes are shown but
// disabled, with the reason, so nobody stalls their laptop. The speed measured
// while the model writes refines the estimate. Under SLOW_TPS tokens per second the app
// shows progress, and under FLOOR_TPS a size is not offered at all.
// Pure functions: ws.js feeds them the GPU check, the browser's memory hint and the
// speeds kept on this computer (localStorage qs.speed).

export const SIZES = ["XS", "S", "M", "L", "XL"];
export const SLOW_TPS = 5; // under this: visible progress, "slow on this computer"
export const FLOOR_TPS = 1; // under this: the size is not offered
export const AUTO_MAX = "L"; // the largest size the first estimate gives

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
// A dedicated card's memory is not visible to a web page; 8 GB is the common laptop card.
const CARD_GB = 8;

// A first estimate before any speed is measured: the GPU memory the language model
// may use on this platform (owner, 2026-12-20; ASSISTANT_SIZES "Sizes per platform").
// The browser does not tell the GPU memory (privacy); it gives the GPU's maker, the
// WebGPU limits, and navigator.deviceMemory (Chrome and Edge round it and stop at 8;
// Safari gives nothing). So: estimate cleverly, try safely, fall back on a failure.
//   spill  the driver may lend main memory when the GPU memory is full (Windows): one
//          size above the estimate may count on it, slowly. Elsewhere the size above
//          must also fit, or loading fails or the tab is closed.
export function estimateSize(g, { deviceMemory = 8, platform = "other", gpuGB = GPU_GB } = {}) {
  if (!g?.ok) return { size: "XS", why: "no WebGPU in this browser", budgetGB: 0, memFit: "XS", spill: false, xsOnly: true };
  if (!g.f16) return { size: "XS", why: "this GPU has no 16-bit floats", budgetGB: 0, memFit: "XS", spill: false, xsOnly: true };
  const gpu = String(g.gpu ?? "").toLowerCase();
  let ram = deviceMemory || 8;
  // On a Mac, Metal's largest buffer is about half of the memory, and the WebGPU limit
  // follows it where the browser passes it on: a hint above the 8 GB of deviceMemory.
  // To be checked on real Macs (ASSISTANT_SIZES); a failed load falls back anyway.
  if (platform === "mac" && g.maxBufferMB >= 4096) ram = Math.max(ram, Math.round((g.maxBufferMB / 1024) * 2));
  const card = /nvidia|geforce|rtx|quadro/.test(gpu) || (/\bamd\b|radeon/.test(gpu) && !/apu|vega \d|graphics$/.test(gpu) && platform !== "mac") || (/\bamd\b|radeon/.test(gpu) && platform === "mac");
  let budgetGB, spill = false, why;
  if (platform === "ios") { budgetGB = 3.5; why = "iPhone or iPad: a strict memory limit per tab"; }
  else if (platform === "android") { budgetGB = ram * 0.35; why = `Android: about a third of ${ram} GB, Android closes background work`; }
  else if (card && platform === "windows") { budgetGB = CARD_GB - 1; spill = true; why = "a dedicated GPU on Windows (shared memory as reserve)"; }
  else if (card && platform === "linux") { budgetGB = CARD_GB - 0.5; why = "a dedicated GPU on Linux (no spill to main memory)"; }
  else if (card) { budgetGB = CARD_GB - 1; why = "a dedicated GPU"; }
  else if (platform === "mac") { budgetGB = ram * 0.7 - 1; why = `a Mac: about 70 % of ${ram} GB shared memory for the GPU, minus what else is open`; }
  else if (platform === "windows") { budgetGB = ram / 2 - 1; spill = true; why = `a built-in GPU on Windows: up to half of ${ram} GB shared memory`; }
  else if (platform === "linux") { budgetGB = ram / 2 - 0.5; why = `a built-in GPU on Linux: about half of ${ram} GB, no spill`; }
  else { budgetGB = ram / 2 - 1; why = "an unknown platform"; }
  // XL is never the first estimate (owner, 2026-12-21): it is a slower, careful model that a
  // person chooses; it counts as the size above L, or as handled well once measured fast enough.
  const fit = SIZES.filter((z) => SIZES.indexOf(z) <= SIZES.indexOf(AUTO_MAX) && gpuGB[z] <= budgetGB);
  const memFit = fit.length ? fit[fit.length - 1] : "XS";
  // iPhone and iPad: XS handles well, S fits at most (M only on Pro models, which a page cannot tell).
  const size = platform === "ios" ? "XS" : memFit;
  return { size, why, budgetGB: Math.round(budgetGB * 10) / 10, memFit, spill };
}

// The gate: estimate refined by measured speeds, the largest size allowed (one above
// the estimate), and per size whether it may be picked and why not.
//   est     estimateSize() result
//   speeds  { size: tokens per second } measured on this computer
//   noRoom  the smallest size that failed to load for lack of GPU memory, or null
export function sizeGate({ est, speeds = {}, noRoom = null }) {
  let e = SIZES.indexOf(est?.size ?? "XS");
  let why = est?.why ?? "";
  const f32Only = !!est?.xsOnly;
  // The largest size that fits in the memory without spilling; a size that ran here fits.
  let fits = SIZES.indexOf(est?.memFit ?? SIZES[SIZES.length - 1]);
  for (const z of SIZES) {
    const tps = speeds[z], i = SIZES.indexOf(z);
    if (!Number.isFinite(tps)) continue;
    fits = Math.max(fits, i);
    if (tps < SLOW_TPS && i <= e) { e = Math.max(0, i - 1); why = `${z} measured ${fmt(tps)} tokens/s here`; }
    else if (tps >= SLOW_TPS && i > e) { e = i; why = `${z} measured ${fmt(tps)} tokens/s here`; }
  }
  if (noRoom && SIZES.indexOf(noRoom) <= e) { e = Math.max(0, SIZES.indexOf(noRoom) - 1); why = `${noRoom} did not fit in the GPU memory`; }
  if (noRoom) fits = Math.min(fits, SIZES.indexOf(noRoom) - 1);
  // One size above the estimate; without spill (all but Windows) it must also fit.
  const max = f32Only ? 0 : Math.max(0, Math.min(SIZES.length - 1, e + 1, est?.spill ? SIZES.length - 1 : Math.max(fits, e)));
  const sizes = {};
  for (const z of SIZES) {
    const i = SIZES.indexOf(z), tps = speeds[z];
    let reason = "";
    if (f32Only && i > 0) reason = `This computer runs only XS (${est.why})`;
    else if (noRoom && i >= SIZES.indexOf(noRoom)) reason = `${z} did not fit in this computer's GPU memory`;
    else if (Number.isFinite(tps) && tps < FLOOR_TPS) reason = `Too slow on this computer (${fmt(tps)} tokens/s; at least ${FLOOR_TPS} needed)`;
    else if (i > max && i > e + 1) reason = `More than one size above what this computer handles well (${at(e)}); disabled so it does not stall`;
    else if (i > max) reason = `Does not fit in this computer's GPU memory (about ${est?.budgetGB ?? "?"} GB for the language model; ${z} needs ${GPU_GB[z]} GB, and this platform cannot lend main memory)`;
    sizes[z] = { allowed: !reason, reason, tps: Number.isFinite(tps) ? round(tps) : null, slow: Number.isFinite(tps) && tps < SLOW_TPS, above: i > e && !reason };
  }
  // The largest size that may really be picked (a too-slow size below max lowers it).
  let top = max;
  while (top > 0 && !sizes[SIZES[top]].allowed) top--;
  return { estimate: at(e), why, max: SIZES[top], sizes };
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
  return /out ?of ?memory|OutOfMemory|\bOOM\b|device (was |is )?lost|DeviceLost|failed to allocate|cannot allocate|insufficient memory|allocation failed/i.test(m);
}
