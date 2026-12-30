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
//
// What the ECB does in its own way (sources/ecb/source.json says the rest).

// The whole structure with its code lists, for choosing codes (sdmx_table). An
// unknown key is answered with 404 without a CORS header, so the page sees "blocked".
export const codes = (flow) => `dataflow/ECB/${flow}/latest?references=descendants`;
// Free reuse leaves out third-party data. In FM (financial market data) only the key
// interest rates (instrument KR) are the ECB's own; the rest comes from Bloomberg,
// Refinitiv and others. DCM is Dealogic.
export const thirdParty = (flow, key) => flow === "DCM" || (flow === "FM" && String(key ?? "").split(".")[4] !== "KR");
