# Copyright (C) 2026 Quopt IT Services B.V.
# SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
#
# This file is part of Quopt Studio. It is dual licensed. You may use it
# under the terms of:
#   - the GNU Affero General Public License, version 3, as published by the
#     Free Software Foundation (see the LICENSE file), or
#   - a commercial licence agreement with Quopt IT Services B.V. (see LICENSING.md).
#
# This program is distributed in the hope that it will be useful, but WITHOUT
# ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
# FOR A PARTICULAR PURPOSE. See the GNU Affero General Public License for details.
#
"""Copy everything the app loads from the internet into vendor/, once.

    python app/tools/fetch_vendor.py              # tiers 1 and 2 (~3.4 GB)
    python app/tools/fetch_vendor.py --with-8b    # also M, Qwen3 8B (~4.6 GB more)
    python app/tools/fetch_vendor.py --with-l     # also L, Qwen3.5 9B (~5.5 GB more)
    python app/tools/fetch_vendor.py --f32 --comparison   # GPU without 16-bit floats; Qwen3.5 2B/4B candidates
    python app/tools/fetch_vendor.py --check      # only report what is missing

After this the app needs no other server than serve.py: the page and its
Workers load Pyodide, WebLLM, the compiled model code and the model weights
from /vendor/, and serve.py sends a Content-Security-Policy that forbids any
other address (ADR-0016). vendor/ is not part of the source (.gitignore).

What is fetched, and from where (only during this script):
  vendor/pyodide/<v>/      Pyodide core from the npm package (registry.npmjs.org),
                           and the wheels for numpy and duckdb (plus their
                           dependencies, from pyodide-lock.json) from cdn.jsdelivr.net
  vendor/web-llm/<v>/      WebLLM's self-contained build lib/index.js (npm package)
  vendor/model-libs/       compiled model code (*.wasm) from raw.githubusercontent.com
                           (github.com/mlc-ai/binary-mlc-llm-libs), names as in WebLLM's model list
  vendor/models/<id>/resolve/main/
                           model weights and tokenizer from huggingface.co/mlc-ai/<id>
  vendor/manifest.json     what is there, with sizes and SHA-256 of the small files
  vendor/models.sha256     SHA-256 of every weight file, as Hugging Face publishes it, in the
                           format of sha256sum -c (run in vendor/); deployments/scripts/server.sh
                           checks the weights with it before it starts the container

Every weight file is checked after its download: a large (LFS) file against the SHA-256
Hugging Face publishes for it, a small one against its git blob id. --verify checks the
files already there the same way (owner, 2026-12-20).

Standard library only. Re-running skips files that are already complete, so an
interrupted download continues where it stopped.
"""
import argparse
import hashlib
import io
import json
import os
import pathlib
import re
import sys
import tarfile
import time
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[2]
VENDOR = ROOT / "vendor"

# Keep in step with app/config.js (PYODIDE_VERSION, WEBLLM_VERSION, llmConfig.models).
PYODIDE_VERSION = "314.0.8"
PYODIDE_PACKAGES = ["numpy", "duckdb", "scipy", "statsmodels", "scikit-learn"]  # app/compute/pyodide-worker.js, PACKAGES and LAZY_PACKAGES; scipy and statsmodels for the Phase 1 statistics steps (A17), with their dependencies; scikit-learn for the Phase 2 machine-learning steps (A19)
WEBLLM_VERSION = "0.2.89"
TIERS = {
    1: ["Qwen3-1.7B-q4f16_1-MLC"],
    2: ["Qwen3-4B-q4f16_1-MLC"],
    3: ["Qwen3-8B-q4f16_1-MLC"],
    4: ["Qwen3.5-9B-q4f16_1-MLC"],
}
F32 = ["Qwen3-1.7B-q4f32_1-MLC"]  # for GPUs without 16-bit floats (the page says so)
COMPARISON = ["Qwen3.5-2B-q4f16_1-MLC", "Qwen3.5-4B-q4f16_1-MLC"]  # Apache-2.0 only
# Mistral models WebLLM can run, Apache-2.0 only, for comparison (owner, 2026-12-20).
MISTRAL = ["Mistral-7B-Instruct-v0.3-q4f16_1-MLC", "Ministral-3-3B-Instruct-2512-BF16-q4f16_1-MLC"]
# Our own builds of models WebLLM has no prebuilt version of (owner, 2026-12-21). Each is one
# release of quopt-studio-deploy, tag model-<id>, whose assets are the model's files (flat),
# its compiled model code (*.wasm) and SHA256SUMS, which lists every asset with its SHA-256.
# "xl" was assistant size XL until 2026-12-24 (owner). The app does not use it any more; the option
# stays because installations pass it (quopt-studio-deploy).
OWN = {"xl": ["Ministral-3-14B-Instruct-2512-BF16-q3f16_0-MLC"]}
RELEASES = os.environ.get("QS_RELEASES", "https://github.com/Quopt/quopt-studio-deploy/releases/download")

