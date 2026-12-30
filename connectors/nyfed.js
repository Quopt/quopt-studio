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
// The connector nyfed: how the app searches, opens and reads the sources of this kind (sources/*/source.json).
// What a connector has: sources/GUIDE.md.
import { free, day, date, fullDay, fromRecords, listed } from "./common.js";

const NYFED = { sofr: ["secured", "Secured Overnight Financing Rate (SOFR)"], bgcr: ["secured", "Broad General Collateral Rate (BGCR)"], tgcr: ["secured", "Tri-Party General Collateral Rate (TGCR)"], effr: ["unsecured", "Effective Federal Funds Rate (EFFR)"], obfr: ["unsecured", "Overnight Bank Funding Rate (OBFR)"] };

export const nyfed = {
  list: NYFED,
  table: async (o, id) => ({ title: listed(NYFED, id, "rate"), vars: [free("start", "From (date)", { default: "2018-04-02" }), free("end", "Up to (date)")] }),
  ask: async (o, id, from, to, io) => { listed(NYFED, id, "rate"); return (await io.json(`${o.base}/${NYFED[id][0]}/${id}/search.json?startDate=${from}&endDate=${to}`)).refRates ?? []; },
  async rows(o, ref, io) {
    const r = await this.ask(o, ref.table, fullDay(date(ref, "start")) ?? "2018-04-02", fullDay(date(ref, "end"), true) ?? day(), io);
    return { ...fromRecords([...r].reverse()), version: await this.version(o, ref, io).catch(() => null) };
  },
  async version(o, ref, io) { return (await io.json(`${o.base}/${NYFED[ref.table][0]}/${ref.table}/last/1.json`)).refRates?.[0]?.effectiveDate ?? null; },
};
