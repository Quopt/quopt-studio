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
// The columns that come out of Join: those of the first table, then those of the second that are not
// the key; a name that is in both gets the suffix.
const keys = (p) => new Set(p.on?.length ? p.on : (p.left_on ?? []).filter((x, i) => x === p.right_on?.[i]));
export const withoutInput = () => true;
export function out({ p, s, cols }) {
  const L = cols(s.inputs?.left), R = cols(s.inputs?.right);
  if (!L || !R) return null;
  if (["semi", "anti"].includes(p.how)) return L;
  const same = keys(p), all = [...L];
  for (const c of R) if (!same.has(c.name) || p.how === "cross") all.push({ ...c, name: all.some((x) => x.name === c.name) ? `${c.name}${p.suffix ?? "_right"}` : c.name });
  return all;
}
export function from({ p, s, column, back, has }) {
  const L = s.inputs?.left, R = s.inputs?.right;
  if (["semi", "anti"].includes(p.how)) return back(L);
  if (keys(p).has(column)) { const l = back(L); return l ? [...l, ...(back(R) ?? []).map((o) => ({ ...o, veto: true }))] : null; }
  if (has(L, column) !== false) return back(L);
  if (has(R, column)) return back(R);
  const sfx = p.suffix ?? "_right", base = sfx && column.endsWith(sfx) ? column.slice(0, -sfx.length) : null;
  return base && has(L, base) && has(R, base) ? back(R, base) : null;
}