UA = {"User-Agent": "qstudio-fetch-vendor/1"}


def get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def download(url, dest, size=None):
    """Download url to dest unless dest already has the expected size."""
    dest = pathlib.Path(dest)
    if dest.exists() and (size is None or dest.stat().st_size == size):
        return False
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(dest.name + ".part")
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r, open(tmp, "wb") as f:
        total = int(r.headers.get("Content-Length") or 0)
        done, t0, last = 0, time.time(), 0
        while True:
            chunk = r.read(1 << 20)
            if not chunk:
                break
            f.write(chunk)
            done += len(chunk)
            if total > 50 << 20 and time.time() - last > 2:
                last = time.time()
                print(f"    {dest.name}: {done >> 20} / {total >> 20} MB ({done / max(1e-9, last - t0) / 1e6:.0f} MB/s)", flush=True)
    if size is not None and tmp.stat().st_size != size:
        raise RuntimeError(f"{url}: expected {size} bytes, got {tmp.stat().st_size}")
    tmp.replace(dest)
    return True


def npm_tarball(name, version):
    meta = json.loads(get(f"https://registry.npmjs.org/{name}/{version}"))
    data = get(meta["dist"]["tarball"])
    if hashlib.sha1(data).hexdigest() != meta["dist"]["shasum"]:
        raise RuntimeError(f"{name}@{version}: checksum mismatch")
    return tarfile.open(fileobj=io.BytesIO(data), mode="r:gz")


def fetch_pyodide(check):
    out = VENDOR / "pyodide" / PYODIDE_VERSION
    core = ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"]
    missing = [c for c in core if not (out / c).exists()]
    if missing and not check:
        print(f"pyodide {PYODIDE_VERSION}: core files from npm")
        tar = npm_tarball("pyodide", PYODIDE_VERSION)
        for c in core:
            data = tar.extractfile(f"package/{c}").read()
            out.mkdir(parents=True, exist_ok=True)
            (out / c).write_bytes(data)
    if not (out / "pyodide-lock.json").exists():
        return [f"pyodide/{PYODIDE_VERSION}/ (core)"]
    lock = json.loads((out / "pyodide-lock.json").read_text(encoding="utf-8"))["packages"]
    need, todo = set(), list(PYODIDE_PACKAGES)
    while todo:
        p = todo.pop()
        if p not in need:
            need.add(p)
            todo.extend(lock[p]["depends"])
    gaps = []
    for p in sorted(need):
        fn = lock[p]["file_name"]
        if (out / fn).exists():
            continue
        if check:
            gaps.append(f"pyodide/{PYODIDE_VERSION}/{fn}")
            continue
        print(f"pyodide package {p}: {fn}")
        download(f"https://cdn.jsdelivr.net/pyodide/v{PYODIDE_VERSION}/full/{fn}", out / fn)
        if hashlib.sha256((out / fn).read_bytes()).hexdigest() != lock[p]["sha256"]:
            (out / fn).unlink()
            raise RuntimeError(f"{fn}: SHA-256 does not match pyodide-lock.json")
    return gaps


