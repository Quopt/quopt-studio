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
// The connector malaysia: how the app searches, opens and reads the sources of this kind (sources/*/source.json).
// What a connector has: sources/GUIDE.md.
import { enc, need, fromRecords, inIndex } from "./common.js";

const titleInIndex = async (source, id, io) => { try { return (await inIndex(source, io)).find((x) => x.id === id)?.label; } catch { return undefined; } };

export const malaysia = {
  async table(o, id, io) {
    need(/^[a-z0-9_]+$/.test(id), `'${id}' is no dataset of data.gov.my (such as cpi_headline)`);
    const r = await io.json(`${o.base}?id=${id}&limit=1&meta=true`);
    need(r?.data?.length, `data.gov.my has no dataset '${id}'`);
    return { title: (await titleInIndex("MALAYSIA", id, io)) ?? id, updated: r.meta?.last_updated, vars: Object.keys(r.data[0]).map((c) => ({ id: c, title: c, codes: [] })) };
  },
  async rows(o, ref, io) { const r = await io.json(`${o.base}?id=${enc(ref.table)}&meta=true`); need(Array.isArray(r?.data), `data.gov.my has no dataset '${ref.table}'`); return { ...fromRecords(r.data), version: r.meta?.last_updated ?? null }; },
  version: async (o, ref, io) => (await io.json(`${o.base}?id=${enc(ref.table)}&limit=1&meta=true`)).meta?.last_updated ?? null,
};
