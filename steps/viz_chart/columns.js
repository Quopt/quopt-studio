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
// Where the columns of the drawn series come from: the columns of the table, also when several rows
// make one point.
export const anyOutput = true;
export function from({ p, s, out, column, back }) {
  if (out !== "series") return null;
  if (p.per && p.calc === "count" && column !== p.x) return null;
  const got = back(s.inputs?.data);
  if (got || !p.per) return got;
  const m = /^(.+)_(min|max)$/.exec(column);
  return m ? back(s.inputs?.data, m[1])?.map((o) => (o.calc ? null : { ...o, calc: m[2] })).filter(Boolean) ?? null : null;
}
