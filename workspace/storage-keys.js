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
// Browser storage keys were renamed with format 1.0 (ROADMAP A29): "statsnow.*"
// became "qs.*". Imported first by ws.js, so a person's theme, text mode,
// notebook, edited model and the other settings move over once, before any
// code reads them. An existing new key is never overwritten.
export const OLD_PREFIX = "statsnow.", PREFIX = "qs.";
export function migrateStorageKeys(store = globalThis.localStorage) {
  let moved = 0;
  if (!store) return moved;
  try {
    const old = [];
    for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k?.startsWith(OLD_PREFIX)) old.push(k); }
    for (const k of old) {
      const nk = PREFIX + k.slice(OLD_PREFIX.length);
      if (store.getItem(nk) === null) { store.setItem(nk, store.getItem(k)); moved++; }
      store.removeItem(k);
    }
  } catch { /* private mode or full: the app starts with defaults */ }
  return moved;
}
migrateStorageKeys();