# A change to WebLLM 0.2.89 (Apache-2.0, a modified file: see THIRD_PARTY_NOTICES.md).
# Qwen3.5 (size L) breaks on a prompt of about 1000 tokens or more with its compiled
# prefill chunk of 1024 ("Object has already been disposed", then invalid shaders) and
# also with chunks of 512; with chunks of 256 prompts of 3800 tokens work (measured on
# an RTX 4060, 2026-12-20). Qwen3 4B and 8B lose the GPU the same way on a prompt of about
# 2500 tokens with their chunks of 1024, and the Ministral 3 builds need small chunks too
# (measured the same way). So every model prefills in chunks of at most 256 (on Windows a
# GPU job longer than about 2 s resets the driver; smaller chunks keep each job short). Remove
# when a WebLLM release fixes it.
WEBLLM_PATCH = (
    "        this.prefillChunkSize = metadata.prefill_chunk_size;\n        log.info(\"Using prefillChunkSize: \", this.prefillChunkSize);\n",
    "        this.prefillChunkSize = Math.min(256, metadata.prefill_chunk_size); // Quopt Studio: see app/tools/fetch_vendor.py WEBLLM_PATCH\n        log.info(\"Using prefillChunkSize: \", this.prefillChunkSize);\n",
)
# Earlier versions of the patch, replaced by the current one.
WEBLLM_PATCH_OLD = (
    "        this.prefillChunkSize = Math.min(256, metadata.prefill_chunk_size); // Quopt Studio: see python/tools/fetch_vendor.py WEBLLM_PATCH\n        log.info(\"Using prefillChunkSize: \", this.prefillChunkSize);\n",
    "        this.prefillChunkSize = config.model_type === \"qwen3_5\" ? Math.min(256, metadata.prefill_chunk_size) : metadata.prefill_chunk_size; // Quopt Studio: see python/tools/fetch_vendor.py WEBLLM_PATCH\n        log.info(\"Using prefillChunkSize: \", this.prefillChunkSize);\n",
)


def _tvm(s):
    """A piece of WebLLM's bundled TVM runtime: every line there starts with two tabs."""
    return "".join("\t\t" + line if line.strip() else line for line in s.splitlines(keepends=True))


