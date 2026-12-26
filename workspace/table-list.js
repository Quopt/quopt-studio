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
// The list that a search in a source gives (owner, 2026-12-26): without words every
// table, in alphabetical order; with words every hit, the best first. The form draws
// it while the person scrolls; a tool gets the first hits, or a page of the whole list.
// Tests: tests/table-list.test.mjs.

const order = new Intl.Collator("en", { sensitivity: "base", numeric: true, ignorePunctuation: true });
// In alphabetical order of the title. A table number in front ("05839: Population") does not count.
export const byTitle = (list, title) => list.map((x) => [String(title(x) ?? "").replace(/^\d{3,}:\s*/, ""), x]).sort((a, b) => order.compare(a[0], b[0])).map(([, x]) => x);

// Every item of a list that comes in pages: page(offset) gives {items, total}. The first
// page says how many there are; the others are asked for four at a time.
export async function allPages(size, page) {
  const first = await page(0), out = [...first.items], starts = [];
  for (let at = size; at < (first.total ?? 0); at += size) starts.push(at);
  while (starts.length) for (const r of await Promise.all(starts.splice(0, 4).map(page))) out.push(...r.items);
  return out;
}

export const PAGE = 50;
// For a tool: the first hits; without words, or with from, a page of the list with how many there are. A list
// has a total of its own (list.total) when the source gives only a part of what it found.
export function pageOf(all, { words, from } = {}, first = 30) {
  const asked = String(words ?? "").trim() !== "";
  if (asked && from == null) return all.slice(0, first);
  const at = Math.max(1, Math.floor(Number(from) || 1)), next = at + PAGE;
  return { total: all.total ?? all.length, order: asked ? "best first" : "alphabetical", from: at, tables: all.slice(at - 1, next - 1), ...(next <= all.length ? { next_from: next } : {}) };
}
