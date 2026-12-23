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
// WebLLM hands a whole piece of the prompt (256 tokens, all layers) to the GPU as one job.
// Windows starts the graphics driver again when a job is not done or interrupted in two
// seconds; M needed 1.7 s on an RTX 4060 Laptop and hung on long prompts (2026-12-23). This cuts
// such a job in parts of PASSES_PER_JOB steps, in the same order, so the results are the same
// and the GPU can draw the screen in between: the longest job is then 0.5 s, and it is not
// slower. For every size. No help while loading, when a model does not fit in GPU memory.
export const PASSES_PER_JOB = 32;

export function smallJobs(device, passesPerJob = PASSES_PER_JOB) {
  const create = device.createCommandEncoder.bind(device);
  device.createCommandEncoder = (desc) => {
    let enc = create(desc), passes = 0;
    return new Proxy({}, {
      get(_, key) {
        if (key === "beginComputePass") return (...args) => {
          if (passes++ >= passesPerJob) { device.queue.submit([enc.finish()]); enc = create(desc); passes = 1; }
          return enc.beginComputePass(...args);
        };
        const v = enc[key];
        return typeof v === "function" ? v.bind(enc) : v;
      },
    });
  };
}
