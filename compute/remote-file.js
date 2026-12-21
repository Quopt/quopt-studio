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
// A file in the Pyodide (Emscripten) file system whose bytes stay on the web
// server: every read becomes a ranged read (MVP step 4, ADR-0002, ADR-0003).
//
// DuckDB opens Parquet files with ordinary file calls (open, fstat, pread).
// Copying a multi-GB file into the in-memory file system would break the 4 GB
// limit, so the file node is created the way Emscripten's own createLazyFile
// does it, but with a small, bounded block cache instead of keeping every
// chunk ever read:
//   - reads are rounded out to BLOCK-sized, aligned blocks;
//   - missing consecutive blocks are fetched with one Range request;
//   - at most MAX_BLOCKS blocks are kept (least recently used goes first);
//   - a read larger than the cache is served straight from one request.
// So memory stays at about MAX_BLOCKS * BLOCK, whatever the file size.
//
// readRange(start, endInclusive) -> Uint8Array is synchronous (sync XHR in the
// Worker, fs.readSync in the Node test).

export const BLOCK = 1 << 20; // 1 MiB
export const MAX_BLOCKS = 32; // 32 MiB cache per file

export function mountRemoteFile(FS, dir, name, size, readRange, stats = {}) {
  stats.requests = 0;
  stats.bytes = 0;
  stats.cachedBlocks = 0;
  const cache = new Map(); // block number -> Uint8Array (Map keeps insertion order: LRU)

  const fetchRange = (start, end) => {
    stats.requests += 1;
    const data = readRange(start, end);
    stats.bytes += data.length;
    if (data.length !== end - start + 1) throw new FS.ErrnoError(29); // EIO
    return data;
  };

  const touch = (k, data) => {
    cache.delete(k);
    cache.set(k, data);
    while (cache.size > MAX_BLOCKS) cache.delete(cache.keys().next().value);
    stats.cachedBlocks = cache.size;
  };

  // Copy file bytes [position, position + length) into buffer at offset.
  const readInto = (buffer, offset, length, position) => {
    if (position >= size || length <= 0) return 0;
    length = Math.min(length, size - position);
    const first = Math.floor(position / BLOCK);
    const last = Math.floor((position + length - 1) / BLOCK);
    if (last - first + 1 > MAX_BLOCKS) {
      buffer.set(fetchRange(position, position + length - 1), offset);
      return length;
    }
    // fetch runs of missing blocks with one request each
    let k = first;
    while (k <= last) {
      if (cache.has(k)) {
        k += 1;
        continue;
      }
      let j = k;
      while (j + 1 <= last && !cache.has(j + 1)) j += 1;
      const start = k * BLOCK;
      const end = Math.min((j + 1) * BLOCK, size) - 1;
      const data = fetchRange(start, end);
      for (let b = k; b <= j; b += 1) {
        const lo = (b - k) * BLOCK;
        touch(b, data.subarray(lo, Math.min(lo + BLOCK, data.length)));
      }
      k = j + 1;
    }
    let done = 0;
    for (let b = first; b <= last; b += 1) {
      const block = cache.get(b);
      touch(b, block);
      const from = b === first ? position - b * BLOCK : 0;
      const to = Math.min(block.length, position + length - b * BLOCK);
      buffer.set(block.subarray(from, to), offset + done);
      done += to - from;
    }
    return done;
  };

  FS.mkdirTree(dir);
  // Same shape as Emscripten's createLazyFile: truthy `contents` so that
  // FS.forceLoadFile does not try to load it, and `usedBytes` gives fstat its size.
  const marker = { remote: true, length: size };
  const node = FS.createFile(dir, name, { isDevice: false, contents: marker }, true, false);
  node.contents = marker;
  Object.defineProperties(node, { usedBytes: { get: () => size } });
  const ops = {};
  for (const [key, fn] of Object.entries(node.stream_ops)) ops[key] = fn;
  ops.read = (stream, buffer, offset, length, position) => readInto(buffer, offset, length, position);
  ops.write = () => {
    throw new FS.ErrnoError(63); // EROFS-like: the file is read-only
  };
  ops.mmap = () => {
    throw new FS.ErrnoError(43); // ENODEV: callers fall back to read()
  };
  node.stream_ops = ops;
  return `${dir}/${name}`;
}
