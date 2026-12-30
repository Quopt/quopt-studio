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
// Quopt Studio compute Worker: one Pyodide instance that runs Python modules.
//
// One Pyodide per Worker. Since step 5 the worker pool (worker-pool.js,
// ADR-0006) runs several of these; everything a pool needs to know is in the
// message protocol below. Nothing in here is model-specific: modules are found
// by the Python registry (steps/*/step.json). Since 2026-12-17 PyWorld3 and
// the step 1 task interface are gone (test/reference keeps PyWorld3 for tests).
//
// Messages in (from compute-client.js):
//   {type: "init", id, indexURL}                 load Pyodide, packages and Python sources
//   {type: "validate", id, workflow}             check a workflow (JSON text), step 2
//   {type: "config", id, settings}               step 5: {checkpoints: bool} for World3 (world3_model)
//   {type: "warm", id, workflow}                 load and import the packages a workflow will need,
//                                                before Run is pressed (owner, 2026-12-19)
//   {type: "workflow", id, workflow}             run a workflow (JSON text), step 2; step 4 adds
//                                                DuckDB (loaded on first use) and remote Parquet files
// Messages out:
//   {type: "status",   id, phase, seconds}       an init phase finished
//   {type: "ready",    id, info}                 init done (versions, timings, module registry)
//   {type: "reply",    id, value}                 answer to validate / workflow (parsed JSON)
//   {type: "wfprogress", id, info}               workflow progress (step, bytes_done, bytes_total, rows)
//   {type: "log",      text}                     Python stdout/stderr
//   {type: "error",    id, message}

// Python sources mounted into the Pyodide file system are listed in
// python/manifest.json in the app folder (paths relative to the app folder).
import { mountRemoteFile } from "./remote-file.js";
import { openTempFile } from "./temp-file.js";

const PY_ROOT = "/qstudio";
const WORKSPACE_URL = new URL("../../", import.meta.url).href;
const APP_URL = new URL("../", import.meta.url).href;
const MANIFEST_URL = new URL("python/manifest.json", APP_URL);
const MODULES_DIR = `${PY_ROOT}/modules`;

// Pyodide packages loaded at start. (SciPy was only needed by PyWorld3, which
// left the product on 2026-12-17.)
const PACKAGES = ["numpy"];
// Loaded only when a workflow needs it (step 4: io.parquet_source), so the
// Worker starts as fast as before. A module can also name its packages in its
// JSON (implementation.packages, A17: scipy, statsmodels); they are added at init.
const LAZY_PACKAGES = { "io.parquet_source": ["duckdb"] };

let pyodide = null;

const now = () => performance.now() / 1000;

// Many Workers starting at once send hundreds of requests to the local
// server; on Windows a busy server can refuse a connection ("Failed to
// fetch"). So every request is retried a few times with a growing pause, and
// the Python sources are fetched at most 6 at a time (step 5).
async function fetchRetry(url, opts = {}, tries = 5) {
  for (let i = 1; ; i += 1) {
    try {
      const r = await fetch(url, opts);
      if (r.status < 500 || i >= tries) return r;
    } catch (err) {
      if (i >= tries) throw new Error(`${err.message} (${String(url).split("/").slice(-2).join("/")}, ${tries} attempts)`);
    }
    await new Promise((res) => setTimeout(res, 200 * 2 ** i + Math.random() * 200));
  }
}

async function retry(fn, tries = 3) {
  for (let i = 1; ; i += 1) {
    try {
      return await fn();
    } catch (err) {
      if (i >= tries || err.final) throw err; // final: it was tried again already
      await new Promise((res) => setTimeout(res, 500 * 2 ** i + Math.random() * 300));
    }
  }
}

async function inBatches(items, n, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]);
  }));
}

// Python itself. When its program file does not come through (a dropped connection, or two Workers
// that write it to the browser's cache at once), Pyodide only logs that and waits for ever. So the
// file is then fetched again, past the cache, and if that fails too the start fails with a message.
async function startPython(loadPyodide, indexURL) {
  const own = WebAssembly.instantiateStreaming;
  let fail;
  const failed = new Promise((_, reject) => { fail = reject; });
  failed.catch(() => {});
  WebAssembly.instantiateStreaming = async (response, imports) => {
    try {
      return await own.call(WebAssembly, response, imports);
    } catch (first) {
      try {
        const loaded = await retry(async () => {
          const r = await fetch(`${indexURL}pyodide.asm.wasm`, { cache: "no-store" });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return WebAssembly.instantiate(await r.arrayBuffer(), imports);
        });
        postMessage({ type: "log", text: `[info] Python was loaded at a second attempt (${first.message})` });
        return loaded;
      } catch (err) {
        fail(Object.assign(new Error(`Python could not be loaded (${err.message}). Check your connection and run again.`), { final: true }));
        throw err;
      }
    }
  };
  try {
    return await Promise.race([loadPyodide({ indexURL }), failed]);
  } finally {
    WebAssembly.instantiateStreaming = own;
  }
}

