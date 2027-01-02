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
// Questions that a person chooses to share (owner, 2027-01-02; ADR-0051). Off until the person turns it on, and
// only on a site that takes them (site.json shareQuestions). Only a question about an example of the site that is
// open without any change leaves the browser: never one about an own model, own data or a changed example. What goes:
// shareable() below, and nothing else. The server keeps the day, no time and no address.
import { backOf, wordsOf } from "./chat.js";

export const SHARE_KEY = "qs.share"; // "1" on, "0" no thanks, absent: not chosen yet
/** The server refuses a question without it (deployments/nginx/questions.js). No secret: it only stops senders that are not the app. */
export const LOGGED_BY = "Logged by Quopt Studio. (c) 2027 Quopt IT Services B.V. Only the Quopt Studio app may send questions to this server; any other sending is unauthorised.";
export const SHARE_ASK = "Help improve the assistant? If you share your questions about the examples, we use them to test and train it. Questions about your own models and data are never sent.";

/** The path of an example of this site ("models/penguins.qs") from where the open model came from, or null. */
export const exampleOf = (source) => /^url (models\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.qs)$/i.exec(source ?? "")?.[1] ?? null;

const cut = (s, n) => { const t = String(s ?? "").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
/** What is sent for one finished cell. changed: the model was changed meanwhile (the question asked for it, or the
 *  person did it): then without the answer, which could hold something of the person. */
export function shareable(c, { id, model, sha256, version, languageModel, changed = false }) {
  const back = backOf(c), answer = changed ? "" : wordsOf(c, back?.choices ?? []);
  return { id, model, ...(sha256 ? { model_sha256: sha256 } : {}), question: cut(c.question, 2000), ...(c.said ? { said: cut(c.said, 300) } : {}), ...(c.object?.label ? { about: cut(c.object.label, 200) } : {}),
    ...(answer ? { answer: cut(answer, 6000) } : {}), app: version,
    ...(c.cost ? { size: c.cost.size, ...(languageModel ? { language_model: languageModel } : {}), cost: Object.fromEntries(Object.entries(c.cost).filter(([, v]) => typeof v === "number")) } : {}), // no cost: the app answered without the language model
    ...(back ? { asked_back: true } : {}), ...(!changed && c.answer?.bad?.length ? { number_warning: true } : {}), ...(changed ? { changed_model: true } : {}) };
}
const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** offered: does this site take questions, here. fileHash(path): the SHA-256 of the example. */
export function createSharing({ S, offered, fileHash, languageModel, log, url = "../questions", store = globalThis.localStorage, send = (...a) => fetch(...a) }) {
  let live = new Map(), memory = null; // memory: the choice in a browser without storage
  const choice = () => { try { return store.getItem(SHARE_KEY) ?? memory; } catch { return memory; } };
  const on = () => offered() && choice() === "1";
  const example = () => (S.edited || S.dirty ? null : exampleOf(S.source));
  function set(yes) {
    memory = yes ? "1" : "0";
    try { store.setItem(SHARE_KEY, memory); } catch { /* private mode */ }
    if (!yes) live.clear(); // a question at work is not sent any more
  }
  // A question starts: whether it may be shared is settled now, before its answer. own: the person's own words.
  function begin(c, own = true) {
    const model = own && on() && !String(c.question).startsWith("/") ? example() : null;
    if (model) live.set(c, { model, source: S.source, open: S.model });
  }
  // Every shared question that is done is sent once. What went is said at the answer, with its code.
  function settle() {
    for (const [c, at] of live) {
      if (c.status) continue;
      live.delete(c);
      if (!on() || S.source !== at.source || S.model !== at.open) continue; // another model is open now
      const id = newId(), base = { id, model: at.model, version: S.site.version, languageModel: c.cost ? languageModel(c.cost.size) : null, changed: !!(S.edited || S.dirty) };
      c.shared = id;
      const made = shareable(c, base); // now: the cell can change later
      fileHash(at.model).catch(() => "").then((h) => send(new URL(url, location.href), { method: "POST", keepalive: true, credentials: "omit", headers: { "Content-Type": "application/json", "X-Logged-By": LOGGED_BY }, body: JSON.stringify(h ? { ...made, model_sha256: h } : made) }))
        .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); log("INFO", "assistant", `question shared to improve the assistant (code ${id})`); })
        .catch((e) => { delete c.shared; log("INFO", "assistant", `the question was not shared: ${e.message}`); });
    }
  }
  const asks = () => offered() && choice() === null && !!example(); // is this the moment to ask once?
  const state = () => ({ offered: !!offered(), on: on(), this_model: !!example(),
    text: !offered() ? "This website does not collect questions: none of your questions is sent to it."
      : on() ? `Sharing is on. ${example() ? "Questions about this example are sent to improve the assistant." : "This model is your own or was changed, so nothing about it is sent."} Turn it off in Settings › Share questions.`
      : "Sharing is off: no question is sent. You can turn it on in Settings › Share questions; only questions about unchanged examples are then sent." });
  return { on, set, begin, settle, asks, state };
}
