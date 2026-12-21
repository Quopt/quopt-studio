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
// Feedback loops as the explain step writes them: "a -> b -> ... -> a", one
// spelling per loop, starting at the alphabetically first variable (twin of
// canonical() in python/qstudio/explain.py). Loop names are kept under this
// spelling in the model file (assistant.loop_names, SPEC-004).
export function canonicalLoop(loop) {
  let body = String(loop).split("->").map((s) => s.trim()).filter(Boolean);
  if (body.length > 1 && body[0] === body.at(-1)) body = body.slice(0, -1);
  if (!body.length) return "";
  const first = [...body].sort()[0];
  const i = body.indexOf(first);
  body = [...body.slice(i), ...body.slice(0, i)];
  return [...body, body[0]].join(" -> ");
}