async function init({ id, indexURL }) {
  const t0 = now();
  let t = t0;
  const phase = (name) => {
    const t1 = now();
    postMessage({ type: "status", id, phase: name, seconds: t1 - t });
    t = t1;
  };

  const here = await fetchRetry(`${indexURL}pyodide.mjs`, { method: "HEAD" }).catch(() => null);
  if (!here?.ok) throw new Error(`Pyodide is not at ${indexURL} on this server. Run python app/tools/fetch_vendor.py once, then reload.`);
  const { loadPyodide } = await retry(() => import(`${indexURL}pyodide.mjs`));
  pyodide = await retry(() => startPython(loadPyodide, indexURL));
  pyodide.setStdout({ batched: (text) => postMessage({ type: "log", text }) });
  pyodide.setStderr({ batched: (text) => postMessage({ type: "log", text: `[stderr] ${text}` }) });
  phase("pyodide");

  await retry(() => pyodide.loadPackage(PACKAGES, { messageCallback: () => {} }));
  phase("packages");

  const manResp = await fetchRetry(MANIFEST_URL, { cache: "no-cache" });
  if (!manResp.ok) throw new Error(`cannot fetch ${MANIFEST_URL} (HTTP ${manResp.status}). Serve the workspace root, see README.md.`);
  const manifest = await manResp.json();
  const write = (dest, data) => {
    const path = `${PY_ROOT}/${dest}`;
    pyodide.FS.mkdirTree(path.slice(0, path.lastIndexOf("/")));
    pyodide.FS.writeFile(path, data);
  };
  // A published app has all of them in one file (tools/bundle_step_types.py); else one by one.
  let left = manifest.mounts;
  if (manifest.bundle) {
    try {
      const { files } = await (await fetchRetry(new URL(manifest.bundle, APP_URL), { cache: "no-cache" })).json();
      left = left.filter(({ dest }) => typeof files[dest] !== "string" || write(dest, files[dest]));
    } catch { left = manifest.mounts; }
  }
  await inBatches(left, 6, async ({ dest, src }) => {
      const url = new URL(src, APP_URL);
      const resp = await fetchRetry(url, { cache: "no-cache" });
      if (!resp.ok) throw new Error(`cannot fetch ${url} (HTTP ${resp.status}). Serve the workspace root, see README.md.`);
      write(dest, new Uint8Array(await resp.arrayBuffer()));
  });
  phase("sources");

  pyodide.runPython(`
import sys
for p in reversed(${JSON.stringify(manifest.path.map((d) => `${PY_ROOT}/${d}`))}):
    if p not in sys.path:
        sys.path.insert(0, p)
import importlib
importlib.invalidate_caches()
`);
  const pipeline = pyodide.pyimport("qstudio.pipeline");
  const registry = JSON.parse(pipeline.worker_catalog(MODULES_DIR)); // imports the pipeline modules
  pipeline.destroy();
  for (const d of registry) if (d.implementation?.packages?.length) LAZY_PACKAGES[d.id] = d.implementation.packages;
  phase("import");

  const versions = pyodide.runPython(`
import sys, numpy, qstudio
{"python": sys.version.split()[0], "numpy": numpy.__version__, "core": qstudio.CORE_VERSION}
`).toJs({ dict_converter: Object.fromEntries });
  versions.pyodide = pyodide.version;

  postMessage({
    type: "ready",
    id,
    info: { versions, seconds_total: now() - t0, wasm_heap_mb: heapMB(), registry },
  });
}

function heapMB() {
  // Best effort, private API: size of the WebAssembly memory of this instance.
  try {
    return pyodide._module.HEAPU8.byteLength / 2 ** 20;
  } catch {
    return null;
  }
}

