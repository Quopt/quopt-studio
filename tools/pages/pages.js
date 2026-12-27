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
// The opening page of the site on GitHub Pages: search in the examples, and the chart at the top.
"use strict";
const $ = (id) => document.getElementById(id);

// The examples are in the page itself, so they are there without JavaScript too.
const groups = [...document.querySelectorAll("#l .g")];
const all = document.querySelectorAll("#l li").length;
for (const g of groups) $("f").append(new Option(g.querySelector("h3").textContent, g.id));
function filter() {
  const words = $("q").value.toLowerCase().split(/\s+/).filter(Boolean), field = $("f").value;
  let n = 0;
  for (const g of groups) {
    const title = g.querySelector("h3").textContent;
    let here = 0;
    for (const li of g.querySelectorAll("li")) {
      const text = `${li.textContent} ${title}`.toLowerCase();
      li.hidden = (field && field !== g.id) || !words.every((w) => text.includes(w));
      if (!li.hidden) here++;
    }
    g.hidden = !here;
    n += here;
  }
  $("n").textContent = n ? `${n} of ${all} examples` : "No example fits. Try another word or field.";
}
document.querySelector(".bar").hidden = false;
$("q").addEventListener("input", filter);
$("f").addEventListener("change", filter);
filter();

// The model models/rabbits_foxes_sd.qs with its own numbers, small enough to calculate here: the page
// stays light, and Python loads only when somebody opens a model.
const HOW_LONG = 30, STEP = 0.02;
function run(foxesAtStart) {
  const change = (r, f) => [r - 0.1 * r * f, 0.075 * r * f - 1.5 * f];
  let r = 30, f = foxesAtStart;
  const out = [[0, r, f]];
  for (let i = 1; i <= HOW_LONG / STEP; i++) { // Runge-Kutta 4
    const a = change(r, f), b = change(r + STEP / 2 * a[0], f + STEP / 2 * a[1]);
    const c = change(r + STEP / 2 * b[0], f + STEP / 2 * b[1]), d = change(r + STEP * c[0], f + STEP * c[1]);
    r += STEP / 6 * (a[0] + 2 * b[0] + 2 * c[0] + d[0]);
    f += STEP / 6 * (a[1] + 2 * b[1] + 2 * c[1] + d[1]);
    if (i % 5 === 0) out.push([i * STEP, r, f]);
  }
  return out;
}

function draw() {
  const W = $("c").clientWidth, H = 270, rows = run(+$("fx").value);
  const top = Math.ceil(Math.max(...rows.map((p) => Math.max(p[1], p[2]))) / 20) * 20;
  const x = (t) => 30 + t / HOW_LONG * (W - 34), y = (v) => H - 24 - v / top * (H - 46);
  const line = (k, colour) => `<path d="${rows.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)} ${y(p[k]).toFixed(1)}`).join("")}" fill="none" stroke="${colour}" stroke-width="2.5"/>`;
  let svg = "";
  for (let v = 0; v <= top; v += top > 80 ? 40 : 20) svg += `<path d="M30 ${y(v)}H${W - 4}" stroke="#fff" stroke-opacity=".18"/><text x="24" y="${y(v) + 5}" fill="#d5dfeb" text-anchor="end">${v}</text>`;
  for (const t of [0, 10, 20, 30]) svg += `<text x="${x(t)}" y="${H - 4}" fill="#d5dfeb" text-anchor="${t === HOW_LONG ? "end" : "middle"}">${t ? `${t} years` : "0"}</text>`;
  $("c").innerHTML = `${svg}${line(1, "#fff")}${line(2, "#eba77b")}<text x="${W - 4}" y="14" text-anchor="end" fill="#eba77b">Foxes</text><text x="${W - 58}" y="14" text-anchor="end" fill="#fff">Rabbits</text>`;
  $("fo").textContent = $("fx").value;
}
$("fx").addEventListener("input", draw);
new ResizeObserver(draw).observe($("c"));
