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
// Tests for remote-file.js inside a real Pyodide, in Node (node --test).
// Needs vendor/pyodide/<version>/ (python app/tools/fetch_vendor.py); skipped otherwise.
// Python opens, seeks and reads the mounted file; every byte must equal the
// original, and the block cache must stay bounded.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { mountRemoteFile, BLOCK, MAX_BLOCKS } from "../remote-file.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const config = fs.readFileSync(path.join(ROOT, "app/config.js"), "utf8");
const version = /PYODIDE_VERSION\s*=\s*"([^"]+)"/.exec(config)?.[1];
const pyodideDir = path.join(ROOT, "vendor/pyodide", version ?? "?");
const have = fs.existsSync(path.join(pyodideDir, "pyodide.mjs"));

let pyodide;
async function getPyodide() {
  if (!pyodide) {
    const { loadPyodide } = await import(pathToFileURL(path.join(pyodideDir, "pyodide.mjs")).href);
    pyodide = await loadPyodide({ indexURL: pyodideDir + path.sep });
  }
  return pyodide;
}

function makeFile(bytes) {
  const p = path.join(os.tmpdir(), `qs-remote-${bytes}.bin`);
  if (!fs.existsSync(p) || fs.statSync(p).size !== bytes) {
    const buf = Buffer.alloc(bytes);
    let x = 12345;
    for (let i = 0; i < bytes; i += 1) {
      x = (x * 1103515245 + 12345) >>> 0;
      buf[i] = x >>> 24;
    }
    fs.writeFileSync(p, buf);
  }
  return p;
}

function reader(file, log) {
  const fd = fs.openSync(file, "r");
  return (start, end) => {
    log.push([start, end]);
    const buf = Buffer.alloc(end - start + 1);
    fs.readSync(fd, buf, 0, buf.length, start);
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
  };
}

test("random reads from Python equal the file; cache stays bounded", { skip: !have && "no vendor/pyodide" }, async () => {
  const py = await getPyodide();
  const size = 40 * BLOCK + 12345; // larger than the cache
  const file = makeFile(size);
  const log = [];
  const stats = {};
  const p = mountRemoteFile(py.FS, "/remote", "t.bin", size, reader(file, log), stats);
  py.globals.set("P", p);
  const want = fs.readFileSync(file);
  const reads = [[0, 10], [size - 100, 100], [5 * BLOCK - 3, 7], [BLOCK, 3 * BLOCK], [size - 10, 50],
    [7, 0], [20 * BLOCK + 5, 36 * BLOCK], [123456, 789]];
  for (const [off, n] of reads) {
    py.globals.set("OFF", off);
    py.globals.set("N", n);
    const got = py.runPython("import os\nwith open(P, 'rb') as f:\n    f.seek(OFF)\n    d = f.read(N)\nd").toJs();
    const exp = want.subarray(off, Math.min(off + n, size));
    assert.equal(got.length, exp.length, `length at ${off}`);
    assert.ok(Buffer.from(got).equals(exp), `bytes at ${off}`);
  }
  assert.equal(py.runPython("os.stat(P).st_size"), size);
  assert.equal(py.runPython("os.path.getsize(P)"), size);
  assert.ok(stats.cachedBlocks <= MAX_BLOCKS);
  // the whole file through pread-style reads in 1 MB steps, twice; second time partly cached
  const sha = py.runPython(`
import hashlib
h = hashlib.sha256()
with open(P, 'rb', buffering=0) as f:
    while True:
        d = f.read(1 << 20)
        if not d: break
        h.update(d)
h.hexdigest()`);
  const crypto = await import("node:crypto");
  assert.equal(sha, crypto.createHash("sha256").update(want).digest("hex"));
  assert.ok(stats.cachedBlocks <= MAX_BLOCKS);
  // writing is refused
  assert.throws(() => py.runPython("open(P, 'r+b').write(b'x')"));
});

test("a Parquet file can be read with Python's struct reading the footer", { skip: !have && "no vendor/pyodide" }, async () => {
  const pq = path.join(ROOT, "data/parquet/cbs_vk100_2025/data.parquet");
  if (!fs.existsSync(pq)) return;
  const py = await getPyodide();
  const size = fs.statSync(pq).size;
  const stats = {};
  const p = mountRemoteFile(py.FS, "/remote", "vk.parquet", size, reader(pq, []), stats);
  py.globals.set("P", p);
  const magic = py.runPython(`
import struct
with open(P, 'rb') as f:
    head = f.read(4)
    f.seek(-8, 2)
    n, tail = struct.unpack('<i4s', f.read(8))
(head + tail).decode()`);
  assert.equal(magic, "PAR1PAR1");
  assert.ok(stats.bytes < size, "only the parts read were fetched");
});
