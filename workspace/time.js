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
// The time bar of the notebook (ADR-0041, SPEC-004 §2g; owner, 2026-12-24).
//
//   notebook.time  {step, column, label?, start?}
//     step, column   a column of a result whose different values are the moments: years or dates
//     label          what a moment is called (default: the column)
//     start          the moment the notebook opens with (default: the last one)
//
// Everything that shows a moment comes from the last run, so moving the bar calculates nothing.
// This module is pure (no DOM); the page is time-ui.js.

import { place, columnsOf } from "./story.js";
import { momentsIn, dateText, dayOf } from "./charts.js";

const MAX = 2000;
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const word = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
function problem(t, model) {
  if (!isObj(t)) return "must be an object with step and column";
  if (typeof t.step !== "string" || typeof t.column !== "string" || !t.column) return "needs step and column";
  if (!(model?.pipeline?.steps ?? []).some((s) => s.id === t.step)) return `names step '${t.step}', which is not in the pipeline`;
  if (t.label !== undefined && typeof t.label !== "string") return "has a label that is not a text";
  if (t.start !== undefined && !["string", "number"].includes(typeof t.start)) return "has a start that is not a year or a date";
  return "";
}
export const checkTime = (model) => { const t = model?.notebook?.time, p = t === undefined ? "" : problem(t, model); return p ? [`notebook.time ${p}; it is ignored`] : []; };
// {step, column, label, start} or null.
export function timeOf(model) {
  const t = model?.notebook?.time;
  if (t === undefined || problem(t, model)) return null;
  return { step: t.step, column: t.column, label: word(t.label, 40) || t.column.replace(/_/g, " "), start: t.start ?? null };
}
// The moments in the tables of a run, in order; fewer than two make no bar.
export function moments(tables, t) {
  const at = t && tables ? place(tables, { step: t.step, path: t.column }) : null, i = at ? columnsOf(at.table).indexOf(at.column) : -1;
  if (i < 0) return [];
  const list = momentsIn(at.table.rows.map((r) => r[i]));
  return list.length > 1 && list.length <= MAX ? list : [];
}
export const momentText = (v) => (typeof v === "string" && dayOf(v) !== null ? dateText(v) : String(v));
export const findMoment = (list, v) => { const i = list.findIndex((x) => String(x) === String(v ?? "").trim() || momentText(x) === String(v ?? "").trim()); return i; };
// What a bar can go over: the x axis of the charts over years or dates, and the moments of a map or a kanban board.
export function timeTargets(model, tables) {
  return (model?.pipeline?.steps ?? []).filter((s) => ["viz.chart", "viz.map", "viz.kanban"].includes(s.module)).flatMap((s) => [...new Set([s.params?.moment, s.module === "viz.chart" ? s.params?.x : null])].filter(Boolean).map((column) => ({ step: s.id, column, title: s.params?.title ?? s.params?.heading ?? s.id })))
    .filter((t) => { const m = moments(tables, t); return m.length && m.every((v) => (typeof v === "number" ? Number.isInteger(v) : dayOf(v) !== null)); });
}
export function setTime(model, { step, column, label, start } = {}) {
  const old = isObj(model.notebook?.time) ? model.notebook.time : {}, t = { ...old };
  if (step !== undefined) t.step = String(step);
  if (column !== undefined) t.column = String(column);
  if (label !== undefined) { if (word(label, 40)) t.label = word(label, 40); else delete t.label; }
  if (start !== undefined) { const v = String(start ?? "").trim(); if (v) t.start = /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v; else delete t.start; }
  const p = problem(t, model);
  if (p) throw new Error(`the time bar ${p}`);
  model.notebook = { ...(model.notebook ?? {}), time: t };
  return { ...t };
}
export function deleteTime(model) {
  if (model.notebook?.time === undefined) throw new Error("the notebook has no time bar");
  delete model.notebook.time;
  return { deleted: "the time bar" };
}
