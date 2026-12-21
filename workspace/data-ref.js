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
// Data references in a model file (SPEC-004 §2b, ADR-0022). Pure functions, no
// DOM, no network: tested in Node (tests/data-ref.test.mjs). The page does the
// fetching (ws.js) and the local copies (data-cache.js).

// A file up to this size is copied into the local cache before a run; a larger
// one is read with Range requests during the run and copied afterwards.
export const SMALL_BYTES = 64 * 2 ** 20;
// Keep this much of the browser's storage quota free when making room.
export const HEADROOM_BYTES = 64 * 2 ** 20;

// The version a web server gives a file: its ETag, else its Last-Modified date.
// "" when it gives neither (only the size can then show a change).
export function versionOf(headers) {
  const get = (k) => (typeof headers.get === "function" ? headers.get(k) : headers[k] ?? headers[k.toLowerCase()]) || "";
  const etag = get("ETag").replace(/^W\//, "");
  if (etag) return `etag:${etag}`;
  const lm = get("Last-Modified");
  return lm ? `modified:${lm}` : "";
}

// Compare what the model recorded with what the source has now.
// d: the model's data entry; now: {fingerprint, bytes}.
// state: "same" | "new" (nothing recorded yet) | "changed".
// Owner's rule (2026-12-17): the source is the only one there is, so a changed
// source is used anyway, with a warning, and the reference is updated.
export function compareRef(name, d, now) {
  const hadFp = typeof d.fingerprint === "string" && d.fingerprint !== "";
  const hadBytes = Number.isInteger(d.bytes);
  if (!hadFp && !hadBytes) return { state: "new", message: `Data '${name}': version recorded in the model (${describe(now)}).` };
  const fpChanged = hadFp && now.fingerprint && d.fingerprint !== now.fingerprint;
  const sizeChanged = hadBytes && Number.isInteger(now.bytes) && d.bytes !== now.bytes;
  if (!fpChanged && !sizeChanged) return { state: "same", message: "" };
  return {
    state: "changed",
    message: `Data '${name}' has changed at its source (was ${describe(d)}, now ${describe(now)}). The new version is used and the model's reference is updated; results can differ from earlier runs.`,
  };
}

function describe(x) {
  const parts = [];
  if (x.fingerprint) parts.push(x.fingerprint.length > 40 ? `${x.fingerprint.slice(0, 37)}…` : x.fingerprint);
  if (Number.isInteger(x.bytes)) parts.push(fmtBytes(x.bytes));
  return parts.join(", ") || "no version";
}

export function fmtBytes(n) {
  if (!Number.isFinite(n)) return "";
  if (n < 1024) return `${n} B`;
  const u = ["KB", "MB", "GB", "TB"];
  let i = -1;
  do { n /= 1024; i += 1; } while (n >= 1024 && i < u.length - 1);
  return `${n < 10 ? n.toFixed(1) : Math.round(n)} ${u[i]}`;
}

// Which local copies to remove so that `need` bytes fit, least recently used
// first. Never a pinned copy, never one in `keep` (in use by the open model or
// a running task). entries: [{key, bytes, lastUsed, pinned, stored}].
// free: bytes still free in the quota. Returns {evict: [key], ok}.
export function planEviction(entries, need, free, keep = new Set()) {
  const evict = [];
  let room = free - HEADROOM_BYTES;
  if (room >= need) return { evict, ok: true };
  const candidates = entries
    .filter((e) => e.stored && !e.pinned && !keep.has(e.key))
    .sort((a, b) => (a.lastUsed ?? 0) - (b.lastUsed ?? 0));
  for (const e of candidates) {
    if (room >= need) break;
    evict.push(e.key);
    room += e.bytes ?? 0;
  }
  return { evict, ok: room >= need };
}

// What the data block shows for a data entry (SPEC-004 §2b):
//   embedded  the table is inside the model file
//   local     on this computer: a file of the workspace, or a cached copy that
//             matches the recorded version
//   remote    on another host, not (or no longer the right version) cached
//   evicted   was cached, removed to make room; read remotely next time
//   missing   a workspace file that is not there
// entry: the cache record for the URL, or null.
export function dataStatus(d, { entry = null, missing = false } = {}) {
  if (d.embedded) return "embedded";
  if (!/^https:\/\//.test(d.source ?? "")) return missing ? "missing" : "local";
  if (entry?.stored && entry.fingerprint === (d.fingerprint ?? "") && (!Number.isInteger(d.bytes) || entry.bytes === d.bytes)) return "local";
  if (entry?.evicted) return "evicted";
  return "remote";
}

export const STATUS_TEXT = {
  embedded: "in model file",
  local: "on this computer",
  remote: "remote, read on demand",
  evicted: "removed from the local cache, read on demand",
  missing: "file missing",
};

// Host of an https source, lower case ("" if none).
export function hostOf(src) {
  try { return new URL(src).hostname.toLowerCase(); } catch { return ""; }
}

// Owner's rule (2026-12-17): any host may be fetched, but a source from a host
// outside data/trusted_hosts.json gets a warning sign on its step.
export function isTrusted(src, trusted) {
  if (!/^https:\/\//.test(src ?? "")) return true; // workspace files and embedded data
  return trusted.includes(hostOf(src));
}