# Faster model loading (owner, 2026-12-24): two more changes to WebLLM 0.2.89, in
# fetchTensorCacheInternal of its bundled TVM runtime. Each entry is (name, original, changed) and
# stands alone: to undo one, delete its entries here and vendor/web-llm/<v>/index.js, run this
# script again, and raise WEBLLM_BUILD in app/config.js.
#   B: one GPU wait per shard instead of one per tensor. WebGPU's writeBuffer copies the bytes
#      when it is called, so the browser holds at most one shard (tens of MB) waiting for the GPU.
#   A: the shards download in order, 4 at a time as before, and each goes onto the GPU as soon as
#      it is in the cache, instead of after the last download. A stopped download continues: a
#      shard already in the cache is not fetched again (addToCache).
# No entry's anchor is touched by another entry, so each can be removed on its own.
WEBLLM_LOAD_PATCHES = (
    ("B: one GPU wait per shard (1/2)", _tvm(
        "                            else {\n"
        "                                yield device.sync();\n"
        "                                this.tensorCacheUpdate(rec.name, gpu_arr, false);\n"
        "                            }\n"
    ), _tvm(
        "                            else {\n"
        "                                // Quopt Studio patch B (app/tools/fetch_vendor.py): the wait is once per shard, below.\n"
        "                                this.tensorCacheUpdate(rec.name, gpu_arr, false);\n"
        "                            }\n"
    )),
    ("B: one GPU wait per shard (2/2)", _tvm(
        "                            gpu_arr === null || gpu_arr === void 0 ? void 0 : gpu_arr.dispose();\n"
        "                        }\n"
        "                    }\n"
    ), _tvm(
        "                            gpu_arr === null || gpu_arr === void 0 ? void 0 : gpu_arr.dispose();\n"
        "                        }\n"
        "                    }\n"
        "                    // Quopt Studio patch B (app/tools/fetch_vendor.py): wait for the GPU once per shard.\n"
        "                    if (device.deviceType !== DeviceStrToEnum.cpu) {\n"
        "                        yield device.sync();\n"
        "                    }\n"
    )),
    ("A: load each shard as soon as it is downloaded (1/3)", _tvm(
        "                // First download all shards to cache parallely if not yet in cache\n"
        "                const downloadCache = (start, end) => __awaiter(this, void 0, void 0, function* () {\n"
        "                    // Download params [start, end) from `list`\n"
        "                    for (let i = start; i < end; i++) {\n"
        "                        const shard = list[i];\n"
        "                        const dataUrl = new URL(shard.dataPath, tensorCacheUrl).href;\n"
        "                        try {\n"
        "                            yield artifactCache.addToCache(dataUrl, \"arraybuffer\", signal);\n"
        "                        }\n"
        "                        catch (err) {\n"
        "                            this.env.logger(\"Error: Cannot fetch \" + dataUrl + \" err= \" + err);\n"
        "                            throw err;\n"
        "                        }\n"
        "                        timeElapsed = Math.ceil((perf.now() - tstart) / 1000);\n"
        "                        fetchedBytes += shard.nbytes;\n"
        "                        reportCallback(++fetchedShards, /*loading=*/ false);\n"
        "                    }\n"
        "                });\n"
        "                // We launch 4 parallel for loops to limit the max concurrency to 4 download\n"
        "                if (!cacheOnly) {\n"
        "                    const loopSize = Math.floor(list.length / 4);\n"
        "                    yield Promise.all([\n"
        "                        downloadCache(0, loopSize),\n"
        "                        downloadCache(loopSize, 2 * loopSize),\n"
        "                        downloadCache(2 * loopSize, 3 * loopSize),\n"
        "                        downloadCache(3 * loopSize, list.length)\n"
        "                    ]);\n"
        "                }\n"
        "                // Reset for the loading phase to avoid double counting with download phase\n"
        "                fetchedBytes = 0;\n"
        "                fetchedShards = 0;\n"
    ), _tvm(
        "                // Quopt Studio patch A (app/tools/fetch_vendor.py): the shards download in order,\n"
        "                // 4 at a time, and the loop below loads each one as soon as it is in the cache.\n"
        "                const shardWaits = list.map(() => {\n"
        "                    const w = {};\n"
        "                    w.promise = new Promise((resolve, reject) => { w.resolve = resolve; w.reject = reject; });\n"
        "                    w.promise.catch(() => { });\n"
        "                    return w;\n"
        "                });\n"
        "                let nextShard = 0;\n"
        "                let downloadError = null;\n"
        "                const downloadFailed = (err) => {\n"
        "                    if (downloadError === null) {\n"
        "                        downloadError = err;\n"
        "                    }\n"
        "                    shardWaits.forEach((w) => w.reject(err));\n"
        "                };\n"
        "                const downloadCache = () => __awaiter(this, void 0, void 0, function* () {\n"
        "                    while (downloadError === null && nextShard < list.length) {\n"
        "                        const i = nextShard++;\n"
        "                        const shard = list[i];\n"
        "                        const dataUrl = new URL(shard.dataPath, tensorCacheUrl).href;\n"
        "                        try {\n"
        "                            yield artifactCache.addToCache(dataUrl, \"arraybuffer\", signal);\n"
        "                        }\n"
        "                        catch (err) {\n"
        "                            this.env.logger(\"Error: Cannot fetch \" + dataUrl + \" err= \" + err);\n"
        "                            throw err;\n"
        "                        }\n"
        "                        timeElapsed = Math.ceil((perf.now() - tstart) / 1000);\n"
        "                        fetchedBytes += shard.nbytes;\n"
        "                        reportCallback(++fetchedShards, /*loading=*/ false);\n"
        "                        shardWaits[i].resolve();\n"
        "                    }\n"
        "                });\n"
        "                if (cacheOnly) {\n"
        "                    shardWaits.forEach((w) => w.resolve());\n"
        "                }\n"
        "                else {\n"
        "                    for (let k = 0; k < 4; k++) {\n"
        "                        downloadCache().catch(downloadFailed);\n"
        "                    }\n"
        "                }\n"
        "                let loadedBytes = 0;\n"
        "                let loadedShards = 0;\n"
    )),
    ("A: load each shard as soon as it is downloaded (2/3)", _tvm(
        "                        buffer = yield artifactCache.fetchWithCache(dataUrl, \"arraybuffer\");\n"
    ), _tvm(
        "                        yield shardWaits[i].promise; // Quopt Studio patch A: this shard is in the cache\n"
        "                        buffer = yield artifactCache.fetchWithCache(dataUrl, \"arraybuffer\");\n"
    )),
    ("A: load each shard as soon as it is downloaded (3/3)", _tvm(
        "                    fetchedBytes += shard.nbytes;\n"
        "                    timeElapsed = Math.ceil((perf.now() - tstart) / 1000);\n"
        "                    reportCallback(++fetchedShards, /*loading=*/ true);\n"
    ), _tvm(
        "                    // Quopt Studio patch A: while shards still download, the progress shows the download.\n"
        "                    loadedBytes += shard.nbytes;\n"
        "                    loadedShards++;\n"
        "                    if (cacheOnly || fetchedShards === list.length) {\n"
        "                        fetchedBytes = loadedBytes;\n"
        "                        timeElapsed = Math.ceil((perf.now() - tstart) / 1000);\n"
        "                        reportCallback(loadedShards, /*loading=*/ true);\n"
        "                    }\n"
    )),
)


