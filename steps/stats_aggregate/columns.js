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
// The columns that come out of Group and summarise: the groups, then one per calculation. They follow from the
// settings alone, so they are known when those of the table it reads are not.
const NAMED = ["mean", "sum", "min", "max", "median"]; // "Temperature, average": workspace/column-names.js has the words
const nameOf = (a) => a.name || (a.column ? `${a.fn}_${a.column}` : a.fn);
export const withoutInput = () => true;
export const out = ({ p, find, own }) => [...(p.group_by ?? []).map((g) => find(g) ?? own(g, null)), ...(p.aggregates?.length ? p.aggregates : [{ fn: "count" }]).map((a) => own(nameOf(a)))];
export function from({ p, column, back, input }) {
  if ((p.group_by ?? []).includes(column)) return back(input);
  const a = (p.aggregates ?? []).find((x) => !x.name && x.column && `${x.fn}_${x.column}` === column);
  if (!a || !NAMED.includes(a.fn)) return null;
  const got = back(input, a.column);
  return got?.some((o) => o.calc) ? null : got?.map((o) => ({ ...o, calc: a.fn })) ?? null;
}
