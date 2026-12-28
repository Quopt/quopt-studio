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
// Errors and diagnostics (ROADMAP A31). explainError() turns any error into a
// message a person can act on: what happened, what it means for their work,
// and what to do. diagnosticsText() is the report behind *Copy diagnostics*:
// the browser, the hardware, the storage, the model and the last log lines.
// It stays on this computer until the person pastes it somewhere: no telemetry.
// Pure; tested in tests/diagnose.test.mjs.

const KINDS = [
  { kind: "out_of_memory", test: /out of memory|MemoryError|Unable to allocate|Cannot enlarge memory|Array buffer allocation failed|Aborted\(OOM\)|memory access out of bounds|RangeError: (Invalid array length|.*allocation)/i,
    title: "The computer ran out of memory for this run",
    text: "The Python Worker needed more memory than the browser gives it. Your model and notebook are not affected.",
    fix: "Steps read large files in blocks and use the temporary storage of the browser; the information of a step type says what must fit in memory. Close other tabs, use a smaller language model, or give the step fewer rows or columns. Then run again." },
  { kind: "python_missing", test: /Python could not be loaded/i,
    title: "Python could not be loaded",
    text: "The app fetches Python when a model runs for the first time. That failed, also after new attempts. Your model and notebook are not affected.",
    fix: "Check your connection and run again. If it keeps failing, reload the page with Ctrl+F5 (Cmd+Shift+R on a Mac)." },
  { kind: "worker_crash", test: /Worker error|Worker (stopped|crashed|terminated)|no compute Worker could start|failed to load \(see console\)/i,
    title: "The Python Worker stopped",
    text: "The part of the app that runs the steps stopped in the middle of the work. Your model and notebook are not affected; a new Worker starts on the next run.",
    fix: "Run again. If it happens every time at the same step, copy the diagnostics and report it." },
  { kind: "gpu_lost", test: /device (was )?lost|GPUDevice|valid external Instance|WebGPU|adapter/i,
    title: "The graphics card is no longer available to the assistant",
    text: "The browser lost the connection to the GPU (a driver update, sleep mode, or another program took it). The language model stopped; everything else works.",
    fix: "Choose a size again in the assistant menu to reload the model, or use the questions that need no language model." },
  { kind: "offline", test: /Failed to fetch|NetworkError|network (error|connection)|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|offline|Load failed/i,
    title: "No connection to the network",
    text: "A file or data source on the web could not be reached. Data with a local copy and everything already loaded keep working.",
    fix: "Check the connection and run again. Data from the web can be kept locally from the Data page." },
  { kind: "storage_full", test: /quota|QuotaExceeded|storage (is )?full|no space|no more temporary storage/i,
    title: "The browser's storage is full",
    text: "New drafts, data copies, kept results or the temporary data of a large calculation cannot be stored. What is open stays open.",
    fix: "Save the model as a file, then remove local data copies on the Data page, or free disk space on this computer." },
];

// {kind, title, text, fix, detail} for any thrown value; `online` false makes a fetch failure "offline".
export function explainError(err, { online = true } = {}) {
  const detail = String(err?.stack && !String(err.stack).includes(err?.message ?? "\u0000") ? `${err.message}\n${err.stack}` : (err?.message ?? err?.reason?.message ?? err ?? "unknown error"));
  const msg = `${err?.name ?? ""} ${detail}`;
  if (!online && /fetch|network|load/i.test(msg)) return { ...pick("offline"), detail };
  const k = KINDS.find((x) => x.test.test(msg));
  if (k) return { ...pick(k.kind), detail };
  return { kind: "bug", title: "Something went wrong in the app", text: "This is probably a mistake in Quopt Studio. Your work is kept; the app goes on.",
    fix: "Copy the diagnostics and send them with what you did just before.", detail };
}
const pick = (kind) => { const { test, ...rest } = KINDS.find((x) => x.kind === kind); return rest; };
export const ERROR_KINDS = [...KINDS.map((k) => k.kind), "bug"];

// The plain-text report. info: {app, fileFormat, model: {title, source, steps, dirty}, browser: {...}, storage: {...}, gpu, online, errors: [...], log: [...]}
export function diagnosticsText(info = {}) {
  const lines = [`Quopt Studio diagnostics, ${info.at ?? new Date().toISOString()}`, ""];
  const kv = (k, v) => v !== undefined && v !== null && v !== "" && lines.push(`${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`);
  kv("App", info.app); kv("File format", info.fileFormat);
  if (info.model) { kv("Model", `${info.model.title ?? "?"} (${info.model.source ?? "?"}), ${info.model.steps ?? 0} steps${info.model.dirty ? ", unsaved changes" : ""}`); }
  const b = info.browser ?? {};
  kv("Browser", b.userAgent); kv("Language", b.language); kv("Cores", b.cores); kv("Memory (GB, reported)", b.memoryGB);
  kv("Online", info.online); kv("GPU", info.gpu);
  const s = info.storage ?? {};
  if (s.usage != null) kv("Storage", `${mb(s.usage)} of ${mb(s.quota)} used${s.persisted ? ", persistent" : ""}`);
  kv("Workers", info.workers);
  lines.push("", `Errors (${(info.errors ?? []).length}):`);
  for (const e of info.errors ?? []) lines.push(`  ${e.at ?? ""} ${e.kind}: ${e.title}${e.where ? ` (${e.where})` : ""}`, ...String(e.detail ?? "").split("\n").slice(0, 6).map((l) => `      ${l}`));
  lines.push("", "Log (newest first):");
  for (const l of (info.log ?? []).slice(0, 60)) lines.push(`  ${l.t ?? ""} ${l.level ?? ""} ${l.source ?? ""}${l.step ? ` [${l.step}]` : ""} ${l.msg ?? ""}`);
  lines.push("", "Nothing in this report was sent anywhere. Check it before you share it: the log can hold names of your files and data.");
  return redact(lines.join("\n"));
}
const mb = (n) => (n == null ? "?" : `${(n / 1048576).toFixed(1)} MB`);
// Keys and tokens never go into a report, even when a log line held one.
export function redact(text) {
  return String(text)
    .replace(/\b(sk|pk|rk)[-_][A-Za-z0-9_-]{12,}/g, "$1-[removed]")
    .replace(/\b(api[_-]?key|token|password|secret)(["'\s:=]+)[^\s"'&]+/gi, "$1$2[removed]")
    .replace(/([?&](?:key|token|api_key|apikey|sig)=)[^&\s]+/gi, "$1[removed]");
}