// Synchronous ranged read for qstudio/worker_io.py (sync XHR is allowed in
// Workers). Returns {total, data: Uint8Array} for bytes start..end inclusive.
// If the server ignores Range (plain `python -m http.server`, or a serve.py
// started before step 2), the whole file is downloaded once and kept here, with
// a warning: it still works, but is no longer streaming.
const wholeFiles = new Map(); // url -> Uint8Array, only for servers without Range
// Referenced datasets (ADR-0022), set per workflow run: the workspace URL of a
// refs path -> {file} (a local copy in the page's cache, read with
// FileReaderSync) or {remote} (the source's own address, Range requests).
const routes = new Map();
const readFileRange = (file, start, end) => {
  if (file.size === 0) return { total: 0, data: new Uint8Array(0) };
  return { total: file.size, data: new Uint8Array(new FileReaderSync().readAsArrayBuffer(file.slice(start, end + 1))) };
};
self.qsReadRange = (url, start, end) => {
  const route = routes.get(url);
  if (route?.file) return readFileRange(route.file, start, end);
  if (route?.remote) url = route.remote;
  let whole = wholeFiles.get(url);
  if (!whole) {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url, false);
    xhr.responseType = "arraybuffer";
    xhr.setRequestHeader("Range", `bytes=${start}-${end}`);
    xhr.send(null);
    if (xhr.status === 416) return { total: 0, data: new Uint8Array(0) }; // empty file
    if (xhr.status === 404) throw new Error(`file not found: ${url}`);
    if (xhr.status === 206) {
      const m = /\/(\d+)$/.exec(xhr.getResponseHeader("Content-Range") || "");
      if (!m) throw new Error(`${new URL(url).hostname} does not say how large ${url.split("/").pop()} is, so it cannot be read in parts. Download the file and add it from this computer.`);
      return { total: Number(m[1]), data: new Uint8Array(xhr.response) };
    }
    if (xhr.status !== 200) throw new Error(`HTTP ${xhr.status} for ${url}`);
    whole = new Uint8Array(xhr.response);
    wholeFiles.set(url, whole);
    postMessage({ type: "log", text: `[warning] the web server ignores Range requests, so ${url.split("/").pop()} (${(whole.length / 2 ** 20).toFixed(0)} MB) was downloaded whole. Restart python/tools/serve.py to stream it in blocks.` });
  }
  return { total: whole.length, data: whole.subarray(start, Math.min(end + 1, whole.length)) };
};

// The temporary file of this Worker, for qstudio/worker_io.py (TempFile): bytes is a buffer of
// Python, read and written where it is in memory.
let temp = null, tempAsked = null;
const inMemory = (proxy, use) => {
  const b = proxy.getBuffer("u8");
  try { return use(b.data.subarray(b.offset, b.offset + b.nbytes)); } finally { b.release(); }
};
self.qsTemp = {
  write: (proxy, at) => inMemory(proxy, (bytes) => temp.write(bytes, at)),
  read: (proxy, at) => inMemory(proxy, (bytes) => temp.read(bytes, at)),
  empty: () => temp.empty(),
};

// Step 4: a file on the web server that DuckDB can open with random access
// (remote-file.js). Called from qstudio/worker_io.py (mounter). Mounted once
// per workflow run and removed afterwards, so a re-converted file is seen.
const mounts = new Map(); // url -> {path, stats}
self.qsMount = (url) => {
  const known = mounts.get(url);
  if (known) return known.path;
  const head = self.qsReadRange(url, 0, 0);
  if (wholeFiles.has(url)) {
    postMessage({ type: "log", text: "[warning] without Range support the Parquet file was downloaded whole." });
  }
  const size = head.total;
  const name = `${mounts.size}_${url.split("/").slice(-2).join("_").replace(/[^A-Za-z0-9._-]/g, "_")}`;
  const stats = {};
  const path = mountRemoteFile(pyodide.FS, "/remote", name, size, (a, b) => self.qsReadRange(url, a, b).data, stats);
  mounts.set(url, { path, stats, size });
  return path;
};

function unmountAll() {
  const report = {};
  for (const [url, { path, stats, size }] of mounts) {
    const r = routes.get(url);
    report[url.slice(WORKSPACE_URL.length)] = { file_mb: size / 2 ** 20, requests: stats.requests, read_mb: stats.bytes / 2 ** 20, from: r?.file ? "local copy" : r?.remote ? "remote" : "server" };
    try {
      pyodide.FS.unlink(path);
    } catch {
      /* already gone */
    }
  }
  mounts.clear();
  return report;
}

// The heavy imports behind a lazy package: importing them takes seconds the first
// time (statsmodels.formula pulls in pandas and patsy), so a warm-up does it once.
const WARM_IMPORTS = {
  scipy: "import scipy.stats",
  statsmodels: "import pandas, statsmodels.api, statsmodels.formula.api",
  "scikit-learn": "import sklearn.ensemble, sklearn.tree, sklearn.linear_model",
};
let warming = Promise.resolve();

// Before Run: load the packages and do the heavy imports, so the run itself is quick.
function warm({ id, workflow }) {
  warming = warming.then(async () => {
    const t0 = now();
    const loaded = await loadLazyPackages(workflow);
    const need = Object.keys(WARM_IMPORTS).filter((p) => p in pyodide.loadedPackages);
    for (const p of need) pyodide.runPython(WARM_IMPORTS[p]);
    if (need.length) postMessage({ type: "log", text: `warmed up ${need.join(", ")} in ${(now() - t0).toFixed(1)} s${loaded ? "" : " (already loaded)"}` });
    return need;
  });
  return warming.then((need) => postMessage({ type: "reply", id, value: { warmed: need } }));
}

