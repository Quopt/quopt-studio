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
// Results kept on this computer (owner, 2026-12-17): the last result of the
// model pipeline and of the analysis survive a page reload. Opening a model
// file (again, or another one) is the reset moment: the stored results are
// dropped then. One JSON file in the browser's private file storage (OPFS),
// next to the data copies of data-cache.js; nothing leaves the computer.

const FILE = "qs-results.json";

async function root() {
  try { return await navigator.storage.getDirectory(); } catch { return null; }
}

// What is stored for a source: {source, savedAt, results, stepState, pipelines, versions}, or null.
// pipelines, versions: the pipelines and the versions of the data the results were made with.
export async function loadResults(source) {
  const dir = await root();
  if (!dir) return null;
  try {
    // Before format 1.0 (A29) the file was called statsnow-results.json.
    const h = await dir.getFileHandle(FILE).catch(() => dir.getFileHandle("statsnow-results.json"));
    const f = await h.getFile();
    const v = JSON.parse(await f.text());
    return v?.source === source ? v : null;
  } catch { return null; }
}

let queued = null, writing = Promise.resolve();
// Write after the current task; several saves in a row write once.
export function saveResults(source, results, stepState, made = {}) {
  queued = { source, savedAt: new Date().toISOString(), results, stepState, ...made };
  writing = writing.then(async () => {
    if (!queued) return;
    const v = queued; queued = null;
    const dir = await root();
    if (!dir) return;
    try {
      const w = await (await dir.getFileHandle(FILE, { create: true })).createWritable();
      await w.write(JSON.stringify(v));
      await w.close();
    } catch { /* storage full or not allowed: results stay in memory only */ }
  });
  return writing;
}

export async function clearResults() {
  queued = null;
  await writing;
  const dir = await root();
  try { await dir?.removeEntry(FILE); } catch { /* not there */ }
}
