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
// Which size is downloaded ahead, a download in parts that goes on, and what happens to half of one.
import assert from "node:assert/strict";
import { downloadAhead, downloadModel, halfDownloaded, dropHalf } from "../model-download.js";
import { pruneWeights, weightsCached } from "../weights-cache.js";

const base = { size: "S", needGB: 3.4, roomGB: 10 };
const pick = (f) => downloadAhead({ ...base, ...f });
assert.ok(pick({ handheld: true }).size === null && /choose a size/.test(pick({ handheld: true }).why));
assert.equal(pick({ handheld: true, chosen: true }).size, "S", "a size picked on a phone");
assert.deepEqual(pick({}), { size: "S", why: "" });
for (const f of [{ embedded: true }, { hidden: true }, { model: "no GPU" }, { on: false }, { automated: true }, { stored: true }, { saveData: true }, { roomGB: 3 }]) assert.ok(pick(f).size === null && pick(f).why, JSON.stringify(f));
assert.equal(pick({ roomGB: null }).size, "S", "the browser does not say how much room there is");
assert.equal(pick({ stored: true, half: true }).size, null, "the recommended size, half in, while another one is here");
assert.equal(pick({ stored: true, half: true, chosen: true }).size, "S", "a chosen size goes on");

// Cache Storage without buckets, as in Firefox.
const boxes = new Map();
const store = { keys: async () => [...boxes.keys()], delete: async (n) => boxes.delete(n), open: async (n) => {
  if (!boxes.has(n)) boxes.set(n, new Map());
  const box = boxes.get(n), key = (r) => r.url ?? r;
  return { keys: async () => [...box.keys()].map((url) => ({ url })), match: async (r) => box.get(key(r))?.clone(), put: async (r, x) => { box.set(key(r), x); }, delete: async (r) => box.delete(key(r)) };
} };
const url = "https://x.example/vendor/models/new-lm/x.litertlm", data = Uint8Array.from({ length: 1000 }, (_, i) => (i * 7) % 251);
let asked = [], broken = 0;
const fetcher = async (_, { headers }) => {
  const [, a, b] = /bytes=(\d+)-(\d+)/.exec(headers.Range).map(Number);
  asked.push(a);
  if (broken > 0) { broken--; throw new TypeError("network"); }
  return new Response(data.slice(a, b + 1), { status: 206 });
};
const file = { id: "new-lm", url, size: 1000, mark: "1" }, o = { store, buckets: null, part: 300, waits: [1, 1], locks: null, fetcher };
broken = 9;
await assert.rejects(downloadModel(file, o), (e) => e.cause === "network");
broken = 0; asked = [];
const gate = new AbortController();
await assert.rejects(downloadModel(file, { ...o, signal: gate.signal, onProgress: (n) => { if (n >= 600) gate.abort(); } }), (e) => e.cause === "stopped");
assert.deepEqual(await halfDownloaded(url, o), { bytes: 300, size: 1000 }, "a part counts once it is stored");
assert.equal(await weightsCached(store, "new-lm", null), false);
assert.deepEqual(await pruneWeights(store, [{ id: "new-lm", litert: {} }], null), { removed: [], kept: 0 }, "half a download of a model that is used stays");
asked = []; broken = 1;
await downloadModel(file, o);
assert.deepEqual(asked, [300, 300, 600, 900], "only what was missing; a failed part again");
assert.equal(await weightsCached(store, "new-lm", null), true);
assert.equal(await halfDownloaded(url, o), null);
asked = []; await downloadModel(file, o); assert.deepEqual(asked, [], "it is here already");
// Another file at the same address: from the start. A server that sends the whole file: refused.
boxes.clear(); await assert.rejects(downloadModel(file, { ...o, fetcher: async () => new Response(data) }), (e) => e.cause === "ranges");
const g2 = new AbortController();
await assert.rejects(downloadModel(file, { ...o, signal: g2.signal, onProgress: (n) => { if (n >= 600) g2.abort(); } }));
asked = []; await downloadModel({ ...file, mark: "2" }, o); assert.deepEqual(asked, [0, 300, 600, 900]);
// Half a download goes with its model, and on request.
boxes.clear(); const g3 = new AbortController();
await assert.rejects(downloadModel(file, { ...o, signal: g3.signal, onProgress: (n) => { if (n >= 600) g3.abort(); } }));
assert.deepEqual((await pruneWeights(store, [{ id: "other", litert: {} }], null)).removed, [url]);
assert.equal([...boxes.get("litertlm-models").keys()].length, 0, "with its parts");
const g4 = new AbortController();
await assert.rejects(downloadModel(file, { ...o, signal: g4.signal, onProgress: (n) => { if (n >= 600) g4.abort(); } }));
await dropHalf(url, o); assert.equal([...boxes.get("litertlm-models").keys()].length, 0);
console.log("model-download tests passed");
