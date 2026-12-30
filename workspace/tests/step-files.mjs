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
// The step types on disk, for the tests: app/steps/<name>/ (steps/GUIDE.md).
import { readdirSync, readFileSync } from "node:fs";

export const STEPS = new URL("../../steps/", import.meta.url);
export const stepNames = () => readdirSync(STEPS, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith("_")).map((d) => d.name).sort();
// By name or id: data_filter or data.filter.
export const stepFile = (id, file = "step.json") => { const t = readFileSync(new URL(`${id.replace(/\./g, "_")}/${file}`, STEPS), "utf8"); return file.endsWith(".json") ? JSON.parse(t) : t; };
export const allSteps = () => stepNames().map((n) => stepFile(n));