def patch_webllm(out, check):
    text = out.read_text(encoding="utf-8")
    patches = [("prefill chunk size", WEBLLM_PATCH[0], WEBLLM_PATCH[1]), *WEBLLM_LOAD_PATCHES]
    todo = [p for p in patches if p[2] not in text]
    if not todo:
        return text, []
    if check:
        return text, [f"web-llm/{WEBLLM_VERSION}/index.js is not patched (run fetch_vendor.py)"]
    for old in WEBLLM_PATCH_OLD:
        if text.count(old) == 1:
            text = text.replace(old, WEBLLM_PATCH[0])
    for name, before, after in todo:
        if text.count(before) != 1:
            raise RuntimeError(f"WebLLM: the code to patch ({name}) was not found once; check WEBLLM_PATCH and WEBLLM_LOAD_PATCHES for this version")
        text = text.replace(before, after)
    out.write_text(text, encoding="utf-8", newline="\n")
    print(f"web-llm {WEBLLM_VERSION}: patched ({', '.join(n for n, _, _ in todo)})")
    return text, []


def fetch_webllm(check):
    out = VENDOR / "web-llm" / WEBLLM_VERSION / "index.js"
    if not out.exists():
        if check:
            return None, [f"web-llm/{WEBLLM_VERSION}/index.js"]
        print(f"web-llm {WEBLLM_VERSION}: lib/index.js from npm")
        tar = npm_tarball("@mlc-ai/web-llm", WEBLLM_VERSION)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(tar.extractfile("package/lib/index.js").read())
    return patch_webllm(out, check)


def model_libs(webllm_js):
    """model_id -> wasm file name, read from WebLLM's prebuilt model list."""
    prefix = re.search(r'modelLibURLPrefix = "([^"]+)"', webllm_js).group(1)
    version = re.search(r'modelVersion = "([^"]+)"', webllm_js).group(1)
    libs = {}
    for m in re.finditer(r'model_id: "([^"]+)",\s*model_lib:\s*modelLibURLPrefix\s*\+\s*modelVersion\s*\+\s*"/([^"]+\.wasm)"', webllm_js):
        libs[m.group(1)] = m.group(2)
    return prefix + version + "/", libs


def blob_ok(path, oid):
    """A small file in the repository: its git blob id is sha1(b"blob <size>\\0" + content)."""
    data = path.read_bytes()
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest() == oid


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 22), b""):
            h.update(chunk)
    return h.hexdigest()


def check_file(model_id, path, dest, f):
    """None when dest is the file Hugging Face publishes, else what is wrong; and its SHA-256."""
    lfs = f.get("lfs") or {}
    if lfs.get("oid"):
        h = sha256_of(dest)
        return (None if h == lfs["oid"] else f"models/{model_id}/{path}: SHA-256 {h[:12]}…, published {lfs['oid'][:12]}…"), h
    if f.get("oid") and not blob_ok(dest, f["oid"]):
        return f"models/{model_id}/{path}: git blob id differs from the published one", sha256_of(dest)
    return None, sha256_of(dest)


