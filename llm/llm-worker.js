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
// Quopt Studio language-model Worker (MVP step 3, ADR-0012, ADR-0015).
//
// Runs WebLLM's engine, which runs the model on the GPU with WebGPU. It is a
// separate Worker from the Pyodide compute Worker, so generating text never
// blocks Python and the page stays responsive. The main thread talks to it
// through WebLLM's own message protocol (CreateWebWorkerMLCEngine in
// llm-client.js); this file only hosts the handler.
//
// The library is loaded with a dynamic import, so messages that arrive before
// it is ready are kept and handed over afterwards.
import { llmConfig } from "../config.js";

const early = [];
self.onmessage = (msg) => early.push(msg);

try {
  const { WebWorkerMLCEngineHandler } = await import(llmConfig.webllmURL);
  const handler = new WebWorkerMLCEngineHandler();
  self.onmessage = (msg) => handler.onmessage(msg);
  for (const msg of early.splice(0)) handler.onmessage(msg);
} catch (err) {
  // Without the library there is nothing to answer with; report and stop.
  self.postMessage({ kind: "qs-load-error", message: String(err?.message ?? err) });
}
