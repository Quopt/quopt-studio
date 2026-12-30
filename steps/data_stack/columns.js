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
// Which columns of Stack come from the tables it reads: one column under one name, so every table
// that has it must mean the same.
export function from({ p, s, column, back, has }) {
  if (p.match === "position" || column === p.source_column) return null;
  const got = Object.values(s.inputs ?? {}).filter((r) => has(r, column) !== false).map((r) => back(r));
  return got.length && got.every(Boolean) ? got.flat() : null;
}
