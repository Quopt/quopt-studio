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
// Data hosts the browser may contact (ROADMAP A9b, ADR-0016 addendum,
// ADR-0038 T6). The list is data/trusted_hosts.json plus hosts the person
// added in Settings. Added hosts live in this browser (localStorage) and in a
// cookie that the server reads to widen only `connect-src` of its
// Content-Security-Policy. Pure apart from the storage handed in; tested in
// tests/hosts.test.mjs. python/tools/serve.py applies the same rules.

export const COOKIE = "qs_hosts";

// The list of trusted hosts: get() gives data/trusted_hosts.json, retry(fn) tries fn a few
// times. A list that does not load is empty, with the reason in `problem`: until it is
// loaded only hosts that the person added may be contacted.
export async function loadTrusted(get, retry = (fn) => fn()) {
  try {
    const list = (await retry(get))?.hosts;
    if (!Array.isArray(list) || !list.length) throw new Error("the file holds no list of hosts");
    return { hosts: list.map((h) => String(h).toLowerCase()), problem: "" };
  } catch (e) { return { hosts: [], problem: String(e?.message ?? e) }; }
}
export const listMissingText = (problem) => `The list of trusted data hosts could not be loaded (${problem}). Until it is, the browser contacts only this website and the hosts you added yourself. The app tries again at the next run; or reload the page.`;
const MAX = 40;

// Why a host may not be added, or null. Only public https host names.
export function hostProblem(input) {
  const h = String(input ?? "").trim().toLowerCase();
  if (!h) return "Give a host name, such as data.example.org.";
  if (/^[a-z][a-z0-9+.-]*:\/\//.test(h) && !h.startsWith("https://")) return "Only https sources can be added.";
  const name = normHost(h);
  if (!name) return "That is not a host name.";
  if (name.includes("*")) return "No wildcards: add each host by its full name.";
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(name) || name.includes(":") || name.startsWith("[")) return "No IP addresses: use the host's name.";
  if (name === "localhost" || /\.(localhost|local|internal|lan|home|test|invalid|example)$/.test(name) || !name.includes(".")) return "Only public host names can be added, not local or private ones.";
  if (!/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(name)) return "That is not a valid host name.";
  return null;
}
// "https://Data.Example.org/path?x" -> "data.example.org"; "" when it is no host.
export function normHost(input) {
  let h = String(input ?? "").trim().toLowerCase();
  if (!h) return "";
  if (!/^[a-z][a-z0-9+.-]*:\/\//.test(h)) h = `https://${h}`;
  try { const u = new URL(h); return u.username || u.password || u.port ? "" : u.hostname.replace(/\.$/, ""); } catch { return ""; }
}
export const hostOfURL = (url) => { try { return new URL(url).hostname.toLowerCase(); } catch { return ""; } };

// The added hosts, kept in localStorage and mirrored in the cookie.
export function createHosts({ ls = globalThis.localStorage, doc = globalThis.document, trusted = [], problem = "" } = {}) {
  const read = () => { try { return (JSON.parse(ls?.getItem("qs.dataHosts") ?? "[]") ?? []).filter((h) => !hostProblem(h)); } catch { return []; } };
  const write = (list) => {
    ls?.setItem("qs.dataHosts", JSON.stringify(list));
    if (doc) doc.cookie = `${COOKIE}=${list.join(",")}; Path=/; Max-Age=${list.length ? 31536000 : 0}; SameSite=Strict${globalThis.location?.protocol === "https:" ? "; Secure" : ""}`;
  };
  const api = {
    trusted: trusted.map((h) => h.toLowerCase()),
    problem, // why the trusted list is missing; "" when it is loaded
    setTrusted(r) { api.trusted = r.hosts; api.problem = r.problem; },
    added: () => read(),
    all: () => [...new Set([...api.trusted, ...read()])],
    allows: (url) => { const h = hostOfURL(url); return !!h && (h === globalThis.location?.hostname || api.all().includes(h)); },
    // {ok, host} or {ok: false, problem}. The caller asks the person first.
    add(input) {
      const problem = hostProblem(input);
      if (problem) return { ok: false, problem };
      const host = normHost(input), list = read();
      if (api.trusted.includes(host) || list.includes(host)) return { ok: true, host, already: true };
      if (list.length >= MAX) return { ok: false, problem: `At most ${MAX} added hosts; remove one first.` };
      write([...list, host]);
      return { ok: true, host };
    },
    remove(host) { const list = read().filter((h) => h !== normHost(host)); write(list); return list; },
    sync() { write(read()); }, // the cookie again, after it expired or was cleared
  };
  return api;
}