def fetch_model(model_id, check, verify=False, sums=None):
    out = VENDOR / "models" / model_id / "resolve" / "main"
    try:
        tree = json.loads(get(f"https://huggingface.co/api/models/mlc-ai/{model_id}/tree/main"))
    except OSError:
        if not check:
            raise
        # Offline check: compare with what the last download recorded.
        old = json.loads((VENDOR / "manifest.json").read_text(encoding="utf-8"))["models"].get(model_id, {}) if (VENDOR / "manifest.json").exists() else {}
        have = [p for p in out.rglob("*") if p.is_file() and not p.name.endswith(".part")] if out.exists() else []
        ok = old and len(have) == old["files"] and sum(p.stat().st_size for p in have) == old["bytes"]
        return ([] if ok else [f"models/{model_id}/ (offline check: incomplete or never downloaded)"]), old.get("bytes", 0), old.get("files", 0)
    entries = [f for f in tree if f["type"] == "file" and f["path"] not in (".gitattributes", "README.md")]
    files = [(f["path"], f.get("size")) for f in entries]
    gaps, total = [], 0
    for i, f in enumerate(entries, 1):
        path, size = f["path"], f.get("size")
        total += size or 0
        dest = out / path
        fresh = False
        if not (dest.exists() and (size is None or dest.stat().st_size == size)):
            if check:
                gaps.append(f"models/{model_id}/{path}")
                continue
            print(f"  {model_id} [{i}/{len(files)}] {path} ({(size or 0) / 1e6:.0f} MB)", flush=True)
            download(f"https://huggingface.co/mlc-ai/{model_id}/resolve/main/{path}", dest, size)
            fresh = True
        if fresh or verify:
            bad, h = check_file(model_id, path, dest, f)
            if bad:
                if fresh:
                    dest.unlink()
                    raise RuntimeError(f"{bad}: the download is removed; run again")
                gaps.append(bad)
                continue
            if sums is not None:
                sums[f"models/{model_id}/resolve/main/{path}"] = h
        elif sums is not None:
            sums[f"models/{model_id}/resolve/main/{path}"] = (f.get("lfs") or {}).get("oid") or sha256_of(dest)
    return gaps, total, len(files)


