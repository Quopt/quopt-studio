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
// The temporary file of a compute Worker (qstudio/store.py): what a step cannot hold in
// memory goes here. It is one file in the browser's own storage for this site (OPFS, the
// origin private file system), written and read with synchronous calls, which browsers
// allow inside Workers only. It is emptied after every run.
//
// The browser frees the file's lock when a Worker ends, also when it crashed or was
// stopped in the middle of a run; the file itself then stays behind. So every Worker that
// opens its file first removes files nobody has open any more.

const DIR = "quopt-temp";

// The file, or null when this browser gives no such storage (some private windows).
// A step then keeps everything in memory.
export async function openTempFile(storage = globalThis.navigator?.storage) {
  try {
    const dir = await (await storage.getDirectory()).getDirectoryHandle(DIR, { create: true });
    const left = [];
    for await (const name of dir.keys()) left.push(name);
    await Promise.all(left.map((name) => dir.removeEntry(name).catch(() => {}))); // refused for a file that is in use
    const name = `${crypto.randomUUID()}.tmp`;
    return new TempFile(await (await dir.getFileHandle(name, { create: true })).createSyncAccessHandle());
  } catch {
    return null;
  }
}

export class TempFile {
  #handle;
  size = 0;
  written = 0; // bytes, since the last run began

  constructor(handle) {
    this.#handle = handle;
    this.empty();
  }

  // bytes: a view on the memory of Python, so nothing is copied on the way.
  write(bytes, at) {
    let done = 0;
    while (done < bytes.length) {
      const n = this.#handle.write(done ? bytes.subarray(done) : bytes, { at: at + done });
      if (!n) break;
      done += n;
    }
    this.size = Math.max(this.size, at + done);
    this.written += done;
    return done;
  }

  read(bytes, at) {
    return this.#handle.read(bytes, { at });
  }

  empty() {
    this.#handle.truncate(0);
    this.size = 0;
  }
}
