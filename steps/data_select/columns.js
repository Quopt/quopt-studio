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
// The columns that come out of Select and rename: known after a run; here where each one comes from.
export function from({ p, column, back, input }) {
  const e = (p.columns ?? []).find((x) => x.keep !== false && (String(x.rename ?? "").trim() || x.column) === column);
  return e ? (e.column === column ? back(input) : null) : (p.columns ?? []).some((x) => x.column === column) ? null : back(input);
}
export const inRecipe = ({ p, c }) => c.filter((x) => !(p.columns ?? []).length || p.columns.includes(x.name));