async function loadLazyPackages(workflow, onStart = () => {}) {
  const need = new Set();
  for (const [module, pkgs] of Object.entries(LAZY_PACKAGES)) {
    if (workflow.includes(`"${module}"`)) pkgs.forEach((p) => need.add(p));
  }
  // A code step (code.python, A19) loads the packages its code imports.
  if (workflow.includes('"code.python"') || workflow.includes('"code.generated"')) { // and code.generated (A21)
    for (const [mod, pkg] of [["scipy", "scipy"], ["statsmodels", "statsmodels"], ["sklearn", "scikit-learn"]]) {
      if (new RegExp(`(?:import|from)\\s+${mod}\\b`).test(workflow)) need.add(pkg);
    }
  }
  const todo = [...need].filter((p) => !(p in pyodide.loadedPackages));
  if (!todo.length) return false;
  onStart(todo);
  const t0 = now();
  await retry(() => pyodide.loadPackage(todo, { messageCallback: () => {} }));
  postMessage({ type: "log", text: `loaded ${todo.join(", ")} in ${(now() - t0).toFixed(1)} s` });
  return true;
}

function setRoutes(workflow, files = {}) {
  routes.clear();
  let refs = {};
  try { refs = JSON.parse(workflow).refs ?? {}; } catch { /* the pipeline reports bad JSON */ }
  for (const [path, ref] of Object.entries(refs)) {
    const file = files[path];
    // A9b: straight from the source's host (Range requests where it allows them);
    // ref.fetch is the serve.py relay when the page uses it.
    routes.set(WORKSPACE_URL + path, file ? { file } : { remote: ref.fetch ?? String(ref.url).split("#")[0] });
  }
}

async function runWorkflow({ id, workflow, files, memoryMB = 1024 }) {
  await warming.catch(() => {}); // a warm-up still loading finishes first
  await loadLazyPackages(workflow, (todo) => postMessage({ type: "wfprogress", id, info: { phase: "libraries", packages: todo } }));
  setRoutes(workflow, files);
  temp = await (tempAsked ??= openTempFile());
  if (temp) temp.written = 0;
  const pipeline = pyodide.pyimport("qstudio.pipeline");
  let last = 0;
  const progress = (infoJson) => {
    const t = performance.now();
    if (t - last < 50) return; // at most 20 messages per second
    last = t;
    postMessage({ type: "wfprogress", id, info: JSON.parse(infoJson) });
  };
  try {
    const t0 = now();
    wholeFiles.clear();
    const out = JSON.parse(pipeline.worker_run(workflow, MODULES_DIR, WORKSPACE_URL, progress, temp ? memoryMB : 0));
    out.wasm_heap_mb = heapMB();
    if (temp?.written) out.temp_mb = temp.written / 2 ** 20;
    out.worker_seconds = now() - t0;
    if (mounts.size) out.remote_files = unmountAll();
    postMessage({ type: "reply", id, value: out });
  } finally {
    unmountAll();
    wholeFiles.clear();
    routes.clear();
    pipeline.destroy();
  }
}

function configure({ id, settings }) {
  const sim = pyodide.pyimport("world3_model");
  try {
    if ("checkpoints" in settings) {
      sim.CHECKPOINTS_ENABLED = Boolean(settings.checkpoints);
      if (!settings.checkpoints) sim.checkpoint_store().slots.clear();
    }
    postMessage({ type: "reply", id, value: { checkpoints: sim.CHECKPOINTS_ENABLED } });
  } finally {
    sim.destroy();
  }
}

function validateWorkflow({ id, workflow }) {
  const pipeline = pyodide.pyimport("qstudio.pipeline");
  try {
    postMessage({ type: "reply", id, value: JSON.parse(pipeline.worker_validate(workflow, MODULES_DIR)) });
  } finally {
    pipeline.destroy();
  }
}

self.onmessage = async (ev) => {
  const msg = ev.data;
  try {
    if (msg.type === "init") await init(msg);
    else if (!pyodide) throw new Error("worker not initialised");
    else if (msg.type === "workflow") await runWorkflow(msg);
    else if (msg.type === "warm") await warm(msg);
    else if (msg.type === "validate") validateWorkflow(msg);
    else if (msg.type === "config") configure(msg);
    else throw new Error(`unknown message type ${msg.type}`);
  } catch (err) {
    postMessage({ type: "error", id: msg.id, message: String(err?.message ?? err) });
  }
};
