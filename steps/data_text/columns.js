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
// The columns that come out of Text: only a run tells how many a split gives.
export const out = ({ p, c, own, plus }) => (p.operation === "split" || (p.operation === "length" && !p.into) ? null : p.into ? plus(c, own(p.into, p.operation === "length" ? "number" : "text")) : c);
export const made = (p) => [p.into || p.column];
