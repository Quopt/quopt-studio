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
// The columns that come out of Dates: one per part of the date, and the days between two dates.
const part = (p, x) => `${p.prefix || `${p.column}_`}${x}`;
export const out = ({ p, c, own }) => (p.column ? [...c, ...(p.parts ?? ["year", "month"]).map((x) => own(`${p.prefix || `${p.column}_`}${x}`, x === "date" ? "date" : x === "period_type" ? "text" : "number")), ...(p.difference_to ? [own(`days_${p.column}_to_${p.difference_to}`)] : [])] : null);
export const from = ({ p, column, back, input }) => ((p.parts ?? ["year", "month"]).some((x) => part(p, x) === column) ? null : back(input));
