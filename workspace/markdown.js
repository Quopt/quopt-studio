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
// A small, safe Markdown renderer for the explanation pages (ROADMAP 7r/A3).
// Everything is escaped first; only headings, paragraphs, lists, tables, block
// quotes, fenced code, **bold**, *italic*, `code` and links (https or relative)
// become HTML. No raw HTML passes through.

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function inline(text) {
  let s = esc(text);
  const codes = [];
  s = s.replace(/``\s?(.+?)\s?``|`([^`]+)`/g, (_, d, c) => `\u0000${codes.push(d ?? c) - 1}\u0000`); // ``a `b` c`` holds backticks
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, href) => {
    const h = href.replace(/&amp;/g, "&");
    if (!/^(https:\/\/|#|[\w./-]+$)/.test(h) || /^javascript:/i.test(h)) return t;
    return `<a href="${esc(h)}"${h.startsWith("https://") ? ' target="_blank" rel="noopener"' : ""}>${t}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, "$1<em>$2</em>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}

// HTML comments (the copyright line at the top of a page) are never shown.
const clean = (md) => String(md).replace(/\r\n?/g, "\n").replace(/<!--[\s\S]*?-->\n?/g, "");

const isRow = (l) => /^\s*\|.*\|\s*$/.test(l);
const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function mdToHTML(md) {
  const lines = clean(md).split("\n");
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith("```")) {
      const body = [];
      for (i++; i < lines.length && !lines[i].startsWith("```"); i++) body.push(lines[i]);
      i++;
      out.push(`<pre><code>${esc(body.join("\n"))}</code></pre>`);
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(l);
    if (h) { out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i++; continue; }
    if (isRow(l) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
      const head = cells(l);
      const rows = [];
      for (i += 2; i < lines.length && isRow(lines[i]); i++) rows.push(cells(lines[i]));
      out.push(`<div class="mdtable"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    const li = /^\s*([-*]|\d+\.)\s+(.*)$/;
    if (li.test(l)) {
      const ordered = /^\s*\d+\./.test(l);
      const items = [];
      while (i < lines.length && li.test(lines[i])) {
        let t = li.exec(lines[i])[2];
        for (i++; i < lines.length && /^\s{2,}\S/.test(lines[i]) && !li.test(lines[i]); i++) t += " " + lines[i].trim();
        items.push(`<li>${inline(t)}</li>`);
      }
      out.push(ordered ? `<ol>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`);
      continue;
    }
    if (l.startsWith(">")) {
      const q = [];
      for (; i < lines.length && lines[i].startsWith(">"); i++) q.push(lines[i].replace(/^>\s?/, ""));
      out.push(`<blockquote>${inline(q.join(" "))}</blockquote>`);
      continue;
    }
    // A line indented by two spaces after text is a formula: keep it on its own line.
    if (/^\s{2,}\S/.test(l)) { out.push(`<p class="formula">${inline(l.trim())}</p>`); i++; continue; }
    const p = [];
    for (; i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|>|\s*([-*]|\d+\.)\s|\s{2,}\S)/.test(lines[i]) && !(isRow(lines[i]) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? "")); i++) p.push(lines[i].trim());
    if (!p.length) { out.push(`<p>${inline(l.trim())}</p>`); i++; continue; }
    out.push(`<p>${inline(p.join(" "))}</p>`);
  }
  return out.join("\n");
}

// Plain text of a page (for the assistant and for search): no Markdown marks.
export function mdToText(md) {
  return clean(md).replace(/^#{1,4}\s+/gm, "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*\n]+)\*/g, "$1").replace(/``\s?(.+?)\s?``/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/^\s*\|[\s:|-]+\|\s*$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
}

// The sections of a page by heading, for an assistant that asks for one part.
export function mdSections(md) {
  const secs = [];
  let cur = { title: "", lines: [] };
  for (const l of clean(md).split("\n")) {
    const h = /^#{1,3}\s+(.*)$/.exec(l);
    if (h) { if (cur.title || cur.lines.some((x) => x.trim())) secs.push(cur); cur = { title: h[1], lines: [] }; } else cur.lines.push(l);
  }
  secs.push(cur);
  return secs.map((s) => ({ title: s.title, text: mdToText(s.lines.join("\n")) }));
}