def fetch_own(model_id, check, verify=False, sums=None):
    """One of our own builds, from its release (OWN). Every file is checked against SHA256SUMS
    after its download; the weights' hashes go to models.sha256 like those of Hugging Face."""
    base = f"{RELEASES}/model-{model_id}/"
    out = VENDOR / "models" / model_id / "resolve" / "main"
    try:
        listed = [l.split() for l in get(base + "SHA256SUMS").decode("utf-8").splitlines() if l.strip()]
    except OSError as e:
        if check:
            return [f"models/{model_id}/ (release model-{model_id} not reachable: {e})"], 0, 0, None
        raise RuntimeError(f"cannot read {base}SHA256SUMS: {e}")
    gaps, total, lib = [], 0, None
    for i, (h, name) in enumerate(listed, 1):
        name = name.lstrip("*")
        if "/" in name or name in ("", ".", ".."):
            raise RuntimeError(f"{base}SHA256SUMS: unexpected name {name!r}")
        dest = (VENDOR / "model-libs" / name) if name.endswith(".wasm") else out / name
        lib = name if name.endswith(".wasm") else lib
        fresh = False
        if not dest.exists():
            if check:
                gaps.append(dest.relative_to(VENDOR).as_posix())
                continue
            print(f"  {model_id} [{i}/{len(listed)}] {name}", flush=True)
            download(base + name, dest)
            fresh = True
        total += dest.stat().st_size
        if fresh or verify:
            got = sha256_of(dest)
            if got != h:
                if fresh:
                    dest.unlink()
                    raise RuntimeError(f"{dest.relative_to(VENDOR).as_posix()}: SHA-256 {got[:12]}…, published {h[:12]}…: the download is removed; run again")
                gaps.append(f"{dest.relative_to(VENDOR).as_posix()}: SHA-256 differs from SHA256SUMS")
                continue
        if sums is not None and not name.endswith(".wasm"):
            sums[f"models/{model_id}/resolve/main/{name}"] = h
    return gaps, total, len(listed), lib


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--with-8b", action="store_true", help="also size M, Qwen3 8B (about 4.6 GB)")
    ap.add_argument("--with-l", action="store_true", help="also size L, Qwen3.5 9B (about 5.5 GB)")
    ap.add_argument("--f32", action="store_true", help="also Qwen3 1.7B q4f32, for a GPU without shader-f16 (about 1 GB)")
    ap.add_argument("--comparison", action="store_true", help="also the Qwen3.5 2B and 4B comparison models (about 3.9 GB)")
    ap.add_argument("--mistral", action="store_true", help="also the Mistral 7B and Ministral 3B candidates of the POC (about 6 GB)")
    ap.add_argument("--with-xl", action="store_true", help="also our build of Ministral 3 14B (about 6.1 GB, from the quopt-studio-deploy releases): assistant size XL until 2026-12-24, the app does not use it any more")
    ap.add_argument("--check", action="store_true", help="download nothing, list what is missing")
    ap.add_argument("--verify", action="store_true", help="also check the weight files already there against the hashes Hugging Face publishes")
    args = ap.parse_args()

    models = TIERS[1] + TIERS[2] + (TIERS[3] if args.with_8b else []) + (TIERS[4] if args.with_l else []) + (F32 if args.f32 else []) + (COMPARISON if args.comparison else []) + (MISTRAL if args.mistral else [])
    gaps = fetch_pyodide(args.check)
    js, g = fetch_webllm(args.check)
    gaps += g
    manifest = {"comment": "Written by app/tools/fetch_vendor.py. Not part of the source.",
                "pyodide": PYODIDE_VERSION, "web_llm": WEBLLM_VERSION, "models": {}}
    sums = {}
    if js:
        lib_url, libs = model_libs(js)
        for mid in models:
            lib = libs.get(mid)
            if not lib:
                sys.exit(f"{mid} is not in WebLLM {WEBLLM_VERSION}'s model list")
            dest = VENDOR / "model-libs" / lib
            if not dest.exists():
                if args.check:
                    gaps.append(f"model-libs/{lib}")
                else:
                    print(f"model code {lib}")
                    download(lib_url + lib, dest)
            print(f"model {mid}", flush=True)
            g, total, n = fetch_model(mid, args.check, args.verify, sums)
            gaps += g
            manifest["models"][mid] = {"model_lib": lib, "files": n, "bytes": total}
    for mid in (OWN["xl"] if args.with_xl else []):
        print(f"model {mid} (own build)", flush=True)
        g, total, n, lib = fetch_own(mid, args.check, args.verify, sums)
        gaps += g
        manifest["models"][mid] = {"model_lib": lib, "files": n, "bytes": total, "release": f"model-{mid}"}
    if args.check:
        print("missing or wrong:" if gaps else "complete", *gaps, sep="\n  ")
        return 1 if gaps else 0
    if gaps:  # --verify found files that differ from the published ones
        print("wrong (delete them and run again):", *gaps, sep="\n  ")
        return 1
    # The weights' SHA-256, for sha256sum -c in vendor/ (deployments/scripts/server.sh).
    (VENDOR / "models.sha256").write_text("".join(f"{h}  {p}\n" for p, h in sorted(sums.items())), encoding="utf-8", newline="\n")
    small = sorted(p for p in VENDOR.rglob("*") if p.is_file() and p.stat().st_size < (20 << 20) and p.suffix in (".js", ".mjs", ".json", ".wasm"))
    manifest["sha256"] = {p.relative_to(VENDOR).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest() for p in small if p.name != "manifest.json"}
    (VENDOR / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n", encoding="utf-8")
    gb = sum(p.stat().st_size for p in VENDOR.rglob("*") if p.is_file()) / 1e9
    print(f"done: vendor/ holds {gb:.1f} GB. Restart serve.py and reload the page.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
