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
// Whether this page shows a model on another website (embed.html, ADR-0043). The workspace
// itself (workspace.html) never changes this; embed-page.js fills it before ws.js starts.
export const embed = {
  on: false,
  text: "", // the .qs file, as the other website sent it
  name: "", // its address, for the log and the Model page
  site: "", // the host name of the other website
  options: null, // readOptions() of embed-options.js
  closed: new Set(), // closedPages()
  opened: () => {}, // ws.js: the model is open (its title), or it is not (null, why)
};
