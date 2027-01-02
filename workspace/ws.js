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
// Quopt Studio model workspace (ADR-0018, ADR-0019, ADR-0021; ROADMAP 7a/7b).
// One page, fixed layout, work modes with their own address. Runs workflows on
// the worker pool of step 5 (app/compute/worker-pool.js via editor/pool.js).
// No inline styles (CSP style-src 'self'): classes only, widths through the DOM.

import "./storage-keys.js"; // first: moves old "statsnow.*" settings to "qs.*" (A29)
import { config, llmConfig, abilityOf, scoreOf, briefOf, testedOf, factsOf, APP_VERSION, SITE, siteFacts, weightsURL } from "../config.js";
import { pruneWeights, weightsCached, storageRoom } from "../llm/weights-cache.js";
import { downloadModel, downloadAhead, halfDownloaded, fileFacts } from "../llm/model-download.js";
import { termsOf, termsOfSource, termsText, adapterOf } from "./data-terms.js";
import { TOPICS, topicOf, helpTopicFor, helpText, helpPlain, licenceName } from "./help.js";
import { NOTICES } from "./notices.js";
import { permissionFacts, permissionText, FOLD } from "./permission.js";
import { INTENTS, byId, pattern, matchCommand, recognise, SLASH_INTENTS, toolList, LANGUAGES, findModule, commandModule, needsConfirmation } from "./intents.js";
import { rx, PACKS, words, language, fixedAnswer } from "../locales/index.js";
import { META, loopAllows, loopFits, looksUp, mustLookUp, readsData as isDataTool } from "./tool-meta.js";
import { webQuestion } from "./web-question.js";
import { formulaWarnings, powerWarnings, signedPowers } from "./power-sign.js";
import { stepHints, textHints, nameHints, settingsText, settingsNow, settingsSchema, withNumbers, stepNamed, unknownSettings, asksChange as changeAsked, asksChoices, changeHints, whetherHints } from "./step-hints.js";
import { removal, wrongDeletion } from "./step-hints.js";
import { toolText } from "../llm/context-budget.js";
import { labelsOf, lookUp, resultCard, rowHint, fittingTables, tableNamed, namedRows, rowsNamed, bareWords } from "./result-lookup.js";
import { queryTable, findTable, findColumn, columnsUsed, describeTable, listTables, dataHints, labelColumn, rowsCalled, readFilter, readForm as queryForm, namedFigures, isStatement, readSql, sqlTables, emptyJoin, countsGroups, groupsWith } from "./data-query.js";
import { nameMeant, namesIn, readAs, readNames } from "./name-slips.js";
import { mostlyCodes, compareRows, compareText, mostUnlike, unlikeText, measures, onePeriod } from "./compare-row.js";
import { questionKind } from "./question-kind.js";
import { twoQuestions } from "./one-question.js";
import { STATS, calculation, asksStatistic, asksToCalculate, aggregateParams, figuresOf, figureColumn } from "./calc-once.js";
import { numbersIn, LEFT_OUT, saysLeftOut, cellToKeep, logWithoutRefused, knownFacts, traceNumbers } from "./number-check.js";
import { wholeRow, isUnit, aboutMessages, wordMessage, otherNamed, namesFigure, countedWord, strangeWords, cellsWith, figureName, OTHER, notInData, vague, amounts, amountSchema, amountMessages, amountOf, ORDER_SCHEMA, IS, asksFigure, orderList, orderMessages, readOrder, namesStatistic, leftOver, wordChoices, wordsSchema, SAME_SCHEMA, sameMessages, guessed, baseless, wordMessages, readWords, rowChoices, doubles, chosen, filterWhere, filterText } from "./calc-order.js";
import { TRIES, estimateSize, sizeGate, slowNote, keepSpeed, platformOf, isHandheld, gpuMemoryError, GPU_GB } from "../llm/size-gate.js";
import { webSources, findWebSource, wikiUrl, wikiResults, customUrl, customResults, hostOf as webHostOf,
  explainedSearchUrl, explainedPageUrl, explainedTitles, explainedResult, wikidataSearchUrl, wikidataClaimsUrl, wikidataLabelsUrl, wikidataFacts, wikidataLabelIds, wikidataResult,
  doiOf, crossrefDoiUrl, crossrefSearchUrl, crossrefWork, crossrefResults, dataciteDoiUrl, dataciteWork, doajSearchUrl, doajResults, WIKIDATA_HOST } from "./web-search.js";
import { TERM_PAGES, termMatcher, linkTerms, termExplanation } from "./terms.js";
import { normCell } from "../llm/legacy-0.1.js";
import { noCost, costOf, costText, costDetail } from "./answer-cost.js";
import { createSharing, SHARE_ASK } from "./share-questions.js";
import { createPool } from "../editor/pool.js";
import { latestDefs, findDef, addStep, removeStep, moveStep, defaultParams, uniqueId, renameStep } from "../editor/model.js";
import { explainPipeline, contributionStep, predictionStep, spreadStep, SPREAD_MODULES, scenarioSpread, toolTable, importanceText } from "./explain-tools.js";
import { stepProblems, paramFields, readParams, valueProblem } from "./step-check.js";
import { notAsked, notNew, asksWhether, sameSetting, strangeColumns } from "./change-check.js";
import { newStep, lateStep, kindsLike, strangeKind, strangeSettings, newStepHints, howMany, lost, fitted, sourceFor } from "./new-step.js";
import { layout, GOALS, goalOf, chartSlots, chartGroups, chartStart, human, nameOf, needed, isEmpty, INPUT_NAMES } from "./step-options.js";
import { traceHTML, traceFacts, startAt } from "./code-steps.js";
import { formHTML, readForm, valueText, firstLine, keepUntouched } from "./step-form.js";
import { readableNames, datasetNames, originsOf, nameOfOrigins, tellApart, nameIn, setName, keepSourceNames, columnNamed, mayPropose, toPropose, proposalMessages, readProposals, PROPOSAL_SCHEMA, MAX_NAME } from "./column-names.js";
import { rememberColumns, columnsOfRef, inputsOf, choicesFor, upstream, columnType, signature as stepSignature } from "./step-columns.js";
import { loadStepTypes, nameOfFile, retrying, notLoadedText, ALL_TYPES } from "./step-types.js";
import { mdToHTML, mdSections } from "./markdown.js";
import { datasetOfStep, pipelineRows, groupedRows, rowIds, groupState, dataReads, workerCount, compact, stepLabel, readsFrom, MB_PER_WORKER, MAX_PER_ROW } from "./layout.js";
import { planStops, stopWorkflow, maxGap } from "./run-plan.js";
import { durationText, estimateRun, learnRates, sharesOf, TELL_FROM } from "./run-estimate.js";
import { FORMAT, parseModel, checkModel, serializeModel, runnable, codeApprovals, CODE_MODULES, sourcesFor, newModel, SIZES, modelDatasets, isRemote, isUpload, refFingerprint, applyVariant, findRow, setCell, suggestKey, scenarioModel } from "./model-file.js";
import { versionOf, compareRef, dataStatus, STATUS_TEXT, SMALL_BYTES, fmtBytes, hostOf, isTrusted } from "./data-ref.js";
import { openCache } from "./data-cache.js";
import { loadResults, saveResults, clearResults } from "./results-store.js";
import { createDrafts, opfsStore, localStore, draftId } from "./drafts.js";
import { ModelClaim } from "./tab-claim.js";
import { explainError, diagnosticsText } from "./diagnose.js";
import { createHosts, hostOfURL, loadTrusted, listMissingText } from "./hosts.js";
import { isJsonStat, refOf as jsRefOf, metadataUrl as jsMetadataUrl, toCsv as jsToCsv, variablesOf as jsVariablesOf, jsonstatEntry, JSONSTAT_OFFICES, canChoose as jsCanChoose, search as jsSearch, tableOf as jsTableOf } from "./jsonstat.js";
import { RELATIONS, RELATION_TEXT, CONCEPTS, conceptFor, relationOf, comparablePairs, storeProposal, confirmRelation, relationLine, removeRelation } from "./compare.js";
import { readText, editText, editableTexts, learnAlias, tourFromCells, reviewList } from "./model-edit.js";
import { parseTableText, MAX_TABLE_ROWS } from "./table-text.js";
import { addTourStep, editTourStep, deleteTourStep, moveTourStep, TOUR_PAGES, aboutOf } from "./tour-edit.js";
import { discover, PROVIDERS as DISCOVER_PROVIDERS } from "./discover.js";
import { isMap, refOf as mapRefOf, fetchCsv as mapFetchCsv, withArea, areaProblem, cleanArea, askService, entryOf, firstArea, mapData, overviewKey, makeOverview, openOverview, coverOf, fits, blocksToRead } from "./map-service.js";
import { createCounts, touching, outlinesOf, FAR_AREAS } from "./map-overview.js";
import { isPaged, isOData, fetchPages, ODATA_HINT } from "./json-pages.js";
import { isCbs, refOf as cbsRefOf, versionUrl as cbsVersionUrl, fetchCsv as cbsFetchCsv, checkSelection as cbsCheckSelection, questions as cbsQuestions, searchUrl as cbsSearchUrl, dimensionsUrl as cbsDimensionsUrl, codesUrl as cbsCodesUrl, hasCodeList as cbsHasCodeList, cbsEntry } from "./cbs.js";
import { request, explainFetch, matchesSource, isSdmx, askSdmx } from "./source-fetch.js";
import { toMarkdown, toHTML, scenarioTable, stepToolName, toReport, toReportMarkdown, toDashboard, filterParts, filterValues, toPublication } from "./notebook-export.js";
import { isOpenData, OPEN_SOURCES, hasOpenSource, refOf as openRefOf, search as openSearch, table as openTable, withDefaults, openDataEntry, fetchCsv as openFetchCsv, versionOf as openVersionOf, statesVersion } from "./open-data.js";
import { DATA_SOURCES, dataSource, findDataSource, sourceOfUrl, offText, parkedSource, parkedText } from "./data-sources.js";
import { versionRequest, isOld, within, CHECK_MS, REFRESH_MS, SEEN_MS } from "./source-version.js";
import { httpDatasetResolver, sha256Hex } from "../compute/fingerprint.js";
import { planCopy, copyBranch, countryOf } from "./branch.js";
import { Assistant, promptDatasets, route as routeQuestion, TIER, modelForSize, usesTools, onlyLooksUp, WHY_RE, whyTarget, whyYear, whyPipeline, whySolver } from "./assistant.js";
import { canonicalLoop } from "./loops.js";
import { describeModel } from "./sd.js";
import { rowGrid, localReader } from "./rows.js";
import { CATEGORIES, categoryOf, searchSteps, grouped } from "./catalog.js";
import { describeProcesses, summaryFacts } from "./des.js";
import { seriesFacts, categoryFacts, pointFacts, distributionFacts, sourceSeriesFacts, yearStatus, peersOf, isSourceData } from "./chart-facts.js";
import * as Charts from "./charts.js";
import { start, endStart, appIsLoaded } from "./start-progress.js";
import { detectEnv, detectEnvAsync, supportReport, supportLine } from "./support.js";
import { isWorldBank, refOf as wbRefOf, versionUrl as wbVersionUrl, versionOf as wbVersionOf, answerOf as wbAnswerOf, fetchCsv as wbFetchCsv, indicatorUrl as wbIndicatorUrl, countriesUrl as wbCountriesUrl, countriesOf as wbCountriesOf, rowsOf as wbRowsOf, searchIndicators, licenceOf as wbLicenceOf, worldBankEntry, databaseIn as wbDatabaseIn, COLUMNS as WB_COLUMNS } from "./worldbank.js";
import { byTitle, pageOf as foundPage } from "./table-list.js";
import { isOwid, chartOf, chartId, refOf as owidRefOf, fileUrl as owidFileUrl, metadataUrl as owidMetadataUrl, indicatorUrl as owidIndicatorUrl, searchUrl as owidSearchUrl, searchResults as owidSearchResults, metaOf as owidMetaOf, licenceOf as owidLicenceOf, tableOf as owidTableOf, fetchCsv as owidFetchCsv, owidEntry } from "./owid.js";
import { PROFILES, sdmxEntry, catalogueUrl, structureUrl, dimensionsOf, definitionDiffs, hasCodes, codesUrl as sdmxCodesUrl, tableOf as sdmxTableOf, previewUrl as sdmxPreviewUrl, seriesOf as sdmxSeriesOf, describeSeries, keepOf, dimTitles, buildKey, profileOf } from "./sdmx.js";
import { createRecipeUI } from "./recipe-ui.js";
import { createExamplesUI, fieldId, filterExamples } from "./examples-ui.js";
import { without as withoutMaps } from "./map-block.js";
import { createStoryUI } from "./story-ui.js";
import { createFormulasUI } from "./formulas-ui.js";
import { EXPLAINED } from "../steps/info.js";
import * as Moving from "./moving.js";
import { installHints } from "./hint.js";
import { createMapZoom, labelsHTML } from "./map-zoom.js";
import { createChat } from "./chat.js";
import { createRefresh } from "./refresh-ui.js";
import { createProposeUI } from "./propose-ui.js";
import { createNextUI } from "./next-ui.js";
import { refreshFrom } from "./refresh.js";
import { maxAge, sourcesOf } from "./auto-refresh.js";
import { createRepairs } from "./repair-ui.js";
import { cellsToSave } from "./story.js";
import { embed } from "./embed-mode.js";
import { embedCode, ICONS, PAGES } from "./embed-options.js";

// Only embed.html may stand in a frame (ADR-0043). A server says so with a header; GitHub Pages sends none (ADR-0045).
if (!embed.on && window.parent !== window) {
  document.body.textContent = "Quopt Studio does not run inside another page. Open it in a window of its own.";
  throw new Error("Quopt Studio does not run inside another page");
}
const WORKSPACE = new URL("../../", import.meta.url);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = new Intl.NumberFormat("en");
const fmtNum = (v) => (typeof v === "number" ? (Number.isInteger(v) ? fmt.format(v) : fmt.format(Math.round(v * 1000) / 1000)) : v === null ? "·" : esc(v));
const MODES = ["overview", "home", "model", "prompt", "data", "scenarios", "pipeline", "analysis", "output", "log", "run"];
// Example workflows (workflows/examples/) are test material, not part of the app.
const EXAMPLES = [];

// ------------------------------------------------------------ state
// A phone, or a tablet or a phone with the desktop site on (980 wide): the notebook lies over the page
// instead of next to it, and starts closed. The same width as in ws.css, "Narrow screens".
const NARROW = matchMedia("(max-width:1000px)");
const narrow = () => NARROW.matches && !embed.on;
const S = {
  defs: [], latest: [], trusted: [], cache: null,  // trusted data hosts; local copies (ADR-0022)
  model: null, baseDir: "", source: "",           // the open .qs and where it came from
  tab: "model", sel: { model: null, analysis: null },
  results: { model: null, analysis: null },        // last reply per pipeline
  stepState: { model: {}, analysis: {} },          // step id -> waiting|run|done|cache|err
  cells: [], log: [], running: null, pool: null, size: "XS", hwMax: "S",
  asking: false, llm: { state: "idle", text: "" }, preload: null,  // the assistant; its answers are notebook cells (ADR-0028)
  cmdCtx: null, ctxDismissed: "", suggest: null, thinkP: null, nbOpen: localStorage.getItem("qs.nbside") !== "off" && !narrow(),
  dataView: { ds: null, pos: 0, def: false, filter: "", find: "", sort: null, variant: null },
};
// The datasets of the open model (its named data sources). The workspace has
// no global catalogue: a model brings its own data (owner, 2026-12-17).
const dsMemo = new WeakMap();
Object.defineProperty(S, "datasets", { get() {
  const data = S.model?.data;
  if (!data) return [];
  if (!dsMemo.has(data) || dsMemo.get(data).base !== S.baseDir) dsMemo.set(data, { base: S.baseDir, list: modelDatasets(S.model, S.baseDir) });
  return dsMemo.get(data).list;
} });
const dataChanged = () => { S.model.data = { ...S.model.data }; }; // new identity: lists are rebuilt
const wfOf = (kind) => (kind === "analysis" ? S.model.analyses[0]?.pipeline : S.model.pipeline);

// ------------------------------------------------------------ log
function log(level, source, msg, step = "") {
  const t = new Date().toTimeString().slice(0, 8);
  S.log.unshift({ t, level, source, step, msg });
  if (S.log.length > 500) S.log.pop();
  renderLogBar();
  if (current() === "log") renderLog();
}

// ------------------------------------------------------------ errors and diagnostics (A31)
// Every error that escapes ends here: a readable message with what to do, in
// the log (✦), in a banner with *Copy diagnostics*, and spoken. The app goes on.
S.errors = [];
function reportError(err, where = "app") {
  const x = explainError(err, { online: navigator.onLine });
  const last = S.errors[0];
  if (last && last.detail === x.detail && Date.now() - last.ms < 3000) return last; // the same error twice in a row
  const e = { ...x, where, at: new Date().toTimeString().slice(0, 8), ms: Date.now() };
  S.errors.unshift(e);
  if (S.errors.length > 50) S.errors.pop();
  try {
    log("ERROR", where, `✦ ${x.title}. ${x.text} ${x.fix}`);
    showErrorBanner(e);
    announce(`${x.title}. ${x.fix}`);
  } catch { /* the error display itself must never fail the app */ }
  return e;
}
function showErrorBanner(e) {
  let b = $("err-banner");
  if (!b) {
    b = document.createElement("div");
    b.id = "err-banner"; b.className = "err-banner"; b.setAttribute("role", "alert");
    document.body.appendChild(b);
  }
  b.innerHTML = `<span class="errsign" aria-hidden="true">✦</span><div><b>${esc(e.title)}</b><p>${esc(e.text)}</p><p><b>What to do:</b> ${esc(e.fix)}</p></div>
    <div class="err-actions"><button id="err-copy">Copy diagnostics</button><button id="err-close" aria-label="Close this message">Close</button></div>`;
  b.hidden = false;
  $("err-copy").onclick = async () => { const ok = await copyDiagnostics(); $("err-copy").textContent = ok ? "Copied" : "Could not copy: see the Log page"; };
  $("err-close").onclick = () => { b.hidden = true; };
}
async function diagnostics() {
  const est = await navigator.storage?.estimate?.().catch(() => null);
  return diagnosticsText({
    app: document.querySelector('meta[name="version"]')?.content ?? "", fileFormat: FORMAT,
    model: S.model ? { title: S.model.title, source: S.source, steps: S.model.pipeline?.steps?.length ?? 0, dirty: !!S.dirty } : null,
    browser: { userAgent: navigator.userAgent, language: navigator.language, cores: navigator.hardwareConcurrency, memoryGB: navigator.deviceMemory },
    online: navigator.onLine, gpu: "gpu" in navigator ? "WebGPU available" : "no WebGPU",
    storage: { usage: est?.usage, quota: est?.quota, persisted: S.persisted },
    workers: S.pool?.stats?.() ?? null, errors: S.errors, log: S.log,
  });
}
async function copyDiagnostics() {
  const text = await diagnostics();
  S.lastDiagnostics = text;
  try { await navigator.clipboard.writeText(text); log("INFO", "app", "Diagnostics copied. Nothing was sent anywhere; paste them into a bug report yourself."); return true; }
  catch { log("WARN", "app", "The browser did not allow copying. The diagnostics are on the Log page under Copy diagnostics."); return false; }
}
window.addEventListener("error", (ev) => { if (ev.error || ev.message) reportError(ev.error ?? new Error(ev.message), "app"); });
window.addEventListener("unhandledrejection", (ev) => { ev.preventDefault(); reportError(ev.reason ?? new Error("unknown"), "app"); });
window.addEventListener("offline", () => { log("WARN", "network", "✦ The network connection is gone. Data with a local copy and everything loaded keep working."); announce("The network connection is gone."); });
window.addEventListener("online", () => { log("INFO", "network", "The network connection is back."); announce("The network connection is back."); });

// ------------------------------------------------------------ loading
async function fetchJSON(path) {
  const r = await fetch(new URL(path, WORKSPACE), { cache: "no-cache" });
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
}
async function fetchText(path) {
  const r = await fetch(new URL(path, WORKSPACE), { cache: "no-cache" });
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.text();
}

// Help and the legal pages (A28, A35). The site facts may be overridden by site.json next to the page (A26).
S.site = { ...SITE, version: APP_VERSION };
// A hosted site that names its operator (owner) keeps its empty facts empty ("not filled in yet"): none of SITE's.
fetch(new URL("site.json", location.href), { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && typeof j === "object") Object.assign(S.site, Object.fromEntries(Object.entries(j).filter(([k, v]) => k in SITE && typeof v === typeof SITE[k] && (v !== "" || typeof j.owner === "string")))); paintSharing(); }).catch(() => {});
const modelSources = () => Object.entries(S.model?.data ?? {}).map(([n, d]) => ({ name: n, title: d.title || n, licence: d.licence ?? "", attribution: d.attribution ?? "", terms: termsText(termsOf(d)) }));
const helpMd = (id, opts) => helpText(id, S.site, { notices: NOTICES, sources: modelSources(), changelog: S.changelog, modelForAi: S.modelForAi, updatedFrom: S.updatedFrom }, opts);
// Versions and updates (A34). App files are revalidated on every load (the
// server sends no-cache), so a new release needs no clearing by hand. When the
// version differs from the one this browser saw last, the page says so and
// removes language model files the new release no longer uses.
S.changelog = "";
fetch(new URL("CHANGELOG.md", location.href), { cache: "no-cache" }).then((r) => (r.ok ? r.text() : "")).then((x) => { S.changelog = x; }).catch(() => {});
S.modelForAi = ""; // Help › Make your model easy for the AI
fetch(new URL("MODEL_FOR_AI.md", location.href), { cache: "no-cache" }).then((r) => (r.ok ? r.text() : "")).then((x) => { S.modelForAi = x; }).catch(() => {});
async function checkVersion() {
  const prev = localStorage.getItem("qs.version");
  localStorage.setItem("qs.version", APP_VERSION);
  if (!prev || prev === APP_VERSION) return;
  S.updatedFrom = prev;
  log("INFO", "app", `Quopt Studio was updated from ${prev} to ${APP_VERSION}. Help › What's new lists the changes.`);
  announce(`Quopt Studio was updated to version ${APP_VERSION}. Help, What's new, lists the changes.`);
  try {
    const r = await pruneWeights(globalThis.caches, llmConfig.models);
    S.pruned = r;
    if (r.removed.length) log("INFO", "assistant", `${r.removed.length} file(s) of language models this version no longer uses were removed from the browser's cache.`);
  } catch (e) { log("WARN", "assistant", `Old language model files could not be removed: ${e.message}`); }
}
function openHelp(id = "start") {
  const t = topicOf(id) ?? TOPICS[0];
  let dlg = $("help-dlg");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "help-dlg"; dlg.className = "explain helpdlg";
    dlg.setAttribute("aria-labelledby", "help-title");
    document.body.append(dlg);
    dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest("[data-close]")) dlg.close(); });
  }
  dlg.innerHTML = `<div class="explain-head"><span id="help-title">Help</span><span class="grow"></span><button data-close aria-label="Close help">✕</button></div>
    <div class="helpwrap"><nav class="helpnav" aria-label="Help topics">${TOPICS.map((x) => `<button data-help="${x.id}"${x.id === t.id ? ' aria-current="page"' : ""}>${esc(x.title)}</button>`).join("")}</nav>
    <div class="explain-body" tabindex="0">${mdToHTML(helpMd(t.id))}</div></div>`;
  if (!dlg.open) dlg.showModal();
  dlg.querySelector(".explain-body").scrollTop = 0;
  dlg.querySelector('.helpnav [aria-current="page"]').focus();
  log("INFO", "help", `Help opened at “${t.title}”`);
  return t;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest?.("[data-help]");
  if (b) { e.preventDefault(); e.stopPropagation(); if (!$("settings").hidden) setSettings(false); openHelp(b.dataset.help); }
}, true);

// The step types: every definition file, tried a few times (step-types.js). What still did not
// load is said on the page, in the log and to the assistant, with a way to try again.
async function loadDefs() {
  // The Python core is in the app folder: python/manifest.json lists it relative to app/.
  // The definitions come in one file (tools/bundle_step_types.py, owner, 2026-12-24); one that is not in it, or all without it, one by one.
  const [man, bundle] = await Promise.all([retrying(() => fetchJSON("app/python/manifest.json")), fetchJSON("app/python/step-types.json").catch(() => null)]);
  const files = man.mounts.map((m) => m.src).filter((s) => /^steps\/[^/]+\/step\.json$/.test(s)).map((s) => `app/${s}`);
  let read = 0;
  if (!S.started) start.stage("steps", 0, files.length);
  const { byFile, failed } = await loadStepTypes(files, async (f) => bundle?.files?.[`${nameOfFile(f)}.json`] ?? fetchJSON(f).then((d) => { if (!S.started) start.stage("steps", ++read, files.length); return d; }), S.defFiles);
  S.defFiles = byFile;
  // Each module's explanation page (ⓘ, ROADMAP 7r) is the help.md next to its step.json.
  S.pageFile = Object.fromEntries([...byFile].filter(([, d]) => d.id).map(([f, d]) => [d.id, f.replace(/step\.json$/, "help.md")]));
  // The same list object stays: every pipeline of the model points to it (__defs).
  S.defs = Object.assign(S.defs ?? [], { failed });
  S.defs.splice(0, S.defs.length, ...byFile.values());
  if (S.started) loadPages(); // at the start boot() does it, after the first page is shown
  S.latest = latestDefs(S.defs);
  if (failed.length) log("ERROR", "app", `${notLoadedText(failed)} Choose Try again at the top of the page.`);
  renderDefsNote();
}
function renderDefsNote() {
  const failed = S.defs?.failed ?? [];
  let box = document.getElementById("defsnote");
  if (!failed.length) { box?.remove(); return; }
  if (!box) { box = document.createElement("div"); box.id = "defsnote"; box.className = "supportnote"; box.setAttribute("role", "alert"); document.getElementById("main")?.prepend(box); }
  box.innerHTML = `<p>${esc(notLoadedText(failed))} <button type="button">Try again</button></p>`;
  box.querySelector("button").onclick = (e) => { e.target.disabled = true; e.target.textContent = "Trying again…"; reloadDefs().catch((x) => { log("ERROR", "app", `The step types could not be loaded: ${x.message}`); renderDefsNote(); }); };
}
async function reloadDefs() {
  const before = (S.defs?.failed ?? []).map((f) => f.id);
  if (!before.length) return { loaded: [], not_loaded: [], text: "Every step type is loaded." };
  await loadDefs();
  const left = S.defs.failed.map((f) => f.id), loaded = before.filter((id) => !left.includes(id));
  const named = loaded.filter((id) => id !== ALL_TYPES).join(", ");
  const text = left.length ? notLoadedText(S.defs.failed) : `${named ? `Loaded now: ${named}. ` : ""}Every step type is loaded.`;
  if (loaded.length) { log("INFO", "app", named ? `Step types loaded now: ${named}.` : "The step types are loaded now."); render(); }
  announce(text);
  return { loaded, not_loaded: left, text };
}
// The trusted data hosts, tried a few times (owner, 2026-12-22: one failed request at the start
// left the list empty without a word, and every source was refused until a reload). While the
// list is missing no host is trusted; the next fetch of a source tries to load it again.
let trustedBusy = null;
const loadTrustedHosts = () => (trustedBusy ??= loadTrusted(() => fetchJSON("app/data/trusted_hosts.json"), retrying).then((r) => {
  S.trusted = r.hosts;
  S.hosts?.setTrusted(r);
  if (S.hostsAtLoad) S.hostsAtLoad = [...new Set([...S.hostsAtLoad, ...r.hosts])];
  return r;
}).finally(() => { trustedBusy = null; }));
async function boot() {
  appIsLoaded();
  start.stage("browser");
  applyTheme(localStorage.getItem("qs.theme") ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  await showSupport(); // A32: say at once what this browser cannot do
  if (S.support.level === "unsupported") return;
  try {
    await loadDefs();
  } catch (e) {
    log("ERROR", "app", `Cannot load the module definitions (${e.message}). Start with python python/tools/serve.py.`);
    S.defs = Object.assign([], { failed: [{ id: ALL_TYPES, file: "app/python/manifest.json", error: e.message }] });
    S.latest = [];
    renderDefsNote();
  }
  start.stage("sources");
  const trusted = await loadTrustedHosts();
  // A9b: the browser fetches sources itself, from trusted hosts and hosts the person added.
  // No server in between (owner, 2026-12-20): the old serve.py relay is gone.
  try { S.sources = await fetchJSON("app/data/sources.json"); } catch { S.sources = { sources: [], themes: [], provider_types: [], excluded: [] }; } // A9c
  S.hosts = createHosts({ trusted: trusted.hosts, problem: trusted.problem, ...(embed.on ? { doc: null } : {}) }); // on another website the visitor's cookie stays as it is
  if (trusted.problem) log("WARN", "data", listMissingText(trusted.problem));
  S.hostsAtLoad = S.hosts.all(); // what this page's Content-Security-Policy lets the browser reach
  if (S.hosts.added().includes("api.gdeltproject.org")) S.hosts.remove("api.gdeltproject.org"); // left by the news search, which is gone (owner, 2026-12-22)
  S.hosts.sync();
  // Local copies of referenced data (ADR-0022); off with localStorage qstudio.dataCache = "off".
  S.cache = localStorage.getItem("qs.dataCache") === "off" ? null : await openCache();
  S.hwMax = hardwareMaxSize();
  S.drafts = createDrafts((await opfsStore()) ?? localStore()); // A30: unsaved work kept per model
  start.stage("model");
  if (embed.on) { bootEmbed(); return; }
  S.booting = true; // opening at start-up keeps the stored results; opening a file later resets them
  const q = new URLSearchParams(location.search);
  try {
    const last = JSON.parse(localStorage.getItem("qs.workspace.last") || "null"), again = sessionStorage.getItem("qs.reopen"); // reloadHere
    sessionStorage.removeItem("qs.reopen");
    if (last?.large) last.text = await lastFile().then((f) => f?.get("open")) ?? "";
    S.ran = !!last?.ran && (!q.get("model") || last.source === `url ${modelPath(q.get("model"))}`);
    if (q.get("model") && last?.source === `url ${modelPath(q.get("model"))}` && last.edited) {
      // Same start link, and you changed the model since: keep your copy.
      openModelText(last.text, last.source, "", true, true);
      log("INFO", "model", "Your edited copy of this model was restored. Open the link from the Model page to start from the original again.");
    } else if (q.get("model")) await openFromURL(q.get("model"));
    else if (last?.edited) openModelText(last.text, last.source, "", true, true); // your own work
    else if (last?.ran || (last && again)) { // only run: open it again, an example in its latest version
      const url = /^url (.+)$/.exec(last.source)?.[1];
      await (url ? openFromURL(url) : Promise.reject()).catch(() => openModelText(last.text, last.source, "", true, false));
    }
    else openEmpty(true); // a new workspace has no tables (owner, 2026-12-17)
  } catch (e) {
    log("ERROR", "model", `Could not open the model: ${e.message}`);
    openEmpty(true);
  }
  S.booting = false;
  await refreshDrafts();
  await restoreResults();
  S.started = true; // ready for tools: the model is open and the last results are back
  // The plain address, with a dashboard as the last model: on the Model page, where another one can be chosen (owner, 2027-01-01). A reload keeps its page.
  const first = !q.get("model") && storyUI.startPage() === "#output" && storyUI.opensAsDashboard() ? "#model" : storyUI.startPage();
  if (!location.hash) history.replaceState(null, "", `${location.pathname}${location.search}${first}`); // start on Home (A4), or in the notebook when the model says so
  if (q.get("help")) openHelp(q.get("help")); // ?help=privacy: the landing page's links to Help (A26)
  checkVersion();
  endStart();
  route();
  storyUI.calcAlone();
  if (q.get("model")) orient(); // opened from a link to a model: say where you are
  refineHardware();
  loadPages();
}
// A model on another website (embed-page.js, ADR-0043): the file comes from that website, nothing
// is kept, the assistant is there only with ai="on", and the site owner chose what shows.
function bootEmbed() {
  const o = embed.options;
  let failed = "";
  if (o.theme !== "auto") applyTheme(o.theme);
  S.booting = true;
  try { openModelText(embed.text, embed.name); }
  catch (e) {
    failed = `the .qs file could not be opened: ${e.message}`;
    log("ERROR", "model", `Could not open the model: ${e.message}`);
    openEmpty(true);
    toast("This model could not be opened.");
  }
  // dashboard="on" for a model without a story: one with its charts, in this page only.
  if (o.dashboard === "on" && !failed) try { storyUI.startDashboard(); } catch (e) { log("INFO", "model", `No dashboard: ${e.message}.`); }
  S.booting = false;
  S.started = true;
  history.replaceState(null, "", embedStart());
  endStart();
  route();
  const why = o.run === "auto" ? storyUI.refusal() : null;
  if (why) log("INFO", "run", `Not calculated by itself: ${why}. The visitor starts it.`);
  document.body.classList.toggle("no-run", o.run === "off");
  document.body.classList.toggle("run-by-hand", o.run === "on" || !!why);
  if (o.run === "auto" && !why) S.auto = runPipeline("model", { auto: true }).finally(() => { S.auto = null; });
  else storyUI.calcAlone();
  if (S.auto && current() === "output") storyUI.draw(); // it says that it is calculating
  embed.opened(failed ? null : S.model.title, failed);
  if (o.ai === "on") refineHardware();
  loadPages();
}
// The page it opens with: the owner's choice, else the model's own (Home, or the notebook).
const embedStart = () => (embed.options.start === "default" ? storyUI.startPage() : embed.options.start === "all" ? "#" : `#${PAGES[embed.options.start]}`);
// A page without its icon on another website: the page it opened with stands there instead.
const embedPage = (m) => { const first = embedStart().slice(1) || "overview"; return embed.closed.has(m) ? first : m; };
// ------------------------------------------------------------ browser support (A32)
async function showSupport() {
  S.support = supportReport(await detectEnvAsync(window));
  const r = S.support, line = supportLine(r);
  log(r.level === "full" ? "INFO" : r.level === "limited" ? "WARN" : "ERROR", "browser", line || `${r.browser.label}: everything Quopt Studio needs is there`);
  if (embed.on && r.level === "limited") return; // the limits are about kept work, which is not there, and the assistant, which says so itself
  const sig = `${r.browser.label}|${r.missing.map((m) => m.feature).join(",")}`;
  if (!line || (r.level === "limited" && localStorage.getItem("qs.support.seen") === sig)) return;
  const box = document.createElement("div");
  box.className = `supportnote ${r.level}`;
  box.setAttribute("role", r.level === "unsupported" ? "alert" : "status");
  box.innerHTML = `<p>${esc(line)}</p><details><summary>What this means</summary><ul>${r.missing.map((m) => `<li><b>${esc(m.feature)}</b>: ${esc(m.effect)}</li>`).join("")}</ul>${r.works.length ? `<p>What works: ${esc(r.works.join("; "))}.</p>` : ""}</details>${r.level === "limited" ? `<button type="button" class="ghost">Got it</button>` : ""}`;
  box.querySelector("button")?.addEventListener("click", () => { localStorage.setItem("qs.support.seen", sig); box.remove(); });
  document.getElementById("main")?.prepend(box);
}
// Results of the last session for this model (results-store.js).
async function restoreResults() {
  const v = await loadResults(S.source);
  if (!v) return;
  for (const k of ["model", "analysis"]) {
    const wf = wfOf(k);
    const ids = new Set(wf?.steps.map((s) => s.id) ?? []);
    const st = v.stepState?.[k] ?? {};
    if (!v.results?.[k] || !Object.keys(st).every((id) => ids.has(id))) continue; // the pipeline changed since
    if (!S.edited && v.pipelines && v.pipelines[k] !== pipelineText(k)) continue; // the file was repaired since
    S.results[k] = v.results[k];
    learnColumns(k, stripPriv(wf), v.results[k]);
    S.stepState[k] = st;
  }
  if (!S.edited && (S.results.model || S.results.analysis)) { // the versions of the data these results were made with
    for (const [name, x] of Object.entries(v.versions ?? {})) {
      const e = S.model.data?.[name];
      if (e && e.source === x.source) Object.assign(e, x);
    }
    dataChanged();
  }
  if (S.results.model || S.results.analysis) log("INFO", "run", `Results of ${new Date(v.savedAt).toLocaleString()} restored from this computer; open the model file again to start afresh.`);
}
const pipelineText = (kind) => JSON.stringify(stripPriv(wfOf(kind) ?? null));
function keepResults() {
  const versions = Object.fromEntries(Object.entries(S.model.data ?? {}).filter(([, e]) => e.source && e.fingerprint)
    .map(([name, { source, fingerprint, bytes }]) => [name, { source, fingerprint, ...(Number.isInteger(bytes) ? { bytes } : {}) }]));
  saveResults(S.source, S.results, S.stepState, { pipelines: { model: pipelineText("model"), analysis: pipelineText("analysis") }, versions });
}

// Largest assistant size this computer can run (ADR-0017 budget, rough): the
// real check happens when a model loads. No language model is loaded here.
function hardwareMaxSize() {
  const mem = navigator.deviceMemory || 8;
  return !("gpu" in navigator) ? "XS" : mem >= 16 ? "M" : mem >= 8 ? "S" : "XS";
}

// ------------------------------------------------------------ model: open / save (7b)
function openModelText(text, source, baseDir = "", quiet = false, edited = false) {
  S.edited = edited;
  if (!S.booting) S.ran = false;
  rowReaders.clear(); // rows of the model before belong to its own datasets
  S.dirty = !!edited; // an edited copy (a restored draft) is unsaved work; a file just opened is not
  if (!S.booting) clearResults(); // opening a model file is the reset moment (owner, 2026-12-17)
  const { model, note } = parseModel(text);
  if (Array.isArray(model.notebook?.cells)) model.notebook.cells = model.notebook.cells.map(cellToKeep); // saved again, it holds no refused number
  model.analyses ??= [];
  if (!model.analyses.length) model.analyses.push({ id: "analysis", origin: "hand", pipeline: JSON.parse(JSON.stringify(model.pipeline)) });
  for (const w of [model.pipeline, ...model.analyses.map((a) => a.pipeline)]) w.__defs = S.defs;
  forgetUndo();
  S.model = model; S.source = source; S.baseDir = baseDir; S.openNote = note;
  S.setAside = edited ? null : source; // work kept for this model earlier stays on Home (keepDraft)
  // One tab edits a model (owner, 2026-12-21): claim it; another tab that edits it makes this one read-only.
  if (S.keepClaim) S.keepClaim = false;
  else { S.readOnly = false; S.claimReady = tabClaim.claim(source).then((r) => setReadOnly(!r.mine, "open")); }
  S.results = { model: null, analysis: null }; S.stepState = { model: {}, analysis: {} };
  S.colMem = {}; S.preview = null; S.previewError = null; repairs.reset();
  S.sel = { model: model.pipeline.steps.at(-1)?.id ?? null, analysis: model.analyses[0].pipeline.steps.at(-1)?.id ?? null };
  if (!S.booting) { // reset moment: the notebook starts again from the model's base notebook (owner, 2026-12-17)
    try { localStorage.removeItem(nbKey()); } catch { /* */ }
    S.suggest = null; S.cmdCtx = null;
  }
  S.cells = loadNotebook();
  S.cellsBefore = new WeakSet(S.cells); // from before this model was opened here
  chat.load(!S.booting);
  if (!S.booting) storyUI.opened();
  refreshCodeApprovals().catch(() => {}); // code steps approved on this computer before (A19)
  // Another model keeps the loaded language model (owner, 2026-12-19): the size is the
  // platform's, so it does not change with the model, and a loaded size stays.
  // The size of a loaded language model wins (owner, 2026-12-20: after another model the
  // app loaded M again while L was loaded, and Settings showed M).
  S.size = loadedSize() ?? deviceSize() ?? defaultSize();
  const errs = checkModel(model);
  errs.forEach((e) => log("ERROR", "model", e));
  if (note) log("INFO", "model", note);
  if (!quiet) log("INFO", "model", `Opened “${model.title}” from ${source}`);
  remember(edited);
  render();
  startTour(); // a model with a guided tour opens with it (A12)
  if (!S.booting && location.hash !== storyUI.startPage()) location.hash = storyUI.startPage(); // a model that is opened starts on its Home page (owner, 2026-12-18), or in the notebook when it says so
  if (!S.booting && !quiet) setTimeout(() => orient(), 0); // after the route to Home
  checkSources();
  warmUp(model);
}

// Warm up the first Python Worker while the user reads the model (owner, 2026-12-19: the
// first run of a small model spent most of its time starting Python and importing the
// statistics libraries). Only the step modules and code matter, not the data.
function warmUp(model) {
  if (S.noWarm || embed.on || document.visibilityState === "hidden") return;
  const steps = [model.pipeline, ...(model.analyses ?? []).map((a) => a.pipeline)].flatMap((w) => w.steps ?? []).map((x) => ({ module: x.module, code: x.params?.code }));
  const text = JSON.stringify({ steps });
  const go = () => ensurePool().then((pool) => pool.warm?.(text)).catch((e) => log("INFO", "workers", `warm-up skipped: ${e.message}`));
  (window.requestIdleCallback ?? setTimeout)(go, { timeout: 2000 });
}
// An empty model: no data, no steps. Data is added on the Data page or taken
// from another model file (.qs).
function openEmpty(quiet = false) {
  const m = newModel({ schema_version: "1.0", id: "new-model", title: "New model", steps: [] }, { id: "new-model", title: "New model" });
  openModelText(serializeModel(m), "new (not saved yet)", "", quiet, false);
}
function remember(edited = true) {
  if (S.readOnly) { if (!S.refusing) refuseEdit(); return; } // another tab edits this model: nothing changes here
  S.edited = edited; S.edits = (S.edits ?? 0) + 1;
  S.draftKept = keepDraft(); // open_draft and list_drafts wait for it
}
// ------------------------------------------------------------ one tab edits a model, one tab holds the assistant (owner, 2026-12-21)
// Another tab on the same model shows it read-only, with "Edit here"; the assistant
// runs in one tab, and another tab offers "Use it here" (tab-claim.js, gpu-budget.js).
const tabClaim = new ModelClaim({
  onLost: () => { setReadOnly(true, "lost"); log("WARN", "model", "Another tab now edits this model. This tab shows it read-only; choose “Edit here” to take it back."); announce("Another tab now edits this model. This tab is read-only."); },
  onFree: () => { reloadLatest().then(() => { setReadOnly(false, "free"); log("INFO", "model", "The tab that edited this model closed: you edit it here again, with its latest changes."); announce("You can edit this model here again."); }); },
});
// Changing tools that the tool undo does not take back: undo itself, and moving editing or the assistant between tabs.
const NO_UNDO = new Set(["undo", "redo", "take_over_editing", "use_assistant_here"]);
// Tools that do not change this model, or move to another one: allowed in a read-only tab.
const READ_ONLY_OK = new Set(["take_over_editing", "use_assistant_here", "open_model", "open_draft", "discard_draft", "undo", "redo"]);
const READ_ONLY_MSG = "This model is being edited in another Quopt Studio tab, so this tab shows it read-only. Edit it there, or choose “Edit here” (take_over_editing) to move editing to this tab.";
function setReadOnly(on, why = "") {
  const was = !!S.readOnly;
  S.readOnly = !!on;
  if (on && !was) S.roText = serializeModel(S.model);
  if (on && why === "open") log("INFO", "model", "This model is open for editing in another tab: read-only here. Choose “Edit here” to take it over.");
  document.body.classList.toggle("readonly", S.readOnly);
  renderTabNote();
}
// An edit in a read-only tab: put the model back as it was, and say why.
function refuseEdit() {
  S.refusing = true;
  try {
    const m = parseModel(S.roText).model;
    for (const k of MODEL_KEYS) { if (k in m) S.model[k] = m[k]; else delete S.model[k]; }
    S.model.pipeline.__defs = S.defs;
    for (const a of S.model.analyses ?? []) if (a.pipeline) a.pipeline.__defs = S.defs;
    renderPipelineMode("model"); renderPipelineMode("analysis"); renderOverviewFlow(); renderDataBlock(); // the results stay: nothing changed
    renderMode(current());
  } catch { /* nothing to put back */ } finally { S.refusing = false; }
  toast(READ_ONLY_MSG);
  log("WARN", "model", `Not changed: ${READ_ONLY_MSG}`);
}
// The other tab's latest changes (its draft), when this tab starts to edit.
async function reloadLatest() {
  const d = await S.drafts?.load(S.source).catch(() => null);
  if (d?.text && d.text !== serializeModel(S.model)) { S.keepClaim = true; S.readOnly = false; openModelText(d.text, d.source, S.baseDir, true, true); }
}
async function takeOverEditing() {
  if (!S.readOnly) return { editing: "here", text: "This tab already edits the model." };
  const r = await tabClaim.takeOver();
  if (!r.mine) throw new Error("the other tab did not let go of the model; close it, or try again");
  await reloadLatest();
  setReadOnly(false, "take");
  log("INFO", "model", "Editing moved to this tab, with the latest changes of the other tab; that tab is read-only now.");
  return { editing: "here", text: "Editing moved to this tab, with the latest changes; the other tab is read-only now." };
}
async function useAssistantHere() {
  if (assistant.where() !== "other tab") { S.aiElsewhere = false; renderTabNote(); askFailedAgain(); return { assistant: assistant.where(), text: assistant.where() === "here" ? "The assistant is already in this tab." : "No tab holds the assistant: the next question loads it here." }; }
  const ok = await assistant.takeOver();
  S.aiElsewhere = !ok; renderTabNote();
  if (!ok) throw new Error("the other tab did not let go of the assistant; close it, or try again");
  log("INFO", "assistant", "The assistant moved to this tab: the other tab unloaded its language model.");
  const again = askFailedAgain();
  return { assistant: "here", text: `The other tab let go of the assistant: ${again ? "your question runs again in this tab" : "the next question loads it in this tab"}.` };
}
// The question that failed because another tab held the assistant runs again by itself
// (owner, 2026-12-21), unless its cell is gone (deleted, or another model is open).
function askFailedAgain() {
  const f = S.failedAsk;
  if (!f || S.asking) return false;
  S.failedAsk = null;
  if (!S.cells.includes(f.cell)) return false;
  ask(f.q, f.obj);
  return true;
}
function tabStatus() {
  return { model: S.model?.title ?? null, editing: S.readOnly ? "another tab (read-only here)" : "this tab", read_only: !!S.readOnly,
    assistant: assistant.where(), web_locks: !!navigator.locks,
    text: `${S.readOnly ? "Another tab edits this model; read-only here (take_over_editing moves editing here)." : "This tab edits the model."} The assistant: ${assistant.where() === "other tab" ? "in another tab (use_assistant_here moves it here)" : assistant.where() === "here" ? "loaded in this tab" : "not loaded in any tab"}.` };
}
function renderTabNote() {
  let box = document.getElementById("tabnote");
  const ai = S.aiElsewhere && assistant.where() === "other tab";
  if (!S.readOnly && !ai && !S.gpuBlocked) { box?.remove(); return; }
  if (!box) { box = document.createElement("div"); box.id = "tabnote"; box.className = "supportnote"; box.setAttribute("role", "status"); document.getElementById("main")?.prepend(box); }
  box.innerHTML = [S.gpuBlocked ? `<p><b>The browser blocks the GPU, so the assistant cannot load.</b> The GPU stopped. Refresh this page yourself (F5, or ⌘R on a Mac); if that does not help, close the browser and open it again. The rest of the app keeps working.</p>` : "",
    S.readOnly ? `<p><b>Read-only in this tab.</b> This model is being edited in another Quopt Studio tab, so changes here are not kept. <button type="button" data-tn="edit">Edit here</button></p>` : "",
    ai ? `<p><b>The assistant is in another tab.</b> One tab holds it at a time, so two language models never share the GPU. <button type="button" data-tn="ai">Use it here</button></p>` : ""].join("");
  box.querySelector('[data-tn="edit"]')?.addEventListener("click", () => takeOverEditing().catch((e) => log("ERROR", "model", e.message)));
  box.querySelector('[data-tn="ai"]')?.addEventListener("click", () => useAssistantHere().catch((e) => log("ERROR", "assistant", e.message)));
}
// ------------------------------------------------------------ no work lost (A30)
// Unsaved changes are kept as a draft per model in the browser (drafts.js);
// saving the model as a file drops its draft. After a crash, a closed tab or
// opening another model, Home offers the unsaved work back.
// The open model, for the next start. ran: it was run here, so it comes back with its results, unchanged.
const lastFile = () => (S.lastFile ??= opfsStore("qs-last"));
async function keepLast() {
  if (S.readOnly || !S.model) return;
  const text = serializeModel(S.model), about = { source: S.source, edited: !!S.edited, ran: !!S.ran }, put = (x) => localStorage.setItem("qs.workspace.last", JSON.stringify(x));
  try { put({ text, ...about }); }
  catch { // too large for this storage (a model with counts of maps, for one): the text goes to the private file storage
    await lastFile().then((f) => f?.set("open", text)).then(() => put({ large: true, ...about })).catch(() => { /* full: a draft still keeps changes */ });
  }
}
// Reloads the page with the same model open, also one that was only opened (a new host needs a reload).
async function reloadHere() {
  if (!embed.on && !S.readOnly) { await keepLast(); try { sessionStorage.setItem("qs.reopen", "1"); } catch { /* private mode */ } }
  location.reload();
}
async function keepDraft() {
  await S.claimReady?.catch(() => null);
  if (S.readOnly || !S.model) return; // the tab that edits this model keeps its draft, not this one
  keepLast();
  if (!S.drafts) return;
  let r = { ok: true };
  if (S.setAside) { // opened afresh: the work kept for it before moves aside, never away
    const source = S.setAside;
    S.setAside = null; // once, also when another change is kept meanwhile
    S.asideDone = (S.asideDone ?? Promise.resolve()).then(() => S.drafts.setAside(source));
    r = await S.asideDone;
    if (!r.ok && S.source === source) S.setAside = source; // storage full: try again with the next change
  } else { await S.asideDone; if (S.setAside === S.source) return; } // not moved yet: do not write over it
  if (S.booting) return;
  if (r.ok && !S.dirty) { await S.drafts.drop(S.source); return refreshDrafts(); }
  if (r.ok) r = await S.drafts.save(S.source, { text: serializeModel(S.model), title: S.model.title ?? "", dirty: true });
  if (!r.ok && !S.storageWarned) {
    S.storageWarned = true;
    const msg = r.full
      ? "The browser's storage is full, so your latest changes are not kept here. Save the model as a file now (Model page, Save), then free space: Data page, local copies."
      : `Your changes cannot be kept in this browser (${r.error}). Save the model as a file (Model page, Save) before you close the tab.`;
    log("WARN", "storage", msg);
    announce(msg);
  } else if (r.ok) S.storageWarned = false;
  requestPersist();
}
// Ask once that the browser keeps this site's storage (cache, kept results, drafts).
let persistAsked = false;
async function requestPersist() {
  if (persistAsked || !navigator.storage?.persist) return;
  persistAsked = true;
  try {
    S.persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
    log("INFO", "storage", S.persisted ? "The browser keeps this site's storage: drafts, data copies and kept results stay when space runs low."
      : "The browser may clear this site's storage when space runs low. Save models as files to be sure.");
  } catch { S.persisted = false; }
}
async function refreshDrafts() {
  S.draftList = S.drafts ? (await S.drafts.list()).filter((d) => d.dirty) : [];
  if (current() === "home" && !S.booting) renderHome();
  return S.draftList;
}
async function openDraft(source) {
  await S.draftKept?.catch(() => null); // a change made just now is still being kept
  const aside = (await S.drafts?.list())?.find((x) => x.from === source); // the newest work set aside for this model
  const d = (await S.drafts?.load(source)) ?? (aside && await S.drafts.load(aside.source));
  if (!d) throw new Error(`no unsaved work kept for ${source}`);
  openModelText(d.text, d.from ?? d.source, "", false, true);
  if (d.from) S.setAside = d.from; // other work kept for the same model stays too
  S.dirty = true;
  remember();
  if (d.from) {
    await S.draftKept?.catch(() => null);
    if ((await S.drafts.load(d.from))?.text === serializeModel(S.model)) await S.drafts.drop(d.source); // kept as the open model now
    await refreshDrafts();
  }
  log("INFO", "model", `Unsaved work of “${d.title || d.source}” from ${d.savedAt?.slice(0, 16).replace("T", " ")} opened. Save it as a file to keep it for good.`);
  announce(`Unsaved work of ${d.title || "the model"} opened.`);
  location.hash = "#home";
  return { source: d.from ?? d.source, title: d.title, savedAt: d.savedAt };
}
async function discardDraft(source) {
  await S.drafts?.drop(source);
  log("INFO", "model", `Unsaved work of ${source} discarded.`);
  return refreshDrafts();
}
// Warn before the tab closes only when changes are not kept yet (a write
// under way, or storage that failed): kept drafts come back on Home.
window.addEventListener("beforeunload", (e) => {
  if (embed.on) return; // the visitor leaves another website
  if (S.dirty && (!S.drafts || S.drafts.kind === "none" || S.drafts.pending > 0 || S.drafts.lastError)) { e.preventDefault(); e.returnValue = ""; }
});
async function openExample(file) {
  const text = await fetchText(`workflows/examples/${file}`);
  openModelText(text, `example workflows/examples/${file}`, "");
}
function modelPath(u) {
  // The CSP allows only this server (ADR-0016): a model URL must be on it.
  // "../x" and "./x" are relative to this page (start links); other paths to the workspace root.
  const url = new URL(u, /^\.{1,2}\//.test(u) || /^[a-z]+:/i.test(u) || u.startsWith("/") ? location.href : WORKSPACE);
  if (url.origin !== location.origin) throw new Error("only models on this server can be opened (Content-Security-Policy, ADR-0016)");
  return decodeURIComponent(url.pathname).replace(decodeURIComponent(WORKSPACE.pathname), "");
}
async function openFromURL(u) {
  const rel = modelPath(u);
  const text = await fetchText(rel);
  // Data paths are relative to the workspace root (SPEC-004 §2), not to the model file.
  openModelText(text, `url ${rel}`, "");
}
function saveModel() {
  const text = serializeModel(S.model);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = `${S.model.id || "model"}.qs`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  log("INFO", "model", `Saved ${a.download} (${fmt.format(text.length)} bytes)`);
}
const sourceState = {}; // data name or "path:<file>" -> ok|missing|url|embedded
async function checkSources() {
  for (const k of Object.keys(sourceState)) delete sourceState[k];
  const data = S.model.data ?? {};
  for (const [name, d] of Object.entries(data)) {
    if (d.embedded) { sourceState[name] = "embedded"; continue; }
    if (/^https:/.test(d.source)) { sourceState[name] = "url"; continue; }
    if (isUpload(d.source)) { sourceState[name] = S.cache?.entry(d.source) ? "ok" : "missing"; continue; } // only in this browser: its name is never asked of the server (ADR-0044)
    try {
      const r = await fetch(new URL(runnable({ steps: [{ id: "x", params: { data: name } }] }, S.model, S.baseDir).steps[0].params.path, WORKSPACE), { method: "HEAD", cache: "no-cache" });
      sourceState[name] = r.ok ? "ok" : "missing";
    } catch { sourceState[name] = "missing"; }
  }
  // Plain workflows name files by path; check those too, once per path.
  const paths = new Set();
  for (const w of [S.model.pipeline, ...(S.model.analyses ?? []).map((a) => a.pipeline)])
    for (const st of w?.steps ?? []) if (typeof st.params?.path === "string" && !st.params.data) paths.add(st.params.path);
  for (const p of paths) {
    if (/^https:/.test(p)) { sourceState[`path:${p}`] = "url"; continue; }
    try {
      const r = await fetch(new URL(p, WORKSPACE), { method: "HEAD", cache: "no-cache" });
      sourceState[`path:${p}`] = r.ok ? "ok" : "missing";
    } catch { sourceState[`path:${p}`] = "missing"; }
  }
  const missing = Object.entries(sourceState).filter(([, v]) => v === "missing").map(([k]) => k.replace(/^path:/, ""));
  const el = $("model-missing");
  el.classList.toggle("hidden", !missing.length);
  el.title = missing.length ? `Not found on this server: ${missing.join(", ")}` : "";
  if (missing.length && missing.join() !== S.lastMissing) log("WARN", "data", `Data not found: ${missing.join(", ")}. The run will fail on the steps that read it.`);
  S.lastMissing = missing.join();
  renderDataBlock();
  if (current() === "model") renderModel();
  // Not under someone who is adding data: a redraw takes the focus and what was typed in the form.
  if (current() === "data" && !S.dataView.add) renderData();
}

// ------------------------------------------------------------ notebook (belongs to the user, ADR-0019)
const chat = createChat({ S, esc, log: (...a) => log(...a), ask: (...a) => ask(...a), goCell: (n) => goCell(n) });
// Questions the person chooses to share, about an unchanged example only (ADR-0051).
const fileHashes = new Map();
const sharing = createSharing({ S, offered: () => S.site.shareQuestions === true && !embed.on, log: (...a) => log(...a), languageModel: (z) => modelAt(z)?.id ?? null,
  fileHash: async (path) => { if (!fileHashes.has(path)) fileHashes.set(path, await sha256Hex(await fetchText(path))); return fileHashes.get(path); } });
const nbKey = () => `qs.notebook.${S.model?.id}`;
function loadNotebook() {
  // Cells saved before A6c carry the old answer fields; normCell reads them (ADR-0035).
  try { const t = localStorage.getItem(nbKey()); if (t) return JSON.parse(t).map(normCell).map(cellToKeep); } catch { /* */ }
  return JSON.parse(JSON.stringify(S.model?.notebook?.cells ?? [])).map(normCell).map(cellToKeep);
}
function saveNotebook() { sharing.settle(); chat.settle(); try { localStorage.setItem(nbKey(), JSON.stringify(S.cells.slice(0, 40))); } catch { /* */ } }

// ------------------------------------------------------------ routing
const current = () => { const m = (location.hash || "#").slice(1) || "overview"; const p = MODES.includes(m) ? m : "overview"; return embed.on ? embedPage(p) : p; };
function route() {
  const m = current();
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("on", v.id === `v-${m}`));
  document.body.classList.toggle("focus", m !== "overview");
  document.body.classList.toggle("nbopen", S.nbOpen && m !== "overview" && m !== "output");
  document.querySelectorAll("#rail a").forEach((a) => a.classList.toggle("on", a.dataset.m === (m === "analysis" ? "pipeline" : m))); // an answer's pipeline is part of Pipeline (owner, 2026-12-20)
  S.cmdCtx = null; S.ctxDismissed = "";
  $("spark").hidden = true;
  storyUI.applyView();
  renderMode(m);
  if (sidebarOn()) { renderCells($("nbs-cells"), true); renderSuggest(); $("nb-dot").classList.add("hidden"); }
  if (m === "overview") $("nb-dot").classList.add("hidden");
  paintCmd();
}
// The Notebook button: in the overview it brings the notebook block into view;
// in a work mode it opens or closes the notebook sidebar.
$("btn-nb").onclick = () => {
  const m = current();
  $("nb-dot").classList.add("hidden");
  if (m === "overview") { $("b-output").scrollIntoView({ block: "start", behavior: "smooth" }); return; }
  if (m === "output") { location.hash = "#"; return; }
  S.nbOpen = !S.nbOpen;
  if (!narrow()) localStorage.setItem("qs.nbside", S.nbOpen ? "on" : "off");
  route();
};
$("nbs-close").onclick = () => { S.nbOpen = false; if (!narrow()) localStorage.setItem("qs.nbside", "off"); route(); };
// On a narrow screen the notebook lies over the page: another page is chosen to be seen.
window.addEventListener("hashchange", () => { if (narrow()) S.nbOpen = false; });
$("rail").addEventListener("click", (e) => { if (narrow() && S.nbOpen && e.target.closest("a")?.dataset.m === current()) { S.nbOpen = false; route(); } });
window.addEventListener("hashchange", route);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && current() !== "overview" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && !storyUI.reader()) location.hash = "#";
});

function render() {
  $("model-title").textContent = S.model.title;
  document.title = `Quopt Studio — ${S.model.title}`;
  storyUI.applyView();
  renderOverview();
  renderMode(current());
}
function renderMode(m) {
  if (!S.model) return;
  queueMicrotask(paintCmd); // the selected step or dataset is the command bar's object
  if (m === "run") queueMicrotask(() => $("v-run").querySelector(".ph h1")?.setAttribute("data-ask", "run")); // ✦ on the run as a whole
  ({ home: renderHome, model: renderModel, prompt: renderPrompt, data: renderData, scenarios: renderScenarios, pipeline: () => renderPipelineMode("model"), analysis: () => renderPipelineMode("analysis"), output: renderOutput, log: renderLog, run: renderRunPage, overview: () => requestAnimationFrame(drawLinks) })[m]?.();
}

// ------------------------------------------------------------ home (start screen, ROADMAP A4)
// Three things to do (run, ask, explore), what is in the model as tiles, and the
// latest result. One colour per kind of object: data teal, pipeline blue,
// scenarios orange, notebook and assistant purple.
// The example questions on Home (A5b): made per model, each with the object it
// is about, so it is answered by a fixed route and never asks back.
// - every model: what it does (modelFacts);
// - a simulation: why its main variable changes (the why-analysis where the
//   model has one, else the run's chart facts);
// - a table model: the highest and lowest row of its main result (resultFacts);
// - a model with scenarios: how they differ from the base.
function mainVariable() {
  const m = S.model, want = m.assistant?.main_variable;
  const chart = m.pipeline?.steps?.find((x) => x.module === "viz.chart");
  const name = want ?? chart?.params?.primary?.[0];
  if (!name) return null;
  const lab = canExplain() ? whyLabels().find((l) => l.name === name)?.title : null;
  const ranLab = S.results.model?.tables?.[`${chart?.id}.labels`]?.rows?.find((r) => r[0] === name)?.[1];
  return { name, title: lab ?? ranLab ?? name, chart: chart?.id ?? null };
}
const isSimulation = () => (S.model?.pipeline?.steps ?? []).some((x) => /^sim\./.test(x.module));
function homeChips() {
  const m = S.model, steps = m?.pipeline?.steps ?? [];
  if (!steps.length) return [];
  const out = [{ q: ASK_DEFAULT.model(), obj: { type: "model", id: "model", label: m.title || "This model" } }];
  const mv = isSimulation() || !m.assistant?.main_result ? mainVariable() : null; // a table model with a named result gets the result chip
  if (mv) {
    const obj = { type: "chart", id: `chart:${mv.name}`, variable: mv.name, label: mv.title };
    out.push({ q: ASK_DEFAULT.chart(obj), obj, needsRun: !(canExplain() && whyLabels().some((l) => l.name === mv.name)) });
  } else {
    const r = resultTable(), obj = { type: "result", id: "result", label: "Main result" };
    out.push({ q: r ? `Which ${r.group} has the highest ${r.value}?` : ASK_DEFAULT.result(obj), obj, needsRun: true });
  }
  if (Object.keys(m.scenarios ?? {}).length) out.push({ q: ASK_DEFAULT.scenarios(), obj: { type: "scenarios", id: "scenarios", label: "Scenarios compared" }, needsRun: true });
  return [...storyUI.questions().slice(0, 3).map((x) => ({ q: x.question, obj: null, needsRun: true })), ...out]; // the questions of the maker first
}
// The main result of a table model: assistant.main_result ("step.output") or the
// last step's table with a text and a number column. Names come from the step
// definitions, so the chip can be written before the model has run.
function resultTable() {
  const m = S.model, steps = m.pipeline?.steps ?? [];
  const tables = S.results.model?.tables ?? {};
  const usable = (t) => t?.schema?.some((f) => f.type === "string") && t.schema.some((f) => f.type === "number") && t.num_rows > 1;
  // Without a named result: the last step (not a chart) whose result has a text and a number column.
  const pick = m.assistant?.main_result ?? (() => {
    for (const st of [...steps].reverse().filter((x) => x.module !== "viz.chart")) {
      const outs = findDef(S.defs, st.module, st.version)?.outputs?.map((o) => o.name) ?? ["data"];
      const k = outs.map((o) => `${st.id}.${o}`).find((x) => usable(tables[x]));
      if (k) return k;
    }
    const st = [...steps].reverse().find((x) => x.module !== "viz.chart");
    return st ? `${st.id}.data` : null;
  })();
  if (!pick) return null;
  const t = tables[pick];
  if (t) {
    // The value: the one the model names, the one its chart shows, the one it sorts by, else the first number.
    const nums = t.schema.filter((f) => f.type === "number" && !rx("^(?:{time_col}|code|id)$").test(f.name)).map((f) => f.name);
    const sid = pick.split(".")[0], st = steps.find((x) => x.id === sid);
    const hints = [m.assistant?.main_variable, ...steps.filter((x) => x.module === "viz.chart" && Object.values(x.inputs ?? {}).includes(pick)).flatMap((x) => x.params?.primary ?? []),
      ...(st?.module === "data.sort" ? (st.params?.by ?? []).map((b) => b.column) : [])];
    const g = t.schema.find((f) => f.type === "string"), v = { name: hints.find((h) => nums.includes(h)) ?? nums[0] };
    if (!v.name) return null;
    return g && v ? { key: pick, group: g.name, value: v.name, table: t } : null;
  }
  // Not run yet: the renames of a Select step say what the columns will be called.
  const st = steps.find((x) => x.id === pick.split(".")[0]);
  const cols = st?.module === "data.select" ? (st.params?.columns ?? []).filter((c) => c.keep !== false).map((c) => c.rename || c.column) : [];
  return cols.length >= 2 ? { key: pick, group: cols[0], value: cols[1], table: null } : null;
}
// For a model without a simulation: where its figures come from and what the
// pipeline does with them, so a why-question gets an honest answer (the figures
// are published data; causes are not in them) instead of a generic one.
function dataOriginNotes() {
  const m = S.model, notes = [];
  for (const [k, d] of Object.entries(m.data ?? {})) notes.push(`Data “${d.title || k}”: ${[d.description, d.attribution].filter(Boolean).join(" ")}`.trim());
  const steps = (m.pipeline?.steps ?? []).filter((x) => x.module !== "viz.chart").map((x) => `${stepLabel(x)} (${findDef(S.defs, x.module, x.version)?.title || x.module})`);
  if (steps.length) notes.push(`The pipeline only reads, selects and summarises these figures: ${steps.join(", ")}. It contains no model of causes, so a cause can only be named from outside the data.`);
  return notes;
}
function modelFacts() {
  const m = S.model, steps = m.pipeline?.steps ?? [];
  const notes = String(m.description || m.provenance?.notes || "").split(/(?<=\.)\s+/).filter(Boolean);
  const ds = Object.entries(m.data ?? {}).map(([k, d]) => d.title || k);
  const scen = Object.values(m.scenarios ?? {}).map((x) => x.title).filter(Boolean);
  const kinds = [...new Set(steps.map((x) => findDef(S.defs, x.module, x.version)?.title || x.module))];
  const text = `“${m.title || "This model"}”${notes.length ? `: ${notes.slice(0, 2).join(" ")}` : "."}`;
  const more = [
    ds.length ? `Data: ${ds.length} data source(s): ${ds.join("; ")}.` : "It has no data of its own.",
    `Pipeline: ${steps.length} step(s), with ${kinds.join(", ")}.`,
    scen.length ? `${scen.length} scenario(s): ${scen.join("; ")}.` : "No scenarios besides the base.",
    ...notes.slice(2, 5),
  ];
  return { text, notes: more, tables: { pipeline: pipelineTable("model") } };
}
// "Which region has the highest total, and how much is it?": it names the groups and the value of the main result, so the app
// knows the exact answer. The language model gets that with the question, and it stands above the model's words: size M named
// the region and left out the value (test/browser/prompt_build.mjs).
function asksMainResult(q) {
  const r = !isSimulation() && !WHY_RE.test(q) && rx("\\b{extreme}\\b").test(q) ? resultTable() : null;
  if (!r?.table) return false;
  const has = (words) => new RegExp(`\\b${words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/_/g, "[_ ]")}\\b`, "i").test(q);
  const other = r.table.schema.some((f) => f.name !== r.group && f.name !== r.value && has(f.name)); // it asks about another column
  return !other && has(r.group) && (has(r.value) || r.value.split(/[_ ]/).some((w) => w.length > 2 && has(w)));
}
async function askMainResult(c, q) {
  const facts = resultFacts();
  await askTables(c, q, `The main result of the model. ${facts.text}`, facts);
  if (c.answer && language(q).name === "English") c.lead = facts.text; // the app's sentence is English
}
function resultFacts() {
  if (isSimulation()) { // a simulation's result is its main variable over time, not a table of groups
    const mv = mainVariable();
    if (mv) return chartRunFacts({ type: "chart", id: `chart:${mv.name}`, variable: mv.name, label: mv.title });
  }
  const r = resultTable();
  if (!r?.table) {
    if (!S.results.model || S.results.model.errors) return { text: "The model has not run yet in this session. Run it first.", notes: [], tables: {} };
    // A run keeps only its last results: when the table went into a chart, the chart has the figures.
    const mv = mainVariable(), t = S.results.model.tables?.[`${mv?.chart}.series`];
    if (!t) return modelRunFacts();
    const f = chartRunFacts({ type: "chart", id: `chart:${mv.name}`, variable: mv.name, label: mv.title });
    return { ...f, tables: { [`${mv.chart}.series`]: { columns: t.schema.map((x) => x.name), rows: t.rows.slice(0, 40), num_rows: t.num_rows }, ...f.tables } };
  }
  const t = r.table, gi = t.schema.findIndex((f) => f.name === r.group), vi = t.schema.findIndex((f) => f.name === r.value);
  const rows = t.rows.filter((x) => Number.isFinite(Number(x[vi])) && x[vi] !== null);
  if (!rows.length) return { text: `${r.value} has no values in the result.`, notes: [], tables: {} };
  const hi = rows.reduce((a, b) => (Number(b[vi]) > Number(a[vi]) ? b : a)), lo = rows.reduce((a, b) => (Number(b[vi]) < Number(a[vi]) ? b : a));
  const step = S.model.pipeline.steps.find((x) => x.id === r.key.split(".")[0]);
  const n = (x) => fmt.format(Number(x));
  return {
    text: `${hi[gi]} has the highest ${r.value} (${n(hi[vi])}) and ${lo[gi]} the lowest (${n(lo[vi])}), of ${rows.length} ${r.group === r.group.toLowerCase() ? r.group : r.group.toLowerCase()} values in “${step ? stepLabel(step) : r.key}”.`,
    notes: [`The difference is ${n(Number(hi[vi]) - Number(lo[vi]))}${Number(lo[vi]) > 0 ? `; the highest is ${n(Number(hi[vi]) / Number(lo[vi]))} times the lowest` : ""}.`],
    tables: { [r.key]: { columns: t.schema.map((f) => f.name), rows: t.rows.slice(0, 40), num_rows: t.num_rows } },
  };
}
// Unsaved work of other models, kept in this browser (A30).
function draftCard() {
  const other = (S.draftList ?? []).filter((d) => d.source !== S.source);
  if (!other.length) return "";
  const when = (s) => (s ? new Date(s).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
  return `<section class="home-drafts" aria-labelledby="drafts-h"><h2 class="small-h" id="drafts-h">Unsaved work kept in this browser</h2><ul class="drafts">${other.map((d) =>
    `<li><b>${esc(d.title || d.source)}</b> <span class="small muted">changed ${esc(when(d.savedAt))}</span>
      <button class="hbtn" data-draft-open="${esc(d.source)}" aria-label="Open the unsaved work of ${esc(d.title || d.source)}">Open</button>
      <button class="linkbtn" data-draft-drop="${esc(d.source)}" aria-label="Discard the unsaved work of ${esc(d.title || d.source)}">Discard</button></li>`).join("")}</ul></section>`;
}
function renderHome() {
  const v = $("v-home");
  if (!v || !S.model) return;
  const m = S.model, steps = m.pipeline?.steps ?? [];
  const probs = problemsOf("model"), nProb = Object.keys(probs).length;
  const rows = pipelineRows(steps), widest = Math.max(0, ...rows.map((r) => r.length));
  const ds = datasetsOfModel();
  const kinds = { sdmx: 0, embedded: 0, remote: 0, file: 0 };
  for (const d of ds) kinds[m.data?.[d.name]?.sdmx ? "sdmx" : d.embedded ? "embedded" : d.url ? "remote" : "file"]++;
  const dsSub = [kinds.sdmx && `${kinds.sdmx} SDMX`, kinds.remote && `${kinds.remote} on the web`, kinds.file && `${kinds.file} file${kinds.file > 1 ? "s" : ""}`, kinds.embedded && `${kinds.embedded} in the model`].filter(Boolean).join(", ") || "no data yet";
  const scen = Object.keys(m.scenarios ?? {}).length;
  const runs = S.cells.filter((c) => c.kind === "run").length, answers = S.cells.filter((c) => c.kind === "ask").length;
  const res = S.results.model, cached = res?.report?.steps?.filter((x) => x.cached).length ?? 0;
  const runText = !steps.length ? "There are no steps yet. Add data and a step first." : nProb ? `${nProb === 1 ? "1 step has a problem" : `${nProb} steps have problems`}. Fix ${nProb === 1 ? "it" : "them"} in the pipeline first.`
    : `Runs ${steps.length} step${steps.length > 1 ? "s" : ""}${scen ? ` and ${scen} scenario${scen > 1 ? "s" : ""}` : ""}.${cached ? ` ${cached} come from the cache.` : ""} The result lands in the notebook.`;
  const desc = m.description || m.provenance?.notes || "";
  const chips = homeChips();
  const last = S.cells.find((c) => c.kind === "run" && !c.errors);
  v.innerHTML = `<div class="home">
    <section class="home-head"><div class="eyebrow">Model · version ${esc(String(m.version ?? 1))}${S.dirty ? " · unsaved changes" : ""}</div>
      <h1>${esc(m.title || "Untitled model")}</h1>${desc ? `<p>${esc(desc.length > 320 ? `${desc.slice(0, 317)}…` : desc)}</p>` : ""}</section>
    <section><h2>What do you want to do?</h2><div class="home-cards">
      <div class="hcard run${nProb || !steps.length ? " off" : ""}"><span class="hic" aria-hidden="true">▶</span><h3>Run the model</h3><p>${esc(runText)}</p>
        ${nProb ? `<a class="hbtn" href="#pipeline">Show the problem${nProb > 1 ? "s" : ""}</a>` : `<button class="hbtn" id="home-run"${steps.length ? "" : " disabled"}>Run model</button>`}${tourOf() && !S.tour ? ` <button id="home-tour">Take the tour: ${esc(tourOf().title ?? "")}</button>` : ""}</div>
      <div class="hcard ask"><span class="hic" aria-hidden="true">✦</span><h3>Ask a question</h3><p>Ask in plain language. The answer names the steps and data it came from.</p>
        <div class="hchips">${chips.map((ch, i) => `<button class="hchip" data-chip="${i}">${esc(ch.q)}</button>`).join("")}</div></div>
      <a class="hcard explore" href="#pipeline"><span class="hic" aria-hidden="true">⇣</span><h3>Explore the pipeline</h3><p>See every step: what goes in, what it does and what comes out. Edit a step with form fields; ⓘ explains the theory.</p><span class="hlink">Open pipeline →</span></a>
    </div></section>
    ${draftCard()}
    <section><h2 class="small-h">In this model</h2><div class="home-tiles">
      <a class="tile data" href="#data"><span class="tl">Data</span><span class="tn">${ds.length}</span><span class="ts">${esc(dsSub)}</span></a>
      <a class="tile pipe${nProb ? " bad" : ""}" href="#pipeline"><span class="tl">Steps</span><span class="tn">${steps.length}</span><span class="ts">${nProb ? `<span class="errsign">!</span>${nProb} with a problem` : steps.length ? `all valid${widest > 1 ? ` · up to ${widest} side by side` : ""}` : "none yet"}</span></a>
      <a class="tile scen" href="#scenarios"><span class="tl">Scenarios</span><span class="tn">${scen + 1}</span><span class="ts">${scen ? `base and ${scen} more` : "base only · add a variant on the Data page"}</span></a>
      <a class="tile nb" href="#output"><span class="tl">Notebook</span><span class="tn">${S.cells.length}</span><span class="ts">${runs} run${runs === 1 ? "" : "s"}, ${answers} answer${answers === 1 ? "" : "s"}</span></a>
    </div></section>
    ${last ? `<section class="home-last"><div><span class="small muted">Latest result · ${esc(last.at ?? "")}</span><b>${esc(last.title ?? "Model run")}</b>${last.text ? `<span class="small">${esc(String(last.text).slice(0, 200))}</span>` : ""}</div><a href="#output">Open in notebook →</a></section>` : ""}
    ${last ? `<section class="home-rail" aria-label="Worth asking"><div class="suggest" id="home-suggest"></div></section>` : ""}
  </div>`;
  renderSuggest(); // the Worth-asking rail next to the latest result (A4, A11)
  $("home-tour")?.addEventListener("click", () => { startTour(true); saveTour(); renderHome(); $("tour")?.querySelector(".tour-title")?.focus(); });
  $("home-run")?.addEventListener("click", () => runPipeline("model").then(() => { if (current() === "home") renderHome(); }));
  v.querySelectorAll("[data-draft-open]").forEach((b) => (b.onclick = () => openDraft(b.dataset.draftOpen).catch((e) => log("ERROR", "model", e.message))));
  v.querySelectorAll("[data-draft-drop]").forEach((b) => (b.onclick = () => discardDraft(b.dataset.draftDrop)));
  v.querySelectorAll("[data-chip]").forEach((b) => (b.onclick = async () => {
    const ch = chips[Number(b.dataset.chip)];
    location.hash = "#output";
    // A chip about results first runs the model when there is no run yet, so it never answers "run it first".
    if (ch.needsRun && !S.cells.some((x) => x.kind === "run" && !x.errors && x.pipeline !== "analysis")) await runPipeline("model");
    ask(ch.q, ch.obj);
  }));
}

// ------------------------------------------------------------ settings menu (A4)
// Size, theme and text mode in one menu; Escape or a click elsewhere closes it.
// Data hosts (A9b, ADR-0038 T6): the trusted ones and the ones you added.
function renderHostSettings() {
  const el = $("set-hosts");
  if (!el || !S.hosts) return;
  // The hosts of web search are switched under Web search, so they are not listed twice.
  const web = webOn() ? webHosts() : [], added = S.hosts.added().filter((h) => !web.includes(h));
  el.innerHTML = `<span class="setlbl">Data hosts</span>
    <span class="small muted">Sources the browser may read from directly. ${S.hosts.problem ? esc(listMissingText(S.hosts.problem)) : `Trusted: ${esc(S.hosts.trusted.join(", ") || "none")}.`}</span>
    ${added.length ? `<ul class="hostlist">${added.map((h) => `<li><span class="mono">${esc(h)}</span> <button data-hostrm="${esc(h)}" aria-label="Remove host ${esc(h)}">Remove</button></li>`).join("")}</ul>` : ""}
    <div class="hostadd"><input id="host-new" placeholder="data.example.org" aria-label="Add a data host" size="18"><button id="host-add">Add</button></div>
    <span class="small" id="host-msg" role="status"></span>`;
  $("host-add").onclick = () => {
    const h = $("host-new").value.trim();
    if (!window.confirm(`Add ${h} as a data host?\n\nThe browser may then fetch data from it. The address of every request (with its filters) is sent to that host. Only add hosts you trust.`)) return;
    const r = addDataHost(h);
    $("host-msg").textContent = r.ok ? `${r.host} added. Reload the page to use it.` : r.problem;
    if (r.ok) renderHostSettings();
  };
  el.querySelectorAll("[data-hostrm]").forEach((b) => (b.onclick = () => { removeDataHost(b.dataset.hostrm); renderHostSettings(); }));
}
function addDataHost(host) {
  const r = S.hosts.add(host);
  if (r.ok && !r.already) log("INFO", "data", `Data host ${r.host} added in this browser. It is used after a reload of the page.`);
  return r;
}
function removeDataHost(host) {
  const list = S.hosts.remove(host);
  log("INFO", "data", `Data host ${host} removed from this browser.`);
  return list;
}
function setSettings(open, focusBack = false) {
  if (open) { renderHostSettings(); renderWebSources(); renderDataSources(); }
  $("settings").hidden = !open;
  $("btn-settings").setAttribute("aria-expanded", String(open));
  if (open) $("settings").querySelector("button:not([disabled])")?.focus();
  else if (focusBack) $("btn-settings").focus();
}
$("btn-settings").onclick = () => setSettings($("settings").hidden);
$("settings").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); setSettings(false, true); } });
document.addEventListener("click", (e) => { if (!$("settings").hidden && !e.target.closest(".settings-wrap")) setSettings(false); });

// ------------------------------------------------------------ theme
function applyTheme(t) {
  document.body.classList.toggle("dark", t === "dark");
  $("btn-theme").textContent = t === "dark" ? "Light" : "Dark";
}
$("btn-theme").onclick = () => { const t = document.body.classList.contains("dark") ? "light" : "dark"; localStorage.setItem("qs.theme", t); applyTheme(t); };

// ------------------------------------------------------------ overview
function renderOverview() {
  // prompt
  document.querySelectorAll("#sizes button").forEach((b) => {
    b.classList.toggle("on", b.dataset.s === S.size);
    const off = sizeOff(b.dataset.s);
    b.disabled = !!off;
    const warn = S.gate?.sizes?.[b.dataset.s]?.warn;
    b.title = off || (b.dataset.s === recommendedText() ? "Recommended for this computer" : warn ? `You can try it. ${warn[0].toUpperCase()}${warn.slice(1)}.` : "");
  });
  $("sizes-can").innerHTML = SIZES.map((z) => `<li><b>${z}</b> ${esc(abilityOf(modelAt(z)))} ${esc(scoreOf(modelAt(z)))}.</li>`).join("");
  $("sizes-rec").textContent = `Recommended for this computer: ${recommendedText()}.`;
  $("sizes").title = "Assistant size: decides what the assistant may do; it belongs to this computer, not to the model";
  renderDataBlock();
  renderOverviewFlow();
  renderNotebooks();
  paintCmd();
  paintLlm();
  renderLogBar();
  requestAnimationFrame(drawLinks);
}

// ------------------------------------------------------------ assistant (ROADMAP 7g)
// The language model loads on the first question that needs it, with a
// progress bar while it loads and is prepared; the bar hides afterwards
// (owner, 2026-12-17). The tests use the real language model (test/browser/llm_e2e.mjs).
const assistant = new Assistant({ log: (level, msg) => log(level, "assistant", msg), progress: showBar });
// Another tab took the assistant ("Use it here" there): this tab offers it back.
assistant.onMoved = () => { S.llm = { state: "idle", text: "" }; paintLlm(); S.aiElsewhere = true; renderTabNote(); };
assistant.onSpeed = (id, tps) => onSpeed(id, tps); // size gate: the measured writing speed (size-gate.js)
// ?ctx=8192: another context window for the language model on this page (measuring, llm/context-budget.js).
// ?stall=4: seconds without progress before the language model loads again by itself (the regression test).
{ const n = Number(new URLSearchParams(location.search).get("stall")); if (n >= 1 && n <= 600) assistant.llm.stallMs = n * 1000; }
// ?reset=1: seconds of rest for the GPU between two models (the regression test).
{ const n = Number(new URLSearchParams(location.search).get("reset")); if (n > 0 && n <= 60) assistant.llm.resetMs = n * 1000; }
{ const n = Number(new URLSearchParams(location.search).get("ctx")); if (Number.isInteger(n) && n >= 1024 && n <= 32768) assistant.contextOverride = n; }
// A load nobody asked for (at start, or because the assistant was opened) shows no bar, only the size
// next to the command bar, until a question waits for it (owner, 2026-12-28).
let barNow = null;
function showBar(p) {
  barNow = p;
  if (S.quietLoad && !S.asking) p = null;
  for (const id of ["llm-bar", "pr-bar"]) {
    const el = $(id);
    if (!el) continue;
    el.hidden = !p;
    if (!p) continue;
    el.querySelector(".lbtext").textContent = `${p.phase === "load" ? "Step 1 of 2 · " : "Step 2 of 2 · "}${p.label}`;
    const pct = Math.round(((p.phase === "load" ? 0 : 0.7) + (p.phase === "load" ? 0.7 : 0.3) * Math.min(1, p.frac ?? 0)) * 100);
    el.querySelector(".lbtrack i").style.width = `${pct}%`;
  }
}
// Speeds measured on this computer, per size (tokens per second while writing).
function readSpeeds() {
  if (S.speedOverride) return S.speedOverride;
  try { return JSON.parse(localStorage.getItem("qs.speed") ?? "{}") ?? {}; } catch { return {}; }
}
// A size that did not fit in the GPU memory is remembered on this computer for 14 days
// (closing other programs may make room later); within this visit S.noRoom holds it too.
const GPU_FAIL_DAYS = 14;
function gpuFailNote() {
  try { const x = JSON.parse(localStorage.getItem("qs.gpuFail") ?? "null"); return x && SIZES.includes(x.size) && Date.now() - x.at < GPU_FAIL_DAYS * 864e5 ? x : null; } catch { return null; }
}
const gpuFail = () => gpuFailNote()?.size ?? null;
function rememberGpuFail(size, crashed = false) {
  const old = gpuFail();
  if (old && SIZES.indexOf(old) <= SIZES.indexOf(size)) return;
  try { localStorage.setItem("qs.gpuFail", JSON.stringify({ size, at: Date.now(), ...(crashed ? { crashed } : {}) })); } catch { /* private mode */ }
}
// A size a person picked on this computer; any other size is the app's own choice.
const personChose = (size) => (S.sizeChosen && S.size === size) || keptSize() === size;
function keptSize() {
  try { const v = localStorage.getItem("qs.size"); return SIZES.includes(v) ? v : null; } catch { return null; }
}
// Size XL is gone (owner, 2026-12-24): in the tests it answered no better than the size below it and took twice as
// long. A browser that kept it (or its speed) uses the recommended size without a notice, and
// removes the 6 GB of weights. The other notes about a size (qs.gpuFail, qs.gpuTry, qs.gpuTries)
// skip a size that does not exist.
const GONE = { L: "L no longer exists; the language model it had is now size M", XL: "XL no longer exists; M is the largest size" };
function dropXL() {
  try {
    const kept = localStorage.getItem("qs.size") === "XL";
    const { XL, ...speeds } = JSON.parse(localStorage.getItem("qs.speed") ?? "{}") ?? {};
    if (!kept && XL === undefined) return;
    if (kept) localStorage.removeItem("qs.size");
    if (XL !== undefined) localStorage.setItem("qs.speed", JSON.stringify(speeds));
  } catch { return; } // private mode
  pruneWeights(globalThis.caches, llmConfig.models)
    .then((r) => { if (r.removed.length) log("INFO", "assistant", `${r.removed.length} file(s) of language models this version no longer uses were removed from the browser's cache.`); })
    .catch((e) => log("WARN", "assistant", `Old language model files could not be removed: ${e.message}`));
}
const modelAt = (z) => modelForSize(z).model;
// Its name ("Gemma 4 E4B"), from the labels in config.js.
const modelName = (m) => /· (.+?)(?: \(|:)/.exec(m?.label ?? "")?.[1] ?? "";
// Since 2026-12-26 (owner) Gemma 4 12B is size M; it was L. Qwen3 8B, the old M, is gone: S answers better and
// faster. A browser that kept L goes on with M and its measured speed. One that kept the old M forgets
// that choice and starts with the recommended size, because the new M takes 1.7 GB more of the graphics
// card. qs.sizeM holds the model M was here last, so this happens once, also when there is a new L later.
function renameSizes() {
  try {
    const id = modelAt("M").id;
    if (localStorage.getItem("qs.sizeM") === id) return false;
    const sameL = localStorage.getItem("qs.sizeL") === id; // until 2026-12-24 L was Qwen3.5 9B
    const size = localStorage.getItem("qs.size"), speeds = JSON.parse(localStorage.getItem("qs.speed") ?? "{}") ?? {};
    if (size === "L") localStorage.setItem("qs.size", "M");
    else if (size === "M") localStorage.removeItem("qs.size");
    if (speeds.L !== undefined || speeds.M !== undefined) {
      const { L, M, ...rest } = speeds; // eslint-disable-line no-unused-vars
      localStorage.setItem("qs.speed", JSON.stringify(sameL && L !== undefined ? { ...rest, M: L } : rest));
    }
    // What failed or stopped the GPU: a note on L is one on M now. One on the old M goes, but where that
    // did not fit (qs.gpuFail) the new M does not either.
    for (const k of ["qs.gpuFail", "qs.gpuTry", "qs.gpuTries", "qs.gpuCrash"]) {
      const x = JSON.parse(localStorage.getItem(k) ?? "null");
      if (x?.size === "L") localStorage.setItem(k, JSON.stringify({ ...x, size: "M" }));
      else if (x?.size === "M" && k !== "qs.gpuFail") localStorage.removeItem(k);
    }
    localStorage.removeItem("qs.sizeL");
    localStorage.setItem("qs.sizeM", id);
    return true;
  } catch { return false; } // private mode
}
// Since 2026-12-24 (owner) XS, S and M (then L) are other language models: Gemma 4 E2B, E4B and 12B. A browser
// that used such a size forgets the speed of the old model and removes its files, without a notice
// (owner, 2026-12-24). Where a download does not fit in the browser's storage, the
// recommended size is used.
// qs.sizeXS and qs.sizeS hold the model a size was here last.
const BEFORE = { XS: "Qwen3 1.7B", S: "Qwen3 4B" };
const changedText = () => `Since 26 December 2026: S is the default size; M is ${modelName(modelAt("M"))}, which was size L; Qwen3 8B, the old M, is gone, and so is size L. Since 24 December 2026: ${Object.keys(BEFORE).map((z) => `${z} is ${modelName(modelAt(z))}, before that ${BEFORE[z]}`).join("; ")}`;
function sizesWereOther() {
  const out = [];
  for (const z of Object.keys(BEFORE)) {
    try {
      const id = modelAt(z).id;
      if (localStorage.getItem(`qs.size${z}`) === id) continue;
      const { [z]: speed, ...speeds } = JSON.parse(localStorage.getItem("qs.speed") ?? "{}") ?? {};
      const kept = localStorage.getItem("qs.size") === z;
      if (speed !== undefined) localStorage.setItem("qs.speed", JSON.stringify(speeds));
      localStorage.setItem(`qs.size${z}`, id);
      out.push({ z, kept });
    } catch { /* private mode */ }
  }
  return out;
}
// A size is not kept where it cannot be used; the files of the old models go.
function moveSizes(was, quota) {
  for (const { z, kept } of was) {
    const small = !!quota && modelAt(z).downloadGB * 1e9 > quota * 0.9;
    if (kept && (sizeOff(z) || small)) try { localStorage.removeItem("qs.size"); } catch { /* private mode */ }
  }
  pruneWeights(globalThis.caches, llmConfig.models)
    .then((r) => { if (r.removed.length) log("INFO", "assistant", `${r.removed.length} file(s) of language models this version no longer uses were removed from the browser's cache.`); })
    .catch((e) => log("WARN", "assistant", `Old language model files could not be removed: ${e.message}`));
}
// Failed attempts in a row of the size a person picked, also over reloads: loading or writing
// may take the page down. An answered question or a new choice starts again at zero.
function countTry(size) {
  let n = S.tries?.size === size ? S.tries.n : 0;
  try { const x = JSON.parse(localStorage.getItem("qs.gpuTries") ?? "null"); if (x?.size === size) n = Math.max(n, x.n); } catch { /* private mode */ }
  S.tries = { size, n: n + 1 };
  try { localStorage.setItem("qs.gpuTries", JSON.stringify(S.tries)); } catch { /* private mode */ }
  return n + 1;
}
function clearTries() {
  S.tries = null;
  try { localStorage.removeItem("qs.gpuTries"); } catch { /* private mode */ }
}
// The size the app itself would use: never above what is recommended or fits in the storage.
const recommended = () => SIZES[Math.min(SIZES.indexOf(S.gate?.estimate ?? "XS"), SIZES.indexOf(S.sizeFit ?? "M"))];
// A graphics card with 1 GB: no language model by itself, only the default prompts and commands
// (owner, 2026-12-23). A size a person picks is tried as on any computer. The reason, or "".
const modelOff = () => S.declined || (S.sizeEst?.noModel && !S.sizeChosen && !keptSize() ? "No language model in this browser: this computer's graphics card has 1 GB of memory, too little to load one by itself. The fixed questions and commands work without it. To try one anyway, choose a size in the assistant's size menu." : "");
assistant.modelOff = modelOff;
const modelHere = () => !!assistant.gpuInfo?.ok && !modelOff();
const recommendedText = () => (S.sizeEst?.noModel ? "no language model" : recommended());
// A size failed on the GPU: no room, or the GPU stopped (owner, 2026-12-22). The app's own
// choice goes one size lower at once, and so does any size that made the GPU stop: a second stop
// makes Chrome block the GPU for this site (owner, 2026-12-23). A size a person picked that has no
// room is tried again, and after TRIES
// attempts the app says that the GPU is not powerful enough and goes back to the recommended
// size. Returns the size to use now: the same one (try again), a smaller one, or null (XS failed).
function gpuFailed(size, crashed, detail) {
  const i = SIZES.indexOf(size), chosen = personChose(size);
  const what = crashed ? "made the GPU stop" : "does not fit in this computer's GPU memory";
  if (chosen) {
    const n = crashed ? TRIES : countTry(size);
    if (n < TRIES) { log("WARN", "assistant", `size ${size} ${what} (${detail}); attempt ${n} of ${TRIES}, trying again`); return size; }
    clearTries();
    // XS stays chosen: without the choice the app would go on with a larger size (2026-12-25).
    if (i > 0) { S.sizeChosen = false; try { localStorage.removeItem("qs.size"); } catch { /* private mode */ } }
  }
  if (i === 0) { S.noAutoLoad = true; log("WARN", "assistant", `XS, the smallest size, ${what} (${detail})`); return null; }
  rememberGpuFail(size, crashed); applyGate();
  const next = recommended();
  if (modelOff()) {
    const msg = `This computer's GPU is not powerful enough for size ${size}: it ${crashed ? "made the GPU stop" : `failed ${TRIES} times`}. The assistant goes on without a language model.`;
    S.size = next; toast(msg); announce(msg); log("WARN", "assistant", msg);
    return null;
  }
  S.size = next;
  log("WARN", "assistant", `size ${size} ${what} (${detail}); loading ${next} instead`);
  if (chosen) {
    const msg = `This computer's GPU is not powerful enough for size ${size}: it ${crashed ? "made the GPU stop" : `failed ${TRIES} times`}. The assistant goes back to ${next}, the recommended size.`;
    toast(msg); announce(msg); log("WARN", "assistant", msg);
  }
  return next;
}
function noteCrash(size, how) {
  S.gpuCrash = { size, how, at: new Date().toISOString() };
  try { localStorage.setItem("qs.gpuCrash", JSON.stringify(S.gpuCrash)); } catch { /* private mode */ }
}
function lastGpuCrash() {
  try { return S.gpuCrash ?? JSON.parse(localStorage.getItem("qs.gpuCrash") ?? "null"); } catch { return null; }
}
// The GPU stopped (llm-client.js). At work: decided here, so that also a job whose error nobody
// shows counts; whoever waits for the answer asks nextAfter(). Not at work (sleep, a driver
// update, another program): the same size loads again when needed.
assistant.onGpuLost = ({ size, busy, blocked = false, reason, message }) => {
  const detail = `${reason}${message ? `: ${message.slice(0, 120)}` : ""}`;
  if (busy && size) { noteCrash(size, "gpu"); const next = gpuFailed(size, true, detail); S.afterLoss = blocked ? null : { size, next }; S.reload = true; renderOverview(); return; }
  S.llm = { state: "idle", text: "not loaded" };
  // Loads again at once (owner, 2026-12-22), not over and over: a second loss within ten minutes waits for a question.
  const again = !S.asking && !(S.idleLoss && Date.now() - S.idleLoss < 6e5);
  S.idleLoss = Date.now();
  log("WARN", "assistant", `the GPU stopped while the assistant was not at work (${detail}); ${size ?? "the language model"} loads again ${again ? "now" : "at the next question"}`);
  paintLlm();
  if (again) { noteReload("the GPU stopped"); preload(S.size); }
};
// The last time the language model loaded again by itself, for read_assistant_size.
function noteReload(why) { S.autoReload = { why, at: new Date().toISOString() }; }
assistant.onReloading = noteReload;
// The browser blocks the GPU: said on the page until it gives it again. It may do so by itself
// after a while, so the page looks every 15 seconds and then loads the language model.
let blockTimer = null;
function setGpuBlocked(on) {
  if (!!S.gpuBlocked === on) return;
  S.gpuBlocked = on;
  clearInterval(blockTimer);
  renderTabNote();
  if (!on) return;
  announce("The browser blocks the GPU. Refresh the page yourself to use the assistant again.");
  blockTimer = setInterval(async () => {
    if (document.hidden || S.llm.state === "loading" || S.asking || !(await assistant.gpuFree().catch(() => false)) || !S.gpuBlocked) return;
    setGpuBlocked(false);
    log("INFO", "assistant", "the browser gives the GPU again");
    noteReload("the browser gave the GPU back");
    if (assistant.gpuInfo?.ok === false) { assistant.gpuInfo = null; await refineHardware(); }
    if (!assistant.modelId) preload(S.size);
  }, 15000);
}
assistant.onGpuBlocked = () => setGpuBlocked(true);
// The size to go on with after an error of the GPU, counted once per failure.
function nextAfter(size, e) {
  const x = S.afterLoss;
  S.afterLoss = null;
  return e?.gpuLost && x?.size === size ? x.next : gpuFailed(size, !!e?.gpuLost || /device (was |is )?lost|DeviceLost/i.test(String(e?.message ?? e)), String(e?.message ?? e).slice(0, 200));
}
function applyGate() {
  const fail = [S.noRoom, gpuFail()].filter(Boolean).sort((a, b) => SIZES.indexOf(a) - SIZES.indexOf(b))[0] ?? null;
  S.gate = sizeGate({ est: S.sizeEst ?? { size: "XS", why: "the GPU is not checked yet", xsOnly: true }, speeds: readSpeeds(), noRoom: fail, crashed: !!fail && gpuFailNote()?.size === fail && !!gpuFailNote().crashed, size: loadedSize() ?? S.size, off: S.sizesOff });
  S.hwMax = S.gate.max;
  return S.gate;
}
// Each answer measures the speed of the size that wrote it; the gate follows.
function onSpeed(modelId, tps) {
  const m = llmConfig.models.find((x) => x.id === modelId);
  const size = m?.tier ? SIZES[m.tier - 1] : null;
  if (!size || S.speedOverride) return;
  try { localStorage.setItem("qs.speed", JSON.stringify(keepSpeed(readSpeeds(), size, tps))); } catch { /* private mode */ }
  const before = S.gate?.estimate, offered = S.gate?.offer;
  applyGate();
  if (S.gate.estimate !== before) { log("INFO", "assistant", `${size} writes ${tps.toFixed(1)} tokens/s here; recommended size: ${S.gate.estimate}`); renderOverview(); }
  // Never larger by itself: the app offers it once, and the size menu keeps showing it.
  if (S.gate.offer && S.gate.offer !== offered) {
    const msg = `${size} runs smoothly here (${tps.toFixed(0)} tokens/s). You can try ${S.gate.offer} in the assistant's size menu.`;
    log("INFO", "assistant", msg); toast(msg);
  }
}
// The reason a size cannot be picked here, or "".
function sizeOff(z) {
  return S.gate?.sizes?.[z]?.reason ?? (SIZES.indexOf(z) > SIZES.indexOf(S.hwMax ?? "M") ? "This computer cannot run this size" : "");
}
// Is the size that answers now slow here (under 5 tokens/s)? Then its speed.
function slowSpeed() {
  const z = loadedSize() ?? S.size, x = S.gate?.sizes?.[z];
  return x?.slow ? x.tps : null;
}
const devicePlatform = () => platformOf({ uaPlatform: navigator.userAgentData?.platform ?? "", userAgent: navigator.userAgent, touchPoints: navigator.maxTouchPoints ?? 0, cpu: navigator.platform ?? "" });
async function refineHardware() {
  const g = await assistant.gpu();
  // navigator.deviceMemory stops at 8 in Chrome and Edge before version 147, so 8
  // can mean "8 GB or more": then every size is offered, and the GPU budget shared by all tabs
  // and the load itself are the real checks (ADR-0017).
  const mem = navigator.deviceMemory || 8;
  // Size gate (owner, 2026-12-22, size-gate.js): a careful first size; a person may pick any.
  // ?sizeEst=S and ?speeds=M:3,S:20 set them for a test.
  const q = new URLSearchParams(location.search);
  const platform = devicePlatform();
  // The sizes whose language model this graphics card cannot run. ?f16=0: as on such a card, for a test.
  if (q.get("f16") === "0") g.f16 = false;
  S.sizesOff = Object.fromEntries(SIZES.filter((z) => g.f16 === false && modelAt(z).needsF16).map((z) => [z, `This computer's graphics card has no 16-bit floating point numbers, which ${modelName(modelAt(z))} needs`]));
  const gpuGB = Object.fromEntries(SIZES.map((z) => [z, modelAt(z)?.gpuGB ?? GPU_GB[z]]));
  // ?gpuCard=NVIDIA GeForce GTX 1650 Ti and ?ram=16: the estimate for that card (or built-in
  // GPU) and memory, for a test.
  const card = q.get("gpuCard"), cardMaker = /intel/i.test(card) ? "intel" : /amd|radeon/i.test(card) ? "amd" : "nvidia";
  S.sizeEst = SIZES.includes(q.get("sizeEst")) ? { size: q.get("sizeEst"), why: "set in the address (?sizeEst)", budgetGB: null }
    : { ...estimateSize(card ? { ok: true, f16: true, gpu: cardMaker, card } : g, { deviceMemory: Number(q.get("ram")) || navigator.deviceMemory, platform, gpuGB }), platform };
  if (SIZES.includes(q.get("failLoad"))) assistant.failLoad = q.get("failLoad");
  S.speedOverride = q.get("speeds") ? Object.fromEntries(q.get("speeds").split(",").map((x) => x.split(":")).filter(([z, v]) => SIZES.includes(z) && Number.isFinite(Number(v))).map(([z, v]) => [z, Number(v)])) : null;
  const renamed = g.ok && renameSizes(); // without a GPU nothing is known yet
  const wasOther = g.ok ? sizesWereOther() : [];
  if (renamed) wasOther.push({ z: "M", kept: keptSize() === "M" });
  applyGate();
  // The largest size up to the estimate whose weights also fit in the storage the browser
  // gives this site (other sizes' weights are cleared first when a size loads; a margin of 10 %).
  // The automatic choice stays at a comfortable speed: never the size above the estimate.
  const est = await navigator.storage?.estimate?.().catch(() => null);
  S.sizeFit = [...SIZES].slice(0, Math.min(SIZES.indexOf(S.hwMax), SIZES.indexOf(S.gate.estimate)) + 1).reverse()
    .find((z) => !sizeOff(z) && (!est?.quota || modelForSize(z).model.downloadGB * 1e9 <= est.quota * 0.9)) ?? "XS";
  // The page went down while a size was loading or writing (gpu-try.js): that counts as a failure.
  const cut = await assistant.gpuTry.interrupted();
  if (cut && SIZES.includes(cut.size)) { noteCrash(cut.size, "page"); gpuFailed(cut.size, true, `the page stopped while ${cut.size} was ${cut.phase}`); S.sizeFit = recommended(); }
  S.storageQuotaGB = est?.quota ? est.quota / 1e9 : null;
  if (wasOther.length) moveSizes(wasOther, est?.quota);
  if (S.model && !S.sizeChosen) {
    S.size = loadedSize() ?? deviceSize() ?? defaultSize();
  }
  if (sizeOff(S.size)) S.size = recommended();
  S.llm = g.ok ? { state: "idle", text: "not loaded" } : { state: "error", text: "no language model here" };
  paintLlm();
  $("llm-state").title = g.ok ? "Loads when you choose a size or ask the first question" : g.reason;
  log(g.ok ? "INFO" : "WARN", "assistant", g.ok ? `WebGPU: ${g.gpu}, 16-bit floats ${g.f16 ? "yes" : "no"}${g.card ? `, ${g.card}` : ""}; recommended size ${S.sizeEst.noModel ? "none" : S.gate.estimate} (${S.gate.why})` : `No language model in this browser: ${g.reason} Summaries and “first rows” still work.`);
  dropXL();
  if (S.model) render();
  if (g.software && g.hasCard) setGpuBlocked(true); // a GPU this browser does not use now, as after a crash
  if (g.ok) autoLoad(g).catch((e) => log("WARN", "assistant", `not loaded at start: ${e?.message ?? e}`)).then(() => prepareAhead());
}
// Load assistant at start (⚙ Settings, on unless switched off; owner, 2026-12-20): the
// chosen size loads in the background when all its weights are already in this
// browser and no other tab holds a language model. Never a download at start.
// Automated browsers (the tests) only with ?autoload=1; ?autoload=0 turns it off.
const autoLoadOn = () => { try { return localStorage.getItem("qs.autoload") !== "0"; } catch { return true; } };
async function autoLoad(g) {
  const p = new URLSearchParams(location.search).get("autoload");
  if (S.noAutoLoad) { log("INFO", "assistant", "not loaded at start: the GPU stopped last time; the first question loads it"); return { loaded: false, why: "gpu crash" }; }
  if (modelOff()) return { loaded: false, why: "no model on this computer" };
  if (p === "0" || (navigator.webdriver && p !== "1") || !autoLoadOn() || assistant.modelId || S.llm.state === "loading") return { loaded: false, why: "off" };
  const m = modelForSize(S.size).model;
  if (!m || !(await weightsCached(globalThis.caches, m.id))) { log("INFO", "assistant", `${S.size} not loaded at start: its weights are not in this browser yet (the first question loads them)`); return { loaded: false, why: "not cached" }; }
  if (assistant.budget.othersHold()) { log("INFO", "assistant", `${S.size} not loaded at start: another Quopt Studio tab holds a language model`); return { loaded: false, why: "other tab" }; }
  log("INFO", "assistant", `loading ${S.size} at start (its weights are in this browser)`);
  await preload(S.size, true);
  return { loaded: !!assistant.modelId, why: "" };
}
// Prepare the assistant (owner, 2026-12-28; model-download.js): the language model of this computer is
// downloaded in the background once the page is quiet, and not started. One quiet line in the command
// bar says so, with × to stop. Where no model can run nothing happens and nothing is shown.
// Automated browsers (the tests) only with ?download=1; ?download=0 turns it off.
const AHEAD_WAIT = 5000; // after the start, so that opening a model does not share its connection
const aheadOn = () => { try { return localStorage.getItem("qs.download") !== "0"; } catch { return false; } }; // private mode keeps no model
S.ahead = { state: "none", size: null, got: 0, all: 0, why: "" }; // none, running, done, stopped or failed
let aheadGate = null, aheadPct = -1, aheadRun = Promise.resolve();
function prepareAhead(wait = AHEAD_WAIT) { // one at a time
  aheadRun = aheadRun.then(() => runAhead(wait)).catch((e) => log("WARN", "assistant", `not prepared in the background: ${e?.message ?? e}`));
  return aheadRun;
}
async function runAhead(wait) {
  const p = new URLSearchParams(location.search).get("download"), g = assistant.gpuInfo;
  await new Promise((r) => setTimeout(r, wait));
  await new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 5000 }) : setTimeout(r, 0)));
  if (S.llm.state === "loading" || assistant.modelId) return; // it loads already, for a question or a choice
  const size = deviceSize() ?? defaultSize(), m = modelAt(size);
  const { weights } = await siteFacts(), url = m?.litert ? weightsURL(m, weights) : "";
  const cached = await Promise.all(SIZES.filter((z) => !sizeOff(z)).map((z) => weightsCached(globalThis.caches, modelAt(z).id)));
  const half = url ? await halfDownloaded(url) : null, room = await storageRoom();
  const pick = downloadAhead({ on: aheadOn() && p !== "0", automated: !!navigator.webdriver && p !== "1", embedded: embed.on, hidden: storyUI.hidesAssistant(), model: g?.ok ? modelOff() || (url ? "" : `${size} is not downloaded ahead`) : g?.reason ?? "no language model here",
    saveData: !!navigator.connection?.saveData, handheld: isHandheld(devicePlatform()), size, chosen: deviceSize() !== null, stored: cached.some(Boolean), half: !!half, needGB: m.downloadGB - (half?.bytes ?? 0) / 1e9, roomGB: room === null ? null : room / 1e9 });
  if (!pick.size) { S.ahead = { state: "none", size: null, got: 0, all: 0, why: pick.why }; log("INFO", "assistant", `no language model prepared in the background: ${pick.why}`); return; }
  const gate = aheadGate = new AbortController(), t0 = performance.now(), from = half?.bytes ?? 0;
  const mine = S.ahead = { state: "running", size, got: from, all: m.downloadGB * 1e9, why: "" };
  aheadPct = -1;
  log("INFO", "assistant", `${size} (${m.downloadGB} GB) is downloaded in the background${from ? `, from ${(from / 1e9).toFixed(1)} GB on` : ""}; it does not start yet`);
  paintLlm();
  try {
    const facts = fileFacts(await fetch(url, { method: "HEAD", signal: gate.signal }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r; }));
    await downloadModel({ id: m.id, url, ...facts }, { signal: gate.signal, wait: false, onProgress: (got, all) => {
      Object.assign(mine, { got, all });
      const pct = Math.floor((100 * got) / all);
      if (pct !== aheadPct) { aheadPct = pct; paintLlm(); }
    } });
    mine.state = "done";
    log("INFO", "assistant", `${size} is on this computer, ${Math.round((performance.now() - t0) / 1000)} s after the download began; it starts when the assistant is opened`);
  } catch (e) {
    mine.state = gate.signal.aborted ? "stopped" : "failed";
    mine.why = gate.signal.aborted ? "" : String(e?.message ?? e);
    log("INFO", "assistant", `${size} was not downloaded in the background: ${gate.signal.aborted ? "stopped" : mine.why}. What is in stays; the first question downloads the rest`);
  }
  paintLlm();
  if (mine.state === "done" && S.opened) assistantOpened();
}
// For read_assistant_size.
function aheadText() {
  const a = S.ahead, why = a.why ? `: ${a.why}` : "";
  return `${aheadOn() ? "on" : "off"}; ${a.state === "running" ? `${a.size} now, ${(a.got / 1e9).toFixed(1)} of ${(a.all / 1e9).toFixed(1)} GB` : a.state === "none" ? `nothing downloaded${why}` : `${a.size} ${a.state}${why}`}`;
}
function setAhead(on) {
  try { localStorage.setItem("qs.download", on ? "1" : "0"); } catch { /* private mode */ }
  $("set-download").checked = !!on;
  log("INFO", "assistant", `prepare the assistant in the background: ${on ? "on" : "off"}`);
  if (on) prepareAhead(0); else aheadGate?.abort();
}
$("set-download").checked = aheadOn();
$("set-download").onchange = (e) => setAhead(e.target.checked);
$("llm-ahead-stop").addEventListener("click", () => { setAhead(false); const text = "Stopped. The first question downloads the rest. You can turn it on again under Settings, Start."; toast(text); announce(text); $("cmd").focus(); });
// The assistant opens (owner, 2026-12-28): a person clicks in the command bar or types there. The language
// model then starts while the question is being typed, if it is on this computer; this never downloads.
// The page puts the cursor in the bar by itself, so the cursor alone says nothing.
async function assistantOpened() {
  S.opened = true;
  const q = new URLSearchParams(location.search);
  if (navigator.webdriver && q.get("autoload") !== "1" && q.get("download") !== "1") return;
  const free = () => !assistant.modelId && S.llm.state === "idle" && !S.asking && assistant.gpuInfo?.ok && !modelOff() && !S.noAutoLoad && !S.gpuBlocked && !S.aiElsewhere && !embed.on;
  if (S.opening || S.ahead.state === "running" || !free()) return; // running: it starts when the download is done
  S.opening = true;
  try {
    const m = modelAt(S.size);
    if (!m || !(await weightsCached(globalThis.caches, m.id)) || assistant.budget.othersHold() || !free()) return;
    log("INFO", "assistant", `loading ${S.size}: the assistant was opened`);
    await preload(S.size, true);
  } finally { S.opening = false; }
}
$("cmd").addEventListener("pointerdown", () => assistantOpened());
$("cmd").addEventListener("input", () => assistantOpened());
$("set-share").onchange = (e) => { $("share-msg").textContent = setSharing(e.target.checked).text; };
paintSharing();
$("set-websearch").checked = webOn();
$("set-websearch").onchange = (e) => { setWebSearch(e.target.checked); renderHostSettings(); $("websearch-msg").textContent = e.target.checked ? "On. Reload the page once to use it." : "Off."; };
$("set-autoload").checked = autoLoadOn();
$("set-autoload").onchange = (e) => { try { localStorage.setItem("qs.autoload", e.target.checked ? "1" : "0"); } catch { /* private mode */ } log("INFO", "assistant", `load assistant at start: ${e.target.checked ? "on" : "off"}`); };

// ------------------------------------------------------------ the notebook is the conversation (ADR-0028)
// Every question, typed in the command bar or asked with ✦ on an object, becomes
// one notebook cell: the question (with the object it is about), the short
// answer on top and the details folded away. Nothing is answered anywhere else.
const KIND_TEXT = { with_numbers: "with numbers", in_words: "in words", not_answerable: "cannot be answered with this data" };
const ANSWER_HEAD = (a) => (a.kind === "why"
  ? "Written by the language model from the causes the model computed"
  : a.kind === "agent" ? `Written by the language model from ${a.steps?.length ? `${a.steps.length} tool result(s) the app computed` : "what the app shows"}`
  : a.basis === "message" ? "Written by the language model from the message and the app's own explanation of it"
  : a.basis === "source" ? "Written by the language model from the figures the app computed; the cause of a change is not in this data"
  : `Answer ${KIND_TEXT[a.kind] ?? ""}, written by the language model from the computed result`);
const OBJ_ICON = { step: "⇣", dataset: "▤", chart: "📈", log: "≡", error: "⚠", pipeline: "⇊", run: "▶", scenarios: "⇄", sources: "🌐", dominance: "⟳", runbook: "☰", notebook: "▣", model: "◇", result: "★" };
const objChip = (c) => (c.object ? `<a class="objchip" data-goto="${c.n}" title="Go to ${esc(c.object.label)}">${OBJ_ICON[c.object.type] ?? "✦"} ${esc(c.object.label)}</a>` : "");
// While the language model writes, only how far it is: its text is shown after the number check.
const writing = (x) => (x ? `The language model is writing… ${x.length} characters` : "The language model is writing…");
const TERMS = termMatcher(PACKS); // clickable terms in answers (A11)
// A tool call's arguments as one short line (the tool loop's steps).
const argLine = (args) => Object.entries(args ?? {}).map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`).join(" ").slice(0, 160);
function askCellHTML(c, compactView) {
  const used = new Set(), terms = (s) => linkTerms(esc(s), TERMS, used);
  const list = (cls, xs) => (xs?.length ? `<ul class="${cls}">${xs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "");
  const a = c.answer, cost = !c.status && costText(c.cost) ? `<span class="cost" title="${esc(costDetail(c.cost))}">${esc(costText(c.cost))}</span>` : "";
  const short = a?.before ? `${a.before}${a.after ? `\n\n${a.after}` : ""}` : c.text ?? "";
  const check = a?.bad?.length ? `<div class="small warn">⚠ Not in the result or the pipeline: ${esc(a.bad.join(", "))}. Treat these numbers as unreliable.</div>`
    : saysLeftOut(a) ? `<div class="small muted leftout">${LEFT_OUT}</div>`
    : a?.hasNumbers ? `<div class="small muted">Every number in this text is in the data, a result, a source or your question.</div>` : "";
  const sources = (c.sources ?? []).filter((x) => /^https:\/\//.test(x.url));
  const more = [];
  if (a?.before && c.text) more.push(`<p class="small">${esc(c.text)}</p>`);
  if (c.chain) more.push(`<details class="chain"><summary class="small">Causes computed from the model's equations (${c.chain.length} lines)</summary><pre>${esc(c.chain.join("\n"))}</pre></details>`);
  if (a?.steps?.length) more.push(`<details class="chain"><summary class="small">${a.steps.length} step(s) the language model took; the model computed each result</summary><pre>${esc(a.steps.map((s) => `▸ ${stepToolName(s)} ${s.args ? argLine(s.args) : s.variable ?? ""}${s.from ? ` ${s.from}` : ""}${s.to ? `–${s.to}` : ""}${s.loop ? ` (${s.loop})` : ""}\n${(s.lines ?? []).join("\n")}`).join("\n\n"))}</pre></details>`);
  if (c.loopsNamed?.length) more.push(`<div class="small muted">Named ${c.loopsNamed.length} feedback loop(s): ${c.loopsNamed.map((x) => `“${esc(x)}”`).join(", ")}. Rename them on the <a href="#model">Model</a> page.</div>`);
  if (c.notes?.length || c.warnings?.length) more.push(`${list("small", c.notes)}${list("warnl small", c.warnings)}`);
  const tables = c.chain ? [] : Object.entries(c.tables ?? {});
  const result = `${cellCharts(c, compactView)}${tables.slice(0, compactView ? 1 : 9).map(([k, t]) => `${compactView ? "" : `<h4 class="small">${esc(k)} <span class="muted">· ${fmt.format(t.num_rows)} rows</span></h4>`}${tableHTML(t, compactView ? 6 : 200)}`).join("")}`;
  const showChart = c.target ? `<a class="small showchart" data-showchart="${c.n}">📈 Show ${esc(c.target.title)} in a chart</a>` : "";
  return `<div class="askq">${objChip(c)}<i>${esc(c.question)}</i>${c.said ? ` <span class="small muted">· you chose: ${esc(c.said)}</span>` : ""}</div>
    ${c.status ? `<div class="cstatus small muted"><span class="spin"></span><span class="st">${esc(c.status)}</span></div>` : ""}
    ${c.lead ? `<div class="ans plain"><p>${terms(c.lead)}</p></div>` : ""}
    ${a?.before ? `<div class="ans"><div class="small muted">${esc(ANSWER_HEAD(a))}${cost ? ` · ${cost}` : ""}</div>${short.split(/\n\n/).map((p) => `<p>${terms(p)}</p>`).join("")}${check}</div>` : short ? `<div class="ans plain">${short.split(/\n\n/).map((p) => `<p>${terms(p)}</p>`).join("")}</div>` : ""}
    ${!a?.before && cost ? `<div class="small muted">Language model: ${cost}</div>` : ""}
    ${sources.length ? `<div class="small websources">Sources: ${sources.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title)}</a> (${esc(x.name)})`).join("; ")}</div>` : ""}
    ${!a && c.chain ? `<pre class="chainshort">${esc(c.chain.slice(0, 6).join("\n"))}</pre>` : ""}
    ${list("errs", c.errors)}${result}${showChart}
    ${c.calc && !S.readOnly ? `<button class="small" data-addcalc="${c.n}" title="Add this calculation to the model pipeline as a step">+ Add as a step</button>` : ""}
    ${c.read ? `<p class="small muted tip">${esc(c.read)}</p>` : ""}
    ${c.tip ? `<p class="small muted tip">${esc(c.tip)}</p>` : ""}
    ${c.shared ? `<p class="small muted tip">Shared to improve the assistant · code ${esc(c.shared)}</p>` : ""}
    ${!c.status && c === S.lastAsk && sharing.asks() ? `<div class="small muted shareask" role="group" aria-label="Share your questions"><p>${esc(SHARE_ASK)} <button class="small" data-help="privacy">What is sent</button></p><button data-share="1">Share my questions</button> <button data-share="0">No thanks</button></div>` : ""}
    ${more.length ? `<details class="more"><summary class="small">Details</summary>${more.join("")}</details>` : ""}`;
}
// All places that show the notebook: the overview block, the sidebar in a work
// mode and the notebook page.
function renderNotebooks() {
  renderCells($("ov-cells"), true);
  if (sidebarOn()) renderCells($("nbs-cells"), true);
  if (current() === "output" && $("nb-full") && $("nb-full").closest("details")?.open !== false) renderCells($("nb-full"), false);
  renderSuggest();
}
const sidebarOn = () => document.body.classList.contains("focus") && S.nbOpen && current() !== "output";
// Where the new cell is seen: light it up and scroll it into view; when no
// notebook is on screen, a dot on the Notebook button says there is news.
function showCell(n) {
  if (!S.cells.some((c) => c.n === n)) return; // a question back stands in the list under the command bar
  const kept = $("v-output").querySelector("details.storycells"); // under a story the cells are folded; an answer opens them
  if (kept && !kept.open && S.cells.find((c) => c.n === n)?.kind === "ask") { kept.open = true; renderCells($("nb-full"), false); }
  const els = [...document.querySelectorAll(`.cell[data-n="${n}"]`)].filter((el) => el.offsetParent);
  for (const el of els) { el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); el.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
  if (!els.length) $("nb-dot").classList.remove("hidden");
}
// Patch only the status line while the language model streams, so the charts
// in the notebook are not redrawn at every token.
const SLOW_TICKS = new WeakMap(); // cell -> interval of its progress line
const STARTED = new WeakMap(); // cell -> when its first status came (not saved with the notebook)
const BASE = new WeakMap(); // cell -> its status without the progress line
function cellStatus(c, text) {
  if (text && !STARTED.has(c)) STARTED.set(c, performance.now());
  BASE.set(c, text);
  paintStatus(c);
  // A slow size (under 5 tokens/s here, size-gate.js) shows its progress every second.
  if (text && slowSpeed() && !SLOW_TICKS.has(c)) {
    SLOW_TICKS.set(c, setInterval(() => {
      if (!c.status || S.cells.indexOf(c) < 0) { clearInterval(SLOW_TICKS.get(c)); SLOW_TICKS.delete(c); return; }
      paintStatus(c, true);
    }, 1000));
  }
}
function paintStatus(c, tick = false) {
  const base = BASE.get(c), tps = base ? slowSpeed() : null;
  if (tps) {
    const chars = /(\d+) characters/.exec(base)?.[1];
    c.status = `${base} · ${slowNote(tps, (performance.now() - (STARTED.get(c) ?? performance.now())) / 1000, chars ? Math.round(Number(chars) / 3.2) : null)}`;
  } else c.status = base;
  chat.status(c);
  const els = document.querySelectorAll(`.cell[data-n="${c.n}"] .cstatus .st`);
  if (els.length && c.status) els.forEach((el) => (el.textContent = c.status));
  else if (!tick) renderNotebooks(); // the ticker never redraws the notebook
}
function newAskCell(question, object, reply = null) { // reply: it answers what the assistant asked back (chat.js)
  const n = chat.nextN();
  const c = { n, kind: "ask", at: new Date().toTimeString().slice(0, 5), question, object: object ?? null, status: "Thinking…", notes: [], warnings: [] };
  S.cells.unshift(c);
  S.lastAsk = c;
  chat.begin(c, reply);
  sharing.begin(c, !(object && question === ASK_DEFAULT[object.type]?.(object)));
  renderNotebooks();
  showCell(n);
  return c;
}

// A why-question about a simulation the model can explain (ROADMAP 7k):
// the variable it names and the why-analysis, or null. forced: the variable of
// the chart the question was asked on.
function whyLabels() {
  const ref = S.model.pipeline.steps.map((s) => s.inputs?.labels).find(Boolean);
  const src = ref && S.model.pipeline.steps.find((s) => s.id === ref.split(".")[0]);
  const emb = src && S.model.data?.[src.params?.data]?.embedded;
  if (emb?.columns?.includes("title")) return emb.rows.map((r) => ({ name: r[emb.columns.indexOf("name")], title: r[emb.columns.indexOf("title")] }));
  // A System dynamics model (sim.sd_explain, owner 2026-12-21): its variables from the equations or the last run's structure.
  const solver = whySolver(S.model.pipeline, S.defs)?.step;
  if (solver?.module === "sim.system_dynamics") return modelVariables(true).filter((v) => v.kind !== "constant").map((v) => ({ name: v.name, title: v.title }));
  if (solver?.module === "sim.discrete_event") return desOutcomes(solver);
  return [];
}
// The outcomes a Discrete event model's why-analysis explains (sim.des_explain, owner 2026-12-21),
// titled as the step's own chart labels: the waits, the throughput and per resource its queue and use.
function desOutcomes(step) {
  const src = S.model.pipeline.steps.find((s) => s.id === String(step.inputs?.resources ?? "").split(".")[0]);
  const emb = src && S.model.data?.[src.params?.data]?.embedded;
  const k = emb?.columns?.findIndex((c) => (typeof c === "string" ? c : c.name) === "name") ?? -1;
  const res = k >= 0 ? emb.rows.map((r) => String(r[k] ?? "").trim()).filter(Boolean) : [];
  const ent = String(step.params?.entity || "entities"), unit = String(step.params?.time_unit || "minute");
  const out = [{ name: "wait", title: `Mean waiting time [${unit}]` }, { name: "time_in_system", title: `Mean time in the system [${unit}]` },
    { name: "throughput", title: `Departures per ${unit}` }, { name: "in_system", title: `${cap(ent)} in the system [${ent}]` }];
  for (const r of res) out.push({ name: `${r}_queue`, title: `Waiting for ${r} [${ent}]` }, { name: `${r}_busy`, title: `${cap(r)} in use [units]` }, { name: `${r}_utilisation`, title: `Utilisation of ${r}` });
  return out;
}
const desWhy = () => whySolver(S.model?.pipeline, S.defs)?.step.module === "sim.discrete_event";
// The why-analysis of a System dynamics model (not World3's own solver).
const sdWhy = () => whySolver(S.model?.pipeline, S.defs)?.step.module === "sim.system_dynamics";
const canExplain = () => !!(S.model?.pipeline && whySolver(S.model.pipeline, S.defs));
function whyPlan(q, forced = null) {
  if ((!forced && !WHY_RE.test(q)) || !canExplain()) return null;
  const labels = whyLabels();
  const hit = forced && labels.find((l) => l.name === forced);
  // no variable named: the model's main variable (★), if it has one
  const main = labels.find((l) => l.name === S.model.assistant?.main_variable);
  const target = hit ? { name: hit.name, title: hit.title, matched: hit.title } : whyTarget(q, labels, S.model.assistant?.aliases ?? {})
    ?? (main ? { name: main.name, title: main.title, matched: main.title } : null);
  if (!target) return { none: `Which variable do you mean? Name it as in the charts, for example “${labels[0]?.title ?? "Population"}”, or click ✦ on its chart.` };
  const year = whyYear(q);
  return { target, year, labels, pipeline: whyPipeline(S.model.pipeline, S.defs, target, year, q, { loop_names: S.model.assistant?.loop_names ?? {} }) };
}
// A why-analysis or explain step runs beside the analysis; it reads its sources as a run does (files, web tables).
async function runBeside(run, label) {
  const pool = await ensurePool(), prep = await prepareRun(run, { quiet: true });
  return pool.runWorkflow(JSON.stringify(run), { label, files: prep.files });
}
// One tool of the explain step, run in a Worker without touching the analysis.
async function runWhyTool(plan, params) {
  const wf = whyPipeline(S.model.pipeline, S.defs, plan.target, null, "", { ...params, loop_names: S.model.assistant?.loop_names ?? {} });
  const run = runnable(wf, S.model, S.baseDir);
  delete run.__defs;
  const reply = await runBeside(run, `assistant ${params.tool}`);
  if (reply.errors) throw new Error(reply.errors[0]);
  return (reply.tables?.["why.text"]?.rows ?? []).map((r) => String(r[0]));
}
// Loops the language model named are stored in the model file at once
// (assistant.loop_names); a name already there wins. They can be renamed or
// removed in the loop list on the Model page (owner, 2026-12-17: no "Keep name").
function nameLoops(loopNames) {
  const have = S.model.assistant?.loop_names ?? {};
  const add = {};
  for (const x of loopNames ?? []) { const k = canonicalLoop(x.loop); if (k && !have[k] && !add[k]) add[k] = x.name; }
  if (!Object.keys(add).length) return [];
  S.model.assistant = { ...(S.model.assistant ?? {}), loop_names: { ...have, ...add } };
  S.dirty = true;
  remember();
  log("INFO", "assistant", `loop(s) named: ${Object.values(add).map((n) => `“${n}”`).join(", ")}`);
  return Object.values(add);
}
// obj: the chart the question is about. When it compares scenarios, the answer says
// what each does to it next to the causes (owner, 2026-12-22); at most four.
async function askWhy(q, c, plan, obj = null) {
  if (plan.none) { c.text = plan.none; c.asksBack = true; S.aliasAsk = { q, at: Date.now() }; return; }
  const shown = obj?.type === "chart" ? chartRunFacts(obj) : null;
  const compared = shown?.notes.filter((n) => n.startsWith("In scenario “")).slice(0, 4) ?? [];
  learnFrom(q, plan);
  noteUse(plan.target.name, plan.target.title);
  snapshot("analysis");
  const a = S.model.analyses[0];
  a.pipeline = plan.pipeline; a.pipeline.__defs = S.defs; a.origin = "question"; a.question = q;
  S.sel.analysis = "why";
  changedAll();
  c.target = { name: plan.target.name, title: plan.target.title };
  log("INFO", "assistant", `why-analysis for ${plan.target.name}${plan.year ? ` around ${plan.year}` : ""} (matched “${plan.target.matched}”)`);
  cellStatus(c, "Computing the causes from the model's equations…");
  await runPipeline("analysis", { into: c });
  const tab = S.results.analysis?.tables?.["why.text"];
  if (!tab) { c.text = "The why-analysis failed; see the log and the pipeline of this answer."; return; }
  c.chain = tab.rows.map((r) => String(r[0]));
  c.text = `The model computed which inputs changed ${plan.target.title} most (analysis “${plan.pipeline.title}”; every number is in the pipeline of this answer).${compared.length ? ` What the chart shows: ${[shown.text, ...compared].join(" ")}` : ""}`;
  const size = modelForSize(S.size).size;
  if (!modelHere() || TIER[size] < 2) { c.notes = ["From size S the language model also tells these causes as a short story; from M it can also look at feedback loops itself."]; return; }
  const onText = (x) => cellStatus(c, writing(x));
  const glossary = { aliases: S.model.assistant?.aliases ?? {}, labels: plan.labels };
  c.answer = await smallerOnNoRoom(c, async (sz) => {
    if (TIER[modelForSize(sz).size] >= 3) {
      cellStatus(c, "The language model is looking into the causes…");
      try {
        const a = await assistant.investigate(q, c.chain, { size: sz, labels: plan.labels, aliases: glossary.aliases, loopNames: S.model.assistant?.loop_names ?? {},
          runTool: (params) => runWhyTool(plan, params), onStatus: (x) => cellStatus(c, x), onText });
        c.loopsNamed = nameLoops(a.loopNames);
        return a;
      } catch (e) {
        if (e?.cause !== "grammar") throw e;
        log("WARN", "assistant", "the language model could not look into the causes itself (its JSON format broke): it tells the computed causes instead");
      }
    }
    cellStatus(c, "The language model is telling the story…");
    return assistant.why(q, c.chain, { size: sz, aliases: glossary.aliases, labels: plan.labels, loopNames: S.model.assistant?.loop_names ?? {}, onText });
  });
  if (c.answer?.kind === "none") { c.answer = null; c.notes = [...(c.notes ?? []), "The story of the language model is not shown: it had numbers that are not in the computed causes."]; }
}

// The latest result and the source it read, for "explain this".
function lastResult() {
  const kind = S.results.analysis ? "analysis" : S.results.model ? "model" : null;
  if (!kind) return null;
  const wf = wfOf(kind);
  const name = wf.steps.map((st) => st.params?.data).find((n) => n !== undefined);
  const ds = promptDatasets(S.model, S.datasets).find((d) => d.name === name) ?? { title: S.model.title, notes: [] };
  return { kind, wf, ds, reply: S.results[kind] };
}

// ------------------------------------------------------------ pipeline and run tools (ADR-0031)
// The pipeline as the assistant sees it: one row per step in run order, with the
// stage it runs in (steps in one stage run at the same time), what it reads,
// its state and, after a run, rows, seconds and cache. Deterministic: the app
// computes, a language model may only tell it.
const PIPE_COLS = ["order", "stage", "step", "module", "reads", "state", "rows_in", "rows_out", "seconds", "cache"];
function pipelineTable(kind) {
  const wf = wfOf(kind), res = S.results[kind], st = S.stepState[kind] ?? {};
  const stage = {};
  pipelineRows(wf?.steps ?? []).forEach((row, k) => row.forEach((id) => (stage[id] = k + 1)));
  const rows = (wf?.steps ?? []).map((s, i) => {
    const rep = res?.report?.steps?.find((x) => x.id === s.id);
    return [i + 1, stage[s.id] ?? null, stepLabel(s), `${s.module} ${s.version}`, Object.values(s.inputs ?? {}).join(", ") || (s.params?.data ? `data ${s.params.data}` : "—"),
      st[s.id] ?? "not run", rep?.rows_in ?? null, rep?.rows_out ?? null, rep ? Math.round(rep.seconds * 1000) / 1000 : null, rep?.info?.checkpoint === "hit" || st[s.id] === "cache" ? "yes" : "no"];
  });
  return { columns: PIPE_COLS, rows, num_rows: rows.length };
}
function pipelineFacts(kind) {
  const wf = wfOf(kind), t = pipelineTable(kind), res = S.results[kind];
  const stages = new Set(t.rows.map((r) => r[1])).size, par = t.rows.length - stages;
  const name = kind === "analysis" ? "The analysis pipeline" : "The model pipeline";
  if (!t.rows.length) return { text: `${name} has no steps yet.` };
  const timed = t.rows.filter((r) => r[8] !== null), total = timed.reduce((a, r) => a + r[8], 0);
  const slow = [...timed].sort((a, b) => b[8] - a[8])[0];
  const cached = t.rows.filter((r) => r[9] === "yes").length, failed = t.rows.filter((r) => r[5] === "err");
  const text = `${name} “${wf.title || wf.id}” has ${t.rows.length} steps in ${stages} stage(s)${par ? `; ${par} step(s) run at the same time as another` : ""}. `
    + (res ? `The last run took ${(S.runSecs?.[kind] ?? total).toFixed(1)} s in all (with loading the data and starting the Workers); the steps themselves took ${total.toFixed(2)} s${slow && total > 0 ? `; the slowest was ${slow[2]} (${slow[8].toFixed(2)} s, ${Math.round((100 * slow[8]) / total)}%)` : timed.length ? "; every step took under 1 ms, so none stands out as the slowest" : ""}${cached ? `; ${cached} came from the cache` : ""}.` : "It has not run yet in this session.")
    + (failed.length ? ` ${failed.length} step(s) failed: ${failed.map((r) => r[2]).join(", ")}.` : "");
  const notes = [];
  if (kind === "analysis") { const ch = changedSteps(); if (ch.size) notes.push(`${ch.size} step(s) differ from the model: ${[...ch].join(", ")}.`); }
  for (const r of timed) if (total > 0 && r[8] / total > 0.4 && r !== slow) notes.push(`${r[2]} also takes a large share (${Math.round((100 * r[8]) / total)}%).`);
  if (res?.fingerprint || res?.report?.fingerprint) notes.push(`Result fingerprint ${String(res.fingerprint ?? res.report.fingerprint).slice(0, 24)}…`);
  return { text, notes, tables: { pipeline: t } };
}
// The runbook (ADR-0021): which steps show their input or output in every run cell.
function runbookFacts() {
  const steps = S.model.pipeline.steps, shown = steps.filter((x) => x.show && x.show.what !== "off");
  const text = shown.length
    ? `The runbook shows ${shown.length} step output(s) in every run: ${shown.map((x) => `${stepLabel(x)} (${x.show.what === "input" ? "what goes in" : "what comes out"}, ${x.show.rows ?? 5} rows${typeof x.show.sample === "object" ? `, a random sample with seed ${x.show.sample.random}` : ""})`).join("; ")}.`
    : "The runbook of this model is empty: no step shows its rows in the run cells yet.";
  return { text, notes: ["The runbook is the list of steps whose rows every run writes into the notebook, so you can check a run without opening the pipeline.", "Turn it on per step on the Pipeline page, under “Show in runbook”: the input or the output, how many rows, the first rows or a random sample."], tables: {} };
}
function notebookFacts() {
  const runs = S.cells.filter((x) => x.kind === "run"), asks = S.cells.filter((x) => x.kind === "ask" && !x.status);
  const last = runs[0];
  return { text: `The notebook holds ${runs.length} run(s) and ${asks.length} answer(s).${last ? ` The last run was [${last.n}] at ${last.at}${last.errors ? ", and it failed" : `, in ${Number(last.seconds ?? 0).toFixed(1)} s`}.` : ""}`,
    notes: ["Delete a cell with 🗑 or by asking “delete answer 5”; “restore” brings the last deletion back.", "“Save notebook into the model as base” keeps it in the model file; Markdown, HTML and JSON export it."], tables: {} };
}
function runFacts() {
  const f = pipelineFacts("model");
  const workers = S.pool ? workerCount({ cores: navigator.hardwareConcurrency, deviceMemoryGB: navigator.deviceMemory, handheld: isHandheld(devicePlatform()) }) : 0;
  const stops = R.stops?.length ? `${R.stops.length} stop(s) on the Run page, ${Object.keys(R.done ?? {}).length} done${R.state ? `, state ${R.state}` : ""}` : "";
  f.notes = [workers ? `${workers} Worker(s) (cores − 1, within the memory budget).` : "No Workers started yet.", ...(stops ? [`${stops}.`] : []), ...(f.notes ?? [])];
  return f;
}
// A free question about a pipeline, a run or a step: the language model gets the
// computed tables (and the step's sample), never computes itself (ADR-0027).
// A size whose weights do not fit in the browser's storage for this site: the question
// is answered by the next smaller size, and the size chip shows it (Bart, 2026-12-19:
// questions got no answer when the largest size could not be stored). The chosen size is kept.
async function smallerOnNoRoom(c, fn) {
  let keep = S.size;
  for (let i = SIZES.indexOf(S.size); ; i--) {
    try {
      const r = await fn(SIZES[i]);
      clearTries();
      if (S.size !== keep && (!S.noRoom || SIZES.indexOf(keep) < SIZES.indexOf(S.noRoom))) { S.size = keep; renderOverview(); } // only too long: the chosen size stays
      return r;
    }
    catch (e) {
      if (e?.cause === "other_tab") { S.aiElsewhere = true; S.failedAsk = { q: c.question, obj: c.object, cell: c }; renderTabNote(); throw e; } // one tab holds the assistant: "Use it here"
      if (gpuMemoryError(e) && e?.cause !== "gpu_memory") e = Object.assign(new Error(String(e?.message ?? e)), { cause: "gpu_memory", gpuLost: !!e?.gpuLost });
      if (e?.cause === "gpu_memory") {
        const size = SIZES[i], next = nextAfter(size, e);
        if (!next) throw e;
        cellStatus(c, next === size ? `${size} ${e.gpuLost ? "made the GPU stop" : "does not fit in the GPU memory"}; trying again (${S.tries?.n ?? 1} of ${TRIES})…` : `${size} does not work on this computer's GPU; loading ${next}…`);
        S.size = next; keep = next; i = SIZES.indexOf(next) + 1; renderOverview(); // the loop takes one off
        continue;
      }
      if (!["storage", "too_long"].includes(e?.cause) || i <= 0) throw e;
      const next = SIZES[i - 1];
      if (e.cause === "storage") {
        S.noRoom = SIZES[i]; // remembered for this visit: the next model does not try it again
        applyGate();
        if (S.sizeFit && SIZES.indexOf(S.sizeFit) >= i) S.sizeFit = next;
      }
      const why = e.cause === "storage" ? "does not fit in this browser's storage" : "cannot read a question this long";
      log("WARN", "assistant", `size ${SIZES[i]} ${why} (${e.message}); answering with ${next}`);
      cellStatus(c, `${SIZES[i]} ${why}; loading ${next}…`);
      S.size = next; renderOverview();
    }
  }
}
// The tool loop (ADR-0035 layer 3): on for the language models that may use tools (config.js tools:
// S and M) with a GPU; ?agent=0 turns it off.
const AGENT_PARAM = new URLSearchParams(location.search).get("agent");
function agentOn() {
  if (AGENT_PARAM === "0" || !modelHere()) return false;
  return AGENT_PARAM === "1" || usesTools(S.size);
}
// The language model may look things up on the internet and nothing else (config.js tools: "internet").
const lookupOnly = (size) => AGENT_PARAM !== "1" && onlyLooksUp(size);
const canLookUp = () => agentOn() || (AGENT_PARAM !== "0" && modelHere() && lookupOnly(S.size));
// A question that asks for the internet (web-question.js). With web search off the app says so at once;
// when the language model gives nothing, the app does not go on to answer it from the model's tables.
async function askWeb(c, q, web) {
  if (!canLookUp()) return false;
  if (!webOn()) { c.text = fixedAnswer("web_off", q); return true; }
  if (await askAgent(c, q, web)) return true;
  // Something was found, but the language model made no answer of it: its sources stand under the text.
  if (web.sure && S.webSources.length) Object.assign(c, { text: fixedAnswer("web_unread", q), sources: webFound() });
  else if (web.sure) c.text = fixedAnswer("web_none", q);
  return web.sure;
}
// A question that a build recipe answers: the language model chose it, the app fills it
// in and runs it (after the person allows it) and answers with its own text and tables.
// The language model words the result only at a size whose explanations are right for at
// least 95% in test/browser/recipe_ai.mjs; none yet (M: 38 of 57 right). ?recipewords=1
// turns it on for that test (owner, 2026-12-22).
const RECIPE_WORDS = new URLSearchParams(location.search).get("recipewords") === "1" ? SIZES : [];
async function askRecipe(c, q, { recipe, title }) {
  cellStatus(c, `Building “${title}”…`);
  let out;
  try { out = await runIntent("use_recipe", { recipe }, { origin: "assistant", cell: c }); log("INFO", "assistant", `tool use_recipe recipe=${recipe}`); }
  catch (e) {
    const msg = String(e?.message ?? e).split("\n")[0];
    log("INFO", "assistant", `tool use_recipe recipe=${recipe}: ${msg}`);
    c.text = e?.cause === "refused" ? `The build recipe “${title}” does this. You did not allow it, so nothing was added.` : /^the run failed/.test(msg) ? `The build recipe “${title}” does this. Its steps were added to the pipeline, but the run failed: ${S.log.find((l) => l.level === "ERROR")?.msg ?? "the Log says why"} Undo takes the steps out again.` : `The build recipe “${title}” does this, but it could not be built: ${msg}`;
    c.notes = ["Start your own pipeline on the Model page opens the recipe, so that you can choose the data and the columns yourself."];
    return;
  }
  const tables = Object.fromEntries(Object.entries(out.tables).map(([k, t]) => [k, { columns: t.schema.map((x) => x.name), rows: t.rows, num_rows: t.num_rows }]));
  if (!RECIPE_WORDS.includes(S.size)) { Object.assign(c, { text: out.text, notes: ["The language model chose this build recipe; the app made the steps and computed the result.", ...out.about], tables }); return; }
  await askTables(c, q, title, { text: out.text, notes: out.about, tables });
  if (c.answer) c.lead = out.text;
}
// What a typed question is while there is data and no pipeline yet; null: that does not apply.
// It looks at the tables stored in the model file and at the columns of the other data.
const BUILDS = new Set(["use_recipe", "start_recipe", "build_recipe", "find_recipes", "read_recipe", "open_recipe_catalogue", "build_pipeline", "add_step"]);
function tablesOfData() {
  const out = {};
  for (const [k, d] of Object.entries(S.model.data ?? {})) {
    const e = d.embedded, known = S.datasets.find((x) => x.name === k);
    if (e?.rows) out[k] = { columns: e.columns.map((x) => (typeof x === "string" ? x : x.name)), rows: e.rows };
    else if (known?.columns?.length) out[k] = { columns: known.columns.map((x) => x.name), rows: known.columns.flatMap((x) => (Array.isArray(x.values) ? x.values.map((v) => [v]) : [])) };
  }
  return out;
}
function kindOfQuestion(q) {
  if (!Object.keys(S.model.data ?? {}).length || S.model.pipeline.steps.length) return null;
  return questionKind(q, tablesOfData());
}
// ------------------------------------------------------------ calculate once (owner, 2026-12-24)
// A statistic of a column, calculated beside the model: the step stats.aggregate runs on a
// table of the model or on a result of the last run, and nothing is added. The answer has a
// button that adds the same step to the pipeline (add_calculation).
function calcSources() {
  const isNumber = (t) => /^(?:number|integer|float|double|int\d*|float\d*)$/i.test(String(t ?? "")), data = [], results = [];
  for (const [k, d] of Object.entries(S.model.data ?? {})) {
    const e = d.embedded, known = S.datasets.find((x) => x.name === k);
    if (e?.rows) data.push({ id: k, title: d.title ?? k, columns: e.columns.map((x, j) => { const name = typeof x === "string" ? x : x.name, v = e.rows.map((r) => r[j]); return { name, number: v.some((y) => typeof y === "number") && v.every((y) => y === null || y === undefined || y === "" || typeof y === "number") }; }) });
    else if (known?.columns?.length) data.push({ id: k, title: d.title ?? known.title ?? k, columns: known.columns.map((x) => ({ name: x.name, number: isNumber(x.type) })) });
  }
  const done = S.results.model;
  if (done?.tables && !done.errors) for (const [ref, t] of Object.entries(done.tables)) {
    const [id] = ref.split("."), step = S.model.pipeline.steps.find((x) => x.id === id);
    if (!step || /^(?:io|out|viz)\./.test(step.module) || !t.schema || !(findDef(S.defs, step.module, step.version)?.outputs ?? []).some((o) => `${id}.${o.name}` === ref && o.type === "dataset")) continue;
    results.push({ id: ref, title: step.title ?? id, columns: t.schema.map((f) => ({ name: f.name, number: f.type === "number" })) });
  }
  return { data, results };
}
// The readable names (column-names.js) of a table to calculate with: a data name or step.output.
const namesOfTable = (id, columns, kind = "model") => (id.includes(".") ? readableNames(id, columns, colCtx(kind)) : datasetNames(S.model.data?.[id], columns));
const ownColumn = (t, n) => (t.columns.some((x) => x.name === n) ? n : columnNamed(n, t.columns, namesOfTable(t.id, t.columns)));
// The same tables with what the language model needs to choose: labels, and the values that stand in them.
function orderSources() {
  const { data, results } = calcSources(), titles = variableTitles(), seen = new Set(), MANY = 5000;
  const full = (t) => {
    const named = namesOfTable(t.id, t.columns);
    const e = S.model.data?.[t.id]?.embedded, res = t.id.includes(".") ? S.results.model?.tables?.[t.id] : null, rows = e?.rows ?? res?.rows ?? null;
    const known = rows ? null : S.datasets.find((x) => x.name === t.id)?.columns, n = e ? e.rows.length : res?.num_rows ?? S.datasets.find((x) => x.name === t.id)?.rows ?? null;
    const names = rows ? (e ? e.columns.map((x) => (typeof x === "string" ? x : x.name)) : res.schema.map((f) => f.name)) : null;
    const again = []; // columns of a result that an earlier table has too: not in the list, but a condition may name them
    return { ...t, rows: n, ...(rows && rows.length <= MANY ? { records: { names, rows } } : {}), again, columns: t.columns.flatMap((c) => {
      const k = known?.find((x) => x.name === c.name), j = names?.indexOf(c.name) ?? -1;
      const values = rows ? [...new Set(rows.slice(0, MANY).map((r) => r[j]))] : k?.values ?? (typeof k?.min === "number" ? [k.min, k.max] : []);
      const same = rows ? `${c.name}|${rows.length}|${rows[0]?.[j]}|${rows.at(-1)?.[j]}` : null; // the same column in the data and in a result of it
      const col = { ...c, label: titles?.[c.name] ?? named[c.name] ?? k?.title ?? "", values, all: rows ? rows.length <= MANY && (n ?? rows.length) <= rows.length : !!k?.values && !/first/.test(String(S.model.data?.[t.id]?.columns_from ?? "")) };
      if (same && t.id.includes(".") && seen.has(same)) { again.push(col); return []; }
      if (same) seen.add(same);
      return [col];
    }) };
  };
  return [...data, ...results].map(full).filter((t) => t.columns.length);
}
// Runs one calculation: {source, columns, stats, group, where, by, top}; source is a data name or
// step.output. by "value" reads the figure as it stands, "row" gives the rows with the highest or lowest.
async function calculateOnce(calc) {
  const { source, columns, group = null } = calc;
  const src = calcSources(), t = [...src.data, ...src.results].find((x) => x.id === source);
  if (!t) throw new Error(`no table “${source}”; the tables are ${[...src.data, ...src.results].map((x) => x.id).join(", ") || "none"}`);
  const has = (n) => t.columns.find((x) => x.name === n);
  for (const n of columns) if (!has(n) || (!has(n).number && !["value", "different"].includes(calc.by))) throw new Error(has(n) ? `the column “${n}” of ${source} holds no numbers` : `no column “${n}” in ${source}; it has ${t.columns.map((x) => x.name).join(", ")}`);
  for (const n of [group, ...(calc.where ?? []).map((f) => f.column)]) if (n && !has(n)) throw new Error(`no column “${n}” in ${source}; it has ${t.columns.map((x) => x.name).join(", ")}`);
  // The rows of the last run are there: calculate with those, and do not run the model again.
  const done = source.includes(".") ? S.results.model?.tables?.[source] : null, whole = done && done.rows.length >= (done.num_rows ?? done.rows.length);
  const model = whole ? { ...S.model, data: { ...S.model.data, last_result: { title: t.title, embedded: { columns: done.schema.map((f) => f.name), rows: done.rows } } } } : S.model;
  const steps = whole ? calcSteps({ ...calc, source: "last_result" }, model) : calcSteps(calc), last = steps.at(-1).id;
  const run = runnable({ ...stripPriv(S.model.pipeline), steps }, model, S.baseDir);
  delete run.__defs;
  const reply = await runBeside(run, "calculated once");
  if (reply.errors) throw new Error(reply.errors[0]);
  const table = reply.tables[`${last}.data`];
  if (!table) throw new Error(`no result ${last}.data; there is ${Object.keys(reply.tables).join(", ") || "none"}`);
  if (calc.by === "value" || calc.by === "row") return { rows: table.rows, names: table.schema.map((f) => f.name), n: table.num_rows ?? table.rows.length, title: t.title, text: t.columns.filter((x) => !x.number).map((x) => x.name), when: t.columns.filter((x) => x.number && isWhenColumn(x)).map((x) => x.name) };
  return { figures: figuresOf(calc, table), title: t.title };
}
// The steps it needs: those that make the table, and the one that calculates.
function calcSteps(calc, model = S.model) {
  const { source, columns, stats, group } = calc, where = calc.where ?? [], { by, top } = calc;
  const wf = JSON.parse(JSON.stringify(stripPriv(S.model.pipeline))), have = wf.steps;
  const one = (id, module, title, ref, params) => ({ id: uniqueId(have, id), module, version: defVersion(module), title: title.slice(0, 90), inputs: { data: ref }, params });
  // filter, then calculate (or keep the rows asked for), then the highest or lowest groups
  const agg = (ref) => {
    const out = [], add = (st) => { out.push(st); ref = `${st.id}.data`; };
    if (where.length) add(one("kept_rows", "data.filter", `Only: ${filterText(where)}`, ref, { where: filterWhere(where) }));
    // a step that only filters leaves no result of its own, a sorted table does
    if (by === "value") add(one("calculated", "data.sort", `Read: ${columns[0]}`, ref, { by: [{ column: columns[0], descending: true }] }));
    else if (by === "row") add(one("calculated", "data.top_n", `${top.rank === "lowest" ? "Lowest" : "Highest"} ${columns[0]}`, ref, { order_by: columns[0], n: top.n, largest: top.rank !== "lowest", ties: "keep_all" }));
    else {
      add(one("calculated", "stats.aggregate", `Calculated: ${stats.join(", ")} of ${columns.join(", ") || "the rows"}${group ? ` per ${group}` : ""}`, ref, aggregateParams({ columns, stats, group })));
      if (top && group) add(one("calculated_top", "data.top_n", `${top.rank === "lowest" ? "Lowest" : "Highest"} ${top.n} of ${group}`, ref, { order_by: figureColumn(stats[0], columns[0]), n: top.n, largest: top.rank !== "lowest", ties: "keep_all" }));
    }
    return out;
  };
  const above = (id, set = new Set()) => { const s = have.find((x) => x.id === id); if (!s || set.has(id)) return set; set.add(id); for (const v of Object.values(s.inputs ?? {}).flat()) above(String(v).split(".")[0], set); return set; };
  if (source.includes(".")) { const need = above(source.split(".")[0]); return [...have.filter((x) => need.has(x.id)), ...agg(source)]; }
  const reads = have.find((x) => x.params?.data === source && /^io\./.test(x.module));
  // A step that reads only some columns of the data lacks one that the question needs: it is read too.
  const only = reads?.params?.columns, lacks = Array.isArray(only) && only.length ? [...new Set([...columns, group, ...where.map((f) => f.column)])].filter((n) => n && !only.includes(n)) : [];
  if (lacks.length) reads.params = { ...reads.params, columns: [...only, ...lacks] }; // a copy of the step: the model keeps its own
  if (reads) return [reads, ...agg(`${reads.id}.${findDef(S.defs, reads.module, reads.version)?.outputs?.find((o) => o.type === "dataset")?.name ?? "data"}`)];
  const k = model.data[source].embedded ? { module: "io.embedded_source", params: {} } : sourceStepFor(S.datasets.find((x) => x.name === source) ?? { name: source, ...model.data[source] });
  const first = { id: uniqueId(have, source), module: k.module, version: defVersion(k.module), params: { data: source, ...k.params } };
  return [first, ...agg(`${first.id}.${findDef(S.defs, first.module, first.version)?.outputs?.find((o) => o.type === "dataset")?.name ?? "data"}`)];
}
const calcNumber = (v) => (typeof v === "number" ? (Number.isInteger(v) ? fmt.format(v) : new Intl.NumberFormat("en-US", { maximumSignificantDigits: 6 }).format(v)) : "–");
// The answer in the language of the question; the app writes it, not the language model.
function calcAnswer(calc, out, q, all = []) { // all: every number column of a table of one row, when the question names none
  const { figures, title } = out, say = (k) => fixedAnswer(`calc_${k}`, q), cap = (s) => s[0].toUpperCase() + s.slice(1);
  const of = [say(calc.by === "value" ? "read" : "of").replace("{table}", `“${title}”`), calc.where?.length ? say("only").replace("{filters}", filterText(calc.where)) : ""].filter(Boolean).join("\n\n");
  const rank = calc.top ? cap(say(calc.top.rank === "lowest" ? "low" : "high")) : "";
  if (calc.by === "value" || calc.by === "row") {
    // which row it is: its texts and its year, but not what the filter already says
    const col = calc.columns[0], told = new Set([col, ...(calc.where ?? []).filter((f) => f.is === "=").map((f) => f.column)]), who = [...out.when, ...out.text].filter((n) => !told.has(n)).slice(0, 4), at = (r, n) => r[out.names.indexOf(n)];
    const shown = (v) => (typeof v === "number" ? calcNumber(v) : String(v ?? "–")), row = (r) => `${shown(at(r, col))}${who.length ? ` (${who.map((n) => `${n} ${typeof at(r, n) === "number" ? at(r, n) : shown(at(r, n))}`).join(", ")})` : ""}`;
    const same = out.rows.every((r) => at(r, col) === at(out.rows[0], col));
    if (all.length > 1 && out.rows.length === 1) return { text: `${all.map((n) => `${n}: ${shown(at(out.rows[0], n))}`).join("\n\n")}\n\n${of}`, tables: {} };
    if (calc.by === "value" && same) return { text: `${col}: ${out.rows.length === 1 ? row(out.rows[0]) : shown(at(out.rows[0], col))}\n\n${of}`, tables: {} };
    if (out.rows.length === 1) return { text: `${rank ? `${rank} ` : ""}${col}: ${row(out.rows[0])}\n\n${of}`, tables: {} };
    return { text: `${rank ? `${rank} ` : ""}${col}: ${out.rows.slice(0, 5).map(row).join("; ")}${out.rows.length > 5 ? "; …" : ""}\n\n${of}`, tables: { calculated: { columns: [...who, col], rows: out.rows.map((r) => [...who, col].map((n) => at(r, n))), num_rows: out.rows.length } } };
  }
  if (calc.top && figures.length <= 3) {
    const k = calc.stats[0];
    return { text: `${rank}: ${figures.map((f) => `${f.group} (${calc.group}), ${k === "count" ? `${calcNumber(f.stats[k])} ${say("rows")}` : `${say(k)} ${f.column} ${calcNumber(f.stats[k])} (${fmt.format(f.count)} ${say("count")})`}`).join("; ")}\n\n${of}`, tables: {} };
  }
  if (!calc.columns.length && !calc.group) return { text: `${calcNumber(figures[0]?.count ?? 0)} ${say("rows")}\n\n${of}`, tables: {} };
  const label = calc.stats.map((k) => say(k === "count" ? "rows" : k)), list = new Intl.ListFormat(language(q).id ?? "en", { type: "conjunction" });
  if (!calc.group) {
    const text = figures.map((f) => `${f.column}: ${calc.stats.map((k, i) => `${label[i]} ${calcNumber(f.stats[k])}`).join(", ")} (${fmt.format(f.count)} ${say("count")}${f.missing ? `, ${fmt.format(f.missing)} ${say("missing")}` : ""}).`).join("\n\n");
    return { text: `${text}\n\n${of}`, tables: calc.columns.length > 1 || calc.stats.length > 1 ? calcTable(calc, figures) : {} };
  }
  const n = new Set(figures.map((f) => f.group)).size;
  return { text: `${cap(say("per_row").replace("{what}", list.format(label)).replace("{columns}", list.format(calc.columns.length ? calc.columns : [`“${title}”`])).replace("{group}", calc.group).replace("{n}", fmt.format(n)))}\n\n${of}`, tables: calcTable(calc, figures) };
}
function calcTable(calc, figures) {
  if (!calc.columns.length) return { calculated: { columns: [...(calc.group ? [calc.group] : []), "rows"], rows: figures.map((f) => [...(calc.group ? [f.group] : []), f.count]), num_rows: figures.length } };
  const columns = [...(calc.group ? [calc.group] : []), "column", ...calc.stats, "count", "missing"];
  return { calculated: { columns, rows: figures.map((f) => [...(calc.group ? [f.group] : []), f.column, ...calc.stats.map((k) => f.stats[k]), f.count, f.missing]), num_rows: figures.length } };
}
// What a typed question asks to calculate: {calc}, {ask, choices} or null (the question goes on as it always did).
function calcFor(q) {
  if (!asksStatistic(q) || !Object.keys(S.model.data ?? {}).length) return null;
  const { data, results } = calcSources(), steps = S.model.pipeline.steps.length, asked = asksToCalculate(q);
  const before = S.cells.find((x) => x.calc)?.calc, last = before ? { source: before.source, columns: before.columns, group: before.group } : null;
  let r = calculation(q, data, last);
  { const r2 = calculation(q, results, last); if ((r2.columns && (!r.columns || r2.score > r.score)) || (!r.columns && !r.ask && r2.ask)) r = r2; }
  // The last run may hold this figure already, made by the maker's own steps: that one is the
  // answer, unless the person says "calculate". So: no result has a column with a word of this one (mean_price for price) or one that is a statistic itself.
  if (r.columns && steps && !asked) {
    const parts = (n) => String(n).toLowerCase().split(/[^\p{L}\p{N}]+|_/u).filter(Boolean), stat = STATS.map((k) => rx(`^{stat_${k}}$`, "iu"));
    if (isSimulation()) return null;
    if (results.some((t) => t.id !== r.source && t.columns.some((x) => x.number && (stat.some((re) => re.test(x.name)) || r.columns.some((c) => parts(c).some((y) => y.length > 2 && parts(x.name).includes(y))))))) return null;
  }
  if (r.columns) return { calc: { source: r.source, columns: r.columns, stats: r.stats, group: r.group ?? null } };
  return r.ask && asked ? { ...r, ask: true } : null; // with the table and the statistic: the reply needs them (askWhich)
}
async function askCalculation(c, q) {
  const r = calcFor(q);
  if (!r) return false;
  if (r.ask) {
    c.text = fixedAnswer("calc_which", q).replace("{columns}", r.choices.slice(0, 12).join(", "));
    c.asksBack = true;
    if (r.source) c.calcAsk = { calc: { source: r.source, columns: [], stats: r.stats, group: r.group ?? null }, choices: r.choices.slice(0, 12), q };
    return true;
  }
  cellStatus(c, "Calculating…");
  let out;
  try { out = await calculateOnce(r.calc); }
  catch (e) { log("WARN", "assistant", `calculating once did not work (${String(e?.message ?? e).split("\n")[0]}); the question goes on as usual`); return false; }
  Object.assign(c, calcAnswer(r.calc, out, q), { calc: r.calc });
  log("INFO", "assistant", `calculated once: ${r.calc.stats.join(", ")} of ${r.calc.source} ${r.calc.columns.join(", ")}${r.calc.group ? ` per ${r.calc.group}` : ""}; the model did not change`);
  return true;
}
// ---- a question in free words (calc-order.js): the language model fills in the order, the app checks, calculates and writes
const isWhenColumn = (c) => rx("^{when_column}$", "iu").test(String(c.name).toLowerCase());
async function runOrder(c, calc, q, all = []) {
  cellStatus(c, "Calculating…");
  const out = await calculateOnce(calc);
  if (calc.by === "value" || calc.by === "row") {
    if (!out.rows.length) return { fault: `no row fits ${filterText(calc.where ?? []) || "this"}` };
    const j = out.names.indexOf(calc.columns[0]);
    if (out.rows.every((r) => r[j] === null || r[j] === undefined)) return { fault: "the figure is empty there" };
    if (calc.by === "value" && new Set(out.rows.map((r) => r[j])).size > 1) return { fault: `${out.n} rows fit, so there is no single value; add what the question says to where, or write do “none”` };
  } else if (!out.figures.length || (!calc.group && calc.columns.length && !out.figures[0].count)) return { fault: `no row fits ${filterText(calc.where ?? []) || "this"}` };
  else if (calc.columns.length && ["std", "variance"].includes(calc.stats[0]) && out.figures.every((f) => f.count < 2)) return { fault: `one row fits, and one figure has no ${calc.stats[0] === "std" ? "standard deviation" : "variance"}; use the table with the single rows, or do “value” of a column that holds it` };
  Object.assign(c, calcAnswer(calc, out, q, all), { calc });
  S.lastCalc = calc;
  log("INFO", "assistant", `calculated once: ${calc.by ?? calc.stats.join(", ")} of ${calc.source} ${calc.columns.join(", ")}${calc.group ? ` per ${calc.group}` : ""}${calc.where?.length ? ` where ${filterText(calc.where)}` : ""}; the model did not change`);
  return { ok: true };
}
// The answer to "which one do you mean?": the first, a number or a name; anything else is a new question.
async function askWhich(c, q) {
  const before = chat.cells().find((x) => x !== c), a = before?.calcAsk;
  const i = a ? c.pick ?? chosen(q, a.choices) : -1;
  if (i < 0) return false;
  const f = a.filters?.[i]; // a choice of rows; the last one is all rows
  const r = await runOrder(c, a.calcs ? a.calcs[i] : a.filters ? { ...a.calc, where: [...a.calc.where, ...(f ? [f] : [])] } : { ...a.calc, columns: [a.choices[i]] }, a.q).catch((e) => ({ fault: String(e?.message ?? e).split("\n")[0] }));
  if (r.fault) c.text = r.fault;
  return true;
}
async function meansSame(list, calc, word, filter, size) {
  const value = filter.value, says = await assistant.json(sameMessages(list, calc, word, filter), SAME_SCHEMA, { size }).catch((e) => { if (["gpu_memory", "other_tab", "reloaded", "stalled", "gpu_blocked"].includes(e?.cause)) throw e; return null; });
  log("INFO", "assistant", `calculation words: “${word}” can mean “${value}”: ${says?.same ?? "no answer"}`);
  return says?.same === "yes";
}
async function isAbout(list, calc, words, q, size, twice = false) {
  const says = await assistant.json(aboutMessages(list, calc, words, q), SAME_SCHEMA, { size }).catch((e) => { if (["gpu_memory", "other_tab", "reloaded", "stalled", "gpu_blocked"].includes(e?.cause)) throw e; return null; });
  log("INFO", "assistant", `calculation words: ${words.map((x) => `“${x}”`).join(", ")} can be about “${figureName(list, calc) || "the rows"}”: ${says?.same ?? "no answer"}`);
  if (says?.same !== "no") return true; // without an answer it goes as before
  if (!twice) return false;
  // A right word is a close call: whether it is a yes depends on how it is asked. A thing the model does not have gets
  // a no both ways. So a no is asked once more, word by word, and only two times no stops the figure. Only for a
  // calculation: for an answer that the language model wrote itself this was not measured (2026-12-26).
  for (const word of words) {
    const again = await assistant.json(wordMessage(list, calc, word, q), SAME_SCHEMA, { size }).catch((e) => { if (["gpu_memory", "other_tab", "reloaded", "stalled", "gpu_blocked"].includes(e?.cause)) throw e; return null; });
    log("INFO", "assistant", `calculation words, once more: “${word}” can be about it: ${again?.same ?? "no answer"}`);
    if (again?.same !== "yes") return false;
  }
  return true;
}
// No figure, but which one is nearest, with the rows it is about; the reply “1” gives it.
function offerNearest(c, q, words, list, calc) {
  const rows = filterText(calc.where ?? []), name = `${figureName(list, calc) || fixedAnswer("calc_count_rows", q)}${rows ? `, ${rows}` : ""}`;
  c.text = `${notFound(q, words)}\n\n${fixedAnswer("calc_nearest", q)}\n\n1. ${name}`;
  c.calcAsk = { calc, calcs: [calc], choices: [name], q };
}
// The same check for a figure that the language model looked up or read itself: "the pressure in the vessel" was a
// concentration (owner, 2026-12-25). The app finds the cell the number comes from; a number that stands in no table is not checked here.
async function checkWritten(c, q) {
  const a = c.answer;
  if (!a?.before || a.asked || a.changed || c.calc || c.sources?.length || !asksFigure(q) || WHY_RE.test(q) || asksChange(q) || readsRather(q)) return;
  const list = orderList(q, orderSources(), 1000), own = numbersIn(q).map((n) => n.raw);
  list.about = [S.model.title, S.model.description].filter((x) => typeof x === "string").join(" "); list.title = S.model.title;
  if (!strangeWords(list, null, q).length) return;
  const found = numbersIn(a.before).filter((n) => n.reads?.length && !own.includes(n.raw)).flatMap((n) => cellsWith(list, n, a.before)).sort((x, y) => y.score - x.score), top = found[0];
  if (!top || (!top.score && new Set(found.map((x) => x.calc.columns[0])).size > 1)) return; // which column it is cannot be said
  const words = strangeWords(list, top.calc, q).slice(0, 5);
  if (!words.length || namesFigure(list, top.calc, q)) return; // as with an order: "how many healthy people get a positive result"
  cellStatus(c, "The language model is checking its answer…");
  if (await isAbout(list, top.calc, words, q, S.size)) return;
  log("WARN", "assistant", `the language model's answer was not shown, because its figure is about something else: ${a.before.slice(0, 200)}`);
  c.answer = null; c.notes = [];
  if (top.sure) offerNearest(c, q, words, list, top.calc); else c.text = notFound(q, words);
}
// The words of the question that the order leaves out: which of them say what rows count.
async function unplaced(list, calc, loose, q, size) {
  const free = leftOver(list, calc, q), words = [...new Set([...loose.map((x) => x.toLowerCase()).filter((x) => leftOver(list, calc, x).length && !free.includes(x)), ...free])].filter((x, _, all) => !all.some((y) => y !== x && y.split(" ").includes(x)));
  if (!words.length) return { add: [], from: [], unknown: [], unclear: [] };
  const t0 = performance.now(), choices = wordChoices(list, calc);
  const stops = (e) => ["gpu_memory", "other_tab", "reloaded", "stalled", "gpu_blocked"].includes(e?.cause), ask = (some) => assistant.json(wordMessages(list, calc, some, choices, q), wordsSchema(choices), { size }).catch((e) => { if (stops(e)) throw e; return null; });
  let out = await ask(words);
  if (!out) { // no usable answer about all of them: one by one
    out = { words: [] };
    for (const w of words.slice(0, 4)) out.words.push(...((await ask([w]))?.words ?? []));
  }
  const r = readWords(calc, words, choices, out, q);
  log("INFO", "assistant", `calculation words: ${(out.words ?? []).map((x) => `${x.word}: ${x.means}`).join(", ")} → ${r.add.length ? `also ${filterText(r.add)}` : "no condition added"}${r.unknown.length ? `; not in the table: ${r.unknown.join(", ")}` : ""} (${Math.round(performance.now() - t0)} ms)`);
  return r;
}
const notFound = (q, words) => fixedAnswer("not_in_data", q).replace("{words}", words.map((x) => `“${x}”`).join(", "));
async function askOrder(c, q) {
  if (!modelHere() || new URLSearchParams(location.search).get("order") === "0" || !asksFigure(q)) return false;
  if (pattern("explain_model").test(q) || rx("\\b{page_control}\\b").test(q)) return false; // "What does this model do?" and "set the slider to 38" ask for no figure
  for (const d of S.datasets.filter((x) => !x.columns?.length)) await profileSource(d).catch((e) => log("WARN", "data", `Could not read the columns of '${d.name}': ${e.message}`));
  const list = orderList(q, orderSources());
  if (!list.tables.length) return false;
  // The steps, scenarios and data sources of the model are no rows of a table, unless a table has them by that word.
  if (rx("\\b{own_parts}\\b").test(q) && !list.tables.some((t) => rx("\\b{own_parts}\\b").test([t.title, ...t.cols.map((x) => `${x.name} ${x.label ?? ""}`)].join(" ").replace(/_/g, " ")))) return false;
  list.about = [S.model.title, S.model.description].filter((x) => typeof x === "string").join(" "); list.title = S.model.title;
  const msgs = orderMessages(list, q), size = S.size;
  const askRows = (calc, words, maybe = []) => {
    words = [...new Set(words)];
    const rows = rowChoices(list, calc, maybe), names = [...rows.map((f) => filterText([f])), fixedAnswer("calc_all_rows", q)];
    c.text = `${fixedAnswer("calc_unplaced", q).replace("{words}", words.map((x) => `“${x}”`).join(", "))}\n\n${names.map((x, i) => `${i + 1}. ${x}`).join("\n")}`;
    c.calcAsk = { calc, choices: names, filters: [...rows, null], words, q };
    return true;
  };
  const whichFigure = () => { // the person says it
    const names = [...new Set(list.tables.flatMap((t) => t.cols.filter((x) => x.number).map((x) => x.name)))];
    if (list.tables.flatMap((t) => t.cols.filter((x) => x.number)).length > 1) c.text = fixedAnswer("calc_vague", q).replace("{columns}", names.slice(0, 12).join(", "));
    return !!c.text;
  };
  let lost = null; // an order with a condition the table does not hold, without that condition
  const limited = new Set(); // words that an order of the model called a limit, also when a later order left them out
  for (let go = 0, heard = null, one = false, stuck = null; go < 3; go++) {
    cellStatus(c, "The language model is choosing what to calculate…");
    const t0 = performance.now();
    let out = null;
    try { out = await assistant.json(msgs, ORDER_SCHEMA, { size }); }
    catch (e) {
      if (["gpu_memory", "other_tab", "reloaded", "stalled", "gpu_blocked"].includes(e?.cause)) throw e;
      log("WARN", "assistant", `no calculation order: ${String(e?.message ?? e).split("\n")[0].slice(0, 160)}`);
      if (go > 1) return false;
      msgs[1] = { ...msgs[1], content: `${msgs[1].content}\n\nWrite the JSON order and no other text.${e?.cause === "misfit" ? ` An earlier answer could not be used: ${e.why}.` : ""}` };
      continue;
    }
    for (const x of Array.isArray(out?.limits) ? out.limits : []) for (const w of String(x).toLowerCase().split(/[^\p{L}\p{N}]+/u)) if (w) limited.add(w);
    const r = readOrder(list, out, q, heard !== null && heard === JSON.stringify(out?.limits ?? null));
    heard = r.fault?.startsWith("limits ") ? JSON.stringify(out?.limits ?? null) : null;
    log("INFO", "assistant", `calculation order: ${JSON.stringify(out)} → ${r.none ? "none, the question goes on" : r.fault ?? "fits"} (${Math.round(performance.now() - t0)} ms)`);
    if (r.missing && !lost) {
      const rest = readOrder(list, { ...out, limits: [], where: out.where.filter((w) => String(w.value) !== r.missing) }, q);
      if (rest.calc) lost = { calc: rest.calc, words: [r.missing] };
    }
    if (r.none) return lost ? askRows(lost.calc, lost.words) : false;
    // One figure of a table was asked and there are more: a mean of them all would answer something else.
    if (r.calc && one && !["value", "row", "count", "different"].includes(r.calc.by) && !namesStatistic(q)) { log("INFO", "assistant", "the question asks for one figure, not for a statistic; it goes on as usual"); return false; }
    if (r.calc?.by === "value") one = true;
    let fault = r.fault;
    if (r.calc && vague(q, list) && (r.calc.by !== "count" || list.tables.length > 1) && whichFigure()) return true;
    if (r.calc) {
      // Another number column that the question names, and not this one: the person says which (2026-12-26).
      const other = otherNamed(list, r.calc, q), choices = other.length ? [...other, ...r.calc.columns].slice(0, 6) : doubles(list, r.calc, r.or, q);
      if (other.length) log("INFO", "assistant", `calculation order: the question names ${other.join(", ")}, the order has ${r.calc.columns[0]}: asked back`);
      if (choices.length) {
        c.text = `${fixedAnswer("calc_mean_which", q)}\n\n${choices.map((x, i) => `${i + 1}. ${x}`).join("\n")}`;
        c.calcAsk = { calc: r.calc, choices, q };
        return true;
      }
      const rest = await unplaced(list, r.calc, r.loose ?? [], q, size);
      rest.unknown.push(...(rest.rows ?? []).filter((w) => limited.has(w))); // a limit in one order is not "all rows" in the next
      // A limit of an order that no table holds, in a question of which no word is in the data: refused.
      const none = [...rest.unknown, ...(rest.every ?? [])].some((w) => limited.has(w)) && !rowChoices(list, r.calc).length ? notInData(list, q) : [];
      if (none.length) { c.text = notFound(q, none); return true; }
      const gone = isSimulation() && r.calc.by === "count" && !r.calc.where.length && rest.figure?.length ? notInData(list, q) : [];
      if (gone.length) { c.text = notFound(q, gone); return true; } // the equations of a simulation are not the cats of the question
      // A word that is nowhere in the data, in a table with nothing to choose from, limits nothing: it is named under
      // the answer. A number still stops, and so do a word the model itself called a limit and a question of which no word is in the data.
      if (rest.unknown.length && !rest.unknown.some((w) => /\d/.test(w) || limited.has(w)) && !rowChoices(list, r.calc).length) {
        const strange = notInData(list, q);
        if (strange.length) { c.text = notFound(q, strange); return true; }
        rest.unclear.push(...rest.unknown.splice(0).filter((w) => !rest.unclear.includes(w)));
      }
      const units = (rest.figure ?? []).filter((w) => isUnit(w)); // "in kilograms", and the table does not say so: named under the answer
      if (rest.unknown.length) { // no figure while a condition has no place: it would be the figure of something else
        return askRows(r.calc, rest.unknown);
      }
      // What the model made of a word is right only when the word can mean that.
      const maybe = [], doubt = [], meant = [];
      const guesses = guessed(list, r.calc, out, q), drop = baseless(list, r.calc, guesses);
      r.calc.where = r.calc.where.filter((f) => !drop.includes(f));
      for (const x of [...rest.from, ...guesses.filter((g) => !drop.includes(g.filter))]) if (await meansSame(list, r.calc, x.word, x.filter, size)) meant.push(x.word); else { maybe.push(x.filter); doubt.push(x.word); }
      if (maybe.length) return askRows({ ...r.calc, where: [...r.calc.where, ...rest.add].filter((f) => !maybe.includes(f)) }, doubt, maybe);
      r.calc.where.push(...rest.add);
      // Rows, or what a column adds up to? A second look; when the two differ the person says it.
      const cols = amounts(list, r.calc, q);
      if (cols.length) {
        const says = await assistant.json(amountMessages(list, r.calc, cols, q), amountSchema(cols), { size }).catch((e) => { if (["gpu_memory", "other_tab", "reloaded", "stalled", "gpu_blocked"].includes(e?.cause)) throw e; return null; }), col = amountOf(cols, says);
        log("INFO", "assistant", `calculation order: count the rows, or add up a column (${cols.map((x) => x.name).join(", ")}): ${says?.count ?? "no answer"}`);
        const all = says?.count === OTHER ? notInData(list, q) : [], gone = says?.count === OTHER && !all.length ? notInData(list, q, rest.figure ?? []) : all;
        if (gone.length) { c.text = notFound(q, gone); return true; }
        if (col) {
          const choices = [fixedAnswer("calc_total_of", q).replace("{column}", col.name), fixedAnswer("calc_count_rows", q)];
          c.text = `${fixedAnswer("calc_mean_which", q)}\n\n${choices.map((x, i) => `${i + 1}. ${x}`).join("\n")}`;
          c.calcAsk = { calc: r.calc, calcs: [{ ...r.calc, columns: [col.name], stats: ["sum"], by: "sum" }, r.calc], choices, q };
          return true;
        }
      }
      // Words that stand nowhere in the model: "how many owls" gave the number of foxes. The model says whether the
      // figure can be about them, all in one question; if not, the person does (owner, 2026-12-25). When the question
      // names the figure, the words are shown as not used: "loaves" in "how many loaves were sold", with units_sold.
      const strange = strangeWords(list, r.calc, q, leftOver(list, r.calc, q), meant).slice(0, 5);
      // Not when it is the counted thing itself and the table has kinds of rows: "loaves" may be one of them, and all rows give another figure.
      const counted = strange.length && r.calc.by === "sum" && namesFigure(list, r.calc, q) ? countedWord(q, strange) : null;
      if (counted && rowChoices(list, r.calc).length) return askRows(r.calc, [counted]);
      if (strange.length && namesFigure(list, r.calc, q)) rest.unclear.push(...strange.filter((w) => !rest.unclear.includes(w)));
      else if (strange.length && !await isAbout(list, r.calc, strange, q, size, true)) { offerNearest(c, q, strange, list, r.calc); return true; }
      const all = wholeRow(list, r.calc, q);
      if (all.length) r.calc = { ...r.calc, stats: [], by: "value" };
      const did = await runOrder(c, r.calc, q, all).catch((e) => ({ fault: String(e?.message ?? e).split("\n")[0] }));
      if (did.ok) {
        if (r.also) { // the second moment of the question
          const first = { text: c.text, calc: c.calc }, more = await runOrder(c, r.also, q).catch(() => ({ fault: "" }));
          c.text = more.ok ? `${first.text}\n\n${c.text}` : first.text; c.calc = first.calc; S.lastCalc = first.calc;
        }
        if (units.length) c.tip = fixedAnswer("calc_unit", q).replace("{words}", units.map((x) => `“${x}”`).join(", "));
        if (rest.unclear.length) c.notes = [...(c.notes ?? []), fixedAnswer("calc_unused", q).replace("{words}", rest.unclear.map((x) => `“${x}”`).join(", "))];
        return true;
      }
      fault = did.fault;
      log("INFO", "assistant", `calculation order: ${fault}`);
    }
    const same = `${JSON.stringify(out)} ${fault}`; // the same order with the same fault again: a third time gives no other
    if (stuck === same && canLookUp() && !isSimulation() && hintsForData(q)) break; // the tools that read the data take it from here
    stuck = same;
    msgs.push({ role: "assistant", content: JSON.stringify(out) }, { role: "user", content: `That order cannot be calculated: ${fault}. Write the corrected order, or do “none” when no column here answers the question.` });
  }
  if (lost) return askRows(lost.calc, lost.words);
  if (vague(q, list) && whichFigure()) return true; // "how much is it?" without an order that fits
  log("INFO", "assistant", "the calculation order did not fit; the question goes on as usual");
  return false;
}
// Ask with the tool loop; false when it gave no answer (the routes below then answer).
async function askAgent(c, q, web = null, data = null) {
  cellStatus(c, "The language model is choosing tools…");
  S.webUsed = false; S.webSources = [];
  S.agentSteps = new Set(["model", "analysis"].flatMap((k) => wfOf(k)?.steps ?? []).map((s) => s.id)); S.agentDid = false; S.agentNew = agentOn() ? newAsked(q) : null; S.agentTries = 0; S.agentOwn = {}; S.agentDoubt = {}; S.agentStrange = []; S.agentBare = S.agentOdd = false; // what was there before the assistant did anything
  S.agentQuestion = q; // a tool finds the row the question names when the call leaves it out
  const size = S.size, only = lookupOnly(size), prefer = web && !web.known ? web.tools : null, change = asksChange(q), before = change ? modelSnap() : ""; // S.size changes when the GPU stops
  const hasChanged = () => change && modelSnap() !== before;
  const doomed = removal(q, S.model, S.tab); // the steps the request wants deleted
  let read = null; // the table that the last question to the data gave
  let noBuild = false; // a plain question about the data: say how to have a pipeline made
  let a;
  try {
    // Data and no pipeline yet: a plain question is answered and builds nothing (question-kind.js);
    // any other gets the build recipe for this question, or none (SPEC-006).
    // A GPU that fails, or another tab that holds the assistant, is for the catch below.
    const asked = kindOfQuestion(q), plain = asked?.kind === "plain";
    noBuild = plain;
    if (asked) log("INFO", "assistant", `kind of question: ${asked.kind} (${asked.why})`);
    const fit = plain || only || prefer ? null : await recipes.chooseFor(q).catch((e) => { if (["gpu_memory", "other_tab", "reloaded", "stalled", "gpu_blocked"].includes(e?.cause)) throw e; log("WARN", "recipe", `no recipe was chosen for this question: ${e.message}`); return null; });
    if (fit?.recipe) { clearTries(); await askRecipe(c, q, fit); return true; }
    const whether = !change && !doomed && !!S.model.pipeline?.steps?.length && asksWhether(q); // "Can I …?", "How do I …?": explained, and no change is offered to the model (owner, 2026-12-27)
    const hints = prefer ? { tools: prefer } : only ? data : doomed ?? (S.agentNew ? addHints(S.agentNew, q) : null) ?? nameHints(q, S.model) ?? textHints(q, S.model) ?? stepHints(q, { wf: S.model.pipeline, defs: S.defs, model: S.model }) ?? changeHints(q, { wf: S.model.pipeline, defs: S.latest }) ?? (whether ? whetherHints(q, { wf: S.model.pipeline, defs: S.latest }) : null) ?? (web || change ? null : (data ??= hintsForData(q))); // the name of a step, a text of the model, or a step to add or change: its settings and columns
    a = await assistant.agent(q, { size, tools: loopTools(size).filter((t) => (!only || (data ? isDataTool : looksUp)(t.name)) && (!plain || !BUILDS.has(t.name)) && !(whether && needsConfirmation(t.name, "assistant"))), card: prefer ? "The question is about something outside the open model." : [workspaceCard(q), fit?.card, hints?.text].filter(Boolean).join("\n"), prefer: hints?.tools, asksChange: change, asksLookup: !!web, asksData: !!data && hints === data, hasChanged, recent: recentAnswers(), shape: (t, steps) => shapeTool(t, steps, q), askInstead: (id, args) => askSetting(id, args, q),
      runTool: (id, args) => { const wrong = wrongDeletion(q, doomed, id, args); if (wrong) throw new Error(wrong);
        if (META[id]?.category === "Web search") cellStatus(c, `🌐 Searching the web: ${Object.values(args ?? {}).filter((x) => typeof x === "string").join(", ").slice(0, 80)}…`); return runIntent(id, args, { origin: "assistant", cell: c, only }).then((r) => { if (META[id]?.kind === "W") S.agentDid = true; if (["query_data", "query_sql"].includes(id)) read = Object.entries(r?.tables ?? {})[0] ?? null; return r; }); },
      onStatus: (x) => cellStatus(c, x),
      onStep: (st) => { log("INFO", "assistant", `tool ${st.tool} ${argLine(st.args)}${st.error ? `: ${st.error}` : ""}`); },
      // the loop's raw JSON is no text for a person: only that the model is at work
      onText: () => cellStatus(c, "The language model is writing…") });
  } catch (e) {
    const msg = String(e?.message ?? e).split("\n")[0];
    S.agentQuestion = null;
    if (["reloaded", "stalled", "gpu_blocked"].includes(e?.cause)) throw e; // the person reloads the language model, it hung twice, or the browser gives no GPU: this question ends
    log("WARN", "assistant", `tool loop gave no answer (${msg}); the app's own route answers`);
    if (e?.cause === "other_tab") { S.aiElsewhere = true; S.failedAsk = { q, obj: null, cell: c }; renderTabNote(); }
    if (assistant.llm.broken) await assistant.unload().catch(() => {});
    // The GPU failed: once more with the size to use now, when that size uses tools too.
    if (e?.cause === "gpu_memory" && nextAfter(size, e) && (web ? canLookUp() : agentOn())) return askAgent(c, q, web);
    if (addedReport(c, q, { steps: e?.steps ?? [] })) return true;
    // A request for a change that got nowhere: the routes for questions cannot change it either.
    if (e?.cause !== "other_tab" && change && !hasChanged() && !rx("^(?:{change_lead}\\s+)*{data_verb}\\b").test(q)) { c.text = fixedAnswer("not_changed", q); return true; }
    return false;
  }
  S.agentQuestion = null;
  clearTries();
  // Asked on the internet and nothing came back: the app says so, and the language model does not
  // answer from memory. Results of other tools do count.
  const looked = (a?.steps ?? []).filter((x) => META[x.tool]?.category === "Web search" && META[x.tool].kind === "L" && x.tool !== "list_web_sources");
  const failed = looked.findLast((x) => x.error), other = (a?.steps ?? []).some((x) => !x.error && !looked.includes(x));
  if (looked.length && !S.webSources.length && !a.changed && !other) {
    if (a.asked && !failed && webOn()) c.lead = fixedAnswer("web_nothing", q); // its question back stands under it
    else {
    Object.assign(c, { answer: { ...a, before: "", after: "" }, text: fixedAnswer(!webOn() ? "web_off" : failed ? "web_failed" : "web_nothing", q), notes: failed ? [failed.error] : [] });
      return true;
    }
  }
  // It was asked to look on the internet and answers without having looked: nothing from memory.
  if (web?.sure && !looked.length && !other && !a?.asked) { c.text = fixedAnswer("web_none", q); return true; }
  if (!a?.unsure && !a?.before?.trim() && !addedSteps().length) return false;
  if (addedReport(c, q, a)) return true;
  // Another tool changed something, but a step that had to go is still there: never "it is deleted".
  const there = (doomed?.steps ?? []).filter((x) => wfOf(doomed.pipeline).steps.some((s) => s.id === x.id));
  if (there.length && a.changed && !a.asked && rx("{claims_change}").test(a.before)) {
    log("WARN", "assistant", `the language model's answer was not shown, because the step is still there: ${a.before.slice(0, 200)}`);
    c.text = fixedAnswer("steps_still_there", q).replace("{steps}", there.map((x) => `“${x.label}”`).join(", "));
    return true;
  }
  // Also when the app did not see a change in the request, but the language model tried one, failed and says that it is done (owner, 2026-12-27).
  const tried = (a.steps ?? []).some((s) => s.error && META[s.tool]?.kind === "W") && rx("{claims_change}").test(a.before ?? "");
  if ((change || tried) && !a.changed && !a.asked) {
    // The language model said "the title has been changed" while no tool changed anything (size M,
    // 2026-12-23). The app knows: such an answer is not shown, and any other one starts with the fact.
    const failed = (a.steps ?? []).findLast((s) => s.error && META[s.tool]?.kind === "W");
    if (a.refused || rx("{claims_change}").test(a.before)) {
      log("WARN", "assistant", `the language model's answer was not shown, because nothing was changed: ${a.before.slice(0, 200)}`);
      Object.assign(c, { text: fixedAnswer(a.refused ? "not_allowed" : "not_changed", q), notes: failed && !a.refused ? [`${failed.tool.replace(/_/g, " ")}: ${failed.error}`] : [] });
      return true;
    }
    c.lead = fixedAnswer("nothing_changed", q);
  }
  if (a.unsure) { // its figure was in no result: what the tools gave stands under Details
    const done = a.changed ? a.steps.findLast((x) => !x.error && META[x.tool]?.kind === "W") : null;
    Object.assign(c, { answer: a, text: done ? String(done.lines?.join(" ") ?? "").slice(0, 300) : fixedAnswer("not_sure", q), ...(S.webSources.length ? { sources: webFound() } : {}) });
    return true;
  }
  // Asked for a statement or with SQL: the one that gave the answer stands with it.
  const ran = /\b(?:sql|query)\b/i.test(q) ? (a.steps ?? []).findLast((x) => x.tool === "query_sql" && !x.error)?.args?.sql : null;
  if (ran && !a.asked && !a.before.includes(ran)) a.before = `${a.before}\n\nSQL: ${ran}`;
  c.answer = a;
  // Several rows are shown under the answer: a sentence names one or two of the twelve provinces.
  if (read?.[1]?.rows?.length > 1 && !a.asked && !a.changed) c.tables = { [read[0]]: read[1] };
  if (a.asked) c.notes = ["The assistant asks you something back: answer it under the command bar."];
  if (noBuild && !a.asked) c.tip = fixedAnswer("to_build", q);
  // what came from outside is marked, with its sources
  if (S.webUsed) c.notes = [...(c.notes ?? []), `🌐 This answer used the web${S.webSources.length ? `: ${S.webSources.length} result(s)` : ""}. Check what comes from outside.`];
  if (S.webSources.length) c.sources = webFound();
  return true;
}
const webFound = () => S.webSources.filter((x, i, all) => all.findIndex((y) => y.url === x.url) === i).slice(0, 8);
// Why the language model could not be used, in words for a person; null: only the log says it.
// The errors the app makes itself carry a cause or a plain sentence; any other is the engine's own text.
const plainReason = (e) => (e?.cause === "gpu_memory" ? "it does not fit in this computer's GPU memory" : ["too_long", "storage", "other_tab", "gpu_blocked", "stalled", "reloaded"].includes(e?.cause) || /^No language model in this browser/.test(e?.message ?? "") ? String(e.message).split("\n")[0] : null);
async function askTables(c, q, title, facts, { simulation = false } = {}) {
  Object.assign(c, { notes: facts.notes ?? [], tables: facts.tables ?? {} });
  if (!modelHere()) { c.text = facts.text; c.notes = ["No language model in this browser, so this is the app's own answer.", ...c.notes]; return; }
  const tables = Object.fromEntries(Object.entries(facts.tables ?? {}).map(([k, t]) => [k, { schema: t.columns.map((name) => ({ name })), rows: t.rows.slice(0, 40), num_rows: t.num_rows }]));
  // The app's own answer shows at once; the language model then words it (owner, 2026-12-20:
  // "a default answer may come first, but I expect an AI answer after it").
  if (facts.text) { c.text = facts.text; c.early = true; }
  cellStatus(c, facts.text ? "The app's answer is below; the language model is now wording it…" : "The language model is reading the computed tables…");
  renderNotebooks();
  let a;
  try {
    a = await smallerOnNoRoom(c, (size) => assistant.explain(q, { title, notes: [facts.text, ...(facts.notes ?? [])] }, title, tables, { steps: [] },
      { size, simulation, basis: facts.basis ?? null, onText: (x) => cellStatus(c, writing(x)) }));
  } catch (e) {
    // The computed facts are the answer; a language model that cannot load or answer only loses the wording.
    const msg = String(e?.message ?? e).split("\n")[0];
    log("WARN", "assistant", `language model not used: ${msg}`);
    c.text = facts.text; c.notes = [`The language model could not be used${plainReason(e) ? ` (${plainReason(e)})` : ""}, so this is the app's own answer.`, ...c.notes];
    if (assistant.llm.broken) await assistant.unload().catch(() => {});
    return;
  }
  if (a.kind === "none") { c.text = facts.text || a.text; if (a.unsure && facts.text) c.notes = ["The language model's own words are not shown: they had a number that is not in these figures.", ...c.notes]; return; }
  if (a.refused) { c.text = facts.text; c.notes = ["The language model gave no answer from these figures, so this is the app's own answer.", ...c.notes]; return; }
  c.answer = a; c.text = facts.text;
}
// How a step result came about (owner, 2026-12-20): which module made it from which
// inputs, back to the data it starts from, with the settings and what the run did.
// "South has the highest total (168) and East the lowest (41).": of a small result with one name per row, so nobody has to compare the rows.
function highLow(t) {
  const names = t.schema.map((f) => f.name), by = names.findIndex((_, j) => t.rows.every((r) => typeof r[j] === "string"));
  if (by < 0 || t.rows.length < 2 || t.rows.length > 40 || t.rows.length < t.num_rows || new Set(t.rows.map((r) => r[by])).size < t.rows.length) return null;
  const cols = names.map((_, j) => j).filter((j) => j !== by && t.rows.every((r) => typeof r[j] === "number")).slice(0, 2);
  return cols.map((j) => { const s = [...t.rows].sort((a, b) => b[j] - a[j]); return `${s[0][by]} has the highest ${names[j]} (${fmt.format(s[0][j])}) and ${s.at(-1)[by]} the lowest (${fmt.format(s.at(-1)[j])}).`; }).join(" ") || null;
}
function stepResultFacts(kind, id, out = null) {
  const wf = wfOf(kind), steps = wf?.steps ?? [], s = steps.find((x) => x.id === id);
  if (!s) return { text: `Step ${id} is no longer in the ${kind} pipeline.` };
  const def = findDef(S.defs, s.module, s.version), o = out || outputsOf(s)[0] || "data";
  const odef = def?.outputs?.find((x) => x.name === o);
  const byId = (ref) => steps.find((x) => x.id === String(ref).split(".")[0]);
  const from = (ref) => { const st = byId(ref), d = st && datasetFor(st); return d ? `the dataset “${d.title}”${d.rows != null ? ` (${fmt.format(d.rows)} rows)` : ""}, through step ${stepLabel(st)}` : st ? `the ${String(ref).split(".")[1] ?? "result"} of step ${stepLabel(st)}` : String(ref); };
  const ins = Object.entries(s.inputs ?? {});
  const src = datasetFor(s);
  const what = `${cap(o)} of ${stepLabel(s)} is computed by ${def?.title ?? s.module} (${s.module} ${s.version})${odef?.description ? `; it holds ${odef.description.replace(/\.$/, "")}` : ""}.`;
  const how = src ? `It is the dataset “${src.title}” itself, read ${src.embedded ? "from the model file" : src.url ? `from ${hostOf(src.url)}` : `from ${src.path}`}.`
    : ins.length ? `It is made from ${ins.map(([k, v]) => `${from(v)} as its “${k}” input`).join("; ")}.` : "It starts from no other step.";
  const notes = [];
  for (const [k, v] of ins) { const d = def?.inputs?.find((x) => x.name === k)?.description; if (d) notes.push(`Input “${k}” (${from(v)}): ${d}`); }
  const params = Object.entries(s.params ?? {}).filter(([k]) => k !== "primary" && k !== "data").map(([k, v]) => `${k} = ${typeof v === "string" ? v : JSON.stringify(v)}`.slice(0, 120));
  if (params.length) notes.push(`Settings of the step: ${params.join("; ")}.`);
  const why = explainToolFor(s.module);
  if (why) notes.push(`Why its numbers are what they are: the tool ${why} computes it (${WHY_TOOL_TEXT[why]}).`);
  // back to the data it starts from
  const seen = new Set(), sources = [], walk = (st) => { if (!st || seen.has(st.id)) return; seen.add(st.id); const d = datasetFor(st); if (d) sources.push(d.title); for (const v of Object.values(st.inputs ?? {})) walk(byId(v)); };
  walk(s);
  if (sources.length && !src) notes.push(`It goes back to the data: ${[...new Set(sources)].map((t) => `“${t}”`).join(", ")} (${seen.size - 1} step(s) before it).`);
  const rep = S.results[kind]?.report?.steps?.find((x) => x.id === id), st = S.stepState[kind]?.[id];
  const t = S.results[kind]?.tables?.[`${id}.${o}`], sm = S.results[kind]?.samples?.[id];
  if (rep) notes.push(`In the last run: ${rep.rows_in ?? "?"} → ${rep.rows_out ?? "?"} rows in ${(rep.seconds ?? 0).toFixed(2)} s${st === "cache" ? ", taken from the cache because nothing it depends on changed" : ""}.`);
  else notes.push("Not run yet: run the model to compute it.");
  const cols = t?.schema?.map((x) => x.name) ?? sm?.columns ?? [];
  if (t || sm) notes.push(`It has ${fmt.format((t ?? sm).num_rows)} rows${cols.length ? ` and ${cols.length} columns: ${cols.slice(0, 10).join(", ")}${cols.length > 10 ? ", …" : ""}` : ""}.`);
  const sec = pageSection(s.module, /^what this step does$/i);
  if (sec) notes.push(`${sec.text.split(/(?<=[.!?])\s+/).slice(0, 2).join(" ")} More on the ⓘ page of the step (“${pageTitle(s.module)}”).`);
  const chain = [...seen].map((sid) => steps.find((x) => x.id === sid)).filter(Boolean).reverse();
  const tables = { how_it_was_made: { columns: ["step", "module", "reads", "produces"], rows: chain.map((x) => [stepLabel(x), x.module, datasetFor(x)?.title ?? Object.entries(x.inputs ?? {}).map(([k, v]) => `${k} ← ${v}`).join(", "), outputsOf(x).join(", ")]), num_rows: chain.length } };
  const rows = t?.rows ?? sm?.rows;
  const range = t ? highLow(t) : null;
  if (range) notes.unshift(range);
  if (rows) tables.result_sample = { columns: cols, rows: rows.slice(0, 20), num_rows: (t ?? sm).num_rows };
  return { text: `${what} ${how}`, notes, tables };
}
// The why-tool for a step's result (owner, 2026-12-21; ADR-0026).
const WHY_TOOL_TEXT = { explain_contribution: "the parts that make a total or a change, with their shares", explain_prediction: "the part of every term, of trend and season, or of every feature",
  explain_spread: "which varied inputs make the outcome spread", why_chain: "the chain of causes from the model itself" };
function explainToolFor(module) {
  if (/^stats\.(linear|logistic|count|panel|quantile|iv|choice)_regression$|^ts\.forecast$|^ml\.train$/.test(module)) return "explain_prediction";
  if (["sim.monte_carlo", "sim.sensitivity", "sim.experiment_design"].includes(module)) return "explain_spread";
  if (["sim.system_dynamics", "sim.discrete_event", "sim.world3_solve"].includes(module) && canExplain()) return "why_chain";
  if (/^(stats\.aggregate|data\.compute|data\.|io\.)/.test(module)) return "explain_contribution";
  return null;
}
// The computed why-network behind what ✦ points at (owner, 2026-12-21: every object with
// a ✦ in the run explains why it shows what it shows, through a computed network where
// there is one). The steps to explain, best first: for a chart, walking back from it, a
// step with a prediction or spread tool; else a step of the model that models this
// variable (a forecast of passengers for the chart of its decomposition); else the
// simulation, the computed and the aggregated steps. Any other step explains itself.
function whySources(obj) {
  const kind = obj.kind === "analysis" ? "analysis" : "model", steps = wfOf(kind)?.steps ?? [], byId = new Map(steps.map((s) => [s.id, s]));
  const reads = (s) => Object.values(s?.inputs ?? {}).map((r) => byId.get(String(r).split(".")[0])).filter(Boolean);
  const self = byId.get(obj.type === "chart" ? obj.step ?? chartSeries(obj)?.step : obj.id)
    ?? (obj.type === "chart" ? steps.find((s) => s.module === "viz.chart" && [].concat(s.params?.primary ?? []).includes(obj.variable)) : null);
  if (!self) return { kind, chain: [], list: [] };
  const shows = /^(viz|out)\./.test(self.module);
  if (!shows) return { kind, self, chain: [self], origin: self, list: explainToolFor(self.module) && (explainToolFor(self.module) !== "explain_contribution" || splits(self)) ? [self] : [] };
  const chain = [], seen = new Set(), queue = reads(self);
  while (queue.length) { const s = queue.shift(); if (seen.has(s.id)) continue; seen.add(s.id); chain.push(s); queue.push(...reads(s)); }
  const v = obj.variable, tool = (s) => explainToolFor(s.module);
  // the step that made the variable: the furthest back that has it (steps in between only pass it on)
  const origin = (v && chain.filter((s) => resultColumns(kind, s).includes(v)).at(-1)) || chain[0];
  const strong = (s) => ["explain_prediction", "explain_spread"].includes(tool(s));
  const models = (s) => !!v && Object.values(s.params ?? {}).some((x) => x === v || (Array.isArray(x) && x.includes(v)));
  const list = [...chain.filter(strong), ...steps.filter((s) => strong(s) && models(s)), ...chain.filter((s) => tool(s) === "why_chain"),
    ...chain.filter((s) => splits(s) && (!v || s.params?.name === v || (s.module === "stats.aggregate" && resultColumns(kind, s).includes(v))))];
  return { kind, self, chain, origin, list: [...new Set(list)].slice(0, 4) };
}
const resultColumns = (kind, st) => S.results[kind]?.tables?.[`${st.id}.${outputsOf(st)[0] || "data"}`]?.schema?.map((x) => x.name) ?? S.results[kind]?.samples?.[st.id]?.columns ?? [];
// The steps explain_contribution can split without being told how: a computed column into its
// inputs, a sum or a count into its groups (a mean of groups is no total of parts).
const splits = (s) => s.module === "data.compute" || (s.module === "stats.aggregate" && (s.params?.group_by ?? []).length > 0 && (s.params?.aggregates ?? []).every((a) => ["sum", "count"].includes(a.fn)));
// The two rows a computed column is compared between: over time the first and the last,
// else the lowest and the highest; named by the chart's x or the first column that tells the rows apart.
function contrastRows(kind, st, obj) {
  const t = S.results[kind]?.tables?.[`${st.id}.${outputsOf(st)[0] || "data"}`] ?? S.results[kind]?.samples?.[st.id], cols = resultColumns(kind, st), vi = cols.indexOf(st.params?.name);
  if (!t || vi < 0) return null;
  const rows = t.rows.filter((r) => Number.isFinite(r[vi]) && r[vi] !== null), x = obj.type === "chart" ? chartSeries(obj)?.x : null;
  const tells = (i) => i >= 0 && i !== vi && rows.every((r) => r[i] !== null) && new Set(rows.map((r) => r[i])).size === rows.length;
  const by = [cols.indexOf(x), ...cols.keys()].find(tells);
  if (rows.length < 2 || by === undefined) return null;
  const low = rows.reduce((a, r) => (r[vi] < a[vi] ? r : a)), high = rows.reduce((a, r) => (r[vi] > a[vi] ? r : a)), first = rows[0], last = rows.at(-1);
  if (low[vi] === high[vi]) return null;
  const [a, b] = !obj.still && Number.isFinite(first[by]) && first[vi] !== last[vi] ? [first, last] : [low, high];
  return { by: cols[by], from: String(a[by]), to: String(b[by]) };
}
// The lines of the explain tool of one step, about variable v where the step has it.
async function whyLines(kind, st, obj) {
  const v = obj.variable, tool = explainToolFor(st.module), at = { step: st.id, pipeline: kind };
  let out;
  if (tool === "why_chain") {
    const labels = whyLabels(), main = S.model.assistant?.main_variable;
    const hit = labels.find((l) => l.name === v) ?? labels.find((l) => l.name === main) ?? labels[0];
    if (!hit) return null;
    out = await AGENT_HANDLERS.why_chain({ variable: hit.name });
  } else if (tool === "explain_spread") out = await AGENT_HANDLERS.explain_spread({ step: st.id });
  else if (tool === "explain_prediction") out = await AGENT_HANDLERS.explain_prediction(/_regression$/.test(st.module) ? { ...at, row: 1 } : at); // a regression: its first row as the example
  else {
    const pair = st.module === "data.compute" ? contrastRows(kind, st, obj) : {};
    if (!pair) return null;
    out = await AGENT_HANDLERS.explain_contribution({ ...at, ...pair, ...(v && st.module !== "data.compute" && resultColumns(kind, st).includes(v) ? { value: v } : {}) });
  }
  const lines = String(out?.text ?? "").split("\n").filter((x) => x.trim());
  return lines.length ? { tool, lines, tables: out.tables ?? {} } : null;
}
// What the ⓘ page of a step says about a column it makes ("**MASE**: MAE divided by …") and how to read its output.
function readingNotes(st, v) {
  const md = S.pages[st.module], out = [];
  if (!md || /^(data|io)\./.test(st.module)) return out; // a data step's page is about the step, not about the figures
  const plain = (t) => t.replace(/[*_`]/g, "").replace(/\s+/g, " ").trim();
  const def = v && [...md.matchAll(/^- \*\*(.+?)\*\*:? *(.+)$/gm)].find((m) => lc(m[1]) === lc(v));
  if (def) out.push(`${def[1]}: ${plain(def[2])}`);
  const how = pageSection(st.module, /^how to read/i);
  if (how) out.push(`How to read it: ${plain(how.text).slice(0, 500)}`);
  return out;
}
// Whether a chart shows the figures of a source as they are (owner, 2026-12-22): everything
// behind it only reads, reshapes or selects. Its ✦ then asks what it shows, not why.
function isSourceChart(obj) {
  if (obj?.type !== "chart") return false;
  const { kind, chain, origin } = whySources(obj);
  if (!origin || !chain.length) return false;
  const byId = new Map((wfOf(kind)?.steps ?? []).map((s) => [s.id, s])), made = [], walk = (s) => { if (!s || made.includes(s)) return; made.push(s); for (const r of Object.values(s.inputs ?? {})) walk(byId.get(String(r).split(".")[0])); };
  if (S.results[kind]?.report) walk(origin); // before a run the columns are not known: only a computed column of this name counts
  return isSourceData(chain, made, obj.variable);
}
// The current year when the x of a source chart holds years, else null (chart-facts.js yearStatus).
function yearNow(obj, x, xs) {
  return rx("(?:^|_|\\s){time_col}$").test(x) && xs.every((v) => Number.isInteger(v) && v > 1500 && v < 2500) && isSourceChart(obj) ? new Date().getFullYear() : null;
}
// What the figures of a time chart themselves show (chart-facts.js): its turning points and
// periods, against the other series of the chart, with how the model relates their sources, and
// against the same series of the other groups (countries) of the table it comes from.
async function seriesStory(obj, q = "") {
  const ch = chartSeries(obj), v = obj.variable ?? obj.variables?.[0] ?? ch?.cols[0];
  if (!ch || !v || obj.view || Charts.TEXT_X.has(ch.type) || ch.type === "scatter" || ch.type === "bubble") return null;
  const cd = chartData({ columns: [ch.x, ...ch.cols, ...(ch.aux ?? [])], rows: ch.rows }, { rows: ch.labels }, ch.params?.names, chartNames(ch));
  if (!cd.names.includes(v) || !cd.xs.every((x) => typeof x === "number" && Number.isFinite(x))) return null;
  const { kind, origin } = whySources({ ...obj, variable: v }), xs = cd.xs, ys = cd.col(v);
  const dataOf = (n) => { const o = whySources({ ...obj, id: obj.id, variable: n }).origin; return o ? sourcesOfStep(o, wfOf(kind).steps) : []; };
  const mine = dataOf(v), relation = (n) => {
    const his = dataOf(n);
    if (mine.length !== 1 || his.length !== 1 || mine[0] === his[0] || !conceptFor(S.model, mine[0]) || conceptFor(S.model, mine[0]) !== conceptFor(S.model, his[0])) return "";
    const r = relationOf(S.model, mine[0], his[0]);
    const same = sourceLabel(r.a) === sourceLabel(r.b), name = (n) => (same ? S.model.data[n].title || n : sourceLabel(n));
    return `The sources ${name(r.a)} and ${name(r.b)}: ${r.relation}${r.confirmed ? "" : ` (not confirmed; proposed ${r.proposed})`}${r.reason ? `, ${r.reason}` : ""}.${r.note ? ` ${r.note}` : ""}`;
  };
  const others = ch.cols.filter((n) => n !== v).map((n) => ({ title: cd.title(n), xs, ys: cd.col(n), relation: relation(n) }));
  let peers = null;
  if (origin && Object.keys(origin.inputs ?? {}).length + (origin.params?.data ? 1 : 0)) {
    try {
      const t = await wholeTable(kind, origin, ch.x);
      peers = t && peersOf(t, ch.x, v, xs, ys);
      if (peers) { const name = (x) => countryOf(x)?.name ?? x; if ([peers.name, ...peers.rows.map((r) => r.name)].every(countryOf)) peers.by = "country"; peers.name = name(peers.name); peers.rows.forEach((r) => { r.name = name(r.name); }); }
    } catch (e) { log("INFO", "assistant", `no comparison with other groups for ${obj.label ?? v}: ${String(e?.message ?? e).split("\n")[0]}`); }
  }
  const f = sourceSeriesFacts({ title: cd.title(v), xName: ch.x, xs, ys, year: whyYear(q), others, peers, now: yearNow({ ...obj, variable: v }, ch.x, xs) });
  // several lines in one chart: the periods of the others too, not only how they compare with the first
  const more = (obj.variables ?? []).filter((n) => n !== v && cd.names.includes(n)).slice(0, 7).map((n) => sourceSeriesFacts({ title: cd.title(n), xName: ch.x, xs, ys: cd.col(n) }).text).filter(Boolean);
  return more.length && f.text ? { ...f, text: `${more.join("\n\n")}\n\n${f.text}` } : f;
}
// All rows of a step's result, up to the 1000 a run gives back; the run itself keeps only a sample.
async function wholeTable(kind, st, x) {
  const out = outputsOf(st)[0] || "data", t = S.results[kind]?.tables?.[`${st.id}.${out}`], n = S.results[kind]?.report?.steps?.find((r) => r.id === st.id)?.rows_out ?? 0;
  if (t && t.rows.length === t.num_rows) return { columns: t.schema.map((f) => f.name), rows: t.rows };
  if (!n || n > 1000 || !resultColumns(kind, st).includes(x)) return null;
  if (S.wholeTables?.results !== S.results[kind]) S.wholeTables = { results: S.results[kind], tables: new Map() };
  const have = S.wholeTables.tables;
  if (!have.has(st.id)) {
    const all = (await runExplainStep(kind, { id: "explain", module: "data.sort", inputs: { data: `${st.id}.${out}` }, params: { by: [{ column: x }] } }))["explain.data"];
    have.set(st.id, all ? { columns: all.schema.map((f) => f.name), rows: all.rows } : null);
  }
  return have.get(st.id);
}
const NO_CAUSE = "These figures come straight from the source. The model computes no causes, so why they change is not in this data; it has to come from outside it.";
async function addWhyFacts(c, facts, obj, q = "") {
  const { kind, self, chain, origin, list } = whySources(obj);
  if (!self || !S.results[kind]?.report) return;
  const notes = [], raw = isSourceChart(obj);
  for (const st of raw ? [] : list) {
    const tool = explainToolFor(st.module);
    cellStatus(c, `Computing why ${obj.label ?? obj.variable} is what it is (${tool} on step ${stepLabel(st)})…`);
    try {
      // the same step asked again after the same run (its card, its result, its chart) is computed once
      if (S.whyDone?.results !== S.results[kind]) S.whyDone = { results: S.results[kind], lines: new Map() };
      const key = `${kind}:${st.id}:${obj.variable ?? ""}:${obj.type === "chart" ? obj.step ?? "" : ""}`;
      if (!S.whyDone.lines.has(key)) S.whyDone.lines.set(key, await whyLines(kind, st, obj));
      const w = S.whyDone.lines.get(key);
      if (!w) continue;
      notes.push(`Computed why-analysis (${w.tool} on step ${stepLabel(st)}: ${WHY_TOOL_TEXT[w.tool]}):`, ...w.lines.slice(0, 24));
      for (const [k, t] of Object.entries(w.tables)) if (t?.columns && t.rows) facts.tables = { ...(facts.tables ?? {}), [`why_${k}`]: t };
      log("INFO", "assistant", `why-analysis for ${obj.type} ${obj.label ?? obj.variable}: ${w.tool} on ${st.id}`);
      break;
    } catch (e) {
      log("INFO", "assistant", `no why-analysis for ${obj.type} ${obj.label ?? obj.variable} from ${tool} on ${st.id}: ${String(e?.message ?? e).split("\n")[0]}`);
    }
  }
  // Without a computed network: how the step behind it came about, back to the data.
  facts.basis = notes.length ? "computed" : raw ? "source" : "made";
  if (!notes.length && obj.type === "chart") {
    cellStatus(c, `Computing what ${obj.label ?? obj.variable} shows…`);
    const f = await seriesStory(obj, q);
    if (f?.text) { facts.text = raw ? f.text : `${f.text}\n\n${facts.text ?? ""}`.trim(); facts.tables = { ...f.tables, ...(facts.tables ?? {}) }; facts.notes = [...f.notes, ...(facts.notes ?? [])]; }
    if (raw) facts.text = `${facts.text ?? ""}\n\n${NO_CAUSE}`.trim();
  }
  if (self !== chain[0] && chain.length) {
    if (!notes.length) { const r = stepResultFacts(kind, origin.id); notes.push(`How it came about: ${r.text}`, ...r.notes.filter((n) => /^(Input|Settings|It goes back)/.test(n)), ...readingNotes(origin, obj.variable)); facts.tables = { ...(facts.tables ?? {}), how_it_was_made: r.tables.how_it_was_made }; }
    else notes.push(`Made by the steps: ${[...chain].reverse().map((x) => stepLabel(x)).join(" → ")}.`);
  } else if (!notes.length) notes.push(...readingNotes(self, obj.variable));
  facts.notes = [...notes, ...(facts.notes ?? [])];
}
// Why the scenarios differ: which scenario moves the main result most, with what it changes.
function addScenarioWhy(facts, cell) {
  const rows = scenarioTable(cell).rows, big = [...rows].filter((r) => r[5]).sort((a, b) => Math.abs(b[5]) - Math.abs(a[5]))[0];
  for (const v of [mainVariable()?.name, big?.[0]].filter(Boolean)) {
    const out = scenarioSpread(rows, v, cell.scenarios, S.model.variants ?? {});
    if (!out) continue;
    facts.notes = [`Computed why-analysis (explain_spread on the scenarios: ${WHY_TOOL_TEXT.explain_spread}):`, ...String(out.text).split("\n").filter((x) => x.trim()), ...(facts.notes ?? [])];
    return;
  }
}
// How the pipeline uses a dataset (owner, 2026-12-20): the step that reads it and what the
// steps after it do with it, with the meaning of the input it goes into.
function datasetUseFacts(d) {
  const out = [];
  for (const kind of ["model"]) {
    const steps = wfOf(kind)?.steps ?? [];
    for (const src of steps.filter((x) => datasetFor(x)?.id === d.id)) {
      const users = steps.filter((x) => Object.values(x.inputs ?? {}).some((v) => String(v).split(".")[0] === src.id));
      if (!users.length) { out.push(`Step ${stepLabel(src)} reads it; no other step uses it yet.`); continue; }
      for (const u of users) {
        const def = findDef(S.defs, u.module, u.version);
        for (const [k] of Object.entries(u.inputs ?? {}).filter(([, v]) => String(v).split(".")[0] === src.id)) {
          const desc = def?.inputs?.find((x) => x.name === k)?.description;
          out.push(`Step ${stepLabel(u)} (${def?.title ?? u.module}) takes it as its “${k}” input${desc ? `: ${desc.replace(/\.$/, "")}` : ""}${outputsOf(u).length ? `; from it the step computes ${outputsOf(u).join(", ")}` : ""}.`);
        }
      }
    }
  }
  return out;
}
function stepWithResult(kind, id) {
  const f = stepFacts(kind, id);
  if (!S.results[kind]?.report?.steps?.some((x) => x.id === id)) return f;
  const r = stepResultFacts(kind, id);
  return { ...f, text: `${f.text} How its result came about: ${r.text}`, notes: [...(f.notes ?? []), ...r.notes.filter((n) => !/^Settings of the step|More on the ⓘ page/.test(n))] };
}
function stepTables(kind, id) {
  const f = stepWithResult(kind, id), sm = S.results[kind]?.samples?.[id];
  const t = pipelineTable(kind), row = t.rows.filter((r) => r[2] === stepLabel(wfOf(kind).steps.find((s) => s.id === id)));
  const sdt = wfOf(kind).steps.find((x) => x.id === id)?.module === "sim.system_dynamics" ? S.results[kind]?.tables?.[`${id}.structure`] : null;
  const sdTables = sdt ? (() => {
    const loops = describeModel(sdt.rows).loops;
    return { equations: { columns: ["name", "kind", "reads", "equation", "units"], rows: sdt.rows.map((r) => [r[0], r[1], r[4], r[5], r[3]]), num_rows: sdt.num_rows },
      feedback_loops: { columns: ["loop", "variables", "stocks"], rows: loops.map((l, i) => [i + 1, l.variables.join(" → "), l.stocks.join(", ")]), num_rows: loops.length } };
  })() : {};
  const dst = wfOf(kind).steps.find((x) => x.id === id);
  const desTables = dst?.module === "sim.discrete_event" ? Object.fromEntries(["summary", "structure"].map((k) => [k, S.results[kind]?.tables?.[`${id}.${k}`]]).filter(([, t]) => t)
    .map(([k, t]) => [k, { columns: t.schema.map((x) => x.name), rows: t.rows.slice(0, 60), num_rows: t.num_rows }])) : {};
  const theory = pageSection(dst?.module, /theory/i);
  if (theory) f.notes = [...(f.notes ?? []), `Theory (from the ⓘ page): ${theory.text.slice(0, 1500)}`];
  return { ...f, tables: { step: { columns: PIPE_COLS, rows: row, num_rows: row.length }, ...sdTables, ...desTables, ...(sm ? { sample: { columns: sm.columns, rows: sm.rows.slice(0, 20), num_rows: sm.num_rows } } : {}) } };
}

// The data of a chart ✦ or a tool asks about: from the run cell it is in, the Run page or
// the last run, by its chart step when that is known (a variable can be in two charts).
function chartSeries(obj) {
  const v = obj.variable, kind = obj.kind === "analysis" ? "analysis" : "model", where = String(obj.id ?? "").split(":")[0];
  const cn = obj.cell ?? Number(where.match(/^cell(\d+)$/)?.[1]);
  const has = (ch) => (!obj.step || ch.step === obj.step) && (!v || ch.cols.includes(v));
  const fromCell = () => {
    const runs = S.cells.filter((c) => (c.kind === "run" || c.n === cn) && !c.errors && c.charts?.some(has));
    const cell = runs.find((c) => c.n === cn) ?? runs.at(-1);
    if (!cell) return null;
    const ch = cell.charts.find(has);
    return { ...ch, scenarios: (cell.scenarios ?? []).filter((s) => !s.errors).map((s) => ({ title: s.title, rows: s.charts.find((x) => x.step === ch.step)?.rows ?? [] })) };
  };
  const fromTables = (tables) => {
    const hit = Object.entries(tables ?? {}).find(([key, t]) => key.endsWith(".series") && (!obj.step || key === `${obj.step}.series`) && (!v || t.schema.some((c) => c.name === v)));
    if (!hit) return null;
    const id = hit[0].split(".")[0], p = wfOf(kind)?.steps.find((x) => x.id === id)?.params ?? {}, names = hit[1].schema.map((c) => c.name);
    const cols = names.slice(1).filter((n) => (p.primary ?? []).includes(n) || n === v);
    return { step: id, title: p.title ?? "", type: p.type ?? "line", x: names[0], cols: cols.length ? cols : names.slice(1, 2), aux: names.slice(1).filter((n) => !cols.includes(n)), params: comboParams(p), origins: chartOrigins(kind, `${id}.series`, names),
      rows: hit[1].rows.map((r) => [0, ...cols.map((n) => names.indexOf(n)), ...names.map((_, i) => i).filter((i) => i && !cols.includes(names[i]))].map((i) => r[i])), labels: tables[`${id}.labels`]?.rows ?? [], scenarios: [] };
  };
  if (where === "run") return fromTables(R.reply?.tables) ?? fromCell() ?? fromTables(S.results.model?.tables);
  if (where === "model" || where === "analysis") return fromTables(S.results[kind]?.tables) ?? fromCell();
  return fromCell() ?? fromTables(S.results[kind]?.tables);
}
// Assistant tool: a charted variable from the run output (chart-facts.js), with
// its scenarios and the results of the simulation step that computed it. A chart
// without a time axis answers from its categories or points; a distribution or a
// sector chart from the tables of its step.
function chartRunFacts(obj) {
  const m = modelRunFacts(), done = (f) => ({ text: f.text, notes: [...(f.notes ?? []), ...(m.notes ?? [])], tables: { ...(f.tables ?? {}), ...m.tables } });
  if (obj.view === "distribution") {
    const t = S.cells.find((c) => c.n === obj.cell)?.dists?.find((d) => d.step === obj.step)?.tables.box ?? S.results[obj.kind ?? "model"]?.tables?.[`${obj.step}.box`] ?? R.reply?.tables?.[`${obj.step}.box`];
    const cols = t?.schema.map((x) => x.name) ?? [], rows = (t?.rows ?? []).map((r) => Object.fromEntries(cols.map((n, i) => [n, r[i]])));
    return done(distributionFacts({ title: obj.label, column: obj.variable, group: obj.group ?? "" }, rows));
  }
  if (obj.view === "sector") {
    const t = R.reply?.tables?.[`${obj.step}.${obj.sector}`] ?? S.results.model?.tables?.[`${obj.step}.${obj.sector}`], cols = t?.schema.map((x) => x.name) ?? [];
    const ti = cols.indexOf("time"), vi = cols.indexOf(obj.variable);
    return done(seriesFacts({ title: obj.label, xs: (t?.rows ?? []).map((r) => r[ti]), ys: (t?.rows ?? []).map((r) => r[vi]) }));
  }
  const ch = chartSeries(obj);
  if (!ch) return { text: `There is no run with ${obj.label} yet. Run the model first.`, notes: [], tables: {} };
  const cd = chartData({ columns: [ch.x, ...ch.cols, ...(ch.aux ?? [])], rows: ch.rows }, { rows: ch.labels }, ch.params?.names, chartNames(ch));
  const names = obj.variables?.length ? obj.variables.filter((n) => cd.names.includes(n)) : [obj.variable ?? ch.cols[0]];
  const about = ch.title ? [`The chart “${ch.title}” shows ${names.map((n) => cd.title(n)).join(", ")} against ${ch.x}.`] : [];
  const orig = originalsText(cd.readable, names);
  if (orig) about.push(orig);
  const one = names.length === 1, titleOf = (n) => (one ? obj.label || cd.title(n) : cd.title(n));
  const f = ch.type === "scatter" || ch.type === "bubble" ? names.map((n) => pointFacts({ title: titleOf(n), xName: ch.x, xs: cd.xs, ys: cd.col(n) }))
    : Charts.TEXT_X.has(ch.type) || !(cd.xs.every((x) => Number.isFinite(x)) || Charts.dateAxis(cd.xs)) ? names.map((n) => categoryFacts({ title: titleOf(n), xName: ch.x, xs: cd.xs, ys: cd.col(n), share: ["pie", "doughnut", "polar"].includes(ch.type) },
      ch.scenarios.map((s) => ({ title: s.title, xs: s.rows.map((r) => r[0]), ys: s.rows.map((r) => r[ch.cols.indexOf(n) + 1]) }))))
    : names.map((n) => seriesFacts({ title: titleOf(n), xName: ch.x, xs: cd.xs, ys: cd.col(n) }, ch.scenarios.map((s) => ({ title: s.title, ys: s.rows.map((r) => r[ch.cols.indexOf(n) + 1]) }))));
  return done({ text: f.map((x) => x.text).join(" "), notes: [...about, ...f.flatMap((x) => x.notes)],
    tables: Object.assign({}, ...f.map((x, i) => Object.fromEntries(Object.entries(x.tables).map(([k, t]) => [one ? k : `${k}_${names[i]}`, t])))) });
}
// Assistant tool: what the last model run computed, from its simulation steps
// (processes, resources, waits) and the scenarios; for questions without a chart.
function modelRunFacts() {
  const notes = [], tables = {};
  for (const s of S.model.pipeline.steps) {
    if (s.module === "sim.discrete_event") {
      notes.push(...desFacts("model", s));
      const sm = S.results.model?.tables?.[`${s.id}.summary`];
      if (sm) tables[`${s.id}.summary`] = { columns: sm.schema.map((x) => x.name), rows: sm.rows.slice(0, 40), num_rows: sm.num_rows };
    } else if (s.module === "sim.system_dynamics") {
      const sdt = S.results.model?.tables?.[`${s.id}.structure`];
      if (sdt) notes.push(describeModel(sdt.rows).text);
    }
  }
  const sc = [...S.cells].reverse().find((x) => x.scenarios?.length);
  if (sc) { const f = scenarioFacts(sc); notes.push(f.text); Object.assign(tables, f.tables); }
  const text = S.results.model ? `From the last run of “${S.model.title ?? "the model"}”.` : "The model has not run yet in this session. Run it first.";
  return { text, notes, tables };
}

// A free question about a dataset in the model file (or one the analysis route
// cannot read): rows and columns are shown by the app itself; anything else is
// answered by the language model (every size, XS too) from the column
// statistics and the first rows, with every number checked (ADR-0012).
async function askDataset(c, q, d, obj) {
  if (!d) { Object.assign(c, datasetFacts(obj)); return; }
  const e = d.src, cols = e ? e.columns.map((x) => (typeof x === "string" ? x : x.name)) : [];
  const n = Math.min(200, Number(q.match(/\b(\d{1,3})\b/)?.[1]) || 20);
  const named = datasetNames(S.model.data?.[d.name], d.columns ?? []), hasNames = Object.keys(named).length > 0;
  const statCols = ["column", ...(hasNames ? ["readable name"] : []), "type", "missing", "min", "max", "values"];
  const stats = (d.columns ?? []).map((x) => [x.name, ...(hasNames ? [named[x.name] ?? ""] : []), x.type, x.missing ?? null, x.min ?? null, x.max ?? null, Array.isArray(x.values) ? x.values.slice(0, 8).join(", ") : ""]);
  if (pattern("show_rows").test(q) && e) {
    c.text = `The first ${Math.min(n, e.rows.length)} of ${fmt.format(e.rows.length)} rows of ${d.title}.`;
    c.tables = { [d.name]: { columns: cols, rows: e.rows.slice(0, n), num_rows: e.rows.length } };
    return;
  }
  if (pattern("columns").test(q)) {
    c.text = `${d.title} has ${cols.length || (d.columns ?? []).length} columns.`;
    c.tables = { columns: { columns: statCols, rows: stats, num_rows: stats.length } };
    return;
  }
  if (!modelHere()) { Object.assign(c, datasetFacts(obj)); c.notes = ["No language model in this browser, so this is the app's own summary. Ask for “rows” or “columns” to see them.", ...(c.notes ?? [])]; return; }
  const tables = {
    [`${d.name}.columns`]: { schema: statCols.map((name) => ({ name })), rows: stats, num_rows: stats.length },
    ...(e ? { [`${d.name}.first_rows`]: { schema: cols.map((name) => ({ name })), rows: e.rows.slice(0, 30), num_rows: e.rows.length } } : {}),
  };
  cellStatus(c, "The language model is reading the statistics and the first rows…");
  c.answer = await assistant.explain(q, { title: d.title, notes: d.description ? [d.description] : [] }, `${d.title}: column statistics and the first rows`, tables, { steps: [] },
    { size: S.size, onText: (x) => cellStatus(c, writing(x)) });
  if (c.answer?.kind === "none") { c.text = c.answer.text; c.answer = null; return; }
  c.text = `Answered from the column statistics and the first ${e ? Math.min(30, e.rows.length) : 0} rows of ${d.title} (${fmt.format(d.rows ?? 0)} rows in all).`;
}

// ------------------------------------------------------------ explanation pages (ⓘ)
// One Markdown page per module (steps/<name>/help.md): what the step does,
// the theory from the ground up, a worked example, pitfalls and references.
// The assistant reads them too (stepFacts, explainTerm).
// They load after the start, so the page is there sooner (owner, 2026-12-24); a question or a tool
// in that first moment waits for them, at most two seconds (pagesHere).
S.pages = {};
function loadPages() {
  S.pagesBusy = readPages().finally(() => { S.pagesBusy = null; });
}
const pagesHere = () => Promise.race([S.pagesBusy, new Promise((r) => setTimeout(r, 2000))]);
async function readPages() {
  await Promise.all(Object.entries(S.pageFile ?? {}).map(async ([id, f]) => {
    try { S.pages[id] = await fetchText(f); } catch { /* a module without a page: no ⓘ text */ }
  }));
}
const pageTitle = (id) => (S.pages[id]?.match(/^#\s+(.*)$/m)?.[1] ?? S.latest?.find((d) => d.id === id)?.title ?? id);
function pageSection(id, re) {
  const md = S.pages[id];
  return md ? mdSections(md).find((x) => re.test(x.title)) ?? null : null;
}
async function openExplain(id) {
  if (!S.pages[id] && S.pageFile?.[id]) { try { S.pages[id] = await fetchText(S.pageFile[id]); } catch { /* shown below */ } }
  let dlg = $("explain-dlg");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "explain-dlg"; dlg.className = "explain";
    dlg.setAttribute("aria-labelledby", "explain-title");
    document.body.append(dlg);
    dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest("[data-close]")) dlg.close(); });
  }
  const md = S.pages[id];
  dlg.innerHTML = `<div class="explain-head"><span id="explain-title">${esc(pageTitle(id))}</span><span class="mono muted small">${esc(id)}</span><span class="grow"></span><button data-close aria-label="Close the explanation">✕</button></div>
    <div class="explain-body" tabindex="0">${md ? mdToHTML(md.replace(/^#\s+.*\n/, "")) : `<p>There is no explanation page for this step yet.</p>`}</div>`;
  if (!dlg.open) dlg.showModal();
  dlg.querySelector(".explain-body").scrollTop = 0;
  dlg.querySelector("[data-close]").focus();
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-explain]");
  if (b) { e.preventDefault(); e.stopPropagation(); openExplain(b.dataset.explain); }
}, true);
// Clickable terms (A11, 7s): a term opens its section of a page in a popup, not a new cell.
async function termFacts(term) {
  const id = TERM_PAGES[term] ? term : TERMS.idOf(String(term ?? "").trim());
  if (!id) return null;
  const mod = TERM_PAGES[id][0];
  if (!S.pages[mod] && S.pageFile?.[mod]) { try { S.pages[mod] = await fetchText(S.pageFile[mod]); } catch { /* no page */ } }
  const e = termExplanation(id, S.pages, mdSections);
  return e && { ...e, page: pageTitle(mod) };
}
async function openTerm(id, word) {
  const e = await termFacts(id);
  if (!e) return;
  let dlg = $("term-dlg");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "term-dlg"; dlg.className = "explain termdlg";
    dlg.setAttribute("aria-labelledby", "term-title");
    document.body.append(dlg);
    dlg.addEventListener("click", (ev) => {
      if (ev.target === dlg || ev.target.closest("[data-close]")) dlg.close();
      else if (ev.target.closest("[data-explain]")) dlg.close();
    });
  }
  const paras = e.text.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  let shown = "", n = 0;
  for (const p of paras) { if (n && shown.length + p.length > 900) break; shown += `<p>${esc(p)}</p>`; n++; }
  dlg.innerHTML = `<div class="explain-head"><span id="term-title">${esc(word || e.section || id)}</span><span class="grow"></span><button data-close aria-label="Close">✕</button></div>
    <div class="explain-body" tabindex="0">${e.section ? `<p class="small muted">From “${esc(e.page)}”, section “${esc(e.section)}”</p>${shown}` : "<p>There is no explanation for this term yet.</p>"}
    <p><button data-explain="${esc(e.module)}">Read the whole page</button></p></div>`;
  if (!dlg.open) dlg.showModal();
  dlg.querySelector("[data-close]").focus();
}
document.addEventListener("click", (ev) => {
  const b = ev.target.closest?.("[data-term]");
  if (b) { ev.preventDefault(); ev.stopPropagation(); openTerm(b.dataset.term, b.textContent); }
}, true);
// A question such as "what is a standard deviation?": answered from the pages.
const TERM_Q = pattern("explain_term"); // "what is a standard deviation?": m[1] is the term
function explainTerm(q) {
  const m = TERM_Q.exec(String(q).trim());
  if (!m) return null;
  const term = m[1].replace(rx("\\s+{term_tail}$"), "").trim().toLowerCase();
  if (term.length < 3) return null;
  let best = null;
  // A known term, in either language (A11): straight to its section.
  const tid = TERMS.idOf(term), known = tid ? termExplanation(tid, S.pages, mdSections) : null;
  if (known?.section) best = { id: known.module, sec: { title: known.section, text: known.text }, score: 9 };
  for (const [id, md] of Object.entries(S.pages)) {
    for (const sec of mdSections(md)) {
      const t = sec.title.toLowerCase(), body = sec.text.toLowerCase();
      const score = (t.includes(term) ? 3 : 0) + (body.includes(term) ? 1 : 0) + (/theory|^the /.test(t) ? 0.5 : 0);
      if (score >= 1 && (!best || score > best.score)) best = { id, sec, score };
    }
  }
  if (!best) return null;
  const first = best.sec.text.split(/(?<=[.!?])\s+/).slice(0, 3).join(" ");
  return { id: best.id, text: `${first}`,
    notes: [`From the explanation page “${pageTitle(best.id)}”, section “${best.sec.title}”. Open it with ⓘ on a step of that kind.`, best.sec.text.slice(0, 1800)] };
}

// Answers the app gives itself, without a language model: what a step does,
// what a log line or an error means.
function stepFacts(kind, id) {
  const wf = wfOf(kind), s = wf?.steps.find((x) => x.id === id);
  if (!s) return { text: `Step ${id} is no longer in the ${kind} pipeline.` };
  const def = findDef(S.defs, s.module, s.version);
  const st = S.stepState[kind]?.[id];
  const rep = S.results[kind]?.report?.steps?.find((x) => x.id === id);
  const errs = S.log.filter((l) => l.step === id && l.level === "ERROR").map((l) => l.msg);
  const ins = Object.entries(s.inputs ?? {}).map(([k, v]) => `${k} ← ${v}`);
  const params = Object.entries(s.params ?? {}).filter(([k]) => k !== "primary").map(([k, v]) => `${k} = ${typeof v === "string" ? v : JSON.stringify(v)}`.slice(0, 120));
  const first = String(def?.description ?? "").split(/(?<=\.)\s/)[0];
  const text = `${stepLabel(s)} uses module ${s.module} ${s.version}${def?.title ? ` (${def.title})` : ""}${first ? `: ${first}` : "."}`;
  const facts = [
    ...(def?.description && def.description !== first ? [def.description.slice(first.length).trim()].filter(Boolean) : []),
    ins.length ? `Reads: ${ins.join(", ")}.` : "Reads no other step: it is a source.",
    outputsOf(s).length ? `Produces: ${outputsOf(s).join(", ")}.` : "",
    params.length ? `Settings: ${params.join("; ")}.` : "",
    st ? `State: ${({ done: "done", cache: "from the cache", err: "failed", run: "running", waiting: "waiting" })[st] ?? st}${rep ? `, ${rep.rows_in ?? "?"} → ${rep.rows_out ?? "?"} rows in ${(rep.seconds ?? 0).toFixed(2)} s` : ""}.` : "Not run yet.",
  ].filter(Boolean);
  const sdt = s.module === "sim.system_dynamics" ? S.results[kind]?.tables?.[`${id}.structure`] : null;
  if (sdt) facts.unshift(describeModel(sdt.rows).text); // the model's own structure (ADR-0024)
  if (s.module === "sim.discrete_event") facts.unshift(...desFacts(kind, s)); // processes and their results (ADR-0034)
  const what = pageSection(s.module, /^what this step does$/i);
  if (what) facts.push(`${what.text.split(/(?<=[.!?])\s+/).slice(0, 2).join(" ")} The theory behind it is on the ⓘ page of the step (“${pageTitle(s.module)}”).`);
  return { text, notes: facts, errors: errs.length ? errs : null };
}
// A discrete event step: its processes from the structure, its results from the summary (7j).
function desFacts(kind, s) {
  const t = S.results[kind]?.tables ?? {}, st = t[`${s.id}.structure`], sm = t[`${s.id}.summary`];
  const opt = { timeUnit: s.params?.time_unit || "time unit", entity: s.params?.entity || "entities" };
  if (!st) return [];
  const d = describeProcesses(st.rows, opt);
  return [d.text, ...d.processes.map((p) => `Route of ${p.process}: ${p.script}.`),
    ...(sm ? summaryFacts(sm.schema.map((x) => x.name), sm.rows, opt) : []),
    `Run: ${s.params?.stop ?? "?"} ${opt.timeUnit}s, seed ${s.params?.seed ?? 1}${s.params?.warmup ? `, statistics after a warm-up of ${s.params.warmup}` : ""}; another seed gives another day.`];
}
// A dataset summed up from its statistics at rest (no rows read, no language model).
function datasetFacts(obj) {
  const d = datasetsOfModel().find((x) => x.id === obj.id);
  if (!d) return { text: `Dataset ${obj.label} is no longer in this model.` };
  const cols = d.columns ?? [], named = datasetNames(S.model.data?.[d.name], cols), both = (c) => (named[c.name] ? `${c.name} (${named[c.name]})` : c.name);
  const where = d.embedded ? "stored in the model file" : d.url ? `read from ${hostOf(d.url)}` : `the workspace file ${d.path}`;
  const used = [["model", S.model.pipeline], ["analysis", S.model.analyses[0].pipeline]].filter(([, w]) => w.steps.some((s) => datasetFor(s)?.id === d.id)).map(([k]) => k);
  const text = `${d.title}: ${d.rows != null ? `${fmt.format(d.rows)} rows` : "rows unknown"}${cols.length ? ` × ${cols.length} columns` : ""}, ${where}${used.length ? `; used by the ${used.join(" and the ")} pipeline` : "; not used by a pipeline yet"}.`
    + (cols.length ? ` Columns: ${cols.slice(0, 8).map(both).join(", ")}${cols.length > 8 ? ", …" : ""}.` : "");
  const e = d.name !== undefined ? S.model.data?.[d.name] : null;
  const sx = e?.sdmx ? [`From ${PROFILES[e.sdmx.provider]?.name ?? e.sdmx.provider} (SDMX dataflow ${e.sdmx.flow}), licence ${e.licence ?? "not stated"}.`, ...(e.definition ? [`Definition: ${Object.entries(e.definition).map(([k, v]) => `${k} ${v}`).join("; ")}.`] : [])] : [];
  const notes = [...sx, ...cols.map((c) => `${c.name}${named[c.name] ? ` “${named[c.name]}”` : ""} (${c.type})${c.min !== undefined ? `: ${fmtNum(c.min)} to ${fmtNum(c.max)}` : Array.isArray(c.values) ? `: ${c.values.length} value(s), e.g. ${c.values.slice(0, 4).join(", ")}` : ""}${c.missing ? `, ${c.missing} missing` : ""}`)];
  if (e) notes.unshift(`Terms for the person: ${termsText(termsOf(e))}`);
  if (mapCountText(d.name)) notes.unshift(mapCountText(d.name));
  const copy = d.url ? S.cache?.entry(d.url) : null;
  if (d.url) notes.unshift(`${copy?.stored ? `Local copy of ${copyDate(copy)}` : "No local copy yet"}${e?.fingerprint ? `, version ${e.fingerprint}` : ""}. Every run checks the source for newer figures.`);
  const use = datasetUseFacts(d);
  return { text: use.length ? `${text} How the pipeline uses it: ${use.join(" ")}` : text, notes };
}
const LOG_HELP = [
  [/not found|HTTP 404|Data not found/i, "A data file the model refers to is not on this server. Check its path on the Model page, or add the data again on the Data page."],
  [/HTTP 4\d\d|HTTP 5\d\d|fetch|network/i, "Reading a file or an address failed. For an https:// address, the server may be down or may not allow this; a local copy (Data page) avoids it."],
  [/device (was )?lost|DEVICE_HUNG|GPU/i, "The GPU dropped the language model, usually for lack of GPU memory. Choose a smaller size or close other GPU-heavy tabs."],
  [/Content-Security|CSP/i, "The page may only talk to this server (ADR-0016). Open data from elsewhere through the Data page, which reads it via the server."],
  [/not a trusted host/i, "The data comes from a host that is not on the trusted list (app/data/trusted_hosts.json). Check the source before you rely on the results."],
  [/module definitions|serve\.py/i, "The page could not load its modules. Start the workspace with python python/tools/serve.py."],
  [/scaled down|cannot run this size|prefers/i, "The model asks for a larger assistant than this computer can run; the app uses the largest size that fits."],
  [/restored/i, "Results from an earlier session on this computer were put back. Open the model file again to start afresh."],
  [/finished|started|Opened|loaded|named|Saved/i, "A normal progress message; nothing needs to be done."],
];
function logFacts(text, step) {
  const help = LOG_HELP.find(([re]) => re.test(text))?.[1] ?? "The app wrote this while it worked. If the run gives a result, nothing needs to be done; if not, open the step it names.";
  return { text: help, notes: step ? [`It is about step ${step}; open it in the Pipeline.`] : [] };
}

// Ask: one notebook cell per question. obj is what the question is about
// ({type: step|dataset|chart|log|error, id, label, kind, variable}).
const ASK_DEFAULT = { model: () => "What does this model do?", result: () => "Which group is highest and lowest?", step: () => "What does this step do?", stepresult: (o) => `How did ${o.label} come about?`, dataset: () => "Summarize this dataset and how the pipeline uses it", chart: (o) => (isSourceChart(o) ? "What does this chart show?" : `Why does ${o.label} ${o.still ? "look" : "change"} like this?`), log: () => "What does this message mean?", error: () => "What does this error mean?", pipeline: () => "Explain this pipeline", run: () => "Explain how this run went", scenarios: () => "Compare the scenarios with the base", sources: () => "How do these sources differ?", dominance: () => "Which feedback loops dominate when?" };
// What the app itself says about an object, at once and without the language model: a click on ✦
// always shows a text (owner, 2026-12-23), also while a model loads or hangs, when it fails, or
// when another question is still being answered.
function appAnswer(o, q = "") {
  let f = null;
  try {
    const kind = o.kind ?? "model", cell = (has) => S.cells.find((x) => x.n === o.cell && has(x)) ?? S.cells.find(has);
    const facts = { step: () => stepWithResult(kind, o.id), stepresult: () => stepResultFacts(kind, o.id, o.output), dataset: () => datasetFacts(o), chart: () => chartRunFacts(o),
      log: () => logFacts(o.label, o.step), error: () => logFacts(o.label, o.step), pipeline: () => pipelineFacts(kind), run: runFacts, sources: sourcesFacts, model: modelFacts, result: resultFacts,
      scenarios: () => { const c = cell((x) => x.scenarios?.length); return c && scenarioFacts(c); }, dominance: () => { const c = cell((x) => x.dominance?.periods?.length); return c && dominanceFacts(c); },
      catalogue: () => catalogueFacts(q, o.module), runbook: runbookFacts, notebook: notebookFacts };
    f = facts[o.type]?.() ?? null;
  } catch (e) { log("WARN", "assistant", `no facts for ${o.type} ${o.label}: ${String(e?.message ?? e).split("\n")[0]}`); }
  if (f?.text?.trim()) return { text: f.text, notes: f.notes ?? [], errors: f.errors ?? null };
  return { text: `The app has no explanation of its own for ${o.label ? `“${o.label}”` : "this part of the page"}. Ask your question about it in the command bar at the top, or look in Help.`, notes: [], errors: null };
}
const hasAnswer = (c) => !!(c.text?.trim() || c.lead?.trim() || c.answer?.before?.trim() || c.chain?.length);
const asksChange = (q) => agentOn() && (changeAsked(q, S.model.pipeline, S.latest) || !!newAsked(q));
// A request for a new step in the pipeline on screen (new-step.js); null when it is none.
const addKind = () => (S.tab === "analysis" ? "analysis" : "model");
const newAsked = (q) => { const steps = wfOf(addKind())?.steps ?? []; if (!steps.length || !newStep(q, steps, S.latest)) return null; const ctx = colCtx(addKind()); return newStep(q, steps, S.latest, [...new Set(steps.flatMap((s) => (s.inputs && Object.keys(s.inputs).length ? choicesFor(s, ctx).columns : columnsOfRef(`${s.id}.${findDef(S.defs, s.module, s.version)?.outputs?.[0]?.name ?? "data"}`, ctx)?.columns ?? []).map((c) => c.name)))]); };
// "Which settings does the chart step have, which columns can I choose?": the pipeline and the step it names (owner, 2026-12-24).
function choicesAsked(q) {
  for (const kind of [S.tab === "analysis" ? "analysis" : "model", S.tab === "analysis" ? "model" : "analysis"]) { const s = asksChoices(q, wfOf(kind)); if (s) return { kind, id: s.id, label: stepLabel(s) }; }
  return null;
}
// Its settings with their names on the page, what they are now and the choices, and the columns: as the tool read_step gives them.
async function choicesFacts({ kind, id, label }) {
  const r = await stepOptions({ step: id, pipeline: kind }), said = (v) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
  const rows = r.settings.map((o) => [o.name, said(o.now), (o.options ?? []).map((x) => said(x?.value ?? x)).join(", "), o.help]);
  const open = r.settings.filter((o) => o.still_to_choose).map((o) => o.name);
  const text = [`The step “${label}” (${r.does}) has ${rows.length} setting${rows.length === 1 ? "" : "s"}: ${rows.map((x) => x[0]).join(", ")}.`,
    open.length ? `Still to choose: ${open.join(", ")}.` : "",
    r.columns.length ? `The columns to choose from: ${r.columns.map((x) => `${x.name} (${x.type})`).join(", ")}.` : r.columns_not_known ? `The columns are not known yet: ${r.columns_not_known}.` : ""].filter(Boolean).join(" ");
  return { text, notes: ["Click the step on the Model page to change its settings."], tables: { settings: { columns: ["setting", "now", "choices", "what it does"], rows, num_rows: rows.length } } };
}
// The names in the data of the model, and the words it uses (name-slips.js).
const spellings = () => namesIn(dataTables().filter((t) => t.rows), [S.model.title, ...S.model.pipeline.steps.map(stepLabel), ...Object.values(aboutTables()).map((x) => x.title), ...Object.values(variableTitles()), ...modelVariables().map((v) => v.title)].filter((x) => typeof x === "string"));
// A name in the question with a slip of the finger (owner, 2026-12-28): the question goes on with the name of the data and the
// answer says so; when two names fit, the person says which one ({ask: true}). The app does it, the same with every language
// model and without one. A change to the model and a written statement stay as they are.
function nameSlips(c, q) {
  const before = chat.cells().find((x) => x !== c), a = before?.nameAsk, i = a ? c.pick ?? chosen(q, a.choices) : -1;
  if (i >= 0) {
    c.read = fixedAnswer("name_read", a.q).replace("{said}", () => a.said).replace("{name}", () => a.choices[i]);
    return { q: a.q.replace(a.said, () => a.choices[i]) };
  }
  if (isStatement(q) || changeAsked(q, S.model.pipeline, S.latest) || asksChange(q)) return { q };
  const r = readNames(q, spellings());
  if (r.ask) {
    c.text = `${fixedAnswer("name_which", q).replace("{said}", () => r.ask.said)}\n\n${r.ask.choices.map((x, j) => `${j + 1}. ${x}`).join("\n")}`;
    c.nameAsk = { q: r.question, said: r.ask.said, choices: r.ask.choices };
    log("INFO", "assistant", `the name “${r.ask.said}” is not in the data; asked which one is meant: ${r.ask.choices.join(", ")}`);
    return { q, ask: true };
  }
  if (r.read.length) {
    c.read = r.read.map((x) => fixedAnswer("name_read", q).replace("{said}", () => x.said).replace("{name}", () => x.name)).join(" ");
    log("INFO", "assistant", `names read: ${r.read.map((x) => `“${x.said}” as “${x.name}”`).join(", ")}`);
  }
  return { q: r.question };
}
// A name that a tool gets, as it is written in the data: {name, notes}; without one the names that come close: {maybe}.
function spelled(x) {
  if (typeof x !== "string") return { name: x, notes: [] };
  const all = spellings(), hit = nameMeant(x, all.names), r = hit ? null : readNames(x, all);
  if (hit?.name) return { name: hit.name, notes: [readAs({ said: x, name: hit.name })] };
  return { name: r?.question ?? x, notes: (r?.read ?? []).map(readAs), maybe: hit?.maybe ?? r?.ask?.choices ?? null };
}
const closeNames = (x) => (x?.maybe ? ` Names that come close: ${x.maybe.join(", ")}.` : "");

// On another website (ai="on"): the visitor did not ask for a download of gigabytes, so the first question asks
// before the language model comes in. Without it the app answers what it knows itself.
async function visitorAgrees() {
  await assistant.gpu();
  if (S.agreed || assistant.modelId || !modelHere() || (await weightsCached(globalThis.caches, modelAt(S.size).id).catch(() => false))) return;
  const text = `To answer, this page can download a language model once (${modelAt(S.size).downloadGB} GB). It then runs on your own computer, and your question stays there.`;
  announce(text);
  S.agreed = await new Promise((done) => confirmBar(text, () => done(true), { text: "Download and answer", not: "Answer without it", no: () => done(false) }));
  if (S.agreed) return;
  S.declined = "You chose to answer without a language model. Reload the page to choose again.";
  paintLlm();
  log("INFO", "assistant", "the visitor chose to answer without a language model");
}

async function ask(q, obj = null, reply = null) {
  if (embed.on && embed.options.ai !== "on") { toast("There is no assistant on this website."); return; }
  const sparked = obj, clicked = !!obj && (!String(q ?? "").trim() || obj.type === "catalogue"); // ✦ itself, not a question typed about the object
  q = String(q ?? "").trim() || (obj ? ASK_DEFAULT[obj.type]?.(obj) ?? "What is this?" : "");
  if (narrow() && !S.nbOpen && current() !== "overview" && current() !== "output") { S.nbOpen = true; route(); } // the answer in view, not only a dot
  if (S.pagesBusy && !clicked) await pagesHere(); // ✦ itself answers at once
  if (S.asking && clicked) { // the language model is at work on another question: the app answers this one
    const c = newAskCell(q, obj), f = appAnswer(obj, q);
    Object.assign(c, f, { status: "", notes: ["The assistant is still working on another question, so this is the app's own answer. Click ✦ again when it is done for the assistant's words.", ...f.notes] });
    log("INFO", "assistant", `question about ${obj.type} ${obj.label}: ${q} (answered by the app; the assistant is busy)`);
    announce(`Answer ready: ${c.text}`);
    saveNotebook(); renderNotebooks(); showCell(c.n);
    return;
  }
  if (S.asking || !q) return;
  const written = obj ? null : storyUI.answer(q); // a question the maker answered: that answer, also without a language model
  if (written) {
    const c = newAskCell(q, null);
    Object.assign(c, written, { status: "" });
    log("INFO", "assistant", `question: ${q} (answered by the maker of the model)`);
    announce(`Answer ready: ${c.text}`);
    saveNotebook(); renderNotebooks(); showCell(c.n);
    return;
  }
  // "Delete the step sex": the app does it itself, the same with every language model and without one (owner, 2026-12-25).
  const doomed = clicked ? null : removal(q, S.model, S.tab);
  if (doomed?.sure) {
    const c = newAskCell(q, null);
    c.status = "";
    if (S.readOnly) c.text = READ_ONLY_MSG;
    else {
      let r = null;
      await withUndo("remove_step", () => { for (const s of doomed.steps) r = HANDLERS.remove_step({ step: s.id, pipeline: doomed.pipeline }); });
      c.text = fixedAnswer("steps_deleted", q).replace("{steps}", doomed.steps.map((s) => `“${s.label}”`).join(", "));
      if (doomed.left) { const l = wfOf(doomed.pipeline).steps.map((s) => `“${stepLabel(s)}”`).join(", "); c.text += ` ${l ? fixedAnswer("steps_left", q).replace("{steps}", l) : fixedAnswer("no_steps_left", q)}`; }
      c.notes = r?.problems ?? [];
    }
    log("INFO", "assistant", `question: ${q} (done by the app)`);
    announce(`Answer ready: ${c.text}`);
    saveNotebook(); renderNotebooks(); showCell(c.n);
    if (doomed.then && !S.readOnly) await ask(doomed.then); // "… and show me the chart": the rest is a question of its own
    return;
  }
  if (embed.on) await visitorAgrees();
  if (S.asking) return;
  S.asking = true;
  showBar(barNow); // a quiet load shows its bar from here on
  stopThinking();
  if (!obj) reply ??= chat.reply(q); // typed in the command bar: the choice, or the words, that the assistant asked for
  const c = newAskCell(q, obj, reply), asked = performance.now(), spent = assistant.spent = noCost();
  paintCmd();
  if (clicked) { c.text = appAnswer(obj, q).text; cellStatus(c, "The app's answer is below; the assistant is looking further…"); renderNotebooks(); showCell(c.n); }
  await S.thinkP?.catch(() => {});
  if (S.llm.state === "loading") cellStatus(c, clicked ? "The app's answer is below; the language model is still loading…" : "Waiting for the language model to finish loading…");
  await S.preload?.catch(() => {}); // a size that is still loading finishes first
  spent.loading = (performance.now() - asked) / 1000;
  log("INFO", "assistant", `question${obj ? ` about ${obj.type} ${obj.label}` : ""}: ${q}`);
  if (!clicked) {
    const slip = nameSlips(c, q);
    q = slip.q;
    if (slip.ask) {
      S.asking = false; c.status = "";
      announce(`Answer ready: ${c.text}`);
      saveNotebook(); renderNotebooks(); showCell(c.n); paintCmd();
      return;
    }
  }
  if (obj?.type === "chart" && obj.variable && !WHY_RE.test(q)) noteUse(obj.variable, obj.label);
  // A question about the pipeline or the run without an object is about the pipeline on screen.
  // "Add a step that sorts the regions": a change for the tool loop, although it names a step, rows or columns.
  const web = obj || changeAsked(q, S.model.pipeline, S.latest) ? null : webQuestion(q, S.model); // asks for the internet
  // This size only answers and looks things up (config.js tools: "internet"): it says so, and which size does change the model (owner, 2026-12-27).
  const answersOnly = !obj && modelHere() && lookupOnly(S.size) && changeAsked(q, S.model.pipeline, S.latest) && !rx("^(?:{change_lead}\\s+)*{data_verb}\\b").test(q);
  const change = !obj && (answersOnly || asksChange(q)), choices = !obj || ["step", "pipeline"].includes(obj.type) ? choicesAsked(q) : null;
  // Typed as a person would click ✦: "what does this model do?" is about the model;
  // rows, columns or a summary of data the question names are about that dataset.
  if (!obj && pattern("explain_model").test(q)) obj = { type: "model", id: "model", label: S.model.title ?? "" };
  if (!obj && !change && !choices && ["show_rows", "columns", "summarise"].some((id) => pattern(id).test(q))) {
    const d = datasetsOfModel().find((x) => x.name && new RegExp(`\\b${String(x.name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/_/g, "[_ ]")}\\b`, "i").test(q));
    if (d) obj = { type: "dataset", id: d.id, name: d.name, label: shortTitle(d) };
  }
  if (!obj && pattern("discover").test(q)) obj = { type: "discover", id: "discover", label: "Sources for a question" };
  if (!obj && pattern("catalogue").test(q)) obj = { type: "catalogue", id: "catalogue", module: null, label: "Step catalogue" };
  // a why-question that names a charted series of a source ("Unemployment rate, OECD") is about that chart, not about how the sources differ
  if (!obj && WHY_RE.test(q)) {
    const run = [...S.cells].reverse().find((x) => x.kind === "run" && !x.errors && x.charts?.length);
    const named = (run?.charts ?? []).flatMap((ch) => ch.cols.map((n) => ({ type: "chart", id: `cell${run.n}:${ch.step}:${n}`, step: ch.step, variable: n, label: ch.labels?.find((r) => r[0] === n)?.[1] ?? "" })))
      .filter((o) => o.label.length >= 4 && lc(q).includes(lc(o.label))).sort((a, b) => b.label.length - a.label.length)[0];
    if (named && isSourceChart(named)) obj = named;
  }
  if (!obj && (sdmxSources().length > 1 || relationsFacts().pairs.length) && pattern("sources").test(q)) obj = { type: "sources", id: "sources", label: "External sources" };
  if (!obj && pattern("dominance").test(q) && S.cells.some((x) => x.dominance?.periods?.length)) { const dc = S.cells.find((x) => x.dominance?.periods?.length); obj = { type: "dominance", id: `cell${dc.n}`, cell: dc.n, label: "Loop dominance" }; }
  if (!obj && !change && pattern("scenarios").test(q) && S.cells.some((x) => x.scenarios?.length)) { const sc = S.cells.find((x) => x.scenarios?.length); obj = { type: "scenarios", id: `cell${sc.n}`, cell: sc.n, label: "Scenarios compared" }; }
  if (!obj && !change && !choices && pattern("pipeline").test(q) && !WHY_RE.test(q) && !(modelHere() && asksWhether(q))) obj = { type: "pipeline", id: S.tab, kind: S.tab, label: S.tab === "analysis" ? "Answer pipeline" : "Model pipeline" };
  if (!obj && !change && pattern("runbook").test(q)) obj = { type: "runbook", id: "runbook", label: "Runbook" };
  else if (!obj && !change && pattern("notebook").test(q) && !WHY_RE.test(q)) obj = { type: "notebook", id: "notebook", label: "Notebook" };
  if (obj && !c.object) { c.object = obj; renderNotebooks(); }
  // "May I use these data commercially?": the terms of the data, as the app knows them; a dataset it names or is asked about comes first.
  const termsQ = (!obj || ["dataset", "chart", "result", "stepresult", "sources"].includes(obj.type)) && pattern("data_terms").test(q) && Object.keys(S.model?.data ?? {}).length > 0;
  const isDefault = obj && q === ASK_DEFAULT[obj.type]?.(obj);
  const term = !obj ? explainTerm(q) : null;
  const aboutSize = (!obj || ["chart", "step", "stepresult", "result", "run", "pipeline"].includes(obj.type)) && pattern("chart_size_help").test(q); // "how do I make this chart bigger?" (owner, 2026-12-22)
  const helpT = aboutSize ? topicOf("charts") : !obj && !term && !change ? helpTopicFor(q) : null; // "what are the system requirements?": answered from Help (A35)
  try {
    if (obj?.type === "other") { Object.assign(c, appAnswer(obj, q)); return; }
    if (web?.sure && !web.known && await askWeb(c, q, web)) { c.object = null; return; }
    // "Calculate the standard deviation of the price": the app calculates it once (calc-once.js).
    if (!sparked && !choices && await askWhich(c, q)) return;
    // Two different things in one question: the person asks them one at a time, no half answer (owner, 2026-12-27).
    const two = !sparked && !choices && !change && !web && !changeAsked(q, S.model.pipeline, S.latest) ? twoQuestions(q) : null;
    if (two) {
      c.object = null; c.asksBack = true; c.text = fixedAnswer("one_thing", q).replace("{first}", () => two[0]);
      log("INFO", "assistant", `two things in one question: “${two[0]}” and “${two[1]}”; asked for one at a time`);
      return;
    }
    // A statement that the person writes: the app runs it as it stands, for every size and without a language model.
    if (!sparked && !choices && await runWritten(c, q)) return;
    // "Which columns does the table orders have?" names a dataset, but asks for what the data tools read.
    const reads = !sparked && !choices && !change && !termsQ && !term && !helpT && !web && (!obj || obj.type === "dataset" || (obj.type === "pipeline" && rx("{which_step}").test(q))) && readsRather(q);
    if (reads) obj = null;
    const steps = S.model.pipeline.steps;
    if (!sparked && !choices && !change && !changeAsked(q, S.model.pipeline, S.latest) && steps.length && rx("{step_count}").test(q)) { // the app counts its own steps; no table of the data holds them
      c.object = null; c.text = fixedAnswer("step_count", q).replace("{n}", steps.length).replace("{steps}", () => steps.map((s) => s.id).join(", "));
      log("INFO", "assistant", "the steps of the pipeline counted by the app");
      return;
    }
    // "How many provinces have more than 30 municipalities?": the groups are known by name, so the app counts their rows itself.
    if (!sparked && !choices && !change && !two && countGroups(c, q)) return;
    if (!sparked && !choices && !WHY_RE.test(q) && await askCalculation(c, q)) return;
    if (answersOnly) { c.text = fixedAnswer("only_answers", q).replace("{size}", S.size); return; }
    // In free words ("what do these cars cost?"): the language model says what to calculate, the app does it (calc-order.js).
    if (!sparked && !choices && !change && !termsQ && !term && !helpT && !WHY_RE.test(q) && !asksMainResult(q) && !reads && await askOrder(c, q)) return;
    if (choices) {
      const facts = await choicesFacts(choices);
      if (!assistant.modelId) { Object.assign(c, facts); return; }
      await askTables(c, q, `The settings of the step ${choices.label} and what can be chosen`, facts);
      return;
    }
    if (termsQ) {
      const named = obj?.type === "dataset" ? datasetsOfModel().find((x) => x.id === obj.id)?.name : Object.keys(S.model.data).find((n) => lc(q).includes(lc(n)));
      const r = AGENT_HANDLERS.read_data_terms({ name: named }), notes = r.data.filter((d) => d.attribution).map((d) => d.attribution);
      if (!assistant.modelId) { Object.assign(c, { text: r.text, notes }); return; }
      await askTables(c, q, "The terms of use of the data in this model", { text: r.text, notes });
      return;
    }
    if (!obj && !change && asksMainResult(q)) { await askMainResult(c, q); return; }
    if (helpT) {
      c.help = helpT.id;
      // Fixed facts about the app: the same short answer in every size, not worded by the language
      // model, which left steps out (size S, owner 2026-12-22).
      if (aboutSize) { Object.assign(c, { text: fixedAnswer("chart_size", q, "chart_size_q"), notes: [fixedAnswer("chart_size_more", q, "chart_size_q")] }); return; }
      const notes = [`From Help › ${helpT.title}; the Help button opens it.`], text = `${helpPlain(helpMd(helpT.id, { short: true }))}\n\n${notes[0]}`;
      if (!assistant.modelId) { Object.assign(c, { text, notes }); return; }
      await askTables(c, q, `Help page: ${helpT.title}`, { text, notes });
      return;
    }
    if (term) {
      c.explain = term.id;
      if (!assistant.modelId) { Object.assign(c, { text: term.text, notes: term.notes }); return; }
      await askTables(c, q, `Explanation page: ${pageTitle(term.id)}`, term);
      return;
    }
    if (obj?.type === "model" || obj?.type === "result") {
      const facts = obj.type === "model" ? modelFacts() : resultFacts();
      if (!assistant.modelId) { Object.assign(c, facts); return; }
      await askTables(c, q, obj.type === "model" ? `The model “${S.model.title ?? ""}”` : "The main result of the model", facts);
      return;
    }
    if (obj?.type === "stepresult") {
      const facts = stepResultFacts(obj.kind ?? "model", obj.id, obj.output);
      if (isDefault || WHY_RE.test(q)) await addWhyFacts(c, facts, obj);
      if (!assistant.modelId) { Object.assign(c, facts); return; }
      await askTables(c, q, `How the result ${obj.label} was made`, facts);
      return;
    }
    // ✦ on a step: with a loaded language model it words the answer from the facts (owner,
    // 2026-12-20: "these ✦ clicks are not answered by the LLM"); without one the app answers.
    // A step that has run also says how its result came about.
    if (obj?.type === "step") {
      const plain = isDefault && !assistant.modelId, facts = plain ? stepWithResult(obj.kind ?? "model", obj.id) : stepTables(obj.kind ?? "model", obj.id);
      if (isDefault || WHY_RE.test(q)) await addWhyFacts(c, facts, obj);
      if (plain) { Object.assign(c, facts); return; }
      await askTables(c, q, `Step ${obj.label}`, facts);
      return;
    }
    if (obj?.type === "catalogue") {
      const facts = catalogueFacts(q, obj.module);
      if (!assistant.modelId) { Object.assign(c, facts); return; }
      await askTables(c, q, obj.module ? `The step ${obj.module} in the catalogue` : "Steps in the catalogue that fit the question (choose and explain)", facts);
      return;
    }
    if (obj?.type === "discover") {
      const facts = await discoverFacts(q);
      if (!assistant.modelId) { Object.assign(c, facts); return; }
      await askTables(c, q, "Candidate tables for this research question (rank them and explain the choice)", facts);
      return;
    }
    if (obj?.type === "sources") {
      const facts = sourcesFacts();
      if (isDefault && !assistant.modelId) { Object.assign(c, facts); return; }
      await askTables(c, q, "External sources and their definitions", facts);
      return;
    }
    if (obj?.type === "dominance") {
      const dc = S.cells.find((x) => x.n === obj.cell && x.dominance?.periods?.length) ?? S.cells.find((x) => x.dominance?.periods?.length);
      const facts = dc ? dominanceFacts(dc) : { text: "There is no loop dominance yet. Run a system dynamics model with the parameter dominance, or ask why a World3 variable changes.", tables: {} };
      if (isDefault && !assistant.modelId) { Object.assign(c, facts); return; }
      await askTables(c, q, "Loop dominance: which feedback loops drive the model when", facts);
      return;
    }
    if (obj?.type === "scenarios") {
      const sc = S.cells.find((x) => x.n === obj.cell && x.scenarios?.length) ?? S.cells.find((x) => x.scenarios?.length);
      const facts = sc ? scenarioFacts(sc) : { text: "There are no scenario results yet. Define a scenario on the Model page and run the model.", tables: {} };
      if (sc) addScenarioWhy(facts, sc);
      if (isDefault && !assistant.modelId) { Object.assign(c, facts); return; }
      await askTables(c, q, "Scenarios compared with the base", facts);
      return;
    }
    if (obj?.type === "runbook" || obj?.type === "notebook") {
      const facts = obj.type === "runbook" ? runbookFacts() : notebookFacts();
      if (!assistant.modelId) { Object.assign(c, facts); return; }
      await askTables(c, q, obj.label, facts);
      return;
    }
    if (obj?.type === "pipeline" || obj?.type === "run") {
      const facts = obj.type === "run" ? runFacts() : pipelineFacts(obj.kind ?? "model");
      // why a run gives what it gives: its main result, explained as its chart is
      const mv = !isDefault && WHY_RE.test(q) && obj.kind !== "analysis" ? mainVariable() : null, mo = mv && { type: "chart", id: `chart:${mv.name}`, variable: mv.name, label: mv.title };
      if (mo && chartSeries(mo)) { const f = chartRunFacts(mo); await addWhyFacts(c, f, mo, q); facts.basis = f.basis; facts.text = `${f.text} ${facts.text}`; facts.notes = [...f.notes, ...(facts.notes ?? [])]; facts.tables = { ...f.tables, ...(facts.tables ?? {}) }; }
      if (isDefault && !assistant.modelId) { Object.assign(c, facts); return; } // never load a model for the default question
      await askTables(c, q, obj.label, facts);
      return;
    }
    if ((obj?.type === "log" || obj?.type === "error") && (isDefault || !assistant.modelId)) {
      const facts = logFacts(obj.label, obj.step);
      if (!assistant.modelId) { Object.assign(c, facts); return; }
      await askTables(c, q, `The ${obj.type === "log" ? "log" : "error"} message of the app: “${obj.label}”`, { ...facts, basis: "message" });
      return;
    }
    if (obj?.type === "dataset" && isDefault) { const f = datasetFacts(obj); if (!assistant.modelId) { Object.assign(c, f); return; } await askTables(c, q, `The dataset ${obj.label} and how the pipeline uses it`, f); return; }
    const dsObj = obj?.type === "dataset" ? datasetsOfModel().find((x) => x.id === obj.id) : null;
    // why its figures are what they are: where the data come from and what the pipeline does with them, not its rows
    if (obj?.type === "dataset" && WHY_RE.test(q)) { await askTables(c, q, `The dataset ${obj.label} and how the pipeline uses it`, datasetFacts(obj)); return; }
    if (dsObj?.embedded || (obj?.type === "dataset" && !promptDatasets(S.model, S.datasets).some((d) => d.id === obj.id || d.name === obj.name))) { await askDataset(c, q, dsObj, obj); return; }
    for (const d of S.datasets.filter((x) => !x.columns?.length)) {
      cellStatus(c, `Looking at the columns of '${d.name}'…`);
      await profileSource(d).catch((e) => log("WARN", "data", `Could not read the columns of '${d.name}': ${e.message}`));
    }
    const rawChart = isSourceChart(obj); // the figures of a source: what they show, no causes
    const whyVar = obj?.type === "chart" && !rawChart && canExplain() && ((isDefault && !sdWhy()) || WHY_RE.test(q)) ? [obj.variable, ...(obj.variables ?? [])].find((v) => v && whyLabels().some((l) => l.name === v)) : null;
    const plan = whyVar ? whyPlan(q, whyVar) : obj ? null : whyPlan(q);
    if (plan) {
      await askWhy(q, c, plan, obj);
      if (c.chain || plan.none || obj?.type !== "chart") return;
      Object.assign(c, { errors: null, text: null }); // no causes computed (the log says why): the chart still answers from its own figures
    }
    // S and M: a free question goes to the tool loop over the whole registry (ADR-0035
    // layer 3); the routes below stay for XS, and when the loop gives nothing.
    // XS only looks things up on the internet, when the question asks for it.
    // "How many data sources does this model have?": what the app itself knows of the model. The tool loop counted
    // every source that the app can reach (S, 33 instead of 2).
    if (!obj && rx("(?:^|\\s){how_many}\\s+(?:\\p{L}+\\s+)?{own_parts}\\b.*\\b{this_model}\\b", "iu").test(q)) { await askTables(c, q, "What this model has", modelFacts()); return; }
    if (!obj && web && lookupOnly(S.size)) { if (await askWeb(c, q, web)) return; }
    else if (!obj && agentOn() && await askAgent(c, q, webOn() ? web : null)) return;
    // The data tools are there for every size: a size without the other tools gets those alone.
    else if (!obj && !agentOn() && canLookUp()) { const about = hintsForData(q); if (about && await askAgent(c, q, null, about)) return; }
    // No usable answer about a row that the question names: the app reads what was asked of it.
    if (!obj && readNamed(c, q)) return;
    // A chart of a model without a why-analysis (a discrete event model, say):
    // answer from the run, the scenarios and the step results, not from a data source.
    if (obj?.type === "chart") {
      const facts = chartRunFacts(obj);
      if (!isSimulation()) facts.notes = [...dataOriginNotes(), ...(facts.notes ?? [])]; // a table model: say where the figures come from
      if (isDefault || rawChart || WHY_RE.test(q)) await addWhyFacts(c, facts, obj, q);
      await askTables(c, q, `Chart ${obj.label}`, facts, { simulation: isSimulation() && !rawChart });
      return;
    }
    if (!obj && WHY_RE.test(q) && !canExplain() && S.results.model) {
      // A table model (a classifier, say) has no run facts of a simulation: its main result is what the question is about.
      if (!isSimulation()) {
        // A charted variable named in the question ("why does proline rise again after 2?"): its chart, as ✦ on that chart does.
        const run = [...S.cells].reverse().find((x) => x.kind === "run" && !x.errors && x.charts?.length);
        const v = run?.charts.flatMap((ch) => ch.cols).find((col) => new RegExp(`\\b${col.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/_/g, "[_ ]")}\\b`, "i").test(q));
        if (v) {
          const co = { type: "chart", variable: v, label: v, id: `cell${run.n}:${v}` }, facts = chartRunFacts(co);
          facts.notes = [...dataOriginNotes(), ...(facts.notes ?? [])];
          await addWhyFacts(c, facts, co, q);
          await askTables(c, q, `Chart ${v}`, facts, { simulation: false }); return;
        }
        await askTables(c, q, "The main result of the model", resultFacts(), { simulation: false }); return;
      }
      await askTables(c, q, "The last model run", modelRunFacts(), { simulation: true }); return;
    }
    let datasets = promptDatasets(S.model, S.datasets, sourceStep);
    if (obj?.type === "dataset") datasets = datasets.filter((d) => d.id === obj.id || d.name === obj.name);
    if (!obj && (pattern("explain_model").test(q) || (rx("\\b{own_parts}\\b").test(q) && asksFigure(q)))) { await askTables(c, q, "What this model has", modelFacts()); return; } // how many scenarios, data sources
    // No source the assistant can read (embedded tables), but the model ran: a
    // free question is about its result, so answer from that (A6b benchmark).
    if (!obj && !datasets.length && S.results.model && !S.results.model.errors) { await askTables(c, q, "The main result of the model", resultFacts(), { simulation: isSimulation() }); return; }
    const about = obj && obj.type !== "dataset" ? `${q} (about the ${obj.type === "step" ? "step" : obj.type === "chart" ? "chart" : "message"} “${obj.label}”)` : q;
    const last = lastResult();
    if (obj?.type !== "dataset" && routeQuestion(about, datasets, !!last).kind === "explain") {
      cellStatus(c, "Explaining the latest result…");
      c.answer = await assistant.explain(about, last.ds, last.wf.title ?? "", last.reply.tables, last.wf, { size: S.size, onText: (x) => cellStatus(c, writing(x)) });
      if (c.answer?.kind === "none") { c.text = c.answer.text; c.answer = null; }
      return;
    }
    // Tables in the model itself, which this route does not read: say so, not that there are no data.
    if (!obj && !datasets.length && Object.keys(S.model.data ?? {}).length) { c.text = modelOff() || "The language model gave no usable answer to this question." + (agentOn() ? "" : canLookUp() ? " To look something up on the internet, say so: “search the internet for …”." : ` Size ${S.size} cannot search the internet or use other tools; a larger size can.`) + " The model has data but no results yet: ask for an analysis, or choose one with Start your own pipeline on the Model page."; return; }
    const validate = async (wf) => (await ensurePool()).validate(wf);
    const out = await assistant.ask(about, { size: S.size, datasets, modules: S.defs, validate,
      onStatus: (x) => cellStatus(c, x), onText: (x) => cellStatus(c, `The language model is writing… ${x.length} characters`) });
    // A question that fits no source after a run is about the result (A6b benchmark).
    if (out.kind === "none" && out.reason === "unrelated" && !obj && S.results.model && !S.results.model.errors) { await askTables(c, q, "The main result of the model", resultFacts(), { simulation: isSimulation() }); return; }
    if (out.kind === "none") { c.text = out.text; return; }
    c.notes = [`Source: ${out.ds.title} (${out.how}).`, ...out.notes];
    c.warnings = out.warnings;
    if (out.errors.length) { c.text = `The pipeline it wrote is not valid (${out.errors.length} problem(s)), so it was not run. Rephrase the question, or edit it in the pipeline of this answer.`; c.notes.push(...out.errors); return; }
    snapshot("analysis");
    const a = S.model.analyses[0];
    a.pipeline = out.workflow; a.pipeline.__defs = S.defs; a.origin = "question"; a.question = q;
    S.sel.analysis = out.workflow.steps.at(-1)?.id ?? null;
    changedAll();
    log("INFO", "assistant", `analysis “${out.workflow.title}” made from the question (${out.workflow.steps.length} steps)`);
    cellStatus(c, "Running the analysis…");
    await runPipeline("analysis", { into: c });
    const reply = S.results.analysis;
    if (!reply) { c.text = "The analysis was made but its run failed; see the log and the pipeline of this answer."; return; }
    const main = Object.values(reply.tables ?? {}).at(-1);
    c.text = `Analysis “${out.workflow.title}” made and run${main ? `: ${fmt.format(main.num_rows)} row(s)` : ""}. Its steps are in the pipeline of this answer.`;
    const size = modelForSize(S.size).size;
    if (!out.fixed && TIER[size] >= 2) {
      cellStatus(c, "Explaining the result…");
      c.answer = await assistant.explain(q, out.ds, out.workflow.title ?? "", reply.tables, out.workflow, { size: S.size, onText: (x) => cellStatus(c, writing(x)) });
      if (c.answer?.kind === "none") c.answer = null; // the computed table is the answer
    }
  } catch (err) {
    let e = err;
    // The engine could not make its JSON format, but it can still write plain text: the answer
    // comes from the results of the last run (seen with M after a tool loop without an answer).
    if (e?.cause === "grammar" && !obj && S.results.model && !S.results.model.errors) {
      log("WARN", "assistant", `${String(e.message).split("\n")[0]}; the answer comes from the results, without a JSON format`);
      try { await askTables(c, q, "The main result of the model", resultFacts(), { simulation: isSimulation() }); return; } catch (e2) { e = e2; }
    }
    const msg = String(e?.message ?? e);
    if (e?.cause === "other_tab") { S.aiElsewhere = true; S.failedAsk = { q, obj, cell: c }; renderTabNote(); }
    c.text = /device (was )?lost|DEVICE_HUNG/i.test(msg)
      ? "The GPU dropped the language model (usually not enough GPU memory). Ask again, or choose a smaller size and close other GPU-heavy tabs."
      : e?.cause === "reloaded" ? "This question stopped because the language model was reloaded. Ask it again."
      : e?.cause === "stalled" ? "The language model stopped responding, also after it was loaded again. Click ↻ next to the assistant size, or choose a smaller size."
      : e?.cause === "gpu_blocked" ? "The browser blocks the GPU after it stopped. Refresh the page yourself (F5) and ask again."
      : plainReason(e) ? `The assistant could not answer: ${plainReason(e)}`
      : fixedAnswer("assistant_failed", q); // the technical text is for the log
    if (clicked) { // ✦: what the app knows stays the answer, with why the assistant added nothing
      const why = c.text, f = appAnswer(sparked, q);
      Object.assign(c, { text: f.text, notes: [`This is the app's own answer. ${why}`, ...f.notes] });
    }
    log(e?.cause === "reloaded" ? "INFO" : "ERROR", "assistant", msg);
    if (assistant.llm.broken) await assistant.unload().catch(() => {});
  } finally {
    if (!sparked) await checkWritten(c, q).catch((e) => log("WARN", "assistant", `the answer was not checked: ${String(e?.message ?? e).split("\n")[0]}`));
    c.status = "";
    const cost = costOf(spent, (performance.now() - asked) / 1000, S.size);
    if (cost) { c.cost = cost; log("INFO", "assistant", costDetail(cost)); }
    if (c.answer) c.answer = cellToKeep(c).answer;
    S.asking = false;
    if (clicked && !hasAnswer(c)) Object.assign(c, appAnswer(sparked, q)); // never an empty answer
    // The GPU stopped and the question was answered without the language model: load the size to use now.
    if (S.reload && !assistant.modelId) preload(S.size);
    S.reload = false;
    if (assistant.modelId) S.failedAsk = null; // the assistant answers here again
    const dw = definitionWarning();
    if (dw && !(c.notes ?? []).includes(dw) && c.object?.type !== "sources") c.notes = [dw, ...(c.notes ?? [])];
    announce(`Answer ready: ${c.answer?.before ?? c.text ?? ""}`);
    saveNotebook();
    renderNotebooks();
    showCell(c.n);
    paintCmd();
    llmReady();
  }
}

// ------------------------------------------------------------ command bar (Ctrl+K)
// One bar in the top bar, on every page. In a work mode it knows the object you
// are looking at (the selected step or dataset); ✦ on an object sets it too.
// What each intent of the registry does (ADR-0035, intents.js). The registry
// recognises a command in any language of the phrase packs; this table acts.
// QuoptStudio.intents() lists them all, QuoptStudio.do(id, params) runs one.
// A setting the step does not have changes nothing and would go unnoticed: say which ones there are.
function checkSettings(def, params) {
  const bad = unknownSettings(def, params);
  if (bad.length) throw new Error(`nothing changed: ${def.id} has no setting ${bad.join(", ")}. Its settings: ${settingsText(def)}`);
}
const HANDLERS = {
  run_model: () => runPipeline("model"),
  stop_run: () => stopRun(),
  run_analysis: () => runPipeline("analysis"),
  go_notebook: () => (location.hash = "#output"),
  go_log: () => (location.hash = "#log"),
  go_data: () => (location.hash = "#data"),
  go_scenarios: () => (location.hash = "#scenarios"),
  go_pipeline: () => (location.hash = "#pipeline"),
  go_analysis: () => (location.hash = "#analysis"),
  go_model: () => (location.hash = "#model"),
  go_overview: () => (location.hash = "#"),
  // They say what is gone, also that nothing is: "the step is deleted" was said after a cell went (owner, 2026-12-25).
  delete_cell: ({ n }) => {
    location.hash = "#output";
    if (deleteCells([Number(n)])) return { text: `Notebook cell [${Number(n)}] was deleted. No step of the pipeline was deleted.` };
    announce(`There is no cell ${Number(n)} to delete.`);
    return { changed: false, text: `Nothing was deleted: the notebook has no finished cell [${Number(n)}].` };
  },
  restore_run_pipeline: ({ n }) => restoreRunPipeline(Number(n)),
  delete_answers: () => {
    location.hash = "#output";
    const k = deleteCells(S.cells.filter((c) => c.kind === "ask").map((c) => c.n));
    return k ? { text: `${k} answer${k === 1 ? "" : "s"} deleted from the notebook. No step of the pipeline was deleted.` } : { changed: false, text: "Nothing was deleted: the notebook has no finished answers." };
  },
  restore_cells: () => { location.hash = "#output"; restoreCells(); },
  // A6: export the result as a file, and change how the chart draws (AI-first, ADR-0027).
  export_result: ({ format } = {}) => exportResult(format === "csv" ? "csv" : "xlsx"),
  chart_type: ({ type, step = null, ...extra }) => setChartType(type, step, extra),
  // "Add Germany graphs the same way as the Netherlands" (A6b): copy a branch with another filter value.
  copy_branch: ({ request }) => copyBranchCommand(request),
  help: () => slashHelp(),
  where_am_i: () => orient(true),
  theme_dark: () => applyTheme("dark"),
  theme_light: () => applyTheme("light"),
  text_mode: () => {
    applyTextMode(!document.body.classList.contains("textmode")); location.hash = "#output";
    const on = document.body.classList.contains("textmode");
    setTimeout(() => announce(on ? "Text mode on: charts are tables in the notebook." : "Text mode off."), 400); // after the page change, which a screen reader reads first
  },
  explain_model: () => ask(byId.explain_model.question),
  describe_chart: () => { const o = QS_API.objects().chart; return o ? ask(`Describe the chart ${o.label}`, o) : ask("Describe the main result"); },
  scenarios: () => ask(byId.scenarios.question),
  // Steps (STEP_CATALOGUE §7.5: describe, read the result, set parameters).
  // A21: the assistant writes a Python step for a need no form covers. It is added
  // unapproved: it runs only after the person has read the code in the step pane
  // and pressed Approve code (ADR-0013); no tool can approve it.
  write_code_step: ({ description, code, pipeline, after } = {}) => {
    if (!String(description ?? "").trim()) throw new Error("description: say in a sentence what the step does");
    if (!String(code ?? "").trim()) throw new Error("code: the Python code of the step (data is a dict of columns; set result)");
    const r = HANDLERS.add_step({ module: "code.generated", params: { description: String(description), code: String(code) }, pipeline, after });
    return { ...r, approved: false, next: "The person must read the code in the step pane and press Approve code; then run the pipeline. read_step shows the result after the run." };
  },
  import_xmile_model: async ({ content, path, pipeline = "model" } = {}) => {
    let text = String(content ?? "");
    if (!text.trim()) {
      if (!path) throw new Error("give the XMILE model: content (the text of a .xmile, .stmx or .itmx file) or path (a file next to the model)");
      path = modelPath(path); // relative to the workspace root, on this server only
      text = await fetchText(path);
    }
    const doc = new DOMParser().parseFromString(text, "application/xml");
    if (doc.querySelector("parsererror") || doc.documentElement.localName !== "xmile") throw new Error("this is no XMILE model: its root element must be <xmile>");
    const spec = [...doc.documentElement.children].find((e) => e.localName === "sim_specs");
    const val = (n) => { const e = spec && [...spec.children].find((x) => x.localName === n); return e && e.textContent.trim() !== "" ? { v: Number(e.textContent), recip: e.getAttribute("reciprocal") === "true" } : null; };
    const st = val("start"), sp = val("stop"), dt = val("dt");
    const settings = { start: st?.v ?? 0, stop: sp?.v ?? 100, dt: dt ? (dt.recip ? 1 / dt.v : dt.v) : 1 };
    const x = HANDLERS.add_step({ module: "io.xmile_source", params: content ? { content: text } : { path }, pipeline });
    const sd = HANDLERS.add_step({ module: "sim.system_dynamics", params: { ...settings, save_every: Math.max(1, Math.round(1 / settings.dt)) }, pipeline });
    const s = wfOf(pipeline).steps.find((y) => y.id === sd.step);
    s.inputs = { equations: `${x.step}.equations`, constants: `${x.step}.constants`, tables: `${x.step}.tables` };
    afterEdit(pipeline);
    const signs = [...doc.getElementsByTagNameNS("*", "eqn")].flatMap((e) => signedPowers(e.textContent.replace(/\*\*/g, "^"), "sd"));
    return { import_step: x.step, model_step: sd.step, settings, ...(signs.length ? { brackets_added: `${signs.length} time(s), so that the meaning stays: XMILE takes a power before the minus, this step the minus first. ${signs.slice(0, 4).map((p) => `${p.text} becomes ${p.after}`).join("; ")}` } : {}), next: "Run the pipeline; read_step on the import step shows its report: what was renamed, approximated, given brackets or not translated." };
  },
  // XMILE export (item 38): an Export SD model step next to a System dynamics step, with its inputs and settings.
  export_xmile_model: ({ step, pipeline = "model", title, filename, time_units } = {}) => {
    const wf = wfOf(pipeline), sds = wf.steps.filter((s) => s.module === "sim.system_dynamics");
    const sd = step ? sds.find((s) => s.id === step) : sds[0];
    if (!sd) throw new Error(step ? `there is no System dynamics step '${step}' in the ${pipeline} pipeline` : `the ${pipeline} pipeline has no System dynamics step to export`);
    const p = sd.params ?? {};
    const x = HANDLERS.add_step({ module: "out.xmile", params: { start: p.start ?? 0, stop: p.stop ?? 100, dt: p.dt ?? 1, title: title ?? wf.title ?? S.model?.title ?? "Model", ...(filename ? { filename } : {}), ...(time_units ? { time_units } : {}) }, pipeline });
    const s = wf.steps.find((y) => y.id === x.step);
    s.inputs = Object.fromEntries(Object.entries(sd.inputs ?? {}).filter(([k]) => ["equations", "constants", "tables"].includes(k)));
    afterEdit(pipeline);
    return { export_step: x.step, from: sd.id, settings: { start: s.params.start, stop: s.params.stop, dt: s.params.dt }, next: "Run the pipeline; the step then offers the .xmile file to download, and read_step shows its report." };
  },
  add_step: ({ module, params = {}, pipeline, after } = {}, q) => {
    const def = findModule(S.latest, module);
    if (!def) {
      if (q) return ask(q); // "add the incomes up" is a question, not a step
      throw new Error(`no step module “${module}”; QuoptStudio.do("list_modules") lists them`);
    }
    checkSettings(def, params);
    const kind = pipeline ?? (S.tab === "analysis" ? "analysis" : "model");
    snapshot(kind);
    const wf = wfOf(kind), step = addStep(wf, def);
    // Read from `after`, or from the last step that passes data on: an export
    // or a chart at the end gives a file or a picture, not the data.
    const src = after ? wf.steps.find((x) => x.id === after)
      : wf.steps.slice(0, -1).reverse().find((x) => !/^(out|viz)\./.test(x.module) && (findDef(S.defs, x.module, x.version)?.outputs ?? []).some((o) => o.type === "dataset"));
    if (after && !src) throw new Error(`no step “${after}” to read from`);
    const inName = def.inputs?.find((i) => i.type === "dataset")?.name;
    const outName = src && findDef(S.defs, src.module, src.version)?.outputs?.find((o) => o.type === "dataset")?.name;
    if (inName && outName) step.inputs = { ...(step.inputs ?? {}), [inName]: `${src.id}.${outName}` };
    Object.assign(step.params, params);
    S.sel[kind] = step.id; S.tab = kind;
    if (kind === "model") S.dirty = true;
    afterEdit(kind);
    location.hash = kind === "analysis" ? "#analysis" : "#pipeline";
    const problems = stepProblems(wfOf(kind), S.defs, S.model)[step.id] ?? [];
    log("INFO", "editor", `Step “${step.id}” (${def.title}) added at the end of the ${kind} pipeline.${problems.length ? " To fix: " + problems.join(" ") : ""}`, step.id);
    announce(`Step ${def.title} added${problems.length ? `; to fix: ${problems.join(" ")}` : ""}.`);
    return { step: step.id, module: def.id, problems, ...withWarnings(kind, step) };
  },
  find_sources_for_question: (p) => findSourcesForQuestion(p),
  find_public_sources: (f = {}) => findSources(f).slice(0, 25).map(({ id, name, maintainer, provider_type, themes, protocol, licence, licence_class, access, coverage, frequency, adapter, flag, used, off }) => ({ id, name, maintainer, provider_type, themes, protocol, licence, licence_class, access, coverage, frequency, guided: !!adapter, ...(flag ? { flag } : {}), ...(used ? { used_in_this_model: true } : {}), ...(off ? { switched_off: true } : {}) })),
  read_public_source: ({ id }) => {
    const s = (S.sources?.sources ?? []).find((x) => x.id === id);
    if (!s) return { error: `no source '${id}' in the catalogue; find_public_sources lists them` };
    return { ...s, how_to_add: s.adapter?.startsWith("sdmx:") ? `${hasCodes(s.adapter.slice(5)) ? "sdmx_search, sdmx_table (main series, codes, preview), then " : ""}add_sdmx_data with provider ${s.adapter.slice(5)}` : s.adapter?.startsWith("jsonstat:") ? `office_search, office_table, then add_office_data with office ${s.adapter.slice(9)}` : s.adapter?.startsWith("opendata:") ? `office_search, office_table, then add_office_data with office ${s.adapter.slice(9)}` : s.adapter === "cbs" ? "cbs_search, cbs_table, cbs_preview, then add_cbs_data" : s.adapter === "worldbank" ? "wb_search, wb_table, then add_wb_data" : s.adapter === "owid" ? "owid_search, owid_table, then add_owid_data" : "no guided form: the person adds a file or address of it (add_data), after allowing its host", host_allowed: S.hosts.allows(s.api), ...(dataSource(s.adapter) ? { switched_on: dataSourceOn(s.adapter) } : {}) };
  },
  cbs_search: async (p = {}) => foundPage(await cbsSearch(p.words), p),
  read_tour: () => { const tr = tourOf(); return tr ? { title: tr.title, open: !!S.tour, step: S.tour ? S.tour.i + 1 : null, steps: tr.steps.map((s, i) => ({ n: i + 1, title: s.title, action: s.action ?? null, ask: s.ask ?? null })) } : { text: "This model has no guided tour." }; },
  add_tour_step: (p = {}) => tourChanged(addTourStep(S.model, checkAbout(p))),
  edit_tour_step: ({ n, to, ...p } = {}) => { const r = editTourStep(S.model, n, checkAbout(p)); return tourChanged(to != null ? { ...r, ...moveTourStep(S.model, n, to) } : r); },
  delete_tour_step: ({ n } = {}) => tourChanged(deleteTourStep(S.model, n)),
  start_tour: () => { if (!startTour(true)) throw new Error("this model has no guided tour"); saveTour(); return { step: 1 }; },
  tour_step: async ({ n, act = false }) => {
    const tr = tourOf(); if (!tr) throw new Error("this model has no guided tour");
    const i = Math.max(0, Math.min(tr.steps.length - 1, Number(n) - 1));
    S.tour ??= { i }; S.tour.i = i; saveTour(); renderTour();
    return { step: i + 1, title: tr.steps[i].title, ...(act ? await tourAct(i) : {}) };
  },
  read_report: async ({ step, pipeline = "model" } = {}) => {
    const s = reportStep(step, pipeline);
    const r = await buildReport(pipeline, s);
    return { step: s.id, file: r.name, items: r.parts.map((p) => ({ caption: p.caption, kind: p.table ? "table" : p.svg ? "chart" : "error", text: p.text ?? p.error ?? null, rows: p.table?.num_rows ?? null })), markdown: r.markdown.slice(0, 20000) };
  },
  read_publication: async ({ step, pipeline = "model" } = {}) => {
    const s = publishStep(step, pipeline), r = await buildPublication(pipeline, s);
    return { step: s.id, file: r.name, audience: s.params?.audience ?? "public", include_data: !!s.params?.include_data, tour_steps: r.meta.tour.length,
      sources: r.meta.sources.map((d) => ({ name: d.name, licence: d.licence ?? null, terms: d.terms || null })),
      items: r.parts.map((p) => ({ caption: p.caption, kind: p.table ? "table" : p.svg ? "chart" : "error", text: p.text ?? p.error ?? null, rows: p.table?.num_rows ?? null })),
      text: r.html.replace(/<style>[\s\S]*?<\/style>/, "").replace(/<svg[\s\S]*?<\/svg>/g, "[chart]").replace(/<a [^>]*href="data:[^"]*"[^>]*>/g, "<a>").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 12000) };
  },
  download_publication: async ({ step, pipeline = "model" } = {}) => {
    const s = publishStep(step, pipeline), r = await buildPublication(pipeline, s);
    const unlicensed = s.params?.include_data ? r.meta.sources.filter((d) => !d.licence).map((d) => d.name) : [];
    download(r.name, r.html, "text/html");
    log("INFO", "publish", `${r.name}: ${r.parts.length} items for ${s.params?.audience ?? "public"}${unlicensed.length ? `; data without a named licence: ${unlicensed.join(", ")}` : ""}`);
    return { downloaded: r.name, items: r.parts.length, data_without_licence: unlicensed };
  },
  read_dashboard: async ({ step, pipeline = "model" } = {}) => {
    const s = dashboardStep(step, pipeline), { all, parts, filters } = await dashboardParts(pipeline, s);
    return { step: s.id, title: s.params?.title ?? "Dashboard", columns: s.params?.columns ?? 2,
      filters: Object.entries(filters).map(([column, value]) => ({ column, value: value || null, values: filterValues(all, column).slice(0, 100) })),
      items: parts.map((p, i) => ({ caption: p.caption, width: s.params?.items?.[i]?.width ?? 1, kind: p.table ? "table" : p.svg ? "chart" : "error", text: p.text ?? p.error ?? null, note: p.note ?? null,
        rows: p.table?.num_rows ?? null, columns: p.table?.columns ?? null, first_rows: p.table?.rows.slice(0, 10) ?? null })) };
  },
  set_dashboard_filter: ({ step, column, value = "", pipeline = "model" } = {}) => {
    const s = dashboardStep(step, pipeline);
    if (!(s.params?.filters ?? []).includes(column)) throw new Error(`'${column}' is not a filter of this dashboard; its filters: ${(s.params?.filters ?? []).join(", ") || "none"}`);
    setDashFilter(pipeline, s.id, column, value);
    if (current() === "pipeline" || current() === "analysis") drawInspector(pipeline);
    return { step: s.id, column, value: value || null };
  },
  download_dashboard: async ({ step, pipeline = "model" } = {}) => {
    const s = dashboardStep(step, pipeline), { parts, filters } = await dashboardParts(pipeline, s);
    const name = `${String(s.params?.title || "dashboard").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "dashboard"}.html`;
    download(name, toDashboard(s.params ?? {}, parts, { model: S.model.title, at: new Date().toLocaleString(), filters }), "text/html");
    return { downloaded: name, items: parts.length };
  },
  download_report: async ({ step, pipeline = "model" } = {}) => {
    const s = reportStep(step, pipeline), r = await buildReport(pipeline, s);
    download(r.name, r.text, r.md ? "text/markdown" : "text/html");
    return { downloaded: r.name, items: r.parts.length };
  },
  end_tour: () => { saveTour(true); S.tour = null; renderTour(); return { closed: true }; },
  list_terms: () => Object.entries(TERM_PAGES).map(([id, [module]]) => ({ id, page: module, words: PACKS.flatMap((p) => p.terms?.[id] ?? []) })),
  read_term: async ({ term }) => { const e = await termFacts(term); if (!e) throw new Error(`no explanation for '${term}'; list_terms gives the terms`); return e; },
  open_term: async ({ term }) => { const e = await termFacts(term); if (!e) throw new Error(`no explanation for '${term}'`); await openTerm(e.id, term); return { opened: e.id }; },
  list_concepts: () => Object.entries(CONCEPTS).map(([id, c]) => ({ id, title: c.title, bases: Object.keys(c.bases) })).concat([{ relations: RELATIONS.map((r) => ({ relation: r, means: RELATION_TEXT[r] })) }]),
  list_examples: async ({ words = "", field = "", kind = "", show = false } = {}) => {
    const idx = S.modelIndex ?? await loadModelIndex(), one = fieldId(idx, field), asked = words || one || kind;
    const list = filterExamples(idx, { words, field: one, kind });
    if (show) await examples.open({ words, field: one, kind });
    return { fields: idx.fields.map((f) => ({ ...f, models: list.filter((x) => x.field === f.id).length })).filter((f) => f.models),
      models: asked ? list : list.map(({ about, ...x }) => x), // all of them: without the sentences, so the list stays short
      open_with: "open_model with the file", ...(show ? { window: "“Open an example” is open with these examples" } : {}), ...(asked ? {} : { note: "With words, a field or a kind each example has a sentence about it." }) };
  },
  read_model_texts: () => ({ texts: editableTexts(S.model), notebook: S.cells.filter((c) => (c.kind === "run" && !c.errors) || c.kind === "ask").slice(0, 40).map((c) => ({ path: `cell.${c.n}.${c.kind === "ask" ? "question" : "title"}`, value: (c.kind === "ask" ? c.question : c.title) ?? "" })),
    note: "Change a text with edit_model_text; locked texts are refused. Changes are a draft in this browser until the model is saved as a file." }),
  edit_model_text: ({ path, value }) => editModelText(path, value ?? ""),
  remember_alias: ({ word, variable }) => editModelText(`alias.${word}`, variable ?? "", { label: `the other name “${word}”` }),
  show_chart_full_size: ({ variable = "" } = {}) => {
    if (!variable) { $("chartzoom")?.close(); return { closed: true }; }
    const v = String(variable).toLowerCase(), all = chartsOnPage(), short = (t) => t.replace(/^★ /, "");
    if (!all.length) { const none = "There is no chart on this page. Run the model, or open a page with charts first."; toast(none); announce(none); return { error: none }; }
    // "this": the chart of the last ✦, else the one in view. A name: a variable, a title, or a step that draws one chart.
    const hit = v === "this" ? chartInView(all)
      : all.filter((x) => x.key.split(":").at(-1).toLowerCase() === v || short(x.title).toLowerCase() === v).at(-1) ?? all.filter((x) => x.step?.toLowerCase() === v).at(-1);
    if (!hit) return { error: `no chart of ${variable} on screen; charts: ${[...new Set(all.map((x) => short(x.title)))].slice(0, 20).join(", ")}` };
    return openChartZoom(hit.key);
  },
  zoom_map: (p) => mapZoom.zoom(p),
  set_chart_size: ({ size, step = null, pipeline = null } = {}) => setChartSize(size, step, pipeline),
  read_assistant_size: () => ({ size: S.size,
    // Per size one line: the language model behind it; may it be chosen here, and if not why; a warning; measured speed. It stands first: the language model reads only the start of a long result.
    sizes: Object.fromEntries(SIZES.map((z) => { const x = S.gate?.sizes?.[z] ?? {}, off = sizeOff(z);
      return [z, [modelName(modelAt(z)), factsOf(modelAt(z)), `${modelAt(z).downloadGB} GB to download`, off ? (assistant.gpuInfo?.ok === false && !S.sizesOff?.[z] ? "disabled" : `disabled: ${off}`) : z === recommendedText() ? "recommended" : "allowed", off ? "" : x.warn, x.tps != null ? `${x.tps} tokens/s measured` : ""].filter(Boolean).join("; ")]; })), max_on_this_computer: S.hwMax ?? null, removed: Object.values(GONE).join("; "), no_language_model: assistant.gpuInfo?.ok === false ? { cause: assistant.gpuInfo.cause === "gpu" ? "graphics card" : "browser", why: assistant.gpuInfo.reason } : modelOff() ? { cause: "graphics card", why: modelOff() } : null, recommended: recommendedText(), offered_next: S.gate?.offer ?? null, handles_well: S.gate?.estimate ?? null, estimate_why: assistant.gpuInfo?.ok === false ? null : S.gate?.why ?? null, // no_language_model says why; the text for the language model is short
    load_at_start: autoLoadOn(), background_download: aheadText(), language_model: S.llm.state, loaded: assistant.modelId ?? null, kept_on_this_computer: deviceSize() !== null, default_for_this_computer: S.sizeFit ? recommended() : null, failed_attempts: S.tries ?? null, browser_storage_gb: S.storageQuotaGB ? Number(S.storageQuotaGB.toFixed(1)) : null, graphics_card: assistant.gpuInfo?.card || assistant.gpuInfo?.gpu || null, graphics_memory_gb: S.sizeEst?.cardGB ?? "not told by the browser", last_gpu_crash: lastGpuCrash(), last_automatic_reload: S.autoReload ?? null, gpu_blocked_by_browser: !!S.gpuBlocked, context_tokens: assistant.contextTokens ?? null, changed: changedText() }),
  set_load_at_start: ({ on = true } = {}) => {
    try { localStorage.setItem("qs.autoload", on ? "1" : "0"); } catch { /* private mode */ }
    $("set-autoload").checked = !!on;
    log("INFO", "assistant", `load assistant at start: ${on ? "on" : "off"}`);
    return { load_at_start: !!on, text: on ? "The assistant loads at start when its weights are in this browser and no other tab uses the GPU." : "The assistant loads at the first question that needs it." };
  },
  set_background_download: ({ on = true } = {}) => {
    setAhead(!!on);
    return { background_download: !!on, text: on ? "The language model for this computer is downloaded in the background when none is here yet, and starts when the assistant is opened." : "Nothing is downloaded in the background; the first question that needs the language model downloads the rest." };
  },
  set_assistant_size: ({ size }) => {
    if (!SIZES.includes(size)) return { error: `${GONE[size] ?? `unknown size ${size}`}: choose XS, S or M` };
    if (sizeOff(size)) return { error: `${size} cannot be chosen here: ${sizeOff(size)}; this computer can use up to ${S.hwMax}` };
    chooseSize(size);
    return { size: S.size, loading: true };
  },
  reload_language_model: () => reloadLlm(),
  set_main_variable: ({ variable }) => editModelText("main_variable", variable ?? "", { label: "the main chart" }),
  read_review: () => ({ items: reviewList(S.model, relationsFacts().pairs), variables: variableChoices() }),
  delete_relation: ({ a, b }) => { const r = removeRelation(S.model, a, b); S.dirty = true; remember(); render(); return r; },
  make_tour: () => makeTour(),
  review_concepts: () => { openReview(); return { items: reviewList(S.model, relationsFacts().pairs).length }; },
  read_relations: () => { const f = relationsFacts(); return { text: f.text || "No two sources of one concept in this model.", relations: f.pairs, series: Object.fromEntries(Object.keys(S.model.data ?? {}).map((n) => [n, conceptFor(S.model, n)]).filter(([, c]) => c)) }; },
  map_series: ({ data, concept }) => {
    if (!S.model.data?.[data]) throw new Error(`no data '${data}' in this model`);
    if (concept != null && !CONCEPTS[concept]) throw new Error(`unknown concept '${concept}'; known: ${Object.keys(CONCEPTS).join(", ")}`);
    const ms = (S.model.mappings ??= {}); ms.series ??= {};
    if (concept == null) delete ms.series[data]; else ms.series[data] = { ...(ms.series[data] ?? {}), concept };
    S.dirty = true; remember(); renderMode(current());
    return { data, concept: concept ?? null };
  },
  propose_relation: ({ a, b }) => { const r = storeProposal(S.model, a, b); S.dirty = true; remember(); renderMode(current()); return r; },
  confirm_relation: ({ a, b, relation, note, by }) => { const r = confirmRelation(S.model, a, b, relation, { by: by || "user", note }); S.dirty = true; remember(); renderMode(current()); return r; },
  office_search: async ({ office, ...p }) => foundPage(await jsonstatSearch(String(office).toUpperCase(), p.words), p, 50),
  office_table: async ({ office, table }) => { const t = await jsonstatTable(String(office).toUpperCase(), table); return { ...t, vars: t.vars.map((v) => ({ ...v, codes: v.codes.slice(0, 150), ...(v.codes.length > 150 ? { more_codes: v.codes.length - 150 } : {}) })) }; },
  add_office_data: (p) => addJsonstatData(p).then(() => ({ ok: true, name: p.name, terms: termsOfData(p.name) })),
  cbs_table: async ({ table }) => { const t = await cbsTable(table); return { ...t, dims: t.dims.map((d) => ({ ...d, codes: d.codes.slice(0, 150), ...(d.codes.length > 150 ? { more_codes: d.codes.length - 150 } : {}) })) }; },
  cbs_preview: ({ table, filter = {}, measures }) => cbsPreview({ table, filter, ...(measures?.length ? { measures } : {}) }),
  add_cbs_data: (p) => addCbsData(p).then(() => ({ ok: true, name: p.name, terms: termsOfData(p.name) })),
  add_sdmx_data: (p) => addSdmxData(p),
  sdmx_search: async ({ provider = "ECB", ...p } = {}) => foundPage(await sdmxSearch(provider, p.words), p, 25),
  sdmx_table: (p) => sdmxTableFacts(p),
  sdmx_preview: (p) => sdmxPreview(p),
  wb_search: async (p = {}) => foundPage(await wbSearch(p.words), p, 25),
  wb_table: (p) => wbPreview(p),
  add_wb_data: (p) => addWbData(p),
  list_map_layers: async ({ address, words = "" } = {}) => {
    const s = await askService(address, mapIo), w = String(words ?? "").toLowerCase().split(/\s+/).filter(Boolean), hit = s.layers.filter((l) => w.every((x) => `${l.layer} ${l.title} ${l.description}`.toLowerCase().includes(x)));
    return { address: s.address, kind: s.kind, ...(s.licence ? { licence: s.licence } : {}), layers: s.layers.length, found: hit.length, first: hit.slice(0, 20).map((l) => ({ layer: l.layer, title: l.title })), ...(s.kind === "wms" ? { note: "only pictures; for figures use the WCS, WFS or OGC API Features address of this service" } : {}) };
  },
  add_map_data: (p) => addMapData(p),
  prepare_map_overview: (p) => countMap(p),
  owid_search: async (p = {}) => foundPage(await owidSearch(p.words), p, 20),
  owid_table: (p) => owidPreview(p),
  add_owid_data: (p) => addOwidData(p),
  add_data: ({ name, source }) => addData(name, source).then(() => ({ ok: true, name })),
  list_model_file_data: async ({ path }) => { const { model } = parseModel(await fetchText(path)); return Object.entries(model.data ?? {}).map(([n, e]) => ({ name: n, title: e.title ?? n, kind: e.embedded ? "embedded" : isRemote(e.source) ? "remote" : isUpload(e.source) ? "file from a computer" : "workspace file", licence: e.licence })); },
  copy_model_file_data: async ({ path, name }) => { const { model } = parseModel(await fetchText(path)); const e = model.data?.[name]; if (!e) return { error: `${path} has no data '${name}'` }; await addData(name, null, JSON.parse(JSON.stringify(e)), { lenient: true }); return { ok: true, name, terms: termsOfData(name) }; },
  add_table_data: (p) => addTableData(p),
  embed_data: (p) => embedData(p),
  read_stored_data: (p) => refreshUI.handlers.read_stored_data(p), check_new_data: (p) => refreshUI.handlers.check_new_data(p), replace_data: (p) => refreshUI.handlers.replace_data(p),
  read_data_rows: async ({ name, n = 20, from = 1 }) => {
    const count = Math.min(200, Math.max(1, Math.round(n))), first = Math.max(1, Math.round(from));
    const t = await rowsReader(dataNamed(name))({ from: first - 1, count });
    return { columns: t.schema.map((f) => f.name), rows: t.rows, from: first, total_rows: t.total };
  },
  find_data_rows: async ({ name, text, n = 20 }) => {
    if (!String(text ?? "").trim()) throw new Error("Give the text to search for.");
    const read = rowsReader(dataNamed(name)), count = Math.min(200, Math.max(1, Math.round(n)));
    const t = await read({ from: 0, count, filter: String(text) });
    return { text: `${fmt.format(t.shown)} of ${fmt.format(t.total)} rows of ${name} hold “${String(text).trim()}”.`, rows_found: t.shown, total_rows: t.total, columns: ["row", ...t.schema.map((f) => f.name)], rows: t.rows.map((r, i) => [t.index[i] + 1, ...r]) };
  },
  open_data_rows: async ({ name, row, find = "", filter = "" }) => {
    const d = dataNamed(name);
    S.dataView = { ...viewOf(d.id), filter: String(filter ?? "") };
    location.hash = "#data"; renderData();
    await grid.ready;
    if (String(find ?? "").trim()) { $("rows-find").value = find; await grid.find(String(find)); }
    else if (row) await grid.goRow(Math.round(row));
    return { opened: name, position: $("rows-at").textContent, note: $("rows-note").textContent || undefined, search: $("find-msg").textContent || undefined };
  },
  open_add_data: ({ from } = {}) => { S.dataView = { ...(S.dataView ?? {}), add: true }; if (ADD_FROM.some(([k]) => k === from)) S.addFrom = from; location.hash = "#data"; if (current() === "data") renderData(); return { ok: true }; },
  list_data_hosts: () => S.hosts ? ({ trusted: S.hosts.trusted, added: S.hosts.added(), ...(S.hosts.problem ? { note: listMissingText(S.hosts.problem) } : {}) }) : ({ trusted: [], added: [], note: "The app is still starting; ask again in a moment." }),
  add_data_host: ({ host }) => addDataHost(host),
  remove_data_host: ({ host }) => ({ added: removeDataHost(host) }),
  open_model: async ({ path }) => {
    try { await openFromURL(path); location.hash = "#home"; return { opened: S.source, title: S.model.title }; }
    catch (e) { const x = reportError(e, "open model"); return { error: `${x.title}. ${x.fix}`, kind: x.kind }; }
  },
  read_diagnostics: async () => ({ errors: S.errors.map(({ ms, ...e }) => e), online: navigator.onLine, ...(S.defs?.failed?.length ? { step_types_not_loaded: S.defs.failed } : {}), text: await diagnostics() }),
  reload_step_types: () => reloadDefs(),
  list_drafts: async () => { await S.draftKept?.catch(() => null); return refreshDrafts().then((l) => l.map((d) => ({ ...d, open: d.source === S.source }))); },
  open_draft: ({ source }) => openDraft(source),
  read_tabs: () => tabStatus(),
  take_over_editing: () => takeOverEditing(),
  use_assistant_here: () => useAssistantHere(),
  discard_draft: ({ source }) => discardDraft(source),
  read_version: () => ({ version: APP_VERSION, experimental: true, updated_from: S.updatedFrom ?? null, removed_old_model_files: S.pruned?.removed?.length ?? 0, changelog: S.changelog ? helpMd("changes") : "The change log could not be loaded." }),
  list_help: () => ({ topics: TOPICS.map((x) => ({ id: x.id, title: x.title })), experimental: true, version: S.site.version }),
  read_help: ({ topic } = {}) => { const x = topicOf(topic ?? ""); if (!x) throw new Error(`No Help topic '${topic}'. Topics: ${TOPICS.map((y) => y.id).join(", ")}`); return { id: x.id, title: x.title, text: helpMd(x.id) }; },
  open_help: ({ topic } = {}) => { const x = openHelp(topic ?? "start"); return { opened: x.id, title: x.title }; },
  // The HTML that shows a model on another website (ADR-0043).
  make_embed_code: ({ address, hide, ...rest } = {}) => {
    const refused = storyUI.refusal({ site: { refresh: "default", ...rest } }), local = Object.values(S.model.data ?? {}).filter((d) => d.source && !/^https:/.test(d.source)).length;
    const code = embedCode({ ...rest, hide: (Array.isArray(hide) ? hide : String(hide ?? "").split(",")).map((x) => String(x).trim().toLowerCase()).filter((x) => x && x !== "assistant"), qs: address || `${S.model.id || "model"}.qs` }, new URL("../q-studio.js", import.meta.url).href);
    return { code, put: "Save the model as .qs, put that file on your website and set qs to its address; paste the code where the model should stand. Several models may stand on one page.", icons: ICONS,
      notes: [...(rest.run === "auto" && refused ? [`run="auto" does not work for this model: ${refused}; the visitor clicks Run`] : []), ...(Number(rest.refresh) > 0 && !sourcesOf(S.model).live.length ? ["all data are in the model file, so a refresh gives the same figures"] : []), ...(rest.run === "off" ? ["with run=\"off\" nothing is calculated, so figures that need a run stay empty"] : []), ...(local ? [`${local} data source(s) are files of this server, not of your website; store them in the model first (embed_data)`] : []), ...(rest.version && rest.version !== "latest" ? ["version works only when the site of the script keeps that version (a site on GitHub Pages, versions.json)"] : []), "Anyone can download the .qs file and all that is in it; hiding is not protection", rest.ai === "on" ? "With ai=\"on\" the first question asks the visitor before it downloads the language model (gigabytes, once); it runs in the visitor's own browser" : "The assistant does not show; ai=\"on\" shows its question field"] };
  },
  read_support: () => ({ ...(S.support ?? supportReport(detectEnv(window))), start: start.report(), requirements: "Help › System requirements (read_help with topic requirements)" }),
  storage_status: async () => {
    const est = await navigator.storage?.estimate?.().catch(() => null);
    return { drafts: S.drafts?.kind ?? "none", persisted: S.persisted ?? (await navigator.storage?.persisted?.().catch(() => null)) ?? null,
      usage: est?.usage ?? null, quota: est?.quota ?? null, lastError: S.drafts?.lastError ?? null, unsavedChanges: !!S.dirty };
  },
  // large_files: whether the step reads a file larger than the memory in blocks (A56); its page says how, or why not
  find_steps: ({ query, category } = {}) => {
    if (category != null && !CATEGORIES.some((c) => c.id === category || c.title === category)) throw new Error(`unknown category '${category}'; known: ${CATEGORIES.map((c) => c.id).join(", ")}`);
    const cat = CATEGORIES.find((c) => c.id === category || c.title === category);
    const pool = cat ? S.latest.filter((d) => categoryOf(d.id) === cat) : S.latest;
    const list = String(query ?? "").trim() ? searchSteps(pool, query).map((h) => h.def) : pool;
    // the steps first: the language model reads the start of a long answer
    return { steps: list.map((d) => ({ id: d.id, title: d.title, category: categoryOf(d.id).title, summary: stepSummary(d), description: d.description, large_files: READS_IN_BLOCKS.includes(d.kind) ? "reads in blocks" : "needs its whole table in memory", page: !!S.pageFile?.[d.id] })),
      categories: CATEGORIES.filter((c) => c.id !== "other").map((c) => ({ id: c.id, title: c.title, contains: c.text })) };
  },
  list_modules: () => S.latest.map((d) => ({ id: d.id, version: d.version, title: d.title, aliases: d.aliases ?? [], description: d.description, kind: d.kind, params: d.params, page: S.pageFile[d.id] ?? null })),
  explain_step_result: ({ step, output = null, pipeline = "model" } = {}) => stepResultFacts(pipeline === "analysis" ? "analysis" : "model", step, output),
  read_step: ({ step, pipeline = "model", options = false, words = "" } = {}) => {
    if (options || words) return stepOptions({ step, words, pipeline });
    const wf = wfOf(pipeline), s = wf?.steps.find((x) => x.id === step);
    if (!s) throw new Error(`no step “${step}” in the ${pipeline} pipeline; steps: ${(wf?.steps ?? []).map((x) => x.id).join(", ")}`);
    const tables = Object.entries(S.results[pipeline]?.tables ?? {}).filter(([k]) => k.startsWith(`${s.id}.`))
      .map(([k, v]) => ({ name: k, columns: (v.schema ?? []).map((f) => f.name), rows: (v.rows ?? []).slice(0, 20), num_rows: v.num_rows }));
    const sm = S.results[pipeline]?.samples?.[s.id];
    return { id: s.id, module: s.module, version: s.version, title: findDef(S.defs, s.module, s.version)?.title ?? s.module, inputs: s.inputs ?? {}, params: s.params ?? {},
      problems: stepProblems(wf, S.defs, S.model)[s.id] ?? [], ...withWarnings(pipeline, s), results: tables, ran: !!S.results[pipeline],
      // A source or transform that streams keeps no whole table: give the rows the run sampled (first rows, row count).
      ...(sm && !tables.length ? { sample: { columns: sm.columns, rows: (sm.rows ?? []).slice(0, 20), num_rows: sm.num_rows } } : {}),
      ...((x) => (x ? { large_files: x.text } : {}))(pageSection(s.module, /^large files$/i)) };
  },
  debug_code: async ({ step, pipeline = "model" } = {}) => {
    const x = await walkCode(pipeline, step);
    if (!x.ok) throw new Error(x.error);
    if (S.sel[pipeline] === step) drawInspector(pipeline);
    return { step, ...traceFacts(x.trace) };
  },
  set_params: ({ step, params = {}, pipeline = "model" } = {}) => {
    const wf = wfOf(pipeline), s = wf?.steps.find((x) => x.id === step);
    if (!s) throw new Error(`no step “${step}” in the ${pipeline} pipeline`);
    if (!Object.keys(params ?? {}).length) throw new Error("no settings in params, so nothing changed: give the settings and their values. A slider of the notebook is moved with set_slider"); // S said “successfully set” after such a call (2026-12-25)
    checkSettings(findDef(S.defs, s.module, s.version), Object.fromEntries(Object.entries(params).filter(([, v]) => v !== null)));
    snapshot(pipeline);
    s.params ??= {};
    for (const [k, v] of Object.entries(params)) { if (v === null) delete s.params[k]; else s.params[k] = v; }
    if (pipeline === "model") S.dirty = true;
    afterEdit(pipeline);
    const problems = stepProblems(wfOf(pipeline), S.defs, S.model)[s.id] ?? [];
    log("INFO", "editor", `Parameters of “${s.id}” set: ${JSON.stringify(params)}.${problems.length ? " To fix: " + problems.join(" ") : ""}`, s.id);
    return { step: s.id, params: s.params, problems, ...withWarnings(pipeline, s), ...(params.title != null && s.module.startsWith("viz.") ? { changed: `the title shown in the chart of step ${s.id}, not the name of the step (still “${stepLabel(s)}”)` } : {}) };
  },
};
// ------------------------------------------------------------ the tool loop's tools (owner, 2026-12-20)
// The tools of tool-meta.js AGENT_INTENTS: small, exact, bounded answers for the
// language model (and for scripts, QuoptStudio.do). The app computes; a tool
// never asks the language model. Changes keep the workspace undo (tool_undo).
const toolUndo = { done: [], undone: [] }; // model snapshots around changes made by tools
const MODEL_KEYS = ["title", "field", "description", "data", "catalogues", "variants", "scenarios", "mappings", "pipeline", "analyses", "recipe", "assistant", "tour", "notebook", "provenance"];
function modelSnap() {
  const m = JSON.parse(serializeModel(S.model));
  return JSON.stringify(Object.fromEntries(MODEL_KEYS.filter((k) => k in m).map((k) => [k, m[k]])));
}
function restoreSnap(text) {
  const snap = JSON.parse(text);
  for (const k of MODEL_KEYS) { if (k in snap) S.model[k] = snap[k]; else delete S.model[k]; }
  S.model.pipeline.__defs = S.defs;
  for (const a of S.model.analyses ?? []) if (a.pipeline) a.pipeline.__defs = S.defs;
  S.dirty = true;
  afterEdit("model"); afterEdit("analysis");
  remember();
  renderMode(current());
}
// Run a changing tool so that `undo` can take it back as one step.
async function withUndo(id, fn) {
  const m = S.model, before = modelSnap();
  try { return await fn(); }
  finally { // also when it fails halfway: a recipe adds its steps before its run fails
    const after = S.model === m ? modelSnap() : before; // another model was opened meanwhile (open_model too): no change of this one
    if (after !== before) { toolUndo.done.push({ id, before, after }); toolUndo.undone = []; if (toolUndo.done.length > 30) toolUndo.done.shift(); }
  }
}
// Undo and redo belong to the open model (owner, 2026-12-27): after another one was opened they
// put the title, the steps and the data of the model before into it. So opening a model starts
// with nothing to undo; the bar at the bottom goes too, and a question in it is answered with no.
function forgetUndo() {
  toolUndo.done = []; toolUndo.undone = [];
  undoStack.model = []; undoStack.analysis = [];
  const t = $("toast");
  t.querySelector("[data-n]")?.click();
  if (t.querySelector("button")) t.hidden = true;
}
const toolKind = (k) => (k === "analysis" ? "analysis" : "model");
const lc = (s) => String(s ?? "").trim().toLowerCase();

const withWarnings = (kind, s) => { const warnings = warningsOf(kind === "analysis" ? "analysis" : "model", s); return warnings.length ? { warnings } : {}; };
// The variables of the open model: a System dynamics step's structure (after a
// run) or its equations and constants (before), else the labels of a model with
// a why-analysis (World3). [{name, title, kind, units, equation, reads, doc}]
function modelVariables(forWhy = false) {
  const out = new Map();
  const add = (v) => { if (v.name && !out.has(lc(v.name))) out.set(lc(v.name), v); };
  for (const s of S.model.pipeline?.steps ?? []) {
    if (s.module !== "sim.system_dynamics") continue;
    const st = S.results.model?.tables?.[`${s.id}.structure`];
    if (st) {
      const c = Object.fromEntries(st.schema.map((f, i) => [f.name, i]));
      for (const r of st.rows) add({ name: r[c.name], title: r[c.title] ?? r[c.name], kind: r[c.kind], units: r[c.units] ?? "", equation: r[c.equation] ?? "", reads: String(r[c.reads] ?? "").split(",").map((x) => x.trim()).filter(Boolean), doc: r[c.doc] ?? "", step: s.id });
      continue;
    }
    const emb = (ref) => { const src = ref && S.model.pipeline.steps.find((x) => x.id === String(ref).split(".")[0]); return src && S.model.data?.[src.params?.data]?.embedded; };
    const eq = emb(s.inputs?.equations), k = emb(s.inputs?.constants);
    const rowsOf = (e) => (e ? e.rows.map((r) => Object.fromEntries(e.columns.map((col, i) => [typeof col === "string" ? col : col.name, r[i]]))) : []);
    const eqs = rowsOf(eq), consts = rowsOf(k);
    const names = [...eqs.map((r) => r.name), ...consts.map((r) => r.name)].filter(Boolean);
    const readsOf = (r) => r.kind === "stock" ? [...String(r.inflows ?? "").split(","), ...String(r.outflows ?? "").split(",")].map((x) => x.trim()).filter(Boolean)
      : names.filter((n) => n !== r.name && new RegExp(`(^|[^A-Za-z0-9_])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^A-Za-z0-9_])`).test(String(r.equation ?? "")));
    for (const r of eqs) add({ name: r.name, title: r.doc || r.name, kind: r.kind, units: r.units ?? "", equation: String(r.equation ?? ""), reads: readsOf(r), doc: r.doc ?? "", step: s.id });
    for (const r of consts) add({ name: r.name, title: r.doc || r.name, kind: "constant", units: r.units ?? "", equation: String(r.value ?? ""), reads: [], doc: r.doc ?? "", step: s.id });
  }
  if (!out.size && !forWhy) for (const l of whyLabels()) add({ name: l.name, title: l.title, kind: "", units: (String(l.title).match(/\[([^\]]+)\]\s*$/) ?? [])[1] ?? "", equation: "", reads: [], doc: "" });
  return [...out.values()];
}
function findVariable(name) {
  const vs = modelVariables(), q = lc(name).replace(/^\[|\]$/g, "");
  const strip = (s) => lc(s).replace(/\s*\[[^\]]*\]\s*$/, "");
  return vs.find((v) => lc(v.name) === q) ?? vs.find((v) => strip(v.title) === strip(q)) ?? vs.find((v) => lc(v.title).includes(q) && q.length >= 3)
    ?? (S.model.assistant?.aliases?.[q] ? vs.find((v) => v.name === S.model.assistant.aliases[q]) : null) ?? null;
}
// The values of a variable in the last model run: {x, xs, ys} or null.
function seriesOf(name) {
  for (const [key, t] of Object.entries(S.results.model?.tables ?? {})) {
    if (!t?.schema || t.schema.length < 2) continue;
    const k = t.schema.findIndex((f, i) => i > 0 && lc(f.name) === lc(name));
    if (k > 0 && t.rows?.length) return { key, x: t.schema[0].name, xs: t.rows.map((r) => r[0]), ys: t.rows.map((r) => r[k]) };
  }
  return null;
}
const round = (v) => (typeof v === "number" ? Math.round(v * 1e4) / 1e4 : v);
function valueAt(sr, x) {
  if (!sr) return null;
  let best = 0;
  sr.xs.forEach((v, i) => { if (Math.abs(v - x) < Math.abs(sr.xs[best] - x)) best = i; });
  return { at: sr.xs[best], value: round(sr.ys[best]) };
}
function whyTargetOf(variable) {
  if (!canExplain()) throw new Error("this model has no why-analysis (its solver has no explain module); explain_series says what a charted series shows, read_series and read_variable give its values");
  const labels = whyLabels(), v = findVariable(variable);
  const hit = labels.find((l) => l.name === v?.name) ?? labels.find((l) => lc(l.name) === lc(variable) || lc(l.title) === lc(variable));
  if (!hit) throw new Error(`no variable “${variable}” in this model; list_variables lists them`);
  return { name: hit.name, title: hit.title };
}
async function runWhyChain(target, year) {
  const wf = whyPipeline(S.model.pipeline, S.defs, target, year ?? null, "", { loop_names: S.model.assistant?.loop_names ?? {} });
  const run = runnable(wf, S.model, S.baseDir);
  delete run.__defs;
  const reply = await runBeside(run, `assistant why ${target.name}`);
  if (reply.errors) throw new Error(reply.errors[0]);
  return (reply.tables?.["why.text"]?.rows ?? []).map((r) => String(r[0]));
}
// One explain step on a step result (explain_contribution, explain_prediction,
// explain_spread; owner 2026-12-21): run in a Worker with the steps it reads.
function explainTarget(step, pipeline = "model") {
  const kind = pipeline === "analysis" ? "analysis" : "model";
  const st = (wfOf(kind)?.steps ?? []).find((x) => x.id === step || lc(stepLabel(x)) === lc(step));
  if (!st) throw new Error(`no step “${step}” in the ${kind} pipeline; read_pipeline lists the steps`);
  return { kind, st };
}
async function runExplainStep(kind, xs) {
  const def = latestDefs(S.defs).find((d) => d.id === xs.module);
  if (!def) throw new Error(`the step type ${xs.module} is not loaded`);
  const wf = explainPipeline(wfOf(kind), { ...xs, version: def.version });
  const run = runnable(wf, S.model, S.baseDir);
  delete run.__defs;
  const reply = await runBeside(run, `assistant ${xs.module}`);
  if (reply.errors) throw new Error(reply.errors[0]);
  return reply.tables ?? {};
}
const explainReply = (tables, out) => ({ text: (tables["explain.text"]?.rows ?? []).map((r) => String(r[0])).join("\n"), tables: { [out]: toolTable(tables[`explain.${out}`]) } });
function workspaceCard(question = "") {
  const m = S.model, steps = m.pipeline?.steps ?? [], runs = S.cells.filter((c) => c.kind === "run"), last = runs[0];
  const asks = S.cells.filter((c) => c.kind === "ask" && !c.status);
  const sel = S.cmdCtx ? `${S.cmdCtx.type} ${S.cmdCtx.label ?? S.cmdCtx.id}` : S.sel[S.tab] ? `step ${S.sel[S.tab]} (${S.tab} pipeline)` : "nothing";
  const data = Object.entries(m.data ?? {}).map(([k, d]) => d.title ? `${k} (${d.title})` : k);
  return [
    `Model: “${m.title || m.id}” (${isSimulation() ? "simulation" : "statistics"}), version ${m.version ?? 1}${S.dirty ? ", unsaved changes" : ""}.`,
    `Page: ${current()}; selected: ${sel}.`,
    `Pipeline: ${steps.length} step(s): ${steps.slice(0, 12).map((s) => s.id).join(", ")}${steps.length > 12 ? ", …" : ""}.`,
    ...((l) => (l.length ? [`Chart steps, with the chart they draw: ${l.slice(0, 6).map((s) => `${s.id} (${s.params?.type ?? "line"})`).join(", ")}${l.length > 6 ? ", …" : ""}.`] : []))(steps.filter((s) => s.module === "viz.chart")),
    `Data: ${data.slice(0, 8).join(", ") || "none"}${data.length > 8 ? ", …" : ""}.`,
    `Variants: ${Object.keys(m.variants ?? {}).join(", ") || "none"}; scenarios: ${Object.keys(m.scenarios ?? {}).join(", ") || "none"}.`,
    last ? `Last run: cell [${last.n}] at ${last.at}${last.errors ? ", failed" : `, ${Number(last.seconds ?? 0).toFixed(1)} s`}${last.scenarios?.length ? `, with ${last.scenarios.length} scenario(s)` : ""}.` : "The model has not run in this session.",
    ...(S.results.model && !S.results.model.errors ? [resultCard(S.results.model.tables, { question, about: question ? aboutTables() : {} })].filter(Boolean) : []),
    `Notebook: ${runs.length} run(s), ${asks.length} answer(s). Language model: ${assistant.modelId ? `${S.size} loaded` : "not loaded"}.`,
    ...(S.defs?.failed?.length ? [`${notLoadedText(S.defs.failed)} reload_step_types tries again.`] : []),
  ].join("\n");
}
// The text of a cell for the tools: with the line about a left-out sentence, and without an answer
// of before the number check that has numbers of nowhere: what a tool gives counts as known.
const cellForModel = (c) => (c.answer?.bad?.length ? [cellPlain({ ...c, answer: null }), "The answer of the language model is not repeated: it has numbers that are in no result."].filter(Boolean).join("\n")
  : [cellPlain(c), saysLeftOut(c.answer) ? LEFT_OUT : ""].filter(Boolean).join("\n"));
// Short text of the latest answers, for follow-up questions ("and for 2020?").
function recentAnswers(n = 2) {
  return chat.cells().filter((c) => !c.status && !c.answer?.bad?.length).slice(0, n)
    .map((c) => `[${c.n}] ${c.question}${c.object ? ` (about ${c.object.type} ${c.object.label ?? ""})` : ""} → ${String(cellPlain(c)).split("\n")[0].slice(0, 160)}`).join("\n");
}
const scenarioCell = () => S.cells.find((x) => x.kind === "run" && x.scenarios?.length);
function variantCheck(name) { if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(String(name ?? ""))) throw new Error("a name is letters, digits and _, not starting with a digit"); }

// A figure of the last run by the names a person uses (result-lookup.js); null when nothing fits.
const variableTitles = () => Object.fromEntries(modelVariables().map((v) => [v.name, v.title]));
// A column by name; a year that is not in the table is said, so its last value is not taken for that year.
function columnFigure(column, year = null) {
  if (S.results.model?.tables?.[column]) throw new Error(`“${column}” is a result table, not a variable: read_result with output “${column}”, column and row reads a figure from it`);
  const r = (year !== null ? inResults({ column, row: year }) : null) ?? inResults({ column });
  return r && year !== null && !r.text.includes(String(year)) ? { ...r, text: `No row ${year} with this column. ${r.text}` } : r;
}
// The readable names of the columns in the results; a column that has another one in another result has none here.
function resultNames(kind) {
  const out = {}, tables = S.results[kind]?.tables ?? {};
  if (!Object.values(S.model.data ?? {}).some((d) => d?.column_names)) return out;
  for (const [ref, t] of Object.entries(tables)) if (t?.schema) for (const [c, n] of Object.entries(readableNames(ref, t.schema, colCtx(kind)))) out[c] = Object.hasOwn(out, c) && out[c] !== n ? "" : n;
  return out;
}
const inResults = (ask, kind = "model", limit = 10) => lookUp(S.results[kind]?.tables, ask, { titles: { ...resultNames(kind), ...variableTitles() }, show: (x) => (typeof x === "number" ? String(round(x)) : String(x ?? "none")), value: round, limit, question: S.agentQuestion ?? "" });

// ------------------------------------------------------------ the data tools (owner, 2026-12-27)
// What the tables of the results are about: the title of the step, the text of the notebook that shows its
// figures, and the tables it was made from (fittingTables of result-lookup.js).
function aboutTables() {
  const text = {}, story = Array.isArray(S.model.notebook?.story) ? S.model.notebook.story : [];
  for (const b of story) {
    const said = JSON.stringify(b);
    for (const m of new Set([...said.matchAll(/\{\{\s*([\p{L}\d_]+)\./gu)].map((x) => x[1]))) text[m] = `${text[m] ?? ""} ${said.replace(/\{\{[^{}]*\}\}/g, " ")}`.slice(0, 4000);
  }
  return Object.fromEntries(Object.keys(S.results.model?.tables ?? {}).map((k) => { const id = k.split(".")[0], s = S.model.pipeline.steps.find((x) => x.id === id); return [k, { title: s ? stepLabel(s) : "", text: text[id] ?? "", from: Object.values(s?.inputs ?? {}).flat().map(String) }]; }));
}
const colNames = (cols) => (cols ?? []).map((x) => (typeof x === "string" ? x : x.name));
// Every table a question can be about: the data, every result of the last run, and what a step hands on
// without keeping it (rows null: read when it is asked for). {id, title, columns, rows, num_rows, names, about}
function dataTables() {
  const out = [], done = S.results.model, ran = done && !done.errors ? done.tables ?? {} : {}, steps = S.model.pipeline.steps;
  for (const [ref, t] of Object.entries(ran)) {
    if (!t?.schema?.length || /\.(?:labels|structure|text)$/.test(ref)) continue;
    const s = steps.find((x) => x.id === ref.split(".")[0]), columns = colNames(t.schema);
    out.push({ id: ref, title: s ? stepLabel(s) : ref, columns, rows: t.rows, num_rows: t.num_rows ?? t.rows.length, names: namesOfTable(ref, t.schema), about: s ? `Result of the step ${s.id} (${s.module})${Object.keys(s.inputs ?? {}).length ? `, made from ${Object.values(s.inputs).flat().join(", ")}` : ""}.` : "" });
  }
  for (const s of steps) for (const o of findDef(S.defs, s.module, s.version)?.outputs ?? []) {
    const ref = `${s.id}.${o.name}`;
    if (o.type !== "dataset" || ran[ref] || /^(?:out|viz)\./.test(s.module)) continue;
    const known = columnsOfRef(ref, colCtx("model"));
    if (known?.columns?.length) out.push({ id: ref, title: stepLabel(s), columns: colNames(known.columns), rows: null, num_rows: colMem("model")[ref]?.num_rows ?? null, names: namesOfTable(ref, known.columns), about: `Result of the step ${s.id} (${s.module}).` });
  }
  for (const [k, d] of Object.entries(S.model.data ?? {})) {
    const e = d.embedded, known = S.datasets.find((x) => x.name === k), columns = colNames(e?.rows ? e.columns : known?.columns);
    if (columns.length) out.push({ id: k, title: d.title ?? known?.title ?? k, columns, rows: e?.rows ?? null, num_rows: e?.rows ? e.rows.length : known?.rows ?? null, names: datasetNames(d, columns.map((name) => ({ name }))), about: [`Data of the model${d.attribution ? ` (${d.attribution})` : ""}.`, String(d.description ?? "").slice(0, 400)].filter(Boolean).join(" ") });
  }
  return out;
}
// The pipeline and what it did, as tables of the same form. A result or data with the same name goes first.
function appTables() {
  const p = pipelineTable("model"), steps = S.model.pipeline.steps, table = (id, title, columns, rows) => ({ id, title, columns, rows, num_rows: rows.length, names: {}, about: "" });
  const runs = S.cells.filter((c) => c.kind === "run"), sc = scenarioCell(), spread = sc ? scenarioTable(sc) : null;
  return [
    table("steps", "The steps of the pipeline, with the last run", ["order", "step", "name", "type", "reads", "settings", "state", "rows_in", "rows_out", "seconds"],
      p.rows.map((r, i) => [r[0], steps[i].id, r[2], steps[i].module, r[4] === "—" ? null : r[4], JSON.stringify(steps[i].params ?? {}).slice(0, 200), r[5], r[6], r[7], r[8]])),
    table("runs", "The runs in the notebook", ["cell", "at", "seconds", "failed", "scenarios"], runs.map((c) => [c.n, c.at ?? null, round(Number(c.seconds ?? 0)), c.errors ? "yes" : "no", c.scenarios?.length ?? 0])),
    table("messages", "The log: warnings, errors and other messages, newest first", ["at", "level", "source", "step", "message"], S.log.slice(0, 1000).map((l) => [l.t ?? null, l.level, l.source, l.step || null, logWithoutRefused(l.msg)])),
    table("data_sources", "The data of the model", ["name", "title", "rows", "columns", "source", "licence", "read_by"], Object.entries(S.model.data ?? {}).map(([k, d]) => { const known = S.datasets.find((x) => x.name === k);
      return [k, d.title ?? k, d.embedded?.rows?.length ?? known?.rows ?? null, (d.embedded?.columns ?? known?.columns)?.length ?? null, d.source ? String(d.source).split("?")[0] : d.embedded ? "in the model file" : null, d.licence ?? null, steps.filter((x) => x.params?.data === k).map((x) => x.id).join(", ") || null]; })),
    table("variants", "The variants: every value that differs from the base", ["variant", "of", "row", "column", "base", "value"], Object.entries(S.model.variants ?? {}).flatMap(([k, v]) => (v.changes ?? []).map((c) => [k, v.of, c.match ? Object.values(c.match).join("/") : c.row, c.column, c.was ?? null, c.value ?? null]))),
    table("scenarios", sc ? "The scenarios next to the base, at the end of the last run" : "The scenarios", spread?.rows?.length ? spread.columns.map((c) => (typeof c === "string" ? c : c.name)) : ["scenario", "title", "variants"], spread?.rows?.length ? spread.rows : Object.entries(S.model.scenarios ?? {}).map(([k, v]) => [k, v.title ?? k, (v.variants ?? []).join(", ")])),
  ];
}
const allTables = () => { const own = dataTables(), taken = new Set(own.map((t) => t.id)); return [...own, ...appTables().filter((t) => !taken.has(t.id))]; };
// The rows of a table: those that are there when they are all there, else the steps that make it run beside the model
// and every row comes back, in pieces, because a run hands back at most 1000 rows of a table.
const MOST_ROWS = 200_000, PIECE = 250;
async function everyRow(t, columns = null, model = S.model) {
  if (model === S.model && t.rows && t.rows.length >= (t.num_rows ?? t.rows.length)) return t;
  if ((t.num_rows ?? 0) > MOST_ROWS) throw new Error(`${t.id} has ${fmt.format(t.num_rows)} rows, more than the ${fmt.format(MOST_ROWS)} this tool reads; add a step that filters or groups it`);
  const use = columns?.length ? columns : t.columns, name = (c) => `"${c.replace(/"/g, '""')}"`;
  const cell = (c) => `coalesce(CAST(${name(c)} AS VARCHAR), chr(29))`;
  const steps = tableSteps(t.id, model), ref = steps.ref, id = uniqueId(steps.steps, "whole");
  const query = `WITH n AS (SELECT row_number() OVER () - 1 AS nr__, * FROM a) SELECT CAST(floor(nr__ / ${PIECE}) AS INTEGER) AS piece, count(*) AS n, string_agg(${use.map(cell).join(" || chr(31) || ")}, chr(30) ORDER BY nr__) AS cells FROM n GROUP BY 1 ORDER BY 1`;
  const run = runnable({ ...stripPriv(model.pipeline), steps: [...steps.steps, { id, module: "data.sql", version: defVersion("data.sql"), title: "Read the whole table", inputs: { data: ref }, params: { query } }] }, model, S.baseDir);
  delete run.__defs;
  const reply = await runBeside(run, `reading ${t.id}`);
  if (reply.errors) throw new Error(reply.errors[0]);
  const pieces = reply.tables?.[`${id}.data`]?.rows ?? [], types = columnTypes(t);
  const rows = pieces.flatMap((p) => String(p[2]).split("\u001e").map((line) => line.split("\u001f").map((v, i) => (v === "\u001d" ? null : types[use[i]] === "number" ? (v === "nan" || v === "" ? null : Number(v)) : v))));
  // a column of which the type was not known: numbers when every value is one
  use.forEach((c, j) => { if (!types[c] && rows.some((r) => r[j] !== null) && rows.every((r) => r[j] === null || /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(r[j]))) for (const r of rows) if (r[j] !== null) r[j] = Number(r[j]); });
  return { ...t, columns: use, rows, num_rows: rows.length };
}
function columnTypes(t) {
  const known = t.id.includes(".") ? S.results.model?.tables?.[t.id]?.schema ?? columnsOfRef(t.id, colCtx("model"))?.columns : S.datasets.find((x) => x.name === t.id)?.columns;
  return Object.fromEntries((known ?? []).map((c) => [c.name, /^(?:number|integer|float|double)/i.test(c.type ?? "") ? "number" : c.type ? "text" : null]));
}
// The steps that make a table (a data name or step.output) and its reference in them.
function tableSteps(id, model = S.model) {
  const steps = calcSteps({ source: id, columns: [], stats: ["count"], group: null }, model).slice(0, -1);
  return { steps, ref: id.includes(".") ? id : `${steps.at(-1).id}.${findDef(S.defs, steps.at(-1).module, steps.at(-1).version)?.outputs?.find((o) => o.type === "dataset")?.name ?? "data"}` };
}
const shownNumber = (x) => (typeof x === "number" ? String(Number.isInteger(x) ? x : Math.abs(x) >= 1000 ? Math.round(x * 10) / 10 : Number(x.toPrecision(5))) : String(x ?? "none"));
const readable = (rows) => rows.map((r) => r.map((v) => (typeof v === "number" ? Number(shownNumber(v)) : v)));
// The best tables for a question first; those that hold a row it names count for more (result-lookup.js).
const tablesFor = (q) => fittingTables(askedTables(), q, aboutTables(), labelsOf(askedTables(), { ...resultNames("model"), ...variableTitles() }));
// The results of the last run, or the data in the model file when it has not run.
const askedTables = () => (S.results.model?.tables && !S.results.model.errors ? S.results.model.tables : Object.fromEntries(dataTables().filter((t) => t.rows).map((t) => [t.id, t])));
const hintsForData = (q) => { const tables = askedTables(); return Object.keys(tables).length ? dataHints(q, { tables, about: aboutTables(), labels: labelsOf(tables, { ...resultNames("model"), ...variableTitles() }), simulation: isSimulation(), app: appTables().filter((t) => t.rows.length), form: rowForm(q), sources: Object.fromEntries(dataTables().filter((t) => t.rows?.length && !tables[t.id]).map((t) => [t.id, t])) }) : null; };
// A name of the data that has no table of its own, because a step fetches it: the table of that step.
function sourceOrTable(tables, name) {
  const data = S.model.data ?? {}, k = tables.some((t) => t.id === name) ? null : Object.keys(data).find((x) => lc(x) === lc(name) || lc(data[x].title) === lc(name));
  const s = k && !tables.some((t) => t.id === k) ? S.model.pipeline.steps.find((x) => x.params?.data === k) : null;
  return (s && tables.find((t) => t.id.startsWith(`${s.id}.`))) ?? findTable(tables, name);
}
// The figures the question asks of one row that it names, as a form for query_data; null without one.
const rowForm = (q) => namedFigures(q, dataTables().filter((t) => t.rows), tablesFor(q));
// A text of a row ("Welk type is Utrecht?") and a question about the pipeline itself are read, not calculated: no order for a calculation.
function readsRather(q) {
  const hint = isSimulation() || !canLookUp() ? null : hintsForData(q);
  if (!hint) return false;
  if (hint.tools[0] === "compare_row") return true; // what two rows differ in, or why one is unlike the others
  if (hint.tools[0] === "query_sql") return true; // a calculation that takes a statement: above the average, a percentage, a difference
  if (rowForm(q)?.text || rx("{is_missing}").test(q) || rx("{from_where}").test(q) || rx("{which_step}").test(q) || rx("{which_table}").test(q) || rx("{log_level}").test(q)) return true;
  // a word such as step or source that is a column of the data too is about the data
  const said = [...q.matchAll(new RegExp(rx("{about_pipeline}").source, "gi"))].map((m) => lc(m[0]).slice(0, 4)).filter((w) => !rx("^{table_words}", "i").test(w)), cols = dataTables().flatMap((t) => [...t.columns, ...Object.values(t.names ?? {})]).flatMap((n) => bareWords(n));
  return said.length > 0 && !said.some((w) => cols.some((n) => n.startsWith(w)));
}
async function runWritten(c, q) {
  const sure = isStatement(q);
  if (!sure && !/^\s*(?:select\b[\s\S]*\bfrom\b|with\s+[\s\S]*\bas\s*\([\s\S]*\bselect\b|(?:show\s+tables|describe\s+\S+|summarize\s+\S+)\s*;?\s*$)/i.test(q)) return false;
  try { const read = readSql(q); if (read.kind === "select") sqlTables(read, allTables()); else if (read.kind === "describe") findTable(allTables(), read.table); }
  catch (e) {
    if (!sure) return false; // words that only look like a statement
    c.object = null; c.text = `This statement was not run: ${String(e?.message ?? e).replace("this tool only reads", "the command bar only reads").replace("find_data lists the tables", "SHOW TABLES lists the tables").replace(/\.?$/, ".")}`;
    log("INFO", "assistant", "a statement of the person was refused; nothing was changed");
    return true;
  }
  c.object = null;
  try { const out = await AGENT_HANDLERS.query_sql({ sql: q }); Object.assign(c, { text: out.text, notes: out.notes, tables: out.tables }); } catch (e) { c.text = String(e?.message ?? e); }
  log("INFO", "assistant", "a statement of the person was run; it only read");
  return true;
}
function countGroups(c, q) {
  const tables = dataTables().filter((t) => t.rows?.length && t.rows.length >= (t.num_rows ?? 0)), many = isSimulation() ? null : countsGroups(q, Object.fromEntries(tables.map((t) => [t.id, t])), aboutTables());
  if (!many) return false;
  const t = tables.find((x) => x.id === many.id), out = groupsWith(t, many);
  c.object = null;
  c.text = fixedAnswer("group_count", q).replace("{n}", out.length).replace("{column}", () => t.names?.[many.column] ?? many.column).replace("{is}", many.is).replace("{than}", shownNumber(many.than)).replace("{table}", () => t.title || t.id).replace("{names}", () => out.map(([v, n]) => `${v} ${shownNumber(n)}`).join(", ") || "–");
  log("INFO", "assistant", `groups counted by the app: ${many.column} with ${many.is} ${many.than} rows in ${t.id}`);
  return true;
}
function readNamed(c, q) {
  const form = rowForm(q), t = form && dataTables().find((x) => x.id === form.table);
  if (!t) return false;
  const out = queryTable(t, form, { show: shownNumber });
  if (out.rows.length !== 1) return false;
  c.text = `${out.rows[0].map((v, i) => `${t.names?.[out.columns[i]] ?? out.columns[i]}: ${typeof v === "number" ? shownNumber(v) : v ?? "–"}`).join("; ")} (${t.title}).`;
  log("INFO", "assistant", `read by the app: ${form.columns.join(", ")} of ${form.where[0].value} in ${t.id}`);
  return true;
}
// The table a form is about. When it lacks a column that was asked for and another has them all, that one, and it is said.
function tableForForm(tables, name, columns, numbers = []) {
  let t = null, wrong = null;
  try { t = sourceOrTable(tables, name); } catch (e) { wrong = e; }
  const asked = columns.filter(Boolean), text = (x, c) => { const j = x.columns.indexOf(findColumn(x, c)), v = (x.rows ?? []).map((r) => r[j]).filter((y) => y !== null && y !== ""); return v.length > 0 && !v.some((y) => typeof y === "number"); };
  const fits = (x) => asked.every((c) => findColumn(x, c)) && !(numbers.length && numbers.every((c) => text(x, c))); // numbers: columns to calculate with; the raw data may hold them as text
  if (t && fits(t)) return { t };
  const order = tablesFor(S.agentQuestion ?? ""), others = asked.length ? tables.filter(fits).sort((a, b) => (order.indexOf(a.id) + 1 || 999) - (order.indexOf(b.id) + 1 || 999)) : [];
  if (others.length) return { t: others[0], note: t ? `${t.id} ${asked.every((c) => findColumn(t, c)) ? `holds ${numbers.join(", ")} as text` : `does not have ${asked.filter((c) => !findColumn(t, c)).join(", ")}`}; read from ${others[0].id}.` : `There is no table “${name}”; read from ${others[0].id}.` };
  if (wrong) throw wrong;
  return { t };
}

const AGENT_HANDLERS = {
  find_data: async ({ words = null, table = null } = {}) => {
    const tables = allTables();
    if (table || (words && tableNamed(tables.map((t) => t.id), words))) {
      const t = sourceOrTable(tables, table ?? words);
      return describeTable(await everyRow(t).catch(() => ({ ...t, rows: t.rows ?? [] })), { show: shownNumber });
    }
    const readableRows = tables.map((t) => ({ ...t, rows: t.rows ?? [] }));
    const near = words ? spelled(words) : null, asked = near?.name ?? words;
    const found = listTables(readableRows, asked, { order: asked ? tablesFor(asked) : [], show: shownNumber });
    return { ...found, text: `${found.text}${closeNames(near)}`, notes: [...(near?.notes ?? []), ...found.notes] };
  },
  query_data: async (form = {}) => {
    form = queryForm(form);
    const tables = allTables(), scenario = form.scenario && !/^(?:base|basis|none)$/i.test(form.scenario) ? String(form.scenario) : null;
    const wanted = [...[form.columns ?? []].flat(), ...[form.group_by ?? []].flat(), ...[form.where ?? []].flat().map((f) => { try { return readFilter(f).column; } catch { return null; } })].filter((x) => typeof x === "string");
    const { t, note } = form.join ? { t: findTable(tables, form.table) } : tableForForm(tables, form.table, wanted, [form.calculate ?? []].flat().some((x) => !/^(?:count|different)$/i.test(x)) ? [form.columns ?? []].flat().filter((x) => typeof x === "string") : []), other = form.join ? findTable(tables, form.join) : null;
    let model = S.model, which = null;
    if (scenario) {
      which = Object.keys(S.model.scenarios ?? {}).find((k) => lc(k) === lc(scenario) || lc(S.model.scenarios[k].title) === lc(scenario));
      if (!which) throw new Error(`there is no scenario “${scenario}”; ${Object.keys(S.model.scenarios ?? {}).length ? `the scenarios are ${Object.keys(S.model.scenarios).join(", ")}` : "this model has no scenarios"}`);
      if (!appTables().some((x) => x.id === t.id)) model = scenarioModel(S.model, which);
    }
    const used = columnsUsed(t, form), whole = await everyRow(t, used?.length ? [...new Set([...used, ...(form.calculate?.length ? [] : [labelColumn({ ...t, rows: t.rows ?? [] })].filter(Boolean))])] : null, model);
    const out = queryTable(whole, form, { other: other ? await everyRow(other, null, model) : null, show: shownNumber });
    return { text: `${which ? `Scenario ${which}: ` : ""}${out.text}`, notes: [...(note ? [note] : []), ...out.notes], tables: out.rows.length ? { [t.id]: { columns: out.columns, rows: readable(out.rows), num_rows: out.rows.length, all: [form.group_by ?? []].flat().length > 0 } } : {} };
  },
  query_sql: async ({ sql = "" } = {}) => {
    const tables = allTables(), read = readSql(sql);
    if (read.kind === "tables") return AGENT_HANDLERS.find_data({});
    if (read.kind === "describe") return AGENT_HANDLERS.find_data({ table: read.table });
    const { sql: query, used } = sqlTables(read, tables), whole = [];
    for (const u of used) whole.push(await everyRow(u.table));
    // Beside the model: copies of the tables as data, and one step that runs the statement on them.
    const data = {}, steps = whole.map((t, i) => { const types = columnTypes(t); data[`t${i}`] = { title: t.id, embedded: { columns: t.columns.map((c, j) => ({ name: c, type: types[c] === "number" || (!types[c] && t.rows.some((r) => typeof r[j] === "number")) ? "number" : "string" })), rows: t.rows } }; return { id: `t${i}`, module: "io.embedded_source", version: defVersion("io.embedded_source"), params: { data: `t${i}` } }; });
    steps.push({ id: "sql", module: "data.sql", version: defVersion("data.sql"), inputs: Object.fromEntries(whole.map((_, i) => [i ? `data${i + 1}` : "data", `t${i}.data`])), params: { query, aliases: used.map((u) => u.alias) } });
    const model = { ...S.model, data, pipeline: { schema_version: "1.0", id: "sql", title: "SQL", steps } }, run = runnable(model.pipeline, model, S.baseDir);
    delete run.__defs;
    const reply = await runBeside(run, "SQL that only reads"), out = reply.tables?.["sql.data"];
    const lacks = /column (?:named )?"([^"]+)"(?: not found|\.|$)/i.exec(String(reply.errors?.[0] ?? "").split("\n")[0])?.[1], has = lacks ? tables.filter((t) => findColumn(t, lacks) && !whole.some((x) => x.id === t.id)).sort((x, y) => (y.rows?.length ?? 0) - (x.rows?.length ?? 0)).slice(0, 3).map((t) => t.id.replace(/\.data$/, "")) : [];
    const other = has.length && whole.length === 1 ? findTable(tables, has[0]) : null, both = other ? whole[0].columns.find((x) => other.columns.includes(x)) : null;
    if (reply.errors || !out) throw new Error(`the statement did not run: ${String(reply.errors?.[0] ?? "no result").replace(/^.*?query: /s, "").slice(0, 300)}.${has.length ? ` ${lacks} is a column of ${has.join(", ")}.${both ? ` To use both: FROM ${used[0].alias} a JOIN ${has[0]} b ON a.${both} = b.${both}.` : ""}` : ""} Tables: ${whole.map((t, i) => `${used[i].alias} (${t.columns.slice(0, 25).join(", ")})`).join("; ")}`);
    const apart = whole.length > 1 ? emptyJoin(query, used.map((u, i) => ({ alias: u.alias, table: whole[i] }))) : null;
    if (apart) throw new Error(apart);
    const columns = colNames(out.schema), n = out.num_rows ?? out.rows.length;
    // a figure per group without the name of the group says nothing
    const by = /\bgroup\s+by\s+(?:[\p{L}_][\p{L}\p{N}_]*\.)?"?([\p{L}_][\p{L}\p{N}_]*)"?\s*(?:$|having|order|limit)/iu.exec(query)?.[1];
    if (by && n > 1 && !columns.some((x) => lc(x) === lc(by)) && whole.some((t) => findColumn(t, by)) && !out.rows.some((r) => r.some((v) => typeof v === "string"))) throw new Error(`the statement gives a figure per ${by} but not which ${by}: put ${by} in the SELECT too`);
    const one = n === 1 && columns.length < 9 ? `Result: ${columns.map((c, i) => `${c} = ${typeof out.rows[0][i] === "number" ? shownNumber(out.rows[0][i]) : out.rows[0][i] ?? "–"}`).join("; ")}. ` : ""; // “1 row” was read as the answer 1
    return { text: `${one}${one ? "Read" : `${n} row${n === 1 ? "" : "s"}`} from ${used.map((u, i) => `${u.table.id} (${whole[i].rows.length} rows)`).join(" and ")}. The statement only read; the model did not change.`, notes: n > 16 ? [`The first 10 of ${n} rows are shown; use ORDER BY and LIMIT, or a calculation.`] : [], tables: n ? { "sql.data": { columns, rows: readable(out.rows.slice(0, 40)), num_rows: n, all: n <= 16 } } : {} };
  },
  compare_row: async ({ table = null, row = null, with: other = null } = {}) => {
    // A name that no table has, with a slip of the finger: the one that was meant.
    const plain = (x) => (typeof x === "object" && x ? Object.values(x)[0] : x), there = (x) => dataTables().some((t) => rowsNamed({ rows: t.rows ?? [] }, x).length);
    const near = [row, other].map((x) => (typeof plain(x) === "string" && !there(plain(x)) ? spelled(plain(x)) : null)), read = near.flatMap((x) => x?.notes ?? []);
    if (read.length) { const r = await AGENT_HANDLERS.compare_row({ table, row: near[0]?.name ?? row, with: near[1]?.name ?? other }); return { ...r, notes: [...read, ...(r.notes ?? [])] }; }
    const tables = dataTables(), q = S.agentQuestion ?? "", order = tablesFor(q), nameOf = (x) => (typeof x === "object" && x ? Object.values(x)[0] : x) || null;
    // The call names no row, but the question does: that one.
    const meant = nameOf(row) === null ? Object.keys(namedRows(askedTables(), q)) : [], a = nameOf(row) ?? (meant.length <= 2 ? meant[0] ?? null : null); let b = nameOf(other) ?? (meant.length === 2 ? meant[1] : null);
    const named = table ? findTable(tables, table) : null, when = isWhenColumn;
    // "with": "mean" or "others" is no row: that is what a row is compared with when there is no second one. A name of the question stays.
    if (a !== null && b !== null && !bareWords(b).some((w) => bareWords(q).includes(w)) && !tables.some((t) => rowsNamed({ rows: t.rows ?? [] }, b).length)) b = null;
    const inRows = rowsCalled, whole = (t) => !!t.rows && t.rows.length >= (t.num_rows ?? 0);
    const once = (t, x) => { const n = inRows(t, x).length; return n === 1 || (n > 1 && t.columns.some((name) => when({ name }))); }; // one row per name, or one per name and moment
    const has = (t) => !!t.rows && (a === null || once(t, a)) && (b === null || once(t, b));
    // Without a table, or with one that does not hold the row or hardly a figure of it: the table that says most of it.
    const count = new Map(), wealth = (t) => { if (!count.has(t.id)) count.set(t.id, t.rows.length > (b === null ? 4 : 2) && labelColumn(t) ? measures(t, { when }).length : 0); return count.get(t.id); };
    const inCodes = (t) => +mostlyCodes(measures(t, { when }).map((x) => x.name), t.names ?? {}); // TOD285 tells a person nothing: a table with words goes first
    const best = () => tables.filter((t) => t.id.includes(".") && t.rows && has(t) && wealth(t) > 1).sort((x, y) => inCodes(x) - inCodes(y) || wealth(y) - wealth(x) || (order.indexOf(x.id) + 1 || 999) - (order.indexOf(y.id) + 1 || 999))[0] ?? tables.find((t) => t.rows && has(t) && wealth(t) > 0) ?? null;
    // A table that the model chose, not the person, and with far fewer figures than another gives a thin reason ("its distance is large").
    const said = named && ` ${bareWords(q).join(" ")} `.includes(` ${bareWords(named.id.replace(/\.data$/, "")).join(" ")} `), thin = (x) => wealth(x) < 2 || (!said && (wealth(best() ?? x) > 2 * wealth(x) || inCodes(best() ?? x) < inCodes(x)));
    let t = named && (!named.rows || (has(named) && !thin(named))) ? named : best() ?? named, note = named && t !== named ? `${named.id} ${has(named) ? (inCodes(named) ? "names its columns with codes" : "has few figures to compare") : `has not one row for ${[a, b].filter((x) => x !== null && !once(named, x)).join(" or ")}`}; compared in ${t.id}.` : null;
    if (!t) throw new Error(a === null ? "no table has rows with a name and number columns to compare" : `no table has a row “${a}”${b !== null ? ` and a row “${b}”` : ""}; find_data with words finds names in the data${closeNames(near[0]?.maybe ? near[0] : near[1])}`);
    if (!whole(t)) t = await everyRow(t);
    const label = labelColumn(t) ?? t.columns[0], at = t.columns.indexOf(label), show = shownNumber, called = (c) => (t.names?.[c] ? `${c} (${t.names[c]})` : c);
    const rowOf = (x) => { const hit = inRows(t, x); if (!hit.length) throw new Error(`no row “${x}” in ${t.id}; its rows are, for example, ${t.rows.slice(0, 6).map((r) => r[at]).join(", ")}`); return hit; };
    if (a === null) {
      const last = onePeriod(t, t.rows.map((_, i) => i), when), list = mostUnlike(last.table, 5, { when });
      if (!list.length) throw new Error(`${t.id} has no number columns to compare its rows on`);
      return { text: unlikeText(list, { table: t.id, n: last.table.rows.length, label: (i) => String(last.table.rows[i][at]), period: last.period, show, called }), notes: note ? [note] : [] };
    }
    const one = onePeriod(t, rowOf(a), when), i = one.rows[0], j = b === null ? null : rowsCalled(one.table, b)[0];
    if (one.rows.length > 1) throw new Error(`“${a}” stands in ${one.rows.length} rows of ${t.id}; name one of them, or choose a table with one row per name`);
    if (b !== null && j === undefined) throw new Error(`no row “${b}” next to “${a}” in ${t.id}`);
    const out = compareRows(one.table, i, j, { when }), name = (k) => String(one.table.rows[k][at]);
    const ranks = b === null ? mostUnlike(one.table, Infinity, { when }) : [], place = ranks.findIndex((x) => x.i === i) + 1;
    return { text: compareText(out, { a: name(i), b: j === null ? null : name(j), table: t.id, n: one.table.rows.length, period: one.period, show, called, overall: place ? { place, of: ranks.length } : null }), notes: note ? [note] : [] };
  },
  read_workspace: () => ({ text: workspaceCard() }),
  read_model: () => modelFacts(),
  search_model: ({ words, limit = 10 } = {}) => {
    const q = lc(words).split(/[^\p{L}\d_]+/u).filter((w) => w.length > 1);
    if (!q.length) throw new Error("words: what to look for");
    const hits = [];
    const score = (...texts) => { const t = lc(texts.join(" ")); return q.filter((w) => t.includes(w)).length; };
    for (const v of modelVariables()) hits.push({ type: "variable", id: v.name, line: `${v.title}${v.units ? ` [${v.units}]` : ""}${v.kind ? `, ${v.kind}` : ""}`, s: score(v.name, v.title, v.doc, v.equation) });
    for (const [kind, wf] of [["model", S.model.pipeline], ["analysis", S.model.analyses?.[0]?.pipeline]]) for (const st of wf?.steps ?? []) hits.push({ type: `${kind} step`, id: st.id, line: `${stepLabel(st)} (${st.module})`, s: score(st.id, st.title, st.module, findDef(S.defs, st.module, st.version)?.title, JSON.stringify(st.params ?? {})) });
    for (const [k, d] of Object.entries(S.model.data ?? {})) hits.push({ type: "data", id: k, line: d.title ?? k, s: score(k, d.title, d.description, (d.embedded?.columns ?? []).map((c) => (typeof c === "string" ? c : c.name)).join(" "), Object.values(d.column_names ?? {}).map((x) => x.name).join(" ")) });
    for (const [k, v] of Object.entries(S.model.variants ?? {})) hits.push({ type: "variant", id: k, line: `${v.title ?? k} of ${v.of}, ${v.changes?.length ?? 0} change(s)`, s: score(k, v.title, v.of, JSON.stringify(v.changes ?? [])) });
    for (const [k, v] of Object.entries(S.model.scenarios ?? {})) hits.push({ type: "scenario", id: k, line: `${v.title ?? k}: ${(v.variants ?? []).join(", ")}`, s: score(k, v.title, (v.variants ?? []).join(" ")) });
    for (const t of editableTexts(S.model)) hits.push({ type: "text", id: t.path, line: String(t.value ?? "").slice(0, 80), s: score(t.path, t.value) });
    const found = hits.filter((h) => h.s > 0).sort((a, b) => b.s - a.s).slice(0, Math.max(1, Math.min(25, limit)));
    return found.length ? found.map(({ type, id, line }) => ({ type, id, line })) : { text: `Nothing in the model matches “${words}”.` };
  },
  list_variables: ({ words = "", offset = 0, limit = 25 } = {}) => {
    const q = lc(words);
    const vs = modelVariables().filter((v) => !q || lc(`${v.name} ${v.title} ${v.doc}`).includes(q));
    if (!vs.length) return { text: modelVariables().length ? `No variable matches “${words}”.` : "This model has no variables of its own (it is not a simulation model); search_model or read_pipeline show its parts." };
    const page = vs.slice(offset, offset + Math.min(50, limit));
    return { text: `${vs.length} variable(s)${q ? ` matching “${words}”` : ""}; ${offset + 1}–${offset + page.length} shown.`, tables: { variables: { columns: ["name", "title", "kind", "units"], rows: page.map((v) => [v.name, v.title, v.kind, v.units]), num_rows: page.length } } };
  },
  read_variable: ({ variable, year = null } = {}) => {
    const v = findVariable(variable);
    if (!v) { // no variable of a simulation: a column of a result table
      const r = columnFigure(variable, year);
      if (r) return r;
      throw new Error(`no variable “${variable}” in this model; list_variables or search_model find it, read_result finds a row or column of the results`);
    }
    const readers = modelVariables().filter((x) => x.reads.map(lc).includes(lc(v.name))).map((x) => x.name);
    const sr = seriesOf(v.name);
    const vals = sr ? { start: { [sr.x]: sr.xs[0], value: round(sr.ys[0]) }, end: { [sr.x]: sr.xs.at(-1), value: round(sr.ys.at(-1)) },
      min: round(Math.min(...sr.ys.filter(Number.isFinite))), max: round(Math.max(...sr.ys.filter(Number.isFinite))), ...(year !== null ? { at: valueAt(sr, Number(year)) } : {}) } : null;
    return { variable: v.name, title: v.title, kind: v.kind || null, units: v.units || null, equation: v.equation || null, ...(powerWarnings(v.equation, "sd").length ? { warning: powerWarnings(v.equation, "sd").join(" ") } : {}), reads: v.reads.join(", ") || null, read_by: readers.join(", ") || null, doc: v.doc || null,
      values: vals ?? (S.results.model ? "not in the run output" : "the model has not run yet: run_model first") };
  },
  read_loops: ({ variable = "", limit = 8 } = {}) => {
    const vs = modelVariables().filter((v) => v.kind);
    if (!vs.length) return { text: canExplain() && !desWhy() ? "This model's feedback loops come from its why-analysis: why_loops and why_dominance compute them for a variable." : "This model has no stock-and-flow structure, so it has no feedback loops to list." };
    const rows = vs.map((v) => [v.name, v.kind, "", "", v.reads.join(",")]);
    let loops = describeModel(rows).loops;
    if (variable) { const t = findVariable(variable); if (!t) throw new Error(`no variable “${variable}”`); loops = loops.filter((l) => l.variables.map(lc).includes(lc(t.name))); }
    const names = S.model.assistant?.loop_names ?? {};
    const nameOf = (l) => Object.entries(names).find(([k]) => { const parts = canonicalLoop(k)?.split(" -> ") ?? []; return parts.length && parts.every((p) => l.variables.map(lc).includes(lc(p))) && parts.length - 1 === l.variables.length; })?.[1] ?? null;
    return loops.length ? loops.slice(0, Math.min(20, limit)).map((l) => ({ loop: [...l.variables, l.variables[0]].join(" -> "), stocks: l.stocks.join(", ") || null, name: nameOf(l) }))
      : { text: `No feedback loop${variable ? ` through ${variable}` : ""} in the structure.` };
  },
  read_series: ({ variable, from = null, to = null, every = null } = {}) => {
    const v = findVariable(variable), sr = seriesOf(v?.name ?? variable);
    if (!sr) {
      const r = columnFigure(variable, from !== null && from === to ? to : null);
      if (r) return r;
      throw new Error(S.results.model ? `“${variable}” is not in the output of the last run; list_variables lists the variables, read_result finds a row or column of the results` : "the model has not run yet: run_model first");
    }
    const idx = sr.xs.map((x, i) => i).filter((i) => (from === null || sr.xs[i] >= from) && (to === null || sr.xs[i] <= to));
    if (!idx.length) throw new Error(`no values between ${from ?? "the start"} and ${to ?? "the end"}: ${sr.x} runs from ${sr.xs[0]} (${variable} ${round(sr.ys[0])}) to ${sr.xs.at(-1)} (${variable} ${round(sr.ys.at(-1))})`);
    const step = Math.max(1, every ?? Math.ceil(idx.length / 12));
    const pick = idx.filter((_, k) => k % step === 0 || k === idx.length - 1);
    return { text: `${v?.title ?? variable}${v?.units && !String(v?.title ?? "").includes(`[${v.units}]`) ? ` [${v.units}]` : ""} from ${sr.xs[idx[0]]} to ${sr.xs[idx.at(-1)]}, every ${step}th of ${idx.length} values.`, tables: { series: { columns: [sr.x, v?.name ?? variable], rows: pick.map((i) => [sr.xs[i], round(sr.ys[i])]), num_rows: pick.length } } };
  },
  read_pipeline: ({ pipeline = "model" } = {}) => {
    // with the step ids, which the other step tools take
    const kind = toolKind(pipeline), f = pipelineFacts(kind), t = f.tables?.pipeline, ids = (wfOf(kind)?.steps ?? []).map((x) => x.id);
    if (t) f.tables = { ...f.tables, pipeline: { ...t, columns: ["order", "id", ...t.columns.slice(2)], rows: t.rows.map((r, i) => [r[0], ids[i], ...r.slice(2)]) } };
    return f;
  },
  read_module: ({ module } = {}) => {
    const d = findModule(S.latest, module);
    if (!d) throw new Error(`no step module “${module}”; find_steps searches them`);
    const params = Object.entries(d.params?.properties ?? {}).map(([k, p]) => ({ name: k, type: p.enum ? p.enum.join("|") : p.type ?? "any", default: p.default ?? null, required: (d.params?.required ?? []).includes(k), about: String(p.description ?? p.title ?? "").slice(0, 100) }));
    return { id: d.id, version: d.version, title: d.title, description: String(d.description ?? "").slice(0, 300), inputs: (d.inputs ?? []).map((i) => `${i.name} (${i.type})`).join(", ") || "none", outputs: (d.outputs ?? []).map((o) => `${o.name} (${o.type})`).join(", ") || "none", params };
  },
  read_result: ({ step = null, output = null, row = null, column = null, offset = 0, limit = 10, pipeline = "model" } = {}) => {
    const kind = toolKind(pipeline), res = S.results[kind];
    if (!step && !output && row === null && !column) return resultFacts();
    if (!res) throw new Error(`the ${kind} pipeline has not run yet: run_model first`);
    const whole = Object.keys(res.tables ?? {}).find((k) => k === output); // “mass.data”, as the workspace facts name it
    if (whole) [step, output] = [whole.split(".")[0], whole.slice(whole.indexOf(".") + 1)];
    const keys = Object.keys(res.tables ?? {}).filter((k) => !step || k.startsWith(`${step}.`));
    // A row or a column by name, also when the name of a column was given as the output.
    const named = output && !keys.some((k) => k.slice(k.indexOf(".") + 1) === output);
    if (row !== null || column || named || !step) {
      const col = column ?? (named ? output : null), out = named ? null : output;
      const hit = inResults({ step, output: out, row, column: col }, kind, Math.min(40, limit)) ?? inResults({ row, column: col }, kind, Math.min(40, limit));
      if (hit) return hit;
      const near = typeof row === "string" ? spelled(row) : null; // a name with a slip of the finger
      if (near?.notes.length) { const r = AGENT_HANDLERS.read_result({ step, output, row: near.name, column, offset, limit, pipeline }); return { ...r, notes: [...near.notes, ...(r.notes ?? [])] }; }
      if (row !== null || column || !step) throw new Error(`no ${[row !== null && `row “${row}”`, col && `column “${col}”`].filter(Boolean).join(" with ") || `output ${output}`} in the last ${kind} run. ${rowHint(res.tables, { step, output: out, row, column: col }, labelsOf(res.tables, { ...resultNames(kind), ...variableTitles() })) || resultCard(res.tables)}`);
    }
    const key = output ? `${step}.${output}` : keys[0];
    const t = res.tables?.[key];
    if (!t) throw new Error(keys.length ? `step ${step} has no output ${output}; it has ${keys.map((k) => k.slice(step.length + 1)).join(", ")}` : `no result of step “${step}” in the last ${kind} run`);
    const rows = t.rows.slice(offset, offset + Math.min(40, limit));
    return { text: `${key}: ${fmt.format(t.num_rows ?? t.rows.length)} row(s) × ${t.schema.length} column(s); rows ${offset + 1}–${offset + rows.length}${(t.num_rows ?? t.rows.length) > offset + rows.length ? ` (more with offset ${offset + rows.length})` : ""}.`,
      tables: { [key]: { columns: t.schema.map((f) => f.name), rows: rows.map((r) => r.map(round)), num_rows: rows.length } } };
  },
  read_dataset: ({ name } = {}) => {
    const d = datasetsOfModel().find((x) => lc(x.name) === lc(name) || lc(x.id) === lc(name) || lc(x.title) === lc(name));
    if (!d) throw new Error(`no data “${name}” in this model; read_model lists its data`);
    return datasetFacts({ type: "dataset", id: d.id, name: d.name, label: d.title });
  },
  read_run: ({ pipeline = "model" } = {}) => {
    const f = toolKind(pipeline) === "model" ? runFacts() : pipelineFacts("analysis");
    if (S.running && S.runProgress) f.notes = [`A run is going now: ${S.runProgress}.`, ...(f.notes ?? [])];
    return f;
  },
  list_runs: () => {
    const runs = S.cells.filter((c) => c.kind === "run");
    return runs.length ? runs.slice(0, 20).map((c) => ({ cell: c.n, at: c.at, seconds: round(Number(c.seconds ?? 0)), failed: !!c.errors, scenarios: c.scenarios?.length ?? 0, title: c.title ?? null })) : { text: "No run in the notebook yet." };
  },
  read_log: ({ level = null, step = null, last = 15 } = {}) => {
    const lines = S.log.filter((l) => (!level || lc(l.level) === lc(level)) && (!step || l.step === step)).slice(0, Math.min(50, last));
    return lines.length ? { text: lines.map((l) => `${l.t} ${l.level} ${l.source}${l.step ? ` [${l.step}]` : ""}: ${logWithoutRefused(l.msg)}`).join("\n") } : { text: "No such log lines." };
  },
  // The list under the command bar (chat.js): also what the assistant asked back, which is not in the notebook.
  read_conversation: ({ offset = 0, limit = 10 } = {}) => {
    const r = chat.read(Math.max(0, offset), limit);
    return r.total ? r : { text: "No questions were asked about this model yet." };
  },
  clear_conversation: ({ restore = false } = {}) => {
    if (restore) { const k = chat.restore(); return k ? { text: `The list of ${k} question(s) and answers is back.` } : { changed: false, text: "There is no emptied list to bring back." }; }
    const k = chat.clear();
    return k ? { text: `The list of ${k} question(s) and answers under the command bar is empty. The notebook did not change. Until the next question it can be brought back with restore.` } : { changed: false, text: "Nothing was emptied: the list has no questions, or one is being answered now." };
  },
  list_cells: ({ offset = 0, limit = 10 } = {}) => {
    const cells = S.cells.slice(offset, offset + Math.min(30, limit));
    return cells.length ? cells.map((c) => ({ n: c.n, kind: c.kind, at: c.at, question: c.question ?? c.title ?? null, outcome: String(c.kind === "run" ? (c.errors ? "failed" : `${Number(c.seconds ?? 0).toFixed(1)} s`) : cellForModel(c)).split("\n")[0].slice(0, 120) })) : { text: "The notebook is empty." };
  },
  read_cell: ({ n } = {}) => {
    const c = S.cells.find((x) => x.n === Number(n));
    if (!c) throw new Error(`no cell ${n}; list_cells lists them`);
    return { n: c.n, kind: c.kind, at: c.at, question: c.question ?? null, title: c.title ?? null, text: cellForModel(c) || null, ...(c.cost ? { time_and_tokens: costDetail(c.cost) } : {}), chain: c.chain?.slice(0, 8).join("\n") ?? null,
      ...(c.charts?.length ? { charts: c.charts.map((ch) => ({ step: ch.step, type: drawnType(c, ch), title: ch.title || null, columns: ch.cols, ...((x) => (Object.keys(x).length ? { names: x } : {}))(chartNames(ch)), size: cellChartSize(c, ch.step, ch.size) ?? "auto" })) } : {}),
      ...Object.fromEntries(Object.entries(pictureFacts(c)).filter(([, l]) => l.length)),
      // The language model reads text, notes and tables: the pictures stand in the notes.
      ...(c.charts?.length || c.maps?.length ? { notes: [
        ...(c.charts?.length ? [`Charts (${c.charts.length}): ${c.charts.slice(0, 8).map((ch) => `${ch.step} (${drawnType(c, ch)})`).join(", ")}${c.charts.length > 8 ? ", …" : ""}`] : []),
        ...(c.maps ?? []).filter((m) => m.board).map((m) => `Board ${m.step} “${m.title}”: ${Moving.boardText(boardOf(pictureNow(c, m)))}`),
        ...pictureFacts(c).maps.map((m) => `Map ${m.step} “${m.title}”: ${m.regions} regions; highest ${m.highest.slice(0, 3).map((r) => `${r.region} ${compactVal(r.value)}`).join(", ")}; lowest ${m.lowest.slice(0, 3).map((r) => `${r.region} ${compactVal(r.value)}`).join(", ")}`)] } : {}),
      tables: Object.fromEntries(Object.entries(c.tables ?? {}).slice(0, 2)), errors: c.errors ?? null };
  },
  read_variants: () => {
    const vs = Object.entries(S.model.variants ?? {});
    return vs.length ? vs.map(([k, v]) => ({ name: k, of: v.of, title: v.title ?? null, changes: (v.changes ?? []).map((c) => `${c.match ? Object.values(c.match).join("/") : `row ${c.row}`} ${c.column}: ${c.was} -> ${c.value}`).join("; ") || "none yet" }))
      : { text: "No variants. create_variant makes one of a table stored in the model." };
  },
  read_scenarios: () => {
    const sc = Object.entries(S.model.scenarios ?? {});
    if (!sc.length) return { text: "No scenarios. create_scenario makes one from variants." };
    const cell = scenarioCell();
    const f = cell ? scenarioFacts(cell) : null;
    return { text: `${sc.length} scenario(s): ${sc.map(([k, v]) => `${k} (${v.title ?? k}; variants ${(v.variants ?? []).join(", ") || "none"})`).join("; ")}.${f ? ` ${f.text}` : " They run after the next model run."}`, notes: f?.notes ?? [], tables: f?.tables ?? {} };
  },
  compute: ({ op, a, b, label_a = "a", label_b = "b" } = {}) => {
    const x = Number(a), y = Number(b);
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("a and b must be numbers");
    const r = (v) => Math.round(v * 1e4) / 1e4;
    if ((op === "ratio" || op === "share" || op === "percent_change") && y === 0) throw new Error("b is 0: no ratio, share or percent change");
    const out = op === "difference" ? { result: r(x - y), text: `${label_a} − ${label_b} = ${r(x - y)}` }
      : op === "ratio" ? { result: r(x / y), text: `${label_a} / ${label_b} = ${r(x / y)} (times)` }
      : op === "percent_change" ? { result: r((100 * (x - y)) / Math.abs(y)), text: `from ${label_b} (${y}) to ${label_a} (${x}): ${r((100 * (x - y)) / Math.abs(y))}%` }
      : op === "share" ? { result: r((100 * x) / y), text: `${label_a} is ${r((100 * x) / y)}% of ${label_b}` } : null;
    if (!out) throw new Error("op is difference, ratio, percent_change or share");
    return out;
  },
  compare_scenarios: ({ variable = null } = {}) => {
    if (!Object.keys(S.model.scenarios ?? {}).length) return { text: "This model has no scenarios; create_scenario makes one." };
    const cell = scenarioCell();
    if (!cell) return { text: "The scenarios have not run yet: run_model runs them next to the base." };
    if (!variable) return scenarioFacts(cell);
    const v = findVariable(variable);
    return chartRunFacts({ type: "chart", variable: v?.name ?? variable, label: v?.title ?? variable, id: `cell${cell.n}:${v?.name ?? variable}` });
  },
  explain_series: async ({ variable, year = null } = {}) => {
    const v = findVariable(variable), run = [...S.cells].reverse().find((x) => x.kind === "run" && !x.errors && x.charts?.length);
    if (!run) throw new Error("the model has not run yet: run_model first");
    const want = lc(variable), title = (ch, n) => ch.labels?.find((r) => r[0] === n)?.[1] ?? n, all = run.charts.flatMap((ch) => ch.cols.map((n) => ({ step: ch.step, variable: n, label: title(ch, n) })));
    const hit = all.find((x) => x.variable === v?.name || lc(x.variable) === want) ?? all.find((x) => lc(x.label) === want) ?? all.find((x) => want.length >= 3 && lc(x.label).includes(want));
    if (!hit) throw new Error(`“${variable}” is in no chart of the last run; charted: ${[...new Set(all.map((x) => x.label))].slice(0, 12).join(", ")}`);
    const obj = { type: "chart", id: `cell${run.n}:${hit.step}:${hit.variable}`, ...hit }, f = await seriesStory(obj, year === null ? "" : String(year));
    if (!f?.text) return { text: `${hit.label} has no time axis with numbers, so there are no periods to describe; read_result gives its values.` };
    return { text: isSourceChart(obj) ? `${NO_CAUSE} ${f.text}` : f.text, notes: f.notes, tables: f.tables };
  },
  why_chain: async ({ variable, year = null } = {}) => ({ text: (await runWhyChain(whyTargetOf(variable), year)).join("\n") }),
  ...Object.fromEntries([["why_causes", "causes"], ["why_loops", "loops"], ["why_loop_score", "loop_score"], ["why_compare", "compare"], ["why_dominance", "dominance"]].map(([id, t]) => [id,
    async ({ variable, from = null, to = null, loop = null } = {}) => {
      const target = whyTargetOf(variable);
      return { text: (await runWhyTool({ target }, { tool: t, target: target.name, from, to, loop })).join("\n") };
    }])),
  explain_contribution: async ({ step, output = null, pipeline = "model", ...args } = {}) => {
    const { kind, st } = explainTarget(step, pipeline);
    return explainReply(await runExplainStep(kind, contributionStep(st, output || outputsOf(st)[0] || "data", args)), "contributions");
  },
  explain_prediction: async ({ step, pipeline = "model", ...args } = {}) => {
    const { kind, st } = explainTarget(step, pipeline);
    const fit = S.results[kind]?.tables?.[`${st.id}.fit`], k = fit?.schema?.findIndex((f) => f.name === "season") ?? -1;
    const xs = predictionStep(st, args, k >= 0 ? Number(fit.rows?.[0]?.[k]) || 0 : 0);
    const tables = await runExplainStep(kind, xs);
    if (xs.module === "ml.explain") return { text: importanceText(tables["explain.importance"], st.id), tables: { importance: toolTable(tables["explain.importance"]) } };
    return explainReply(tables, "contributions");
  },
  explain_spread: async ({ step = null, output = null, variable = null } = {}) => {
    let st = step ? explainTarget(step).st : null;
    if (!st && !(variable && scenarioCell())) st = (S.model.pipeline?.steps ?? []).find((x) => SPREAD_MODULES.includes(x.module)) ?? null;
    if (st) return explainReply(await runExplainStep("model", spreadStep(st, { output, variable })), "influence");
    const cell = scenarioCell();
    if (!cell) throw new Error(Object.keys(S.model.scenarios ?? {}).length ? "the scenarios have not run yet: run_model runs them next to the base" : "this model has no Monte Carlo, sensitivity or experiment step and no scenarios to explain a spread from");
    const v = findVariable(variable ?? mainVariable()?.name ?? "");
    const out = scenarioSpread(scenarioTable(cell).rows, v?.name ?? variable, cell.scenarios, S.model.variants ?? {});
    if (!out) throw new Error(`“${variable}” is not in the scenario results; compare_scenarios shows them`);
    return { text: out.text, tables: { scenarios: out.table } };
  },
  read_calculated: () => {
    const cell = chat.cells().filter((x) => x.calc || x.calcAsk).reduce((a, b) => (!a || b.n > a.n ? b : a), null);
    if (cell?.calcAsk?.filters) return { text: `The app calculated nothing yet: it found no place in the table for ${cell.calcAsk.words.join(", ")}, and asked which rows are meant: ${cell.calcAsk.choices.join(", ")}. Answer with a number or a name.` };
    if (cell?.calcAsk) return { text: `The app asked which column is meant: ${cell.calcAsk.choices.join(", ")}. Answer with the first, a number or a name.`, choices: cell.calcAsk.choices, question: cell.calcAsk.q };
    const calc = S.lastCalc ?? cell?.calc;
    if (!calc) return { text: "Nothing was calculated yet." };
    return { table: calc.source, columns: calc.columns, calculated: calc.by ?? calc.stats.join(", "), group_by: calc.group ?? null, only: filterText(calc.where ?? []) || "all rows", ...(calc.top ? { pick: `${calc.top.rank}, ${calc.top.n}` } : {}), question: cell?.calc === calc ? cell.question : undefined };
  },
  check_numbers: ({ text = null, cell = null } = {}) => {
    const c = cell === null ? null : S.cells.find((x) => x.n === Number(cell));
    if (cell !== null && !c) throw new Error(`no cell ${cell} in the notebook`);
    const said = String(text ?? [c?.answer?.before, c?.answer?.after, c?.text].filter(Boolean).join("\n"));
    if (!said.trim()) throw new Error("give the text to check, or the number of a notebook cell");
    const stored = Object.entries(S.model.data ?? {}).filter(([, d]) => d?.embedded?.rows).map(([k, d]) => [k, d.embedded]);
    const tables = Object.fromEntries([...stored, ...["model", "analysis"].flatMap((k) => Object.entries(S.results[k]?.tables ?? {})), ...Object.entries(c?.tables ?? {}).map(([k, t]) => [`cell ${c.n}: ${k}`, t])]);
    const r = traceNumbers(said, knownFacts({ tables, texts: [...(c?.chain ?? []), ...(c?.answer?.steps ?? []).flatMap((x) => x.lines ?? []), ...(c?.notes ?? [])], question: c?.question ?? "" }));
    const other = r.bad.filter((x) => !r.misplaced.some((m) => m.raw === x)), left = c?.answer?.left_out?.count ?? 0;
    return { numbers: r.numbers, not_found: other, other_row: r.misplaced, left_out: left, text: `${r.numbers} number(s) checked against the data and the results.${other.length ? ` Not found: ${other.join(", ")}.` : ""}${r.misplaced.length ? ` Found, but not for the row the sentence names: ${r.misplaced.map((m) => `${m.raw} (${m.row})`).join(", ")}.` : ""}${!r.bad.length && r.numbers ? " All were found; that does not say that each is the figure that was asked for." : ""}${left ? ` Left out of this answer, because they were in no result: ${left} number(s).` : ""}` };
  },
  calculate_once: async ({ columns, statistics, group_by = null, table = null, where = [], pick = null, n = 1 } = {}) => {
    const cols = [columns ?? []].flat().map(String), stats = [statistics ?? ["mean", "std"]].flat().map((x) => String(x).toLowerCase()).map((x) => ({ average: "mean", stdev: "std", sd: "std", "standard deviation": "std", total: "sum", minimum: "min", maximum: "max", var: "variance", number: "count", rows: "count" })[x] ?? x);
    const KNOWN = [...STATS, "count", "different", "value"], bad = stats.filter((x) => !KNOWN.includes(x)), alone = stats.length === 1 ? stats[0] : null;
    if (!cols.length && alone !== "count") throw new Error("name the column to calculate (columns)");
    if (bad.length) throw new Error(`unknown statistic ${bad.join(", ")}; choose from ${KNOWN.join(", ")}`);
    if (!alone && stats.some((x) => !STATS.includes(x))) throw new Error("count, different and value stand alone: one statistic at a time");
    if (pick && !["highest", "lowest"].includes(pick)) throw new Error("pick is highest or lowest");
    if (pick && !group_by && alone !== "value") throw new Error("pick goes with group_by (the highest group), or with the statistic value (the row that has it)");
    const all = Object.values(calcSources()).flat(), fits = all.filter((t) => (!table || t.id === table || t.title === table) && cols.every((n) => ownColumn(t, n)));
    const data = fits.filter((t) => !t.id.includes("."));
    const from = fits.length === 1 ? fits[0] : data.length === 1 ? data[0] : null;
    if (!from) throw new Error(fits.length ? `these columns stand in more than one table: ${fits.map((x) => x.id).join(", ")}; name the table` : `no table has the column ${cols.join(", ")}; the tables are ${all.map((t) => `${t.id} (${t.columns.map((x) => x.name).slice(0, 12).join(", ")})`).join("; ")}`);
    // asked by their readable names (column-names.js), calculated and added as a step by their own
    const own = (n) => ownColumn(from, n) ?? n;
    const filters = [where ?? []].flat().map((f) => ({ column: own(String(f.column ?? "")), is: f.is ?? "=", value: f.value }));
    if (filters.some((f) => !IS.includes(f.is))) throw new Error(`where: is must be one of ${IS.join(" ")}`);
    const calc = { source: from.id, columns: alone === "count" ? [] : cols.map(own), stats: alone === "value" ? [] : stats, group: group_by ? own(group_by) : null, where: filters, ...(alone === "value" ? { by: pick ? "row" : "value" } : { by: stats.join(", ") }), ...(pick ? { top: { n: Math.max(1, Math.min(50, Number(n) || 1)), rank: pick } } : {}) }, out = await calculateOnce(calc);
    S.lastCalc = calc;
    return { text: `${calcAnswer(calc, out, "the").text} add_calculation adds it to the pipeline as a step.`, tables: out.figures ? calcTable(calc, out.figures) : calcAnswer(calc, out, "the").tables };
  },
  add_calculation: ({ cell = null } = {}) => {
    const at = cell === null ? null : S.cells.find((x) => x.n === Number(cell)), calc = cell === null ? S.lastCalc ?? S.cells.find((x) => x.calc)?.calc : at?.calc;
    if (!calc) throw new Error(cell === null ? "nothing was calculated yet; ask for it, or use calculate_once" : `cell ${cell} holds no calculation`);
    const steps = calcSteps(calc), wf = S.model.pipeline;
    snapshot("model");
    const add = steps.filter((x) => !wf.steps.some((y) => y.id === x.id));
    wf.steps.push(...add);
    S.sel.model = add.at(-1).id; S.dirty = true;
    afterEdit("model");
    const msg = `Step “${add.at(-1).title}” added to the pipeline.`;
    log("INFO", "editor", msg, add.at(-1).id);
    toast(msg, () => undo("model"));
    return { added: add.map((x) => x.id), note: calc.stats.includes("variance") ? "the step gives the standard deviation; the variance is its square" : undefined };
  },
  read_question_kind: ({ question } = {}) => {
    const once = calcFor(String(question ?? ""));
    if (once?.calc) return { kind: "calculate", why: `asks for ${once.calc.stats.join(", ")} of ${once.calc.columns.join(", ")} in ${once.calc.source}`, what_happens: "the app calculates it once and the model does not change; the button under the answer adds it as a step", to_have_one_built: "start with “Make” or “Build”" };
    const k = questionKind(String(question ?? ""), tablesOfData()), applies = !!kindOfQuestion(String(question ?? ""));
    const does = { plain: "it is answered from the data and no pipeline is built", calculate: "the app calculates it once and the model does not change; when a word of the question has no place it goes to the assistant as before", build: "the assistant may choose a build recipe; the person allows it first" }[k.kind];
    return { kind: k.kind, why: k.why, what_happens: applies ? does : "this check only counts while the model has data and no pipeline; now the question goes to the assistant as it is", to_have_one_built: "start with “Make” or “Build”" };
  },
  ask_analysis: async ({ question, dataset = null } = {}) => {
    let datasets = promptDatasets(S.model, S.datasets, sourceStep);
    if (dataset) datasets = datasets.filter((d) => lc(d.name) === lc(dataset) || lc(d.title) === lc(dataset));
    if (!modelHere()) throw new Error("no language model in this browser: ask_analysis needs one to write the analysis");
    if (!datasets.length) throw new Error(dataset ? `no readable data “${dataset}”` : "this model has no data file the question form can read (its tables are stored in the model file: read_dataset and read_result answer from them)");
    const validate = async (wf) => (await ensurePool()).validate(wf);
    const out = await assistant.ask(String(question ?? ""), { size: S.size, datasets, modules: S.defs, validate });
    if (out.kind !== "workflow") return { text: out.text ?? "No analysis could be made for this question." };
    if (out.errors?.length) return { text: `The analysis is not valid: ${out.errors.slice(0, 3).join("; ")}` };
    const run = runnable(out.workflow, S.model, S.baseDir);
    delete run.__defs;
    const reply = await (await ensurePool()).runWorkflow(JSON.stringify(run), { label: "assistant analysis" });
    if (reply.errors) throw new Error(reply.errors[0]);
    const [key, t] = Object.entries(reply.tables ?? {}).at(-1) ?? [];
    return { text: `Analysis “${out.workflow.title}” on ${out.ds.title}: ${out.workflow.steps.map((s) => s.module).join(" → ")}.`, tables: key ? { [key]: t } : {} };
  },
  run_scenario: async ({ name } = {}) => {
    if (!S.model.scenarios?.[name]) throw new Error(`no scenario “${name}”; read_scenarios lists them`);
    await runPipeline("model");
    const cell = scenarioCell();
    const s = cell?.scenarios?.find((x) => x.name === name);
    if (!s) throw new Error("the run made no scenario results; read_log says why");
    if (s.errors) throw new Error(`scenario ${name} failed: ${s.errors[0]}`);
    const f = scenarioFacts(cell);
    return { text: `Scenario ${name} (${s.title}) ran with ${s.variants.join(", ") || "no variants"} in ${round(s.seconds)} s. ${f.text}`, notes: f.notes ?? [], tables: f.tables ?? {} };
  },
  remove_step: ({ step, pipeline = "model" } = {}) => {
    const kind = toolKind(pipeline), wf = wfOf(kind);
    if (!wf.steps.some((s) => s.id === step)) throw new Error(`no step “${step}” in the ${kind} pipeline`);
    snapshot(kind); removeStep(wf, step); if (kind === "model") S.dirty = true; afterEdit(kind);
    const problems = Object.entries(stepProblems(wfOf(kind), S.defs, S.model)).filter(([, p]) => p.length).map(([id, p]) => `${id}: ${p.join(" ")}`);
    log("INFO", "editor", `Step “${step}” removed from the ${kind} pipeline.`);
    return { removed: step, problems };
  },
  move_step: ({ step, by, pipeline = "model" } = {}) => {
    const kind = toolKind(pipeline), wf = wfOf(kind);
    if (!wf.steps.some((s) => s.id === step)) throw new Error(`no step “${step}” in the ${kind} pipeline`);
    snapshot(kind);
    const dir = Math.sign(by) || 0;
    for (let k = 0; k < Math.abs(by); k++) if (!moveStep(wf, step, dir)) { undo(kind); throw new Error(`step ${step} cannot move ${by > 0 ? "down" : "up"} that far: a step may not come before what it reads`); }
    if (kind === "model") S.dirty = true; afterEdit(kind);
    return { step, position: wfOf(kind).steps.findIndex((s) => s.id === step) + 1 };
  },
  connect_step: ({ step, input, output, pipeline = "model" } = {}) => {
    const kind = toolKind(pipeline), wf = wfOf(kind), s = wf.steps.find((x) => x.id === step);
    if (!s) throw new Error(`no step “${step}” in the ${kind} pipeline`);
    const def = findDef(S.defs, s.module, s.version);
    if (def?.inputs && !def.inputs.some((i) => i.name === input)) throw new Error(`step ${step} has no input ${input}; it has ${def.inputs.map((i) => i.name).join(", ") || "none"}`);
    const [from, out] = String(output).split(".");
    const src = wf.steps.find((x) => x.id === from);
    if (!src || !out) throw new Error(`output is step.output, such as ${wf.steps[0]?.id ?? "source"}.data`);
    const sdef = findDef(S.defs, src.module, src.version);
    if (sdef?.outputs && !sdef.outputs.some((o) => o.name === out)) throw new Error(`step ${from} has no output ${out}; it has ${sdef.outputs.map((o) => o.name).join(", ")}`);
    if (wf.steps.indexOf(src) > wf.steps.indexOf(s)) throw new Error(`step ${from} comes after ${step}; move_step first`);
    snapshot(kind); s.inputs = { ...(s.inputs ?? {}), [input]: `${from}.${out}` }; if (kind === "model") S.dirty = true; afterEdit(kind);
    return { step, inputs: s.inputs, problems: stepProblems(wfOf(kind), S.defs, S.model)[step] ?? [] };
  },
  rename_step: ({ step, id = null, title = null, pipeline = "model" } = {}) => {
    const kind = toolKind(pipeline), wf = wfOf(kind);
    // By its id, or by its name when only one step has it: a person, and so the language model, says the name.
    const byName = wf.steps.filter((s) => lc(stepLabel(s)) === lc(step)), was = wf.steps.find((s) => s.id === step) ?? (byName.length === 1 ? byName[0] : null);
    if (!was) throw new Error(`no step “${step}” in the ${kind} pipeline${byName.length > 1 ? `: ${byName.length} steps have this name, give the id (${byName.map((s) => s.id).join(", ")})` : ""}`);
    const before = stepLabel(was);
    step = was.id;
    if (!id && !title) throw new Error("give title (the name), id or both");
    snapshot(kind);
    if (id && !renameStep(wf, step, id, kind === "model" ? S.model : null)) { undoDrop(kind); throw new Error(`“${id}” cannot be a step id here (taken, or holds a dot or a space)`); }
    if (title) wf.steps.find((s) => s.id === (id ?? step)).title = String(title);
    if (kind === "model") S.dirty = true; afterEdit(kind);
    // What changed, by name: the answer to the person tells it from here.
    return { step: id ?? step, title: title ?? null, changed: [...(title ? [`the name of step ${id ?? step}: “${before}” is now “${title}”`] : []), ...(id && id !== step ? [`the id of step ${step} is now ${id}; everything that uses it follows`] : [])].join("; ") };
  },
  build_pipeline: async ({ ops = [], pipeline = "model" } = {}) => {
    const kind = toolKind(pipeline);
    if (!Array.isArray(ops) || !ops.length) throw new Error("ops: a list of step changes");
    const copy = JSON.stringify(stripPriv(wfOf(kind))), depth = undoStack[kind].length, done = [];
    const OPS = { add: "add_step", remove: "remove_step", move: "move_step", connect: "connect_step", rename: "rename_step", set_params: "set_params" };
    try {
      for (const [i, o] of ops.entries()) {
        const h = OPS[o?.op];
        if (!h) throw new Error(`op ${i + 1}: op is ${Object.keys(OPS).join(", ")}`);
        const { op, ...args } = o; void op;
        done.push({ op: o.op, ...(await (h === "add_step" ? HANDLERS.add_step({ ...args, pipeline: kind }) : AGENT_HANDLERS[h]?.({ ...args, pipeline: kind }) ?? HANDLERS[h]({ ...args, pipeline: kind }))) });
      }
    } catch (e) {
      setWf(kind, JSON.parse(copy)); undoStack[kind].length = depth; afterEdit(kind);
      throw new Error(`nothing changed: ${String(e?.message ?? e)}`);
    }
    undoStack[kind].length = Math.min(undoStack[kind].length, depth + 1); // one undo for the whole build
    return { done, problems: Object.entries(stepProblems(wfOf(kind), S.defs, S.model)).filter(([, p]) => p.length).map(([id, p]) => `${id}: ${p.join(" ")}`) };
  },
  create_variant: ({ name, of, title = null } = {}) => {
    variantCheck(name);
    if (S.model.variants?.[name]) throw new Error(`there is already a variant '${name}'`);
    const e = S.model.data?.[of]?.embedded;
    if (!e) throw new Error(`“${of}” is not a table stored in the model; variants change stored tables (${Object.entries(S.model.data ?? {}).filter(([, d]) => d.embedded).map(([k]) => k).join(", ") || "none here"})`);
    S.model.variants = { ...(S.model.variants ?? {}), [name]: { of, ...(title ? { title } : {}), key: suggestKey(e), changes: [] } };
    S.dirty = true; remember(); log("INFO", "data", `variant '${name}' of '${of}' added`); renderMode(current());
    return { variant: name, of, key: S.model.variants[name].key, next: "set_variant_value changes its cells" };
  },
  set_variant_value: ({ variant, row, column, value } = {}) => {
    const v = S.model.variants?.[variant];
    if (!v) throw new Error(`no variant '${variant}'; read_variants lists them`);
    const e = S.model.data?.[v.of]?.embedded;
    const cols = e.columns.map((c) => (typeof c === "string" ? c : c.name));
    if (!cols.includes(column)) throw new Error(`table ${v.of} has no column ${column}; it has ${cols.join(", ")}`);
    const r = typeof row === "object" && row ? findRow(e, { match: row }) : findRow(e, { row: Number(row) });
    if (r < 0) throw new Error(`no row ${JSON.stringify(row)} in ${v.of}`);
    const was = e.rows[r][cols.indexOf(column)];
    if (typeof was === "number" && value !== null && !Number.isFinite(Number(value))) throw new Error(`${column} holds numbers`);
    S.model.variants[variant] = setCell(v, e, r, column, typeof was === "number" && value !== null ? Number(value) : value);
    S.dirty = true; remember(); log("INFO", "data", `variant '${variant}': ${column} of row ${r + 1} set to ${value} (was ${was})`); renderMode(current());
    return { variant, row: r, column, was, value, changes: S.model.variants[variant].changes.length };
  },
  delete_variant: ({ name } = {}) => {
    if (!S.model.variants?.[name]) throw new Error(`no variant '${name}'`);
    delete S.model.variants[name];
    const touched = [];
    for (const [sn, sc] of Object.entries(S.model.scenarios ?? {})) if (sc.variants?.includes(name)) { sc.variants = sc.variants.filter((x) => x !== name); touched.push(sn); }
    S.dirty = true; remember(); log("INFO", "data", `variant '${name}' removed`); renderMode(current());
    return { removed: name, scenarios_changed: touched };
  },
  create_scenario: ({ name, variants = [], title = null } = {}) => {
    variantCheck(name);
    if (S.model.scenarios?.[name]) throw new Error(`there is already a scenario '${name}'`);
    const bad = variants.filter((x) => !S.model.variants?.[x]);
    if (!variants.length || bad.length) throw new Error(bad.length ? `no variant ${bad.join(", ")}; read_variants lists them` : "choose at least one variant");
    const ofs = variants.map((x) => S.model.variants[x].of);
    if (new Set(ofs).size < ofs.length) throw new Error("at most one variant per table");
    S.model.scenarios = { ...(S.model.scenarios ?? {}), [name]: { title: title ?? name.replace(/_/g, " "), variants } };
    S.dirty = true; remember(); log("INFO", "model", `scenario '${name}' added (${variants.join(", ")})`); renderMode(current());
    return { scenario: name, variants, next: "run_model runs it next to the base" };
  },
  edit_scenario: ({ name, variants = null, title = null } = {}) => {
    const sc = S.model.scenarios?.[name];
    if (!sc) throw new Error(`no scenario '${name}'`);
    if (variants) {
      const bad = variants.filter((x) => !S.model.variants?.[x]);
      if (!variants.length || bad.length) throw new Error(bad.length ? `no variant ${bad.join(", ")}` : "a scenario needs at least one variant");
      const ofs = variants.map((x) => S.model.variants[x].of);
      if (new Set(ofs).size < ofs.length) throw new Error("at most one variant per table");
      sc.variants = variants;
    }
    if (title) sc.title = String(title);
    S.dirty = true; remember(); renderMode(current());
    return { scenario: name, title: sc.title, variants: sc.variants };
  },
  delete_scenario: ({ name } = {}) => {
    if (!S.model.scenarios?.[name]) throw new Error(`no scenario '${name}'`);
    delete S.model.scenarios[name];
    S.dirty = true; remember(); log("INFO", "model", `scenario '${name}' removed`); renderMode(current());
    return { removed: name };
  },
  // Without a language, or with one that gives nothing: the language of the question ("waterkringloop" is on no English page).
  search_reference: async ({ query, lang, max = 3 } = {}) => {
    if (!webCheck(query)) return WEB_OFF;
    if (!sourceOn("wikipedia")) return sourceOff("wikipedia");
    const own = S.agentQuestion ? language(S.agentQuestion).id : "en", find = async (l) => wikiResults(await webFetch(wikiUrl({ query, lang: l, max }), "Wikipedia"), query, l);
    let r = await find(lang || own);
    if (!r.results.length && lang && lang !== own) r = await find(own);
    return webNote(r, "Wikipedia");
  },
  look_up_term: async ({ term } = {}) => {
    if (!webCheck(term)) return WEB_OFF;
    if (!sourceOn("eurostat")) return sourceOff("eurostat");
    const titles = explainedTitles(await webFetch(explainedSearchUrl(term), "Eurostat"), term);
    const r = titles.length ? explainedResult(await webFetch(explainedPageUrl(titles[0]), "Eurostat"), titles.slice(1)) : null;
    return r ? webNote(r, "Eurostat") : { results: [], text: `No definition of “${term}” found in Eurostat's Statistics Explained. Try the full English term, or search_reference (Wikipedia).` };
  },
  check_fact: async ({ subject, property } = {}) => {
    if (!webCheck(subject) || !webCheck(property)) return WEB_OFF;
    if (!sourceOn("wikidata")) return sourceOff("wikidata");
    const s = (await webFetch(wikidataSearchUrl(subject), "Wikidata")).search?.[0];
    if (!s) return { results: [], text: `Wikidata has no subject “${subject}”. Give only its name in English.` };
    // The first property with a value: "GDP" matches four, and not every subject has them all.
    const props = ((await webFetch(wikidataSearchUrl(property, "property"), "Wikidata")).search ?? []).slice(0, 3);
    for (const p of props) {
      const facts = wikidataFacts(await webFetch(wikidataClaimsUrl(s.id, p.id), "Wikidata"), p.id);
      if (!facts.length) continue;
      const ids = wikidataLabelIds(facts);
      return webNote(wikidataResult({ subject: s, property: p, facts, labels: ids.size ? await webFetch(wikidataLabelsUrl(ids), "Wikidata") : null }), "Wikidata");
    }
    return { results: [], text: props.length ? `Wikidata has no ${props.map((p) => p.label).join(", ")} for ${s.label}${s.description ? ` (${s.description})` : ""}.` : `Wikidata has no property “${property}”. Try a common English name, such as population, area or inception.` };
  },
  check_paper: async ({ doi = "", words = "", max = 4, all = false } = {}) => {
    if (!webCheck(doi || words)) return WEB_OFF;
    if (!doi && !sourceOn("crossref") && (all || !sourceOn("doaj"))) return all ? sourceOff("crossref") : sourceOff("doaj", "crossref");
    if (!doi && !all && sourceOn("doaj") && doajSearchUrl(words)) {
      const r = doajResults(await webFetch(doajSearchUrl(words, max), "DOAJ"), words);
      if (r.results.length || !sourceOn("crossref")) return webNote(r, "DOAJ");
    }
    if (!doi) return webNote(crossrefResults(await webFetch(crossrefSearchUrl(words, max), "Crossref"), words), "Crossref");
    const id = doiOf(doi);
    if (!id) throw new Error(`“${doi}” is no DOI; a DOI looks like 10.1038/171737a0`);
    if (!sourceOn("crossref") && !sourceOn("datacite")) return sourceOff("crossref", "datacite");
    const r = sourceOn("crossref") ? crossrefWork(await webFetch(crossrefDoiUrl(id), "Crossref", { missing: null }), id) : null;
    if (r?.found) return webNote(r, "Crossref");
    if (!sourceOn("datacite")) return { ...r, text: `${r.text} DataCite, which registers datasets and software, is switched off in Settings, so it was not asked.` };
    return webNote(dataciteWork(await webFetch(dataciteDoiUrl(id), "DataCite", { missing: null }), id, !!r), "DataCite");
  },
  web_search: async ({ query } = {}) => {
    if (!webCheck(query)) return WEB_OFF;
    const url = customUrl(S.site.webSearch, query);
    if (!url) throw new Error("this installation has no search engine of its own (site.json webSearch); search_reference works without one");
    if (!sourceOn("engine")) return sourceOff("engine");
    return webNote(customResults(await webFetch(url, webHostOf(url)), query), webHostOf(url));
  },
  set_web_search: ({ on = true } = {}) => setWebSearch(!!on),
  set_question_sharing: ({ on } = {}) => { if (typeof on !== "boolean") throw new Error("say on: true or false"); return setSharing(on); },
  read_question_sharing: () => sharing.state(),
  set_web_source: ({ source, on = true } = {}) => setWebSource(source, !!on),
  set_data_source: ({ source, on = true } = {}) => setDataSource(source, !!on),
  read_data_terms: ({ name, source } = {}) => {
    if (source) {
      const s = findDataSource(source);
      if (!s) return { error: `no connected data source '${source}'; list_data_sources gives them` };
      const t = termsOfSource(s.adapter, (S.sources?.sources ?? []).find((x) => x.adapter === s.adapter)?.licence);
      return { source: s.name, ...t, text: `${s.name} (${t.licence}): ${termsText(t)}` };
    }
    const all = Object.entries(S.model.data ?? {}), pick = name ? all.filter(([n, d]) => lc(n) === lc(name) || lc(d.title) === lc(name)) : all;
    if (name && !pick.length) return { error: `no data '${name}' in this model; it has ${all.map(([n]) => n).join(", ") || "none"}` };
    const data = pick.map(([n, d]) => ({ name: n, title: d.title || n, ...termsOf(d), attribution: d.attribution ?? "" }));
    const text = data.map((d) => `${d.title} (${d.licence}): ${termsText(d)}${d.attribution ? ` Source line: ${d.attribution}.` : ""}`).join("\n");
    return { data, text: data.length ? `${text}\nThis is a summary; the text of the publisher decides.` : "This model has no data." };
  },
  list_data_sources: () => {
    const list = DATA_SOURCES.map((s) => ({ id: s.id, name: s.name, covers: coverageOf(s), on: dataSourceOn(s.id) })), off = list.filter((s) => !s.on);
    return { sources: list, text: `${list.length} data sources are connected; ${off.length ? `off: ${off.map((s) => s.name).join(", ")}` : "all are on"}. Settings › Data sources has a switch for each.` };
  },
  list_web_sources: () => {
    const list = webSources(S.site.webSearch).map((s) => ({ id: s.id, name: s.name, gives: s.what, on: sourceOn(s.id) }));
    return { web_search: webOn(), sources: list, text: `Web search is ${webOn() ? "on" : "off, so none of these is asked now"}. ${list.map((s) => `${s.name} (${s.gives}): ${s.on ? "on" : "off"}`).join("; ")}. Change them in Settings › Web search.` };
  },
  save_model: () => { saveModel(); return { file: `${S.model.id || "model"}.qs`, text: "The model file was offered as a download." }; },
  export_notebook: async ({ format = "md" } = {}) => {
    const name = `${S.model.id}-notebook.${format}`;
    if (format === "json") { download(name, JSON.stringify({ cells: S.cells.map(namedCell) }, null, 2) + "\n"); return { file: name, cells: S.cells.length }; }
    const { pictures, story } = await exportNotebook(format);
    return { file: name, cells: S.cells.length, ...(story ? { story_blocks: story.length } : {}), ...(pictures ? { charts_and_maps: Object.values(pictures).flat().filter((x) => x.svg).length } : {}) };
  },
  undo: () => {
    const x = toolUndo.done.pop();
    if (!x) return { text: "Nothing to undo: no change by a tool or the assistant since this model was opened." };
    restoreSnap(x.before); toolUndo.undone.push(x);
    log("INFO", "assistant", `undone: ${x.id}`);
    return { undone: x.id };
  },
  redo: () => {
    const x = toolUndo.undone.pop();
    if (!x) return { text: "Nothing to redo." };
    restoreSnap(x.after); toolUndo.done.push(x);
    log("INFO", "assistant", `redone: ${x.id}`);
    return { redone: x.id };
  },
};
Object.assign(HANDLERS, AGENT_HANDLERS);
queueMicrotask(() => Object.assign(HANDLERS, storyUI.handlers, formulasUI.handlers)); // storyUI is made further down
// Repair a mistake (A48): the buttons under an error, code proposals and their tools (repair-ui.js).
const repairs = createRepairs({
  S, esc, log, toast: (msg, onUndo) => toast(msg, onUndo), announce: (text) => announce(text), refuse: () => refuseEdit(), undo: (kind) => { undo(kind); renderNotebooks(); },
  wf: (kind) => wfOf(kind), ctx: (kind) => colCtx(kind), isCode: (s) => CODE_MODULES.has(s.module), problems: (kind, id) => problemsOf(kind)[id] ?? [],
  snapshot: (kind) => snapshot(kind),
  edited: (kind, id) => { if (kind === "model") S.dirty = true; S.sel[kind] = id; afterEdit(kind); renderNotebooks(); previewSoon(kind, id); },
  // The step in its pane, where the difference and the approval are.
  show: (kind, id) => { S.sel[kind] = id; S.tab = kind; const page = kind === "analysis" ? "analysis" : "pipeline"; if (current() !== page) location.hash = `#${page}`; drawGraph(kind); drawInspector(kind); renderNotebooks(); },
  noModel: () => (S.asking ? "The assistant is busy with a question. Try again when it is done." : modelOff()),
  aiJson: (msgs, schema) => assistant.json(msgs, schema, { size: S.size }),
});
Object.assign(HANDLERS, repairs.handlers);
// The window "Open an example" (examples-ui.js, owner, 2026-12-26); list_examples is its tool.
const examples = createExamplesUI({
  esc,
  index: async () => S.modelIndex ?? loadModelIndex(),
  openModel: (file) => openFromURL(file).then(() => (location.hash = shownFirst())).catch((e) => { log("ERROR", "model", e.message); toast(e.message); }),
});
// Build recipes, "Start your own pipeline" (owner, 2026-12-21; SPEC-006): the
// window and the assistant's recipe tools share one session (recipe-ui.js).
const recipes = createRecipeUI({
  esc, log,
  fetchText,
  model: () => S.model,
  results: () => S.results.model,
  outputOf: (step) => outputsOf(step)[0] ?? "data",
  size: () => (S.size && !usesTools(S.size) ? "XS" : S.size ?? null), // recipe.js canAI: what this language model may do
  readTable: async (name, n) => {
    const e = S.model.data?.[name];
    if (e?.embedded) return { schema: e.embedded.columns.map((c) => (typeof c === "string" ? { name: c } : { name: c.name, type: c.type })), rows: e.embedded.rows.slice(0, n), num_rows: e.embedded.rows.length };
    const d = S.datasets.find((x) => x.name === name);
    if (!d) throw new Error(`no data named '${name}'`);
    return readHead(d, n);
  },
  rowsOf: (name) => S.model.data?.[name]?.embedded?.rows.length ?? S.datasets.find((x) => x.name === name)?.rows ?? null,
  sourceFor: (name) => { if (S.model.data?.[name]?.embedded) return { module: "io.embedded_source", version: defVersion("io.embedded_source") ?? "1.0.0", params: {} }; const k = sourceStepFor(S.datasets.find((x) => x.name === name) ?? { name, ...(S.model.data?.[name] ?? {}) }); return { ...k, version: defVersion(k.module) }; },
  versionOf: (id) => defVersion(id),
  // Through build_recipe (runIntent or QuoptStudio.do), which keeps the tool undo.
  addSteps: (steps, rec, replace = []) => {
    const wf = S.model.pipeline;
    wf.steps = wf.steps.filter((x) => !replace.includes(x.id)).concat(steps);
    S.model.recipe = rec;
    S.dirty = true; S.results.model = null; S.sel.model = steps.at(-1)?.id ?? S.sel.model;
    remember();
    route();
  },
  tool: (id, params = {}) => QS_API.do(id, params, { origin: "user" }),
  run: async () => { await runPipeline("model"); return S.results.model ?? null; },
  aiJson: (msgs, schema) => assistant.json(msgs, schema, { size: S.size }),
  openAddData: () => HANDLERS.open_add_data({}),
});
Object.assign(HANDLERS, recipes.handlers);
// "Help me choose" in every step (owner, 2026-12-23; ROADMAP A46; propose-ui.js).
const proposeUI = createProposeUI({
  S, esc, $, log, toast, undo, previewSoon,
  wfOf: (kind) => wfOf(kind),
  defOf: (s) => findDef(S.defs, s.module, s.version),
  label: (s) => stepLabel(s),
  isCode: (id) => CODE_MODULES.has(id),
  choices: (kind, s) => choicesFor(s, colCtx(kind)),
  peek: (kind, s) => peekColumns(kind, s),
  names: (kind, s) => {
    const refs = Object.values(s.inputs ?? {});
    if (!refs.length) { const d = S.model?.data?.[s.params?.data]; return d ? datasetNames(d, choicesFor(s, colCtx(kind)).columns.map((c) => c.name)) : {}; }
    return Object.assign({}, ...refs.map((ref) => readableNames(ref, (columnsOfRef(ref, colCtx(kind))?.columns ?? []).map((c) => c.name), colCtx(kind)) ?? {}));
  },
  // The texts in a column, for "only North": from the table in the model file, or the first rows of the last run.
  values: (kind, s) => {
    const out = {};
    for (const i of inputsOf(s, colCtx(kind))) {
      const e = S.model?.data?.[wfOf(kind).steps.find((x) => x.id === i.ref.split(".")[0])?.params?.data]?.embedded, names = e ? e.columns.map((c) => c?.name ?? c) : (i.columns ?? []).map((c) => c.name), rows = (e?.rows ?? i.rows ?? []).slice(0, 5000);
      names.forEach((n, j) => { if (out[n]) return; const set = new Set(); for (const r of rows) { const v = r[j]; if (typeof v === "string" && v.length < 80) set.add(v); if (set.size > 200) break; } if (set.size && set.size <= 200) out[n] = [...set]; });
    }
    return out;
  },
  canAsk: () => !!assistant.modelId && usesTools(S.size) && !S.asking, // never loads a language model for this
  aiJson: (msgs, schema) => assistant.json(msgs, schema, { size: S.size }),
  setParams: (p) => HANDLERS.set_params(p),
  draw: (kind) => { drawGraph(kind); drawInspector(kind); },
  refuse: () => refuseEdit(),
});
Object.assign(HANDLERS, proposeUI.handlers);
// "What next?" after loading data (owner, 2026-12-23; ROADMAP A47; next-ui.js).
const readsData = (s) => /^io\./.test(s.module) && "data" in (s.params ?? {}) && !/^io\.xmile/.test(s.module);
const nextSource = (name) => { const d = S.datasets.find((x) => x.name === name) ?? { name, ...(S.model.data?.[name] ?? {}) }, k = S.model.data?.[name]?.embedded ? { module: "io.embedded_source", params: {} } : sourceStepFor(d); return { ...k, version: defVersion(k.module) }; };
const nextUI = createNextUI({
  S, esc, log, toast,
  ready: () => !!S.pool && !S.running, // looks at the data by itself only when Python is there already
  signature: (at) => (at.step ? stepSignature(wfOf(at.kind), at.step) : `${S.model.data?.[at.data]?.embedded?.rows.length ?? ""}|${S.model.data?.[at.data]?.fingerprint ?? ""}`) + JSON.stringify(nextNames(at)),
  title: (at) => { const d = at.data ?? wfOf(at.kind).steps.find((x) => x.id === at.step)?.params?.data; return [S.model.data?.[d]?.title ?? d, S.model.data?.[d]?.description].filter(Boolean).join(". "); },
  // The columns with types and rows, when they are known without a run: a table in the model file, or an earlier run.
  known: (at) => {
    const data = at.data ?? wfOf(at.kind).steps.find((x) => x.id === at.step)?.params?.data, e = S.model.data?.[data]?.embedded, names = nextNames(at);
    if (e) { const rows = e.rows.slice(0, 5000), cols = e.columns.map((c, i) => ({ name: c?.name ?? c, type: columnType(typeof rows.find((r) => r[i] !== null && r[i] !== "")?.[i] === "number" ? "number" : null, rows.map((r) => r[i])) })); return { columns: cols, rows, num_rows: e.rows.length, names }; }
    if (!at.step || !wfOf(at.kind).steps.some((x) => x.id === at.step)) return null;
    const ref = `${at.step}.${outputsOf(wfOf(at.kind).steps.find((x) => x.id === at.step))[0] ?? "data"}`, c = columnsOfRef(ref, colCtx(at.kind)), m = colMem(at.kind)[ref];
    return c?.how && c.columns.every((x) => x.type) && m?.rows ? { columns: c.columns, rows: m.columns?.length === c.columns.length ? m.rows : null, num_rows: m.num_rows ?? null, names } : null;
  },
  read: async (at) => {
    const s = at.step ? wfOf(at.kind).steps.find((x) => x.id === at.step) : null, name = at.data ?? s.params.data, d = S.datasets.find((x) => x.name === name);
    if (!d) throw new Error(`no data named '${name}'`);
    const t = await readHead(d, 1000, s), rows = t.rows;
    return { columns: t.schema.map((f, i) => ({ name: f.name, type: columnType(/int|float|double|decimal|number/i.test(f.type ?? "") ? "number" : null, rows.map((r) => r[i])) })), rows, num_rows: t.total ?? t.num_rows, names: nextNames(at) };
  },
  canAsk: () => !!assistant.modelId && usesTools(S.size) && !S.asking,
  aiJson: (msgs, schema) => assistant.json(msgs, schema, { size: S.size }),
  // The dataset or the step a tool means: the named one, the selected step, else the only data there is.
  find: ({ step, dataset, pipeline = "model" } = {}) => {
    const wf = wfOf(pipeline), steps = (wf?.steps ?? []).filter(readsData), byData = (n) => steps.find((s) => s.params.data === n);
    if (step) { const s = wf?.steps.find((x) => x.id === step); if (!s) throw new Error(`no step “${step}” in the ${pipeline} pipeline`); if (!readsData(s)) throw new Error(`“${step}” does not read a dataset; the steps that do: ${steps.map((x) => x.id).join(", ") || "none"}`); return { kind: pipeline, step }; }
    const names = Object.keys(S.model.data ?? {});
    if (dataset && !names.includes(dataset)) throw new Error(`no dataset “${dataset}”; there is: ${names.join(", ") || "none"}`);
    const picked = dataset ?? steps.find((s) => s.id === S.sel[pipeline])?.params.data ?? names.find((n) => !byData(n)) ?? names[0];
    if (!picked) throw new Error("this model has no data yet: add data first");
    const s = byData(picked);
    return s ? { kind: pipeline, step: s.id } : { data: picked };
  },
  addStep: (at, p) => {
    const kind = at.kind ?? "model", wf = wfOf(kind); let from = at.step;
    snapshot(kind);
    if (!from) { const k = nextSource(at.data); if (!k.version) throw new Error("no step type reads this data"); from = uniqueId(wf.steps, at.data); wf.steps.unshift({ id: from, module: k.module, version: k.version, params: { data: at.data, ...k.params } }); }
    let r; try { r = HANDLERS.add_step({ module: p.module, params: JSON.parse(JSON.stringify(p.params)), pipeline: kind, after: from }); } catch (e) { undo(kind); throw e; }
    undoDrop(kind); // one undo takes both steps out
    previewSoon(kind, r.step);
    return { ...r, reads: from, undo: () => undo(kind) };
  },
  refuse: () => refuseEdit(),
});
function nextNames(at) { const n = at.data ?? wfOf(at.kind).steps.find((x) => x.id === at.step)?.params?.data, e = S.model.data?.[n]; return e?.column_names ? datasetNames(e, Object.keys(e.column_names)) : {}; }
Object.assign(HANDLERS, nextUI.handlers);
// Web search (owner, 2026-12-20; web-search.js): off until the person turns it on in
// Settings. Turning it on adds the services' hosts to the data hosts, so the
// Content-Security-Policy lets the browser reach them after a reload; off removes them.
// function declarations: the Settings row reads webOn() at load, before this point
function webOn() { try { return localStorage.getItem("qs.websearch") === "1"; } catch { return false; } }
// The ids of the sources the person switched off; the others are on.
function sourcesOff() { try { const x = JSON.parse(localStorage.getItem("qs.websources.off") ?? "[]"); return Array.isArray(x) ? x : []; } catch { return []; } }
function sourceOn(id) { return !sourcesOff().includes(id); }
function webHosts() { return webSources(S.site.webSearch).filter((s) => sourceOn(s.id)).flatMap((s) => s.hosts); }
function sourceOff(...ids) {
  const names = webSources(S.site.webSearch).filter((s) => ids.includes(s.id)).map((s) => s.name).join(" and ");
  return { results: [], text: `${names} ${ids.length > 1 ? "are" : "is"} switched off, so nothing was asked there. Tell the person: switch ${ids.length > 1 ? "one of them" : "it"} on in Settings › Web search, reload the page once, and ask again.` };
}
function setWebSource(words, on) {
  const list = webSources(S.site.webSearch), s = findWebSource(list, words);
  if (!s) throw new Error(`no web source “${words}”; the sources are ${list.map((x) => x.name).join(", ")}`);
  const off = sourcesOff().filter((id) => id !== s.id);
  try { localStorage.setItem("qs.websources.off", JSON.stringify(on ? off : [...off, s.id])); } catch { /* private mode */ }
  if (webOn()) for (const h of s.hosts) { if (on) S.hosts.add(h); else if (S.hosts.added().includes(h)) S.hosts.remove(h); }
  renderWebSources(); renderHostSettings();
  log("INFO", "assistant", `web source ${s.name} ${on ? "on" : "off"}`);
  const reload = on && webOn() && !s.hosts.every((h) => S.hostsAtLoad.includes(h));
  return { source: s.id, on, web_search: webOn(), text: `${s.name} is ${on ? "on" : "off"}.${reload ? " Reload the page once to use it." : ""}${on && !webOn() ? " Web search itself is still off." : ""}` };
}
// Settings: the sources under the web search checkbox, each with its own checkbox.
function renderWebSources() {
  const el = $("websources");
  if (!el) return;
  const at = document.activeElement?.dataset?.websource; // a render must not lose the keyboard focus
  el.innerHTML = webSources(S.site.webSearch).map((s) => `<li><label><input type="checkbox" data-websource="${esc(s.id)}"${sourceOn(s.id) ? " checked" : ""}${webOn() ? "" : " disabled"}> ${esc(s.name)} <span class="small muted">${esc(s.what)}</span></label></li>`).join("");
  el.querySelectorAll("[data-websource]").forEach((b) => (b.onchange = () => { $("websearch-msg").textContent = setWebSource(b.dataset.websource, b.checked).text; }));
  if (at) el.querySelector(`[data-websource="${at}"]`)?.focus();
}
// ---- the switch of each data source (owner, 2026-12-22; data-sources.js): all on until the
// person switches one off. fetchSource() asks this before every question.
function dataOff() { try { const x = JSON.parse(localStorage.getItem("qs.datasources.off") ?? "[]"); return Array.isArray(x) ? x : []; } catch { return []; } }
function dataSourceOn(code) { const s = dataSource(code); return !s || !dataOff().includes(s.id); }
function needDataSource(code) { if (!dataSourceOn(code)) throw Object.assign(new Error(offText([dataSource(code).name])), { kind: "off" }); }
const catalogueId = (adapter) => (S.sources?.sources ?? []).find((s) => s.adapter === adapter)?.id ?? null;
const coverageOf = (s) => (S.sources?.sources ?? []).find((x) => x.adapter === s.adapter)?.coverage ?? "";
function setDataSource(words, on) {
  const s = findDataSource(words);
  if (!s) throw new Error(`no data source “${words}”; the sources are ${DATA_SOURCES.map((x) => x.name).join(", ")}`);
  const off = dataOff().filter((id) => id !== s.id);
  try { localStorage.setItem("qs.datasources.off", JSON.stringify(on ? off : [...off, s.id])); } catch { /* private mode */ }
  S.discover = null; // candidates of a source that is off now
  renderDataSources();
  log("INFO", "data", `data source ${s.name} ${on ? "on" : "off"}`);
  const used = on ? [] : Object.entries(S.model?.data ?? {}).filter(([, d]) => typeof d?.source === "string" && sourceOfUrl(d.source)?.id === s.id).map(([n]) => n);
  return { source: s.id, on, text: `${s.name} is ${on ? "on" : "off"}.${used.length ? ` This model uses it for ${used.join(", ")}: runs use the local copy and do not look for newer figures.` : ""}` };
}
// Settings: every connected source with its own checkbox.
function renderDataSources() {
  const el = $("datasources");
  if (!el) return;
  const at = document.activeElement?.dataset?.datasource, off = DATA_SOURCES.filter((s) => !dataSourceOn(s.id)).length;
  $("datasources-sum").textContent = `${DATA_SOURCES.length} sources, ${off ? `${off} off` : "all on"}`;
  el.innerHTML = [...DATA_SOURCES].sort((a, b) => a.name.localeCompare(b.name)).map((s) => `<li><label><input type="checkbox" data-datasource="${esc(s.id)}"${dataSourceOn(s.id) ? " checked" : ""}> ${esc(s.name)} <span class="small muted">${esc(coverageOf(s))}</span></label></li>`).join("");
  el.querySelectorAll("[data-datasource]").forEach((b) => (b.onchange = () => { $("datasources-msg").textContent = setDataSource(b.dataset.datasource, b.checked).text; if (current() === "data") renderData(); }));
  if (at) el.querySelector(`[data-datasource="${at}"]`)?.focus(); // a render must not lose the keyboard focus
}
// ---- questions that the person chooses to share (ADR-0051; share-questions.js)
function setSharing(on) {
  if (on && !sharing.state().offered) return sharing.state();
  sharing.set(on);
  paintSharing(); renderNotebooks();
  log("INFO", "assistant", `sharing questions about the examples ${on ? "on" : "off"}`);
  return sharing.state();
}
function paintSharing() { $("set-sharing").hidden = !sharing.state().offered; $("set-share").checked = sharing.on(); }
function setWebSearch(on) {
  try { localStorage.setItem("qs.websearch", on ? "1" : "0"); } catch { /* private mode */ }
  for (const h of webHosts()) { if (on) S.hosts.add(h); else if (S.hosts.added().includes(h)) S.hosts.remove(h); }
  if ($("set-websearch")) $("set-websearch").checked = on;
  renderWebSources();
  log("INFO", "assistant", `web search ${on ? "on: the assistant may send search words to the web search services listed under Help › Privacy (after a reload of the page)" : "off"}`);
  return { web_search: on, hosts: webHosts(), text: on ? `Web search is on. Reload the page once so the browser may reach ${webSources(S.site.webSearch).filter((s) => sourceOn(s.id)).map((s) => s.name).join(", ") || "no source: all are switched off in Settings"} (Help › Privacy lists what each receives).` : "Web search is off: the assistant sends no search words to the web search services." };
}
// Off, the web tools stay in the loop's catalogue but search nothing: they say
// so, so the assistant tells the person how to turn it on instead of saying the
// internet has nothing (a question "on the internet" went to the statistics
// offices' source search before, 2026-12-21).
const WEB_OFF = { web_search: false, results: [], text: "Web search is off, so nothing was searched on the internet and no question left this computer. Tell the person: turn on Web search in Settings, reload the page once, and ask again." };
// false when web search is off (nothing is sent); an error for empty search words.
function webCheck(query) {
  if (!String(query ?? "").trim()) throw new Error("give the search words in query");
  return webOn();
}
// Hosts the page's Content-Security-Policy refused: web search was turned on
// after the page loaded, so the browser may reach them only after a reload.
const cspRefused = new Set();
document.addEventListener("securitypolicyviolation", (e) => { const h = webHostOf(e.blockedURI); if (h) cspRefused.add(h); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// missing: what to return for HTTP 404 (a DOI that does not exist) instead of an error.
async function webFetch(url, name, { missing } = {}) {
  // A service added after the person turned web search on: its host is let in after a reload.
  if (!S.hosts.allows(url)) { S.hosts.add(webHostOf(url)); throw new Error(`${name} is new in web search; reload the page once to use it`); }
  log("INFO", "assistant", `🌐 searching the web (${name}): ${url.split("?")[0]}`);
  S.webUsed = true;
  const host = webHostOf(url);
  const once = () => fetch(url, { headers: { accept: "application/json" }, credentials: "omit", referrerPolicy: "no-referrer" });
  let r;
  try { r = await once(); }
  catch (e) {
    if (cspRefused.has(host)) throw new Error(`${name} could not be reached: web search was turned on after this page opened; reload the page once`);
    if (host !== WIKIDATA_HOST) throw new Error(`${name} could not be reached (${e.message})`);
  }
  // Wikidata refuses a burst of requests, with or without a readable 429, and says how long to wait.
  if (host === WIKIDATA_HOST && (!r || r.status === 429)) {
    await sleep(Math.min(10, Number(r?.headers.get("retry-after")) || 5) * 1000);
    try { r = await once(); } catch { r = null; }
    if (!r || r.status === 429) throw new Error(`${name} is busy; try again in a minute`);
  }
  if (r.status === 404 && missing !== undefined) return missing;
  if (!r.ok) throw new Error(`${name} answered HTTP ${r.status}`);
  try { return await r.json(); } catch { throw new Error(`${name} did not answer with JSON (too many requests? try again in a moment)`); }
}
// Every web result an answer used, for the answer's sources (askAgent).
function webNote(r, name) {
  for (const x of r.results) (S.webSources ??= []).push({ title: `${x.title}${x.date ? ` (${x.date})` : ""}`, name, url: x.url });
  return r;
}
// Run a tool of the registry as the language model would: changes keep the
// tool undo; origin "assistant" asks the person first (ADR-0038 T4).
async function runIntent(id, params = {}, { origin = "user", cell = null, only = false } = {}) {
  if (only) mustLookUp(id); // before anything else: whatever the list offered
  if (!HANDLERS[id]) throw new Error(`no tool "${id}"; QuoptStudio.intents() lists them`);
  if (S.readOnly && META[id]?.kind === "W" && !READ_ONLY_OK.has(id)) throw new Error(READ_ONLY_MSG);
  if (needsConfirmation(id, origin)) params = await fitChange(id, params);
  if (needsConfirmation(id, origin) && !(await askPermission(id, params, cell))) throw Object.assign(new Error(`the person did not allow ${id}`), { cause: "refused" });
  const isChange = META[id]?.kind === "W" && !NO_UNDO.has(id);
  return isChange ? withUndo(id, () => HANDLERS[id](params)) : HANDLERS[id](params);
}
// A change of settings is looked at before the person is asked (owner, 2026-12-27): an empty one, one of a step or
// a setting that is not there, or one that changes nothing goes back to the language model with what there is.
// And the change must come from the request (change-check.js): else the app asks back.
const STEP_TOOLS = new Set(["set_params", "rename_step", "remove_step", "move_step"]);
async function fitChange(id, params) {
  if (id === "add_step" && S.agentNew && S.agentQuestion) return fitAdd(params);
  if (id === "add_step") {
    const def = findModule(S.latest, params.module), there = wfOf(params.pipeline ?? (S.tab === "analysis" ? "analysis" : "model"))?.steps ?? [];
    const about = def && S.agentQuestion && notNew(S.agentQuestion, def.id, there.filter((x) => S.agentSteps?.has(x.id)), def);
    if (about) throw new Error(`nothing changed: the request is about the step ${about.map((x) => x.id).join(" and ")}, which is there, and asks for no new step. Change that step, or tell the person that it cannot be done.`);
    // Not recognised as a request for a new step, but the language model proposes one: checked in the same way.
    if (S.agentQuestion && there.length && !removal(S.agentQuestion, S.model, S.tab)) { S.agentNew = lateStep(S.agentQuestion, there, S.latest); return fitAdd(params); }
  }
  if (!STEP_TOOLS.has(id)) return params;
  const pipeline = params.pipeline ?? "model", steps = wfOf(pipeline)?.steps ?? [], byName = steps.filter((x) => lc(stepLabel(x)) === lc(params.step));
  const s = steps.find((x) => x.id === params.step) ?? (byName.length === 1 ? byName[0] : null), no = (text) => Object.assign(new Error(text), { cause: "empty_change" });
  if (!s) throw new Error(`no step “${params.step}” in the ${pipeline} pipeline; steps, as id (name): ${steps.slice(0, 30).map((x) => `${x.id} (${stepLabel(x)})`).join(", ")}`);
  const def = findDef(S.defs, s.module, s.version), q = S.agentQuestion ?? "", props = def?.params?.properties ?? {};
  if (id === "rename_step" && (!params.title || params.title === stepLabel(s)) && (!params.id || params.id === s.id) && (params.title || params.id)) throw no(`nothing changed: step ${s.id} already has the name “${stepLabel(s)}”; give the new name`);
  if (id !== "set_params") { mustBeAsked(id, s, steps, def, id === "rename_step" && params.title ? { title: params.title } : {}); return params; }
  if (S.agentNew && !S.agentNew.late && S.agentNew.parts.length === 1 && S.agentSteps?.has(s.id)) throw no(`nothing changed: the request asks for a new step, and ${s.id} was there already. ${addedSteps().length ? "The new step has been added: write your answer." : "Call add_step with module, after and params."}`);
  let set = Object.fromEntries(Object.entries(params.params ?? {}).map(([k, v]) => [k, withNumbers(props[k], v)]));
  if (!Object.keys(set).length) throw no(`nothing changed: params is empty. Call set_params again with step ${JSON.stringify(s.id)} and in params the setting to change with its new value. ${settingsNow(def, s, q)}`);
  checkSettings(def, Object.fromEntries(Object.entries(set).filter(([, v]) => v !== null)));
  for (const [k, v] of Object.entries(set)) if (v !== null && props[k]?.enum && !props[k].enum.includes(v)) throw new Error(`nothing changed: ${k} is one of ${props[k].enum.join(", ")}, not ${JSON.stringify(v)}`);
  const wrong = Object.entries(set).map(([k, v]) => (v === null ? null : valueProblem(k, v, props[k] ?? {}))).filter(Boolean);
  if (wrong.length) throw new Error(`nothing changed: ${wrong.join(" ")} Tell the person, do not choose another value yourself.`);
  const changes = Object.fromEntries(Object.entries(set).filter(([k, v]) => !sameSetting(v, s.params?.[k], props[k])));
  if (!Object.keys(changes).length) throw no(`nothing changed: ${Object.entries(set).map(([k, v]) => `${k} is already ${JSON.stringify(v)}`).join(" and ")}. ${settingsNow(def, s, q)}`);
  set = changes;
  // "And set the sweetness to 12" for a step that was just added and has no such setting: 12 goes into no other one.
  const none = S.agentNew && !S.agentSteps?.has(s.id) ? strangeSettings(q, def).filter((x) => Object.values(set).some((v) => x.n.includes(v))) : [];
  if (none.length) throw no(`nothing changed: step ${s.id} has no setting ${none.map((x) => `“${x.name}”`).join(", ")}. Do not put its value into another setting; tell the person that this step does not have it.`);
  const kind = pipeline === "analysis" ? "analysis" : "model", reads = Object.keys(s.inputs ?? {}).length > 0;
  let cols = reads ? choicesFor(s, colCtx(kind)) : { columns: [] };
  // The columns are not known before the steps above have run once: those run first, unless a simulation is among them.
  const had = new Set(strangeColumns(def, s.params ?? {}, [])); // the columns that the step names already are not in question
  if (reads && !cols.known && strangeColumns(def, set, []).some((x) => !had.has(x)) && !upstream(wfOf(kind), s.id).some((x) => x.module.startsWith("sim."))) {
    await Promise.race([peekColumns(kind, s), sleep(30_000)]).catch(() => {});
    cols = choicesFor(s, colCtx(kind));
  }
  const names = cols.known ? cols.columns.map((c) => c.name) : [], strange = names.length ? strangeColumns(def, set, names).filter((x) => !had.has(x)) : [];
  if (strange.length) throw new Error(`nothing changed: step ${s.id} reads no column ${strange.join(", ")}. Its columns: ${names.slice(0, 40).join(", ")}. Tell the person, do not choose another column yourself.`);
  mustBeAsked(id, s, steps, def, set);
  return { ...params, step: s.id, params: set };
}
// The step a new one reads, and the columns it gives: { src, ref, columns: [name] or null }.
function newSource(wf, kind, after, q = "") {
  const out = (s) => (findDef(S.defs, s.module, s.version)?.outputs ?? []).find((o) => o.type === "dataset")?.name;
  const all = after ? [] : wf.steps.filter((x) => !/^(out|viz)\./.test(x.module) && out(x));
  const src = after ? wf.steps.find((x) => x.id === after) : q ? sourceFor(q, all.map((s) => { const c = choicesFor({ id: "", inputs: { data: `${s.id}.${out(s)}` } }, colCtx(kind)); return { s, columns: c.known ? c.columns.map((x) => x.name) : null }; })) : all.at(-1), ref = src && out(src) ? `${src.id}.${out(src)}` : null;
  const ch = ref ? choicesFor({ id: "", inputs: { data: ref } }, colCtx(kind)) : null;
  return { src, ref, columns: ch?.known ? ch.columns.map((c) => c.name) : null };
}
const addHints = (asked, q) => { const kind = addKind(), wf = wfOf(kind), from = newSource(wf, kind, asked.after?.id, q); return newStepHints(asked, { steps: wf.steps, defs: S.latest, settings: settingsText, source: from.src, columns: from.columns }); };
// The steps the assistant added for this request, as they are now.
const addedSteps = () => ["model", "analysis"].flatMap((kind) => (wfOf(kind)?.steps ?? []).filter((s) => S.agentSteps && !S.agentSteps.has(s.id)).map((s) => ({ s, kind })));
// A new step is looked at before the person is asked (owner, 2026-12-27): size S left out the settings and the step
// to read from, and said that they were set. What the request says and the call does not hold goes back to the
// language model; after two times the app asks the person, and nothing is added.
const ADD_TRIES = 2;
async function fitAdd(params) {
  const q = S.agentQuestion, asked = S.agentNew, kind = params.pipeline ?? addKind(), wf = wfOf(kind), def = findModule(S.latest, params.module);
  if (!wf) return params; // the tool says what is wrong
  if (!def && ++S.agentTries <= ADD_TRIES + 1) {
    const fits = asked.kinds.length ? asked.kinds.slice(0, 4) : kindsLike(`${q} ${params.module}`, S.latest);
    throw Object.assign(new Error(`nothing was added: there is no module “${params.module}”. ${fits.length ? `Modules that fit: ${fits.map((d) => `${d.id} (${d.title})`).join(", ")}. Settings of ${fits[0].id}: ${settingsText(fits[0])}.` : `Modules: ${S.latest.map((d) => d.id).join(", ")}.`} Call add_step again with one of these.`), { cause: "empty_change" });
  }
  if (!def) return params;
  const say = (key, x) => Object.entries(x).reduce((t, [k, v]) => t.replaceAll(`{${k}}`, () => String(v)), fixedAnswer(key, q));
  const back = (text, words) => {
    if (++S.agentTries <= ADD_TRIES) return Object.assign(new Error(`nothing was added: ${text}`), { cause: "empty_change" });
    const names = Object.keys(settingsSchema(def, null, q).properties).map((k) => nameOf(def, k)).join(", ");
    return Object.assign(new Error(`nothing was added: ${text}`), { cause: "empty_change", asked: { question: say("add_which", { step: def.title, words: words.map((w) => `“${w.replace(/[“”]/g, "")}”`).join(", "), settings: names || "–" }), options: [] } });
  };
  const same = addedSteps().filter((x) => x.s.module === def.id);
  if (same.length && asked.parts.length === 1 && same.length >= howMany(q)) throw new Error(`nothing was added: the step ${same.map((x) => x.s.id).join(", ")} of this kind was already added for this request. Write your answer.`);
  // Another kind than the request seems to name; not when the words of the request fit this one better ("negative binomial regression").
  const rests = (d) => strangeKind({ q, def: d, steps: wf.steps, defs: S.latest }).words.length;
  if (asked.kinds.length && !asked.kinds.some((d) => d.id === def.id) && !(rests(asked.kinds[0]) && !rests(def)) && !S.agentTries++) throw Object.assign(new Error(`nothing was added: the request seems to ask for module ${asked.kinds[0].id} (${asked.kinds[0].title}), not ${def.id}. Its settings: ${settingsText(asked.kinds[0])}`), { cause: "empty_change" });
  // The step it reads: the one the request names.
  const byName = params.after && !wf.steps.some((x) => x.id === params.after) ? wf.steps.filter((x) => lc(stepLabel(x)) === lc(params.after)) : [];
  const after = asked.after && (asked.parts.length === 1 || asked.kinds[0]?.id === def.id) ? asked.after.id : byName.length === 1 ? byName[0].id : params.after || (def.inputs?.some((i) => i.type === "dataset") ? newSource(wf, kind, null, q).src?.id : undefined);
  if (after && !wf.steps.some((x) => x.id === after)) throw new Error(`nothing was added: there is no step “${after}” to read from; steps: ${wf.steps.slice(0, 30).map((x) => `${x.id} (${stepLabel(x)})`).join(", ")}`);
  const from = newSource(wf, kind, after), reads = def.inputs?.some((i) => i.type === "dataset"), props = def.params?.properties ?? {};
  if (reads && from.ref && !from.columns && !upstream(wf, from.src.id).concat(from.src).some((x) => x.module.startsWith("sim."))) {
    await Promise.race([runPart(kind, [...upstream(wf, from.src.id), from.src], `columns for a new step`), sleep(30_000)]).catch(() => {});
    from.columns = newSource(wf, kind, after).columns;
  }
  const columns = reads ? from.columns : null;
  let set = Object.fromEntries(Object.entries(params.params ?? {}).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => [k, withNumbers(props[k], v)]));
  // The request names a kind of step that this one is not ("Poisson" for a linear regression): never another one in its place without a word.
  const odd = strangeKind({ q, def, params: set, columns, steps: wf.steps, defs: S.latest });
  if (odd.words.length) {
    const near = odd.of.length ? odd.of : kindsLike(q, S.latest, 3).filter((d) => d !== def), words = odd.words.map((w) => `“${w}”`).join(", ");
    if (!S.agentOdd && (S.agentOdd = true)) throw Object.assign(new Error(`nothing was added: the request asks for ${words}, and module ${def.id} (${def.title}) does not do that. ${near.length ? `Modules that may: ${near.map((d) => `${d.id} (${d.title})`).join(", ")}. Settings of ${near[0].id}: ${settingsText(near[0])}. ` : ""}Call add_step with a module that does exactly this; when there is none, say so and add no other one in its place.`), { cause: "empty_change" });
    throw Object.assign(new Error(`nothing was added: no module for ${words}`), { cause: "empty_change", asked: { question: say("add_no_kind", { words, near: [...new Set([...near.slice(0, 2), def])].map((d) => `“${d.title}”`).join(", ") }), options: [] } });
  }
  const strangers = unknownSettings(def, set);
  if (strangers.length) throw back(`${def.id} has no setting ${strangers.join(", ")}. Its settings: ${settingsText(def)}. Call add_step again with these names; do not ask the person when the request gives the values.`, strangers);
  const fit = fitted({ q, def, params: set, columns, defs: S.latest });
  set = fit.params;
  for (const [k, v] of Object.entries(set)) if (props[k]?.enum && !props[k].enum.includes(v)) throw back(`${k} is one of ${props[k].enum.join(", ")}, not ${JSON.stringify(v)}`, [String(v)]);
  const wrong = Object.entries(set).map(([k, v]) => [v, valueProblem(k, v, props[k] ?? {})]).filter(([, p]) => p);
  if (wrong.length) throw back(`${wrong.map(([, p]) => p).join(" ")} Tell the person, do not choose another value yourself.`, wrong.map(([v]) => (typeof v === "string" ? v : JSON.stringify(v))));
  const strange = columns?.length ? strangeColumns(def, set, columns) : [];
  if (strange.length) {
    S.agentStrange.push(...strange);
    throw back(`the step ${from.src.id} has no column ${strange.join(", ")}. Its columns: ${columns.slice(0, 40).join(", ")}. Read from another step with after, or tell the person; do not choose another column yourself.`, strange);
  }
  const { missing, unused } = lost({ q, def, params: set, columns, steps: wf.steps, defs: S.latest, tried: S.agentStrange }), better = asked.kinds.filter((d) => d.id !== def.id).slice(0, 2);
  if (unused.length && better.length && asked.kinds[0].id !== def.id && S.agentTries < 1) throw back(`module ${def.id} has no setting for ${unused.map((w) => `“${w.replace(/[“”]/g, "")}”`).join(", ")}. ${better.map((d) => `Module ${d.id} (${d.title}) may fit better, settings: ${settingsText(d)}`).join(". ")}. When ${def.id} is right, call add_step again as it was.`, unused);
  // A number that no setting is named for, and that the language model finds no place for when asked again: the app says that it was not used.
  const doubt = missing.filter((m) => m.loose).map((m) => m.word);
  if (missing.length && S.agentTries > 0 && missing.every((m) => m.loose)) missing.length = 0;
  // "The median per island" cannot go into a step without groups: name those that calculate per group.
  const groups = "group_by" in props ? [] : S.latest.filter((d) => "group_by" in (d.params?.properties ?? {}) && "aggregates" in d.params.properties).slice(0, 1), perGroup = groups.length > 0 && missing.some((m) => rx(`(?<![\\p{L}\\p{N}_]){per_word}\\s+(?:{article}\\s+)?${m.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "iu").test(q));
  if (missing.length) throw back(`${perGroup ? `module ${def.id} does not calculate per group; ${groups[0].id} (${groups[0].title}) does, settings: ${settingsText(groups[0])}. ` : ""}the request also says ${missing.map((m) => `“${m.word.replace(/[“”]/g, "")}”${m.key ? ` (setting ${m.key})` : ""}`).join(", ")}, and params does not hold it. Call add_step again with module ${JSON.stringify(def.id)}${after ? `, after ${JSON.stringify(after)}` : ""} and in params every setting the request gives.${missing.every((m) => m.loose) ? " When this number is no setting of the step, call add_step again as it was; do not ask the person." : ""} Settings: ${settingsText(def)}.`, missing.map((m) => m.word));
  // A setting the step cannot do without is empty: once more, perhaps as another kind of step. After that it is added and the app says that it is not ready.
  const bare = (def.params?.required ?? []).filter((k) => isEmpty(set[k]) && isEmpty(props[k]?.default)), other = asked.kinds.find((d) => d.id !== def.id);
  if (bare.length && !S.agentBare && (S.agentBare = true) && S.agentTries < ADD_TRIES) throw back(`module ${def.id} needs ${bare.join(", ")}, and params does not hold it.${other ? ` Module ${other.id} (${other.title}) may fit better, settings: ${settingsText(other)}.` : ""} Settings of ${def.id}: ${settingsText(def)}. When the request does not say it, call add_step again as it was.`, bare);
  S.agentOwn[def.id] = fit.own; S.agentDoubt[def.id] = doubt;
  return { ...params, module: def.id, ...(after ? { after } : {}), params: set };
}
// What was added, told by the app from the step itself, in place of what the language model says of it.
function addedReport(c, q, a) {
  const list = S.agentNew ? addedSteps() : [];
  if (!list.length) return false;
  const say = (key, x = {}) => Object.entries(x).reduce((t, [k, v]) => t.replaceAll(`{${k}}`, () => String(v)), fixedAnswer(key, q)), show = (v) => (typeof v === "string" ? v : JSON.stringify(v));
  // A setting that another part of the request names and that no added step has.
  const nowhere = S.agentNew.parts.length > 1 ? list.map(({ s }) => strangeSettings(q, findDef(S.defs, s.module, s.version))).reduce((a, b) => a.filter((x) => b.some((y) => y.word === x.word))).map((x) => x.word) : [];
  const lines = list.flatMap(({ s, kind }, at) => {
    const def = findDef(S.defs, s.module, s.version), wf = wfOf(kind), from = String(Object.values(s.inputs ?? {})[0] ?? "").split(".")[0], src = wf.steps.find((x) => x.id === from), props = def?.params?.properties ?? {};
    const columns = src ? newSource(wf, kind, src.id).columns : null, problems = stepProblems(wf, S.defs, S.model)[s.id] ?? [];
    const named = (keys) => keys.map((k) => `${nameOf(def, k)}: ${show(s.params[k])}`).join("; "), fit = fitted({ q, def, params: s.params ?? {}, columns, defs: S.latest });
    const said = Object.keys(fit.params).filter((k) => !fit.own.includes(k));
    const mine = Object.keys(s.params ?? {}).filter((k) => !said.includes(k) && !isEmpty(s.params[k]) && !sameSetting(s.params[k], props[k]?.default, props[k]));
    const { missing, unused } = lost({ q, def, params: s.params, columns, steps: wf.steps.filter((x) => x.id !== s.id), defs: S.latest }), rest = missing.filter((m) => m.loose && !m.key), quote = (l) => l.map((w) => `“${w.replace(/[“”]/g, "")}”`).join(", ");
    if (!at) unused.push(...nowhere.filter((w) => !missing.some((m) => m.word === w)));
    return [[src ? say("step_added", { step: stepLabel(s), id: s.id, source: `“${stepLabel(src)}”` }) : say("step_added_alone", { step: stepLabel(s), id: s.id }),
      said.length ? say("add_settings", { settings: named(said) }) : "", mine.length ? say("add_own", { settings: named(mine) }) : "", !said.length && !mine.length ? say("add_defaults") : "",
      missing.length > rest.length ? say("add_not_set", { words: quote(missing.filter((m) => !rest.includes(m)).map((m) => m.word)) }) : "", unused.length || rest.length ? say("add_unused", { words: quote([...unused, ...rest.map((m) => m.word)]) }) : "", problems.length ? say("add_not_ready", { problems: problems.join(" ") }) : ""].filter(Boolean).join(" ")];
  });
  const did = (a?.steps ?? []).filter((x) => !x.error && META[x.tool]?.kind === "W"), parts = S.agentNew.parts;
  if (did.length < parts.length && !did.some((x) => x.tool === "build_pipeline") && !a?.asked) lines.push(say("add_part_left"));
  const text = lines.join("\n\n"), more = a?.asked || (parts.length > 1 && /\?\s*$/.test(parts.at(-1)));
  if (a?.before?.trim()) log("INFO", "assistant", `the app tells what was added; the language model wrote: ${a.before.slice(0, 200)}`);
  if (more && a?.before?.trim() && !a.unsure) { c.answer = a; c.lead = text; if (a.asked) c.notes = ["The assistant asks you something back: answer it under the command bar."]; }
  else Object.assign(c, { answer: { ...(a ?? {}), before: "", after: "" }, text });
  return true;
}
// Throws a question to the person when the step, a setting or a value is not in the request. A step that the
// assistant added for this same request is its own work, and is not looked at.
function mustBeAsked(id, s, steps, def, set = {}) {
  const q = S.agentQuestion;
  if (!q || !S.agentSteps?.has(s.id)) return;
  const before = chat.cells().filter((c) => !c.status && !c.answer?.bad?.length).slice(0, 2).map((c) => [c.question, c.answer?.asked?.question ?? ""].join("\n")).join("\n");
  const miss = notAsked({ q, before, tool: id, step: s, steps: steps.filter((x) => S.agentSteps.has(x.id)), set, was: s.params ?? {}, def, defs: S.latest });
  if (!miss) return;
  if (miss.named) throw new Error(`nothing changed: the request is about the step ${miss.steps.map((x) => x.id).join(" and ")}, not ${s.id}`); // clear enough: the language model tries again
  const say = (key, x = {}) => Object.entries(x).reduce((t, [k, v]) => t.replaceAll(`{${k}}`, () => String(v)), fixedAnswer(key, q)), names = (list) => list.map((x) => `“${stepLabel(x)}”${stepLabel(x) === x.id ? "" : ` (${x.id})`}`).join(", ");
  const simple = miss.value !== null && miss.value !== undefined && typeof miss.value !== "object" && String(miss.value).length < 60, setting = miss.key && nameOf(def, miss.key);
  const question = miss.what === "step" ? say("ask_step", { steps: names(miss.steps.length ? miss.steps : steps.slice(0, 12)) })
    : miss.what === "name" ? say("ask_name", { step: stepLabel(s) })
    : miss.what === "setting" && simple ? say("ask_setting", { step: stepLabel(s), setting, example: `“${say("ask_example", { key: miss.key, step: s.id, value: miss.value })}”` }) : say("ask_value", { step: stepLabel(s), setting });
  const nothing = !S.agentDid; // an earlier step of the same request may have been carried out
  throw Object.assign(new Error(`nothing changed: the request does not say which ${miss.what === "step" ? "step" : miss.what} ${miss.key ?? ""}`.trim()), { cause: "empty_change", asked: { question: nothing ? `${fixedAnswer("nothing_yet", q)} ${question}` : question, options: [] } });
}
// The form of set_params with the settings of the step it is about: the step of the last call, else the one the question names.
function shapeTool(t, steps, q) {
  if (t.name === "add_step" && S.agentNew) { // the settings of the kind of step the last call or the request names
    const def = findModule(S.latest, steps.findLast((x) => x.tool === "add_step")?.args?.module ?? "") ?? S.agentNew.kinds[0];
    return def && Object.keys(def.params?.properties ?? {}).length ? { ...t, parameters: { ...t.parameters, properties: { ...t.parameters.properties, params: settingsSchema(def, null, q) } } } : t;
  }
  if (t.name !== "set_params") return t;
  const last = steps.findLast((x) => x.tool === "set_params")?.args ?? {}, wf = wfOf(last.pipeline ?? "model");
  const s = wf?.steps.find((x) => x.id === last.step || lc(stepLabel(x)) === lc(last.step)) ?? stepNamed(q, S.model.pipeline), def = s && findDef(S.defs, s.module, s.version);
  if (!def || !Object.keys(def.params?.properties ?? {}).length) return t;
  return { ...t, parameters: { ...t.parameters, properties: { ...t.parameters.properties, params: settingsSchema(def, s, q) } } };
}
// After a few empty changes the app asks the person which setting it is about, with the settings as choices.
function askSetting(id, params, q) {
  const s = id === "set_params" && wfOf(params.pipeline ?? "model")?.steps.find((x) => x.id === params.step || lc(stepLabel(x)) === lc(params.step)), def = s && findDef(S.defs, s.module, s.version);
  const names = Object.keys(settingsSchema(def, s, q).properties);
  return names.length ? { question: fixedAnswer("which_setting", q).replace(S.agentDid ? `${fixedAnswer("nothing_yet", q)} ` : "", "").replace("{step}", stepLabel(s)).replace("{settings}", names.map((k) => nameOf(def, k)).join(", ")), options: [] } : null;
}
// A change the language model proposes: the person allows it or not, in the
// answer's cell (and the toast). QuoptStudio.setAutoAllow(true) answers yes for scripts.
function askPermission(id, params, cell) {
  if (S.autoAllow) return Promise.resolve(true);
  return new Promise((resolve) => {
    const t = $("toast");
    const f = permissionFacts(id, params, { model: S.model, defs: S.latest, own: id === "add_step" && S.agentNew ? S.agentOwn[params.module] ?? [] : [], doubt: id === "add_step" && S.agentNew ? S.agentDoubt[params.module] ?? [] : [] });
    const value = (v) => (v === null ? "<i>empty</i>" : v.length > FOLD ? `<details><summary>${esc(v.slice(0, FOLD))}…</summary>${esc(v)}</details>` : esc(v));
    t.innerHTML = `<div class="permit"><span>The assistant wants to ${esc(f.what)}.</span>${f.rows.length ? `<dl>${f.rows.map((r) => `<dt>${esc(r.name)}</dt><dd>${r.has ? `<span class="was">${value(r.was)}</span> <span aria-hidden="true">→</span><span class="sr-only"> becomes </span> ` : ""}<b>${value(r.now)}</b></dd>`).join("")}</dl>` : ""}</div><button data-y>Allow</button><button data-n>Don't allow</button>`;
    t.hidden = false;
    clearTimeout(toastTimer);
    if (cell) cellStatus(cell, `Waiting for you: allow “${id.replace(/_/g, " ")}”? (see the bar at the bottom)`);
    announce(`The assistant asks to ${permissionText(f)}. Allow or don't allow.`);
    const done = (v) => { t.hidden = true; resolve(v); };
    t.querySelector("[data-y]").onclick = () => done(true);
    t.querySelector("[data-n]").onclick = () => done(false);
    t.querySelector("[data-y]").focus();
  });
}
// The tools the loop offers to a size: the registry entries tool-meta.js allows.
function loopTools(size) {
  // The web tools are offered on or off (off, they say how to turn it on); web_search only with the installation's engine.
  const custom = !!customUrl(S.site.webSearch, "x");
  const dashboard = [S.model?.pipeline, ...(S.model?.analyses ?? []).map((a) => a.pipeline)].some((w) => w?.steps?.some((s) => s.module === "viz.dashboard")); // without one the dashboard tools can only fail
  return toolList().filter((t) => (lookupOnly(size) ? looksUp(t.name) || isDataTool(t.name) : loopAllows(t.name, size)) && loopFits(t.name, S.model, { calculated: !!S.lastCalc || S.cells.some((x) => x.calc), ...repairs.now(), proposal: proposeUI.open() }) && (dashboard || !["read_dashboard", "set_dashboard_filter", "download_dashboard"].includes(t.name)) && (t.name !== "web_search" || custom)).map((t) => ({ name: t.name, description: t.description, parameters: t.parameters, changes: !!t.confirm, examples: t.examples }));
}
// A typed command: run it and say true, or false when the text is no command.
function runCommand(q) {
  const hit = matchCommand(q);
  if (!hit || !HANDLERS[hit.id]) return false;
  // "add …" with more than the name of a step is a request for the assistant, with its own approval prompt.
  if (hit.id === "add_step") {
    const def = commandModule(S.latest, hit.params.module, { alone: !agentOn(), steps: wfOf(S.tab === "analysis" ? "analysis" : "model")?.steps ?? [] });
    if (!def) return ask(q).then(() => true);
    hit.params.module = def.id;
  }
  log("INFO", "command", `${hit.id}${Object.keys(hit.params).length ? " " + JSON.stringify(hit.params) : ""}`);
  const act = () => HANDLERS[hit.id](hit.params, q);
  // A typed change counts for the undo tool too, else "undo that" takes back an older change and this one with it.
  const isChange = META[hit.id]?.kind === "W" && !NO_UNDO.has(hit.id);
  return Promise.resolve(isChange ? withUndo(hit.id, act) : act()).then(() => true);
}
// Slash commands (owner, 2026-12-18): "/" in the command bar lists them, as a
// list a screen reader reads; Enter or Tab takes the chosen one. They are the
// registry intents with a slash name; QuoptStudio.commands() lists them and
// QuoptStudio.command("/run") runs one, and "help" or "commands" asked in
// words gives the same list. The plain word commands keep working.
const SLASH = SLASH_INTENTS.map((x) => ({ name: x.slash, id: x.id, args: x.slashArgs, help: x.slash === "help" ? "List these commands" : x.description,
  run: (arg) => HANDLERS[x.id](x.slashParams ? x.slashParams(arg) : {}) }));
const slashLine = (c) => `/${c.name}${c.args ? ` (${c.args})` : ""}: ${c.help}`;
function slashHelp() {
  const c = newAskCell("/help", null);
  c.status = "";
  c.text = `Commands start with a slash; type a question without one.\n${SLASH.map(slashLine).join("\n")}\nCtrl+K always brings you back to this command bar. The Help button holds the guide, the shortcuts and the requirements.`;
  saveNotebook(); renderNotebooks(); showCell(c.n);
  announce(`Commands: ${SLASH.map((x) => "/" + x.name).join(", ")}. The list with an explanation is in the notebook.`);
}
// "/ru" -> the commands that start with it; "/export csv" -> export with "csv".
function slashMatches(v) {
  const m = /^\/(\S*)/.exec(v);
  return m ? SLASH.filter((c) => c.name.startsWith(m[1].toLowerCase())) : [];
}
async function runSlash(v) {
  const m = /^\/(\S*)\s*(.*)$/.exec(v.trim());
  const c = m && (SLASH.find((x) => x.name === m[1].toLowerCase()) ?? (slashMatches(v).length === 1 ? slashMatches(v)[0] : null));
  if (!c) { announce(`Unknown command ${v.trim()}. Type /help for the list.`); log("INFO", "command", `Unknown command ${v.trim()}; /help lists the commands.`); return false; }
  log("INFO", "command", `/${c.name}${m[2] ? " " + m[2] : ""}`);
  await c.run(m[2] ?? "");
  return true;
}
// The list under the command bar while it starts with "/": a combobox with a
// listbox, so NVDA and JAWS read the option the arrow keys reach.
const slashUI = { open: false, i: 0, items: [] };
function paintSlash() {
  const inp = $("cmd"), list = $("cmd-list");
  const items = slashMatches(inp.value);
  slashUI.items = items;
  slashUI.open = items.length > 0 && !/\s/.test(inp.value.trim().slice(1)) && document.activeElement === inp;
  if (slashUI.i >= items.length) slashUI.i = 0;
  list.hidden = !slashUI.open;
  inp.setAttribute("aria-expanded", String(slashUI.open));
  list.innerHTML = slashUI.open ? items.map((c, k) => `<li role="option" id="cmd-opt-${k}" aria-selected="${k === slashUI.i}" data-k="${k}"><b>/${esc(c.name)}</b> <span class="muted">${esc(c.help)}</span></li>`).join("") : "";
  if (slashUI.open) inp.setAttribute("aria-activedescendant", `cmd-opt-${slashUI.i}`); else inp.removeAttribute("aria-activedescendant");
}
function takeSlash(k = slashUI.i) {
  const c = slashUI.items[k];
  if (!c) return;
  $("cmd").value = `/${c.name}${c.args ? " " : ""}`;
  slashUI.i = 0; paintSlash();
}
// One short spoken summary when a model opens, with the focus in the command
// bar (owner, 2026-12-18): a blind user who opens a link to a model hears where
// they are and can type at once. About 10 s of speech the first time, a short
// line when the same model opens again; /where repeats the long one.
function orientText(full) {
  const m = S.model, steps = m.pipeline?.steps?.length ?? 0, data = Object.keys(m.data ?? {}).length, scen = Object.keys(m.scenarios ?? {}).length;
  const title = String(m.title || "An untitled model").trim();
  const dot = /[.!?]$/.test(title) ? "" : ".";
  if (!steps && !data) return `${title}${dot} The workspace is empty: add data on the Data page, or type a question. Type slash for commands.`;
  if (!full) return `${title}${dot} Type a question, or slash for commands.`;
  const ran = `${S.results.model && !S.results.model.errors ? "It has run; the result is in the notebook." : "It has not run yet: type /run."}${S.tour ? ` A guided tour of ${tourOf().steps.length} steps is open beside the page.` : ""}`;
  return `${title}${dot} A model with ${steps} step${steps === 1 ? "" : "s"}, ${data} data source${data === 1 ? "" : "s"}${scen ? ` and ${scen} scenario${scen === 1 ? "" : "s"}` : ""}. ${ran} Type a question, or slash for commands; /help lists them.`;
}
// ------------------------------------------------------------ guided tours (A12, 7t)
// A tour is part of the model's saved notebook: notebook.tour = {title, steps:
// [{title, text, action?: "ask"|"run"|"goto", ask?, object?, goto?}]}. It opens
// with the model in a panel at the side; each step can ask a question (the
// answer is computed and lands in the notebook), run the model or show a page.
const tourOf = () => S.model?.notebook?.tour?.steps?.length ? S.model.notebook.tour : null;
const tourKey = () => `qs.tour.${S.model?.id}`;
function startTour(force = false) {
  const tour = tourOf();
  if (!tour) { S.tour = null; renderTour(); return null; }
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(tourKey()) ?? "null"); } catch { /* */ }
  if ((saved?.closed || (storyUI.has() && storyUI.startPage() === "#output")) && !force) { S.tour = null; renderTour(); return null; } // a model that opens with its story puts no tour over it; Home and /tour start it
  S.tour = { i: force ? 0 : Math.min(saved?.i ?? 0, tour.steps.length - 1) };
  renderTour();
  return S.tour;
}
function saveTour(closed = false) { try { localStorage.setItem(tourKey(), JSON.stringify({ i: S.tour?.i ?? 0, closed })); } catch { /* */ } }
function tourObject(o) {
  if (!o) return null;
  if (o.type === "model") return { type: "model", id: "model", label: S.model.title };
  if (o.type === "chart") { const v = o.variable ?? mainVariable()?.name; return { type: "chart", id: `chart:${v}`, variable: v, label: mainVariable()?.name === v ? mainVariable().title : v }; }
  if (o.type === "step") { const s = S.model.pipeline.steps.find((x) => x.id === o.id); return s ? { type: "step", id: s.id, kind: "model", label: stepLabel(s) } : null; }
  if (o.type === "scenarios") return { type: "scenarios", id: "scenarios", label: "Scenarios compared" };
  if (o.type === "dominance") return { type: "dominance", id: "dominance", label: "Loop dominance" };
  return null;
}
async function tourAct(i = S.tour?.i ?? 0) {
  const st = tourOf()?.steps?.[i];
  if (!st) return { done: false };
  if (st.action === "run" || (st.action === "ask" && st.needs_run && !S.cells.some((c) => c.kind === "run" && !c.errors))) await runPipeline("model");
  if (st.action === "goto" && st.goto) { location.hash = st.goto; return { done: true, went: st.goto }; }
  if (st.action === "ask" && st.ask) { await ask(st.ask, tourObject(st.object)); return { done: true, asked: st.ask }; }
  return { done: st.action === "run" };
}
// After a change to the tour (tour-edit.js): a draft, the panel follows on the changed step.
function tourChanged(r) {
  S.dirty = true; remember();
  if (tourOf()) { S.tour ??= { i: 0 }; S.tour.i = Math.max(0, Math.min((r.n ?? S.tour.i + 1) - 1, tourOf().steps.length - 1)); saveTour(); }
  else S.tour = null;
  renderTour();
  log("INFO", "model", `tour changed: ${tourOf()?.steps.length ?? 0} step(s)`);
  return r;
}
// The things a tour question can be about (tour-edit.js aboutOf): the model, a step, a chart, the scenarios, loop dominance.
function aboutChoices() {
  return [["model", "the model"], ...S.model.pipeline.steps.map((x) => [`step:${x.id}`, `step: ${stepLabel(x)}`]), ...variableChoices().map((v) => [`chart:${v.name}`, `chart: ${v.title}`]),
    ["scenarios", "the scenarios compared"], ["dominance", "loop dominance"]];
}
function checkAbout(p) {
  const a = p?.about;
  if (a === undefined) return p;
  if (String(a).startsWith("step:") && !S.model.pipeline.steps.some((x) => x.id === String(a).slice(5))) throw new Error(`no step '${String(a).slice(5)}' in the model pipeline; steps: ${S.model.pipeline.steps.map((x) => x.id).join(", ")}`);
  return p;
}
const TOUR_ACTION_LABEL = { text: "Only explains", ask: "Asks a question", run: "Runs the model", goto: "Shows a page" };
// The editing row of the tour panel: what the step does, add a step after it, move it, remove it.
function tourEditHTML(st, i, n) {
  const a = st.action ?? "text";
  return `<details class="tour-edit"><summary class="small">Edit this tour</summary>
    <div class="row small"><label>This step <select data-tourf="action" aria-label="What this tour step does">${Object.entries(TOUR_ACTION_LABEL).map(([k, v]) => `<option value="${k}"${k === a ? " selected" : ""}>${v}</option>`).join("")}</select></label>
    ${a === "goto" ? `<select data-tourf="goto" aria-label="The page this tour step shows">${TOUR_PAGES.map((p) => `<option${p === st.goto ? " selected" : ""}>${p}</option>`).join("")}</select>` : ""}
    ${a === "ask" ? `<input data-tourf="ask" value="${esc(st.ask ?? "")}" aria-label="The question this tour step asks" placeholder="the question"><label>about <select data-tourf="about" aria-label="What the question of this tour step is about">${(() => { const cur = aboutOf(st.object), list = aboutChoices(); return [...list, ...(list.some(([k]) => k === cur) ? [] : [[cur, cur]])].map(([k, v]) => `<option value="${esc(k)}"${k === cur ? " selected" : ""}>${esc(v)}</option>`).join(""); })()}</select></label>` : ""}</div>
    <div class="row small"><button data-tour="add">＋ Step after this one</button><button data-tour="up"${i ? "" : " disabled"} aria-label="Move this step up">↑</button><button data-tour="down"${i < n - 1 ? "" : " disabled"} aria-label="Move this step down">↓</button><button data-tour="del" aria-label="Remove this tour step">🗑 Remove step</button></div></details>`;
}
function tourEditAct(w, el) {
  const n = S.tour.i + 1, open = (x) => { x?.(); el.querySelector(".tour-edit")?.setAttribute("open", ""); };
  const run = (id, p) => QS_API.do(id, p, { origin: "user" }).then(() => open()).catch((err) => toast(err.message));
  if (w === "add") return run("add_tour_step", { after: n, title: "New step", text: "" });
  if (w === "up") return run("edit_tour_step", { n, to: n - 1 });
  if (w === "down") return run("edit_tour_step", { n, to: n + 1 });
  if (w === "del") return run("delete_tour_step", { n });
}
function renderTour() {
  let el = $("tour");
  const tour = tourOf();
  if (!S.tour || !tour) { el?.remove(); return; }
  if (!el) {
    el = document.createElement("aside");
    el.id = "tour"; el.className = "tour"; el.setAttribute("aria-label", "Guided tour");
    document.body.append(el);
    el.addEventListener("change", (e) => {
      const f = e.target.closest?.("[data-tourf]");
      if (!f) return;
      const k = f.dataset.tourf, st = tourOf()?.steps[S.tour.i];
      const p = k === "action" ? { action: f.value, ...(f.value === "goto" ? { goto: st?.goto ?? "#pipeline" } : f.value === "ask" ? { ask: st?.ask || st?.title || "What does this model do?" } : {}) } : { [k]: f.value };
      QS_API.do("edit_tour_step", { n: S.tour.i + 1, ...p }, { origin: "user" }).then(() => el.querySelector(".tour-edit")?.setAttribute("open", "")).catch((err) => toast(err.message));
    });
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-tour]");
      if (!b) return;
      const w = b.dataset.tour, n = tourOf()?.steps.length ?? 0;
      if (w === "next" && S.tour.i < n - 1) S.tour.i++;
      else if (w === "back" && S.tour.i > 0) S.tour.i--;
      else if (w === "close") { saveTour(true); S.tour = null; renderTour(); toast("Tour closed. Start it again from Home."); return; }
      else if (["add", "up", "down", "del"].includes(w)) { tourEditAct(w, el); return; }
      else if (w === "act") { b.disabled = true; tourAct().catch((err) => log("ERROR", "tour", err.message)).finally(() => { b.disabled = false; }); return; }
      saveTour(); renderTour();
      el.querySelector(".tour-title")?.focus();
    });
  }
  const st = tour.steps[S.tour.i], n = tour.steps.length;
  const label = { ask: "Ask this", run: "Run the model", goto: "Show me" }[st.action];
  const used = new Set();
  el.innerHTML = `<div class="tour-head"><span class="small muted">${esc(tour.title ?? "Tour")} · ${S.tour.i + 1} of ${n}</span><button data-tour="close" aria-label="Close the tour">✕</button></div>
    <h3 class="tour-title" tabindex="-1">${ed(`tour.${S.tour.i + 1}.title`, st.title, { label: "the title of this tour step" })}</h3>
    ${ed(`tour.${S.tour.i + 1}.text`, st.text, { multi: true, tag: "div", label: "the text of this tour step", placeholder: "add a text", ...(String(st.text ?? "").trim() ? { display: String(st.text).split(/\n\n/).map((p) => `<p>${linkTerms(esc(p), TERMS, used)}</p>`).join("") } : {}) })}
    ${st.ask ? `<p class="small"><i>✦ ${esc(st.ask)}</i></p>` : ""}
    <div class="tour-nav"><button data-tour="back"${S.tour.i ? "" : " disabled"}>← Back</button>${label ? `<button data-tour="act" class="primary">${label}</button>` : ""}<button data-tour="next"${S.tour.i < n - 1 ? "" : " disabled"}>Next →</button></div>
    ${tourEditHTML(st, S.tour.i, n)}`;
}
function orient(full = null) {
  if (!S.model) return;
  const key = `qs.oriented.${S.model.id || S.model.title || "model"}`;
  let seen = false;
  try { seen = !!localStorage.getItem(key); localStorage.setItem(key, "1"); } catch { /* private mode */ }
  const text = orientText(full ?? !seen);
  // Not on a touch screen, where the focus would pop up the keyboard.
  if (!matchMedia("(pointer: coarse)").matches && current() === "home") $("cmd").focus();
  // Screen readers skip live updates while a page still loads (NVDA said only
  // the page and the field): the summary comes a moment after the load.
  // Asked for (/where, full given): at once, also right after a load.
  if (full !== null || (document.readyState === "complete" && performance.now() > 4000)) announce(text);
  else setTimeout(() => announce(text), 1500);
  return text;
}
// "export to excel": run the model and download its main result as a file. An
// export step is added after the main result when the model has none (undo
// takes it away again); the next run of the model makes the file anew.
async function exportResult(format = "xlsx") {
  const steps = S.model?.pipeline?.steps;
  if (!steps?.length) { log("INFO", "export", "Nothing to export yet: add data and steps first."); return; }
  let st = steps.find((x) => x.module === "out.export");
  const version = defVersion("out.export");
  if (!version) { log("ERROR", "export", "The export step is not available."); return; }
  const fname = String(S.model.title || S.model.id || "export").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "export";
  snapshot("model");
  if (!st) {
    const pick = S.model.assistant?.main_result ?? (() => {
      const last = [...steps].reverse().find((x) => x.module !== "viz.chart" && x.module !== "out.export");
      const out = findDef(S.defs, last?.module, last?.version)?.outputs?.[0]?.name ?? "data";
      return last ? `${last.id}.${out}` : null;
    })();
    if (!pick) { log("INFO", "export", "No table to export."); return; }
    st = { id: uniqueId(steps, "export"), module: "out.export", version, title: "Export file", inputs: { data: pick }, params: { format, filename: fname } };
    steps.push(st);
    log("INFO", "pipeline", `export step '${st.id}' added after '${pick}' (${format})`, st.id);
  } else if ((st.params?.format ?? "xlsx") !== format) {
    st.params = { ...(st.params ?? {}), format };
    log("INFO", "pipeline", `export step '${st.id}' now writes ${format}`, st.id);
  }
  S.dirty = true; remember();
  await runPipeline("model");
  const f = exportFile(S.results.model, st);
  if (f) { FILES.set(`model:${st.id}`, f); saveFile(f); announce(`File ${f.name} is ready.`); }
}
// Copy the branch of the pipeline that selects one country for another one,
// as a request in words; the answer is a notebook cell that says what changed
// (or why nothing changed). Undo (Ctrl+Z on the pipeline) takes it back.
function copyBranchCommand(q) {
  const steps = S.model?.pipeline?.steps ?? [];
  const codes = [...new Set(Object.values(S.model?.data ?? {}).flatMap((d) => String(d?.sdmx?.key ?? "").split(/[.+]/)).map((t) => (/^[A-Z]{2,3}$/.test(t) ? countryOf(t)?.code : null)).filter(Boolean))];
  const plan = planCopy(S.model.pipeline, q, codes.length ? codes : null);
  const c = newAskCell(q, null);
  if (!plan.ok) { c.text = plan.text; log("INFO", "assistant", `copy branch: ${plan.text}`); }
  else {
    snapshot("model");
    const { steps: copies, ids } = copyBranch(S.model.pipeline, plan.branch.step, plan.from, plan.to);
    const last = Math.max(...Object.keys(ids).map((id) => steps.findIndex((x) => x.id === id)));
    steps.splice(last + 1, 0, ...copies);
    S.dirty = true; remember(); renderOverviewFlow();
    if (current() === "pipeline") { drawGraph("model"); drawInspector("model"); }
    const list = copies.map((x) => `${x.id} (${x.module})`).join(", ");
    c.text = `Done: the steps that show ${plan.from.name} are copied for ${plan.to.name}: ${list}. The copy filters ${plan.branch.column} = ${plan.to.code} where the original has ${plan.from.code}; titles name ${plan.to.name}. Press ▶ Run model to see the new charts; undo on the Pipeline page takes it back.`;
    log("INFO", "pipeline", `branch '${plan.branch.step}' copied for ${plan.to.code}: ${list}`);
  }
  c.status = ""; saveNotebook(); renderNotebooks(); showCell(c.n);
}
// "show as stacked bars": the chart step of the model draws another chart type (charts.js);
// step: which chart step (default the first); extra: the options that type reads.
function setChartType(type, step = null, extra = {}) {
  const st = S.model?.pipeline?.steps?.find((x) => x.module === "viz.chart" && (!step || x.id === step));
  if (!st) { log("INFO", "chart", step ? `There is no chart step ${step}.` : "This model has no chart step; add one with + in the pipeline."); return { ok: false, error: "no chart step" }; }
  if (!Charts.TYPES.includes(type)) return { ok: false, error: `type must be one of ${Charts.TYPES.join(", ")}` };
  const xType = S.results.model?.tables?.[`${st.id}.series`]?.schema?.[0]?.type;
  const xText = xType === "string" && !Charts.dateAxis((S.results.model.tables[`${st.id}.series`].rows ?? []).map((r) => r[0]));
  if (!Charts.TEXT_X.has(type) && xText) {
    const fit = [...Charts.TEXT_X].join(", ");
    log("WARN", "chart", `'${st.params?.x}' on the x axis is text (names, categories), so a ${type} chart does not fit: it needs numbers on the x axis. With text on the x axis: ${fit}. Change x in the chart step first.`, st.id);
    location.hash = "#log";
    return { ok: false, error: `x is text; fits: ${fit}` };
  }
  snapshot("model");
  const keep = Object.fromEntries(Object.entries(extra ?? {}).filter(([k]) => ["y2", "bars", "low", "high", "size", "total", "primary", "x", "per", "calc", "title", "moment", "outline", ...LOOK_KEYS].includes(k)));
  st.params = { ...(st.params ?? {}), ...keep, type };
  S.dirty = true; remember();
  log("INFO", "chart", `chart '${st.id}' now draws ${Charts.TYPE_NAMES[type]}`, st.id);
  if (current() === "pipeline") { drawGraph("model"); drawInspector("model"); }
  if (current() === "output") renderOutput();
  return { ok: true, step: st.id, type, params: st.params };
}
function autoContext() {
  const m = current();
  if ((m === "pipeline" || m === "analysis") && S.sel[m === "analysis" ? "analysis" : "model"]) {
    const kind = m === "analysis" ? "analysis" : "model", s = wfOf(kind)?.steps.find((x) => x.id === S.sel[kind]);
    if (s) return { type: "step", id: s.id, kind, label: stepLabel(s) };
  }
  if (m === "data" && S.dataView.ds) {
    const d = datasetsOfModel().find((x) => x.id === S.dataView.ds);
    if (d) return { type: "dataset", id: d.id, name: d.name, label: shortTitle(d) };
  }
  return null;
}
const ctxKey = (o) => (o ? `${o.type}:${o.id}` : "");
function cmdContext() {
  if (S.cmdCtx) return S.cmdCtx;
  const a = autoContext();
  return a && ctxKey(a) !== S.ctxDismissed ? a : null;
}
function paintCmd() {
  const o = cmdContext();
  $("cmd-ctx").classList.toggle("hidden", !o);
  $("cmd-ctx-label").textContent = o ? `${OBJ_ICON[o.type] ?? "✦"} ${o.label}` : "";
  $("cmd").placeholder = o ? `${ASK_DEFAULT[o.type]?.(o) ?? "Ask about this"} (Enter) or type your own question` : "Ask a question, or / for commands (Ctrl+K)";
  $("cmdbar").classList.toggle("busy", S.asking);
}
$("cmd-ctx-x").onclick = () => { const o = cmdContext(); S.cmdCtx = null; S.ctxDismissed = ctxKey(o); paintCmd(); $("cmd").focus(); };
$("cmd").addEventListener("input", () => { slashUI.i = 0; paintSlash(); });
$("cmd").addEventListener("blur", () => setTimeout(paintSlash, 150));
$("cmd-list").addEventListener("mousedown", (ev) => { const li = ev.target.closest("[data-k]"); if (li) { ev.preventDefault(); takeSlash(Number(li.dataset.k)); $("cmd").focus(); } });
$("cmd").addEventListener("keydown", (ev) => {
  if (slashUI.open && (ev.key === "ArrowDown" || ev.key === "ArrowUp")) {
    ev.preventDefault();
    slashUI.i = (slashUI.i + (ev.key === "ArrowDown" ? 1 : slashUI.items.length - 1)) % slashUI.items.length;
    paintSlash();
    return;
  }
  if (slashUI.open && ev.key === "Tab" && !ev.shiftKey) { ev.preventDefault(); takeSlash(); return; }
  if (ev.key === "Enter" && $("cmd").value.trim().startsWith("/")) {
    ev.preventDefault();
    const v = $("cmd").value.trim();
    // A half-typed name takes the chosen option ("/ru" Enter runs /run).
    const pick = slashUI.open && !SLASH.some((c) => `/${c.name}` === v) ? slashUI.items[slashUI.i] : null;
    $("cmd").value = ""; paintSlash();
    runSlash(pick ? `/${pick.name}` : v);
    return;
  }
  if (ev.key === "Enter") {
    ev.preventDefault();
    const q = $("cmd").value.trim();
    // A step that is only selected on the page (a new step is) is not what a text about the whole pipeline, its result, or a change, is about; one chosen with ✦ is.
    const o = !S.cmdCtx && (rx("\\b{whole_pipeline}\\b").test(q) || asksChange(q) || choicesAsked(q) || asksMainResult(q)) ? null : cmdContext();
    if (matchCommand(q)) { $("cmd").value = ""; runCommand(q); return; }
    if (!q && !o) return;
    $("cmd").value = "";
    ask(q, o);
    chat.show();
  } else if (ev.key === "Escape") {
    ev.preventDefault();
    if ($("cmd").value) { $("cmd").value = ""; paintSlash(); }
    else if (cmdContext()) $("cmd-ctx-x").click();
    else $("cmd").blur();
  }
});
document.addEventListener("keydown", (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") { ev.preventDefault(); $("cmd").focus(); if ($("cmd").value) $("cmd").select(); }
});

// ------------------------------------------------------------ ✦ on every object
// Point at a step, a dataset, a chart, a log line or an error: a small ✦ appears;
// clicking it asks about that object and the answer lands in the notebook.
const SPARK_SEL = "svg.chartsvg[data-chart], .secchart, .lr, .logline, ul.errs li, [data-step], [data-gstep], [data-ds], [data-pt], [data-pipe], [data-ask], #r-steps li[data-i]";
function objectOf(el) {
  const pk = el.dataset.pt ?? el.dataset.pipe;
  if (pk) return { type: "pipeline", id: pk, kind: pk, label: pk === "analysis" ? "Answer pipeline" : "Model pipeline" };
  if (el.dataset.ask === "sources") return { type: "sources", id: "sources", label: "External sources" };
  if (el.dataset.ask === "scenarios") return { type: "scenarios", id: `cell${el.dataset.cell}`, cell: Number(el.dataset.cell), label: "Scenarios compared" };
  if (el.dataset.ask === "dominance") return { type: "dominance", id: `cell${el.dataset.cell}`, cell: Number(el.dataset.cell), label: "Loop dominance" };
  if (el.dataset.ask === "run") return { type: "run", id: "run", kind: "model", label: "Last model run" };
  if (el.matches("#r-steps li[data-i]")) { const st = R.stops[Number(el.dataset.i)], s = st && S.model.pipeline.steps[st.index]; return s ? { type: "step", id: s.id, kind: "model", label: stepLabel(s) } : null; }
  if (el.matches(".secchart, svg.chartsvg")) return chartObject(el);
  if (el.matches(".lr, .logline")) {
    const i = [...el.parentNode.children].indexOf(el), list = el.matches(".lr") ? null : S.log.slice(0, 6);
    const l = list?.[i];
    const text = l ? `${l.level} ${l.source} · ${l.msg}` : [...el.children].map((x) => x.textContent.trim()).filter((x) => x && x !== "—").join(" ").replace(/\s+/g, " ");
    return { type: "log", id: text.slice(0, 200), label: text.slice(0, 200), step: l?.step || el.dataset.step || "" };
  }
  if (el.matches("ul.errs li")) return { type: "error", id: el.textContent.slice(0, 200), label: el.textContent.trim().slice(0, 200) };
  const step = el.dataset.step ?? el.dataset.gstep;
  if (step) {
    const kind = el.closest("#v-analysis") ? "analysis" : el.closest("#ov-flow") ? S.tab : "model";
    const s = wfOf(kind)?.steps.find((x) => x.id === step);
    return s ? { type: "step", id: step, kind, label: stepLabel(s) } : null;
  }
  const ds = el.dataset.ds;
  // A step result in the data list: ✦ explains how that result came about (owner, 2026-12-20).
  if (ds?.startsWith("step:")) { const s = wfOf(S.tab)?.steps.find((x) => x.id === ds.slice(5)); const o = el.dataset.out || outputsOf(s ?? {})[0] || null; return s ? { type: "stepresult", id: s.id, kind: S.tab, output: o, label: `${stepLabel(s)}${o && outputsOf(s).length > 1 ? ` · ${cap(o)}` : ""}` } : null; }
  if (ds) {
    const id = ds.replace(/^ds:/, ""), d = datasetsOfModel().find((x) => x.id === id);
    return d ? { type: "dataset", id: d.id, name: d.name, label: shortTitle(d) } : null;
  }
  return null;
}
// The chart under ✦: every kind of chart has one (owner, 2026-12-21: ✦ on a bar chart did
// nothing, because only line charts named themselves). A chart's key is
// "<where>:<chart step>:<variable, or the type of a chart of several columns>".
function chartObject(el) {
  const box = el.closest(".secchart") ?? el;
  const key = String(el.dataset.chart ?? box.querySelector("svg.chartsvg[data-chart]")?.dataset.chart ?? box.dataset.ckey ?? "").replace(/^zoom:/, "");
  if (!key) return null;
  const [where, step, ...rest] = key.split(":"), last = rest.join(":"), cn = Number(where.match(/^cell(\d+)$/)?.[1] ?? el.closest(".cell[data-n]")?.dataset.n) || undefined;
  const label = CHARTS.get(key)?.title ?? (box.querySelector(".mt span") ?? box.querySelector(".mt"))?.textContent?.trim() ?? last;
  if (!last) return { type: "chart", id: key, label, variable: step }; // "chart:<variable>", the main chart
  const kind = where === "analysis" || S.cells.find((c) => c.n === cn)?.pipeline === "analysis" || (where === "distribution" && el.closest("#v-analysis")) ? "analysis" : "model";
  const o = { type: "chart", id: key, label, variable: last, step, kind, ...(cn ? { cell: cn } : {}) };
  if (where === "distribution") return { ...o, view: "distribution", still: true, variable: wfOf(kind)?.steps.find((x) => x.id === step)?.params?.column ?? "", group: box.dataset.group ?? "" };
  if (where === "sector") return { ...o, view: "sector", sector: box.dataset.sector };
  if (box.matches(".mapcard, .boardcard")) return { type: "step", id: step, step, kind, label }; // ✦ on a map or a kanban board asks about its step
  const ch = chartSeries({ ...o, variable: null });
  if (ch && isCombo(ch.type) && last === ch.type) Object.assign(o, { variable: ch.cols[0], variables: ch.cols });
  if (ch && (ch.type === "scatter" || ch.type === "bubble" || Charts.TEXT_X.has(ch.type))) o.still = true;
  return o;
}
let sparkEl = null, sparkObj = null, sparkHide = 0;
// What a click on ✦ is about. The page may have drawn the object again since you pointed at it
// (a new log line, a run): then it is the object as it was; one the app does not know gets its name.
function sparkObject(el) {
  const o = (el.isConnected ? objectOf(el) : null) ?? (el === sparkEl ? sparkObj : null);
  if (o) return o;
  const label = (el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 80);
  return { type: "other", id: label, label };
}
// Ask what ✦ asks, with the notebook in view: closed, the answer was only a dot on its button (owner, 2026-12-23).
function askSpark(el) {
  const o = sparkObject(el);
  $("spark").hidden = true; sparkEl = sparkObj = null;
  if (current() !== "overview" && current() !== "output" && !S.nbOpen && !embed.closed.has("output")) { S.nbOpen = true; route(); }
  S.cmdCtx = o; paintCmd();
  ask("", o);
}
document.addEventListener("mouseover", (ev) => {
  const b = $("spark");
  if (ev.target === b) { clearTimeout(sparkHide); return; }
  const el = ev.target.closest?.(SPARK_SEL);
  if (!el || el.closest("#spark, .topbar, .askq")) { if (sparkEl) { clearTimeout(sparkHide); sparkHide = setTimeout(() => { b.hidden = true; sparkEl = null; }, 250); } return; }
  clearTimeout(sparkHide);
  if (el === sparkEl) return;
  showSpark(el);
});
function showSpark(el) {
  const b = $("spark");
  sparkEl = el; sparkObj = objectOf(el);
  const r = el.getBoundingClientRect();
  b.hidden = false;
  // On a chart the ⤢ sits in the top right corner: the ✦ goes just left of it (owner, 2026-12-19).
  const zoom = el.matches(".secchart") ? el.querySelector(".zoombtn") : el.matches("svg.chartsvg") ? el.closest(".secchart")?.querySelector(".zoombtn") : null;
  const zr = zoom?.getBoundingClientRect();
  b.style.left = `${Math.round(Math.min(innerWidth - 26, zr?.width ? zr.left - 24 : r.right - 22))}px`;
  if (zr?.width) { b.style.top = `${Math.round(Math.max(48, zr.top + zr.height / 2 - 11))}px`; return void (b.title = "Ask about this (chart)"); }
  b.style.top = `${Math.round(Math.max(48, r.top + 2))}px`;
  b.title = `Ask about this (${el.matches(".secchart, svg.chartsvg") ? "chart" : el.matches(".lr, .logline") ? "log line" : el.matches("ul.errs li") ? "error" : el.dataset.pt || el.dataset.pipe ? "pipeline" : el.dataset.ask === "run" ? "run" : el.dataset.ask === "scenarios" ? "scenarios" : el.dataset.ask === "dominance" ? "loop dominance" : el.dataset.ds && !el.dataset.ds.startsWith("step:") ? "dataset" : el.dataset.ds ? "step result" : "step"})`;
}
$("spark").addEventListener("click", (ev) => {
  ev.preventDefault(); ev.stopPropagation();
  if (sparkEl) askSpark(sparkEl);
});
// ------------------------------------------------------------ accessibility (7m, ADR-0029)
// A text version of a series, computed by the app (never by the language model):
// start, peak or trough when it is not at an end, and the end.
function seriesText(title, pts) {
  if (!pts.length) return `${title}: no values.`;
  const f = pts[0], l = pts.at(-1);
  let hi = f, lo = f;
  for (const p of pts) { if (p[1] > hi[1]) hi = p; if (p[1] < lo[1]) lo = p; }
  const span = Math.abs(hi[1] - lo[1]) || 1, v = (p) => `${compactVal(p[1])} ${Charts.onOrIn(fmtX(p[0]))}`;
  const inner = (p) => p !== f && p !== l;
  const peak = inner(hi) && hi[1] - Math.max(f[1], l[1]) > 0.05 * span, trough = inner(lo) && Math.min(f[1], l[1]) - lo[1] > 0.05 * span;
  const move = (a, b) => (b[1] > a[1] + 0.02 * span ? "rises" : b[1] < a[1] - 0.02 * span ? "falls" : "stays level");
  if (peak && trough) return `${title}: starts at ${v(f)}, ${hi[0] < lo[0] ? `peaks at ${v(hi)}, drops to ${v(lo)}` : `drops to ${v(lo)}, peaks at ${v(hi)}`} and ends at ${v(l)}.`;
  if (peak) return `${title}: rises from ${v(f)} to a peak of ${v(hi)}, then falls to ${v(l)}.`;
  if (trough) return `${title}: falls from ${v(f)} to a low of ${v(lo)}, then rises to ${v(l)}.`;
  return `${title}: ${move(f, l)} from ${v(f)} to ${v(l)}.`;
}
// The text version shown instead of the chart in text mode: the summary plus a table of about 12 points.
function chartTextBlock(title, xs, series) {
  const step = Math.max(1, Math.ceil(xs.length / 12)), idx = xs.map((_, i) => i).filter((i) => i % step === 0 || i === xs.length - 1);
  const rows = idx.map((i) => [xs[i], ...series.map((s) => s.ys[i] ?? null)]);
  return `<div class="chtxt">${series.map((s) => `<p>${esc(seriesText(series.length > 1 ? `${title} (${s.name})` : title, xs.map((x, i) => [x, s.ys[i]]).filter((p) => p[1] !== null && Number.isFinite(p[1]))))}</p>`).join("")}<table class="prev"><caption class="sr-only">${esc(title)}</caption><tr><th scope="col">${esc("x")}</th>${series.map((s) => `<th scope="col">${esc(series.length > 1 ? s.name : title)}</th>`).join("")}</tr>${rows.map((r) => `<tr><th scope="row">${esc(fmtX(r[0]))}</th>${r.slice(1).map((v) => `<td>${fmtNum(v)}</td>`).join("")}</tr>`).join("")}</table></div>`;
}
// Screen readers hear a short line when an answer or a run is done.
function announce(text) {
  const el = $("live");
  if (!el) return;
  el.textContent = "";
  setTimeout(() => (el.textContent = String(text).slice(0, 300)), 50);
}
function applyTextMode(on) {
  document.body.classList.toggle("textmode", on);
  $("btn-text").setAttribute("aria-pressed", String(on));
  localStorage.setItem("qs.textmode", on ? "1" : "0");
}
$("btn-text").onclick = () => { applyTextMode(!document.body.classList.contains("textmode")); if (document.body.classList.contains("textmode")) location.hash = "#output"; };
applyTextMode(localStorage.getItem("qs.textmode") === "1");
// ✦ by keyboard: everything ✦ can ask about can get focus; on focus the ✦ shows,
// and Alt+A asks the default question (Enter or Space opens what a click opens).
const NO_TAB = ".secchart, .lr, .logline";
function makeFocusable(root = document) {
  root.querySelectorAll(SPARK_SEL).forEach((el) => {
    if (el.matches(NO_TAB) || el.closest("#spark, .topbar") || el.hasAttribute("tabindex") || el.matches("a[href], button, input, select, textarea")) return;
    el.setAttribute("tabindex", "0");
    el.dataset.kbd = "1";
  });
}
let focusQueued = false;
new MutationObserver(() => { if (focusQueued) return; focusQueued = true; requestAnimationFrame(() => { focusQueued = false; makeFocusable(); }); }).observe(document.body, { childList: true, subtree: true });
document.addEventListener("focusin", (ev) => {
  const el = ev.target.closest?.(SPARK_SEL);
  if (!el || el.closest("#spark, .topbar")) return;
  showSpark(el);
  $("spark").title += " · Alt+A";
});
document.addEventListener("keydown", (ev) => {
  if (ev.altKey && !ev.ctrlKey && (ev.key === "a" || ev.key === "A" || ev.code === "KeyA")) {
    const el = document.activeElement?.closest?.(SPARK_SEL) ?? sparkEl;
    if (!el) return;
    ev.preventDefault();
    askSpark(el);
    return;
  }
  if ((ev.key === "Enter" || ev.key === " ") && ev.target.dataset?.kbd && !ev.target.matches("svg")) { ev.preventDefault(); ev.target.click(); }
});

// The object label of a question cell jumps back to that object.
function gotoObject(o) {
  if (!o) return;
  if (o.type === "step") { S.sel[o.kind ?? "model"] = o.id; S.tab = o.kind ?? "model"; location.hash = o.kind === "analysis" ? "#analysis" : "#pipeline"; return; }
  if (o.type === "dataset") { S.dataView = viewOf(o.id); location.hash = "#data"; return; }
  if (o.type === "log") { location.hash = "#log"; return; }
  if (o.type === "pipeline") { S.tab = o.kind; location.hash = o.kind === "analysis" ? "#analysis" : "#pipeline"; return; }
  if (o.type === "run") { location.hash = "#run"; return; }
  if (o.type === "scenarios" || o.type === "dominance") { location.hash = "#output"; return; }
  if (o.type === "sources") { location.hash = "#model"; return; }
  if (o.type === "chart") { flashChart(o.id, o.variable); return; }
}
// Find a chart on screen (or in the overview, or as an on-demand chart of the
// chart step) and light it up.
function flashChart(key, variable) {
  const find = () => (key && document.querySelector(`svg.chartsvg[data-chart="${CSS.escape(key)}"]`)) || [...document.querySelectorAll("svg.chartsvg[data-chart]")].find((s) => s.getClientRects().length && s.dataset.chart.endsWith(`:${variable}`));
  const light = (svg) => { const box = svg.closest(".secchart") ?? svg; box.scrollIntoView({ block: "center", behavior: "smooth" }); box.classList.remove("flash"); void box.offsetWidth; box.classList.add("flash"); };
  const seen = (el) => !!el?.getClientRects().length; // SVG elements have no offsetParent
  const svg = find();
  if (seen(svg)) return light(svg);
  if (current() !== "overview") { location.hash = "#"; requestAnimationFrame(() => { const s = find(); if (seen(s)) light(s); else chartInPipeline(variable); }); return; }
  chartInPipeline(variable);
}
function chartInPipeline(variable) {
  const st = S.model.pipeline.steps.find((s) => s.module === "viz.chart");
  if (!st || !variable) { toast("No chart of this variable in the model."); return; }
  S.chartExtra ??= {};
  if (!(st.params?.primary ?? []).includes(variable)) (S.chartExtra[st.id] ??= new Set()).add(variable);
  S.sel.model = st.id; S.tab = "model";
  location.hash = "#pipeline";
  setTimeout(() => { const s = document.querySelector(`svg.chartsvg[data-chart="model:${CSS.escape(st.id)}:${CSS.escape(variable)}"]`); if (s) flashChart(s.dataset.chart, variable); }, 120);
}
document.addEventListener("click", (ev) => {
  const g = ev.target.closest?.("[data-goto]");
  if (g) { ev.preventDefault(); gotoObject(S.cells.find((c) => String(c.n) === g.dataset.goto)?.object); return; }
  const sh = ev.target.closest?.("[data-share]");
  if (sh) { ev.preventDefault(); toast(setSharing(sh.dataset.share === "1").text); return; }
  const ac = ev.target.closest?.("[data-addcalc]");
  if (ac) { ev.preventDefault(); QS_API.do("add_calculation", { cell: Number(ac.dataset.addcalc) }, { origin: "user" }).catch((e) => { log("ERROR", "editor", String(e?.message ?? e)); toast(String(e?.message ?? e)); }); return; }
  const sc = ev.target.closest?.("[data-showchart]");
  if (sc) { ev.preventDefault(); const c = S.cells.find((x) => String(x.n) === sc.dataset.showchart); if (c?.target) flashChart(null, c.target.name); return; }
  const sg = ev.target.closest?.("[data-suggest]");
  // A question that was asked stays in the list, marked (owner, 2026-12-19: close them, never let them vanish).
  if (sg) { ev.preventDefault(); const it = S.suggest?.items?.[Number(sg.dataset.suggest)]; if (it) { it.asked = true; renderSuggest(); ask(it.q, it.obj); } return; }
  const sx = ev.target.closest?.("[data-suggest-toggle]");
  if (sx && S.suggest) { ev.preventDefault(); S.suggest.closed = true; renderSuggest(); }
});

// ------------------------------------------------------------ thinking along after a run
// The app finds the turning points itself (peaks and troughs of the charted
// lines); a language model that is already loaded only rewords the questions,
// within a few seconds, and stops as soon as you do something (owner, 2026-12-17).
const THINK_MS = 4000;
function findEvents(cell) {
  const ev = [];
  for (const ch of cell.charts ?? []) {
    // a turning point needs an x that runs on (time, a year): not months as text, nor parts of a whole
    const ct = ch.type ?? ch.params?.type;
    if (Charts.TEXT_X.has(ct) || ct === "scatter" || ct === "bubble" || !(ch.rows ?? []).every((r) => Number.isFinite(Number(r[0])))) continue;
    const cd = chartData({ columns: [ch.x, ...ch.cols], rows: ch.rows }, { rows: ch.labels }, ch.params?.names, chartNames(ch));
    for (const v of ch.cols) {
      const pts = cd.xs.map((x, i) => [x, cd.col(v)[i]]).filter((p) => Number.isFinite(p[1]));
      if (pts.length < 5) continue;
      const ys = pts.map((p) => p[1]), lo = Math.min(...ys), hi = Math.max(...ys), range = hi - lo || 1;
      const iMax = ys.indexOf(hi), iMin = ys.indexOf(lo), first = ys[0], last = ys.at(-1);
      const key = `cell${cell.n}:${ch.step}:${v}`, title = cd.title(v);
      const obj = { type: "chart", id: key, label: title, variable: v };
      if (iMax > 0 && iMax < ys.length - 1) ev.push({ kind: "peak", score: (hi - Math.max(first, last)) / range, year: pts[iMax][0], title, obj, alone: ch.cols.length === 1 });
      if (iMin > 0 && iMin < ys.length - 1) ev.push({ kind: "trough", score: (Math.min(first, last) - lo) / range, year: pts[iMin][0], title, obj, alone: ch.cols.length === 1 });
    }
  }
  return ev.filter((e) => e.score > 0.05).sort((a, b) => b.score - a.score).slice(0, 3);
}
const yearText = (y) => (Number.isInteger(y) ? String(y) : String(Math.floor(y)));
const eventQuestion = (e) => (isSourceChart(e.obj) ? `${e.alone ? `What does ${e.title} show` : `How does ${e.title} compare with the other series`} after ${yearText(e.year)}?` : e.kind === "peak" ? `Why does ${e.title} fall after ${yearText(e.year)}?` : `Why does ${e.title} rise again after ${yearText(e.year)}?`);
function stopThinking() { if (S.suggest?.state === "thinking") { S.suggest.state = "stopped"; assistant.stop(); renderSuggest(); } }
async function thinkAlong(cell) {
  const evs = findEvents(cell);
  if (!evs.length) { S.suggest = null; renderSuggest(); return; }
  S.suggest = { cell: cell.n, items: evs.map((e) => ({ q: eventQuestion(e), obj: e.obj })), state: "ready" };
  const tier = TIER[modelForSize(S.size).size] ?? 1;
  const causal = evs.map((e, i) => ({ e, i })).filter(({ e }) => !isSourceChart(e.obj)); // figures of a source keep the app's question: the language model would ask why
  if (!assistant.modelId || tier < 2 || S.asking || !causal.length) { renderSuggest(); return; } // never load a model just for this
  const sg = S.suggest;
  sg.state = "thinking";
  renderSuggest();
  const stop = () => stopThinking();
  addEventListener("keydown", stop, { once: true, capture: true });
  addEventListener("pointerdown", stop, { once: true, capture: true });
  S.thinkP = assistant.suggest(causal.map(({ e }) => ({ kind: e.kind === "peak" ? "peak" : "trough", quantity: e.title, year: Number(yearText(e.year)) })), { size: S.size, ms: THINK_MS })
    .then((qs) => { if (sg.state === "thinking" && qs?.length === causal.length) qs.forEach((q, k) => (sg.items[causal[k].i].q = q)); })
    .catch(() => {})
    .finally(() => {
      removeEventListener("keydown", stop, { capture: true });
      removeEventListener("pointerdown", stop, { capture: true });
      if (sg.state === "thinking") sg.state = "ready";
      if (S.suggest === sg) renderSuggest();
    });
}
// The suggestions stay until a new run brings others; × closes them altogether (owner, 2026-12-21).
function renderSuggest() {
  const sg = S.suggest;
  const head = (btn) => `<div class="sghead small muted"><span>✦ Worth asking about run [${sg.cell}]${sg.state === "thinking" ? " · the language model is rewording…" : sg.state === "stopped" ? " · stopped, the app's own questions" : ""}</span>${btn}</div>`;
  const html = !sg?.items?.length || sg.closed ? ""
    : `${head(`<button class="sgtoggle sgclose" data-suggest-toggle title="Close the suggestions (a new run brings new ones)" aria-label="Close the suggestions">×</button>`)}
    ${sg.state === "thinking" ? `<div class="sgprog"><i></i></div>` : ""}
    <div class="chips">${sg.items.map((it, i) => `<button class="sgchip${it.asked ? " asked" : ""}" data-suggest="${i}" title="${it.asked ? "Asked; ask it again" : "Ask this; the answer lands in the notebook"}">${it.asked ? "✓ " : ""}${esc(it.q)}</button>`).join("")}</div>`;
  for (const id of ["ov-suggest", "nbs-suggest", "home-suggest", "full-suggest"]) { const el = $(id); if (el && el.innerHTML !== html) el.innerHTML = html; }
}

// Choosing a size loads that language model at once and prepares it, with the
// progress bar (owner, 2026-12-17); a question waits for it.
document.querySelectorAll("#sizes button").forEach((b) => (b.onclick = () => { if (!b.disabled) chooseSize(b.dataset.s); }));
// The assistant size belongs to this computer, not to the model (owner, 2026-12-19):
// a laptop without a GPU keeps S, one with a strong GPU L, whatever model is open.
// The choice is remembered on this computer; a model has no say in it (owner, 2026-12-20).
function deviceSize() {
  let v = keptSize();
  if (!v) return null;
  if (S.noRoom && SIZES.indexOf(v) >= SIZES.indexOf(S.noRoom)) v = SIZES[Math.max(0, SIZES.indexOf(S.noRoom) - 1)];
  return sizeOff(v) ? recommended() : v;
}
// The platform decides the size, not the model (owner, 2026-12-19): until a size is
// chosen on this computer, the largest size this computer can run whose weights fit in
// the browser's storage. A model's preferred size is only a hint. Before the GPU is
// known: XS; the GPU check sets the default again.
function defaultSize() { return S.sizeFit ?? "XS"; }
// The size of the language model that is loaded now, or null.
function loadedSize() {
  const m = assistant.modelId && llmConfig.models.find((x) => x.id === assistant.modelId);
  return m?.tier ? SIZES[m.tier - 1] : null;
}
function chooseSize(size) {
  if (!SIZES.includes(size) || sizeOff(size)) return;
  S.size = size; S.sizeChosen = true;
  if (S.ahead.state === "running" && S.ahead.size !== size) aheadGate?.abort(); // the chosen size comes first
  try { localStorage.setItem("qs.size", size); } catch { /* private mode */ }
  if (S.noRoom && SIZES.indexOf(size) >= SIZES.indexOf(S.noRoom)) S.noRoom = null;
  applyGate();
  renderOverview();
  // Another model: a hard reset of the GPU first, also when the old one hangs (owner, 2026-12-23).
  if (loadedSize() === size && S.llm.state !== "loading") { clearTries(); preload(size); }
  else reloadLlm().catch((e) => log("ERROR", "assistant", `not loaded: ${e?.message ?? e}`));
}

// The size chip in the command bar opens a small menu: the four sizes (those this
// computer can run), and loading the chosen one now.
function openSizeMenu() {
  let m = $("llm-menu");
  if (!m) {
    m = document.createElement("div");
    m.id = "llm-menu"; m.className = "llmmenu"; m.setAttribute("role", "menu"); m.setAttribute("aria-label", "Assistant size");
    $("cmdbar").appendChild(m);
    m.addEventListener("keydown", (e) => {
      const items = [...m.querySelectorAll("button:not([disabled])")], i = items.indexOf(document.activeElement);
      if (e.key === "Escape") { e.preventDefault(); closeSizeMenu(true); }
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus(); }
    });
    m.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b || b.disabled) return;
      closeSizeMenu(true);
      if (b.dataset.size) chooseSize(b.dataset.size); else if (modelOff()) chooseSize(S.size); else preload(S.size);
    });
  }
  // One row per size: ✓, the size, its language model with one line on what it does, and the download with the
  // share of right answers; every part in its own column (owner, 2026-12-29).
  const label = (z) => (z === "M" ? `Like S, but slower${S.gate?.sizes?.[z]?.warn ? "" : "; for a GPU with more than 8 GB"}` : briefOf(modelAt(z)));
  const canLoad = S.llm.state === "idle" || (S.llm.state === "error" && assistant.gpuInfo?.ok);
  const tested = testedOf(SIZES.map(modelAt));
  m.innerHTML = SIZES.map((z) => {
    const off = sizeOff(z), gz = S.gate?.sizes?.[z], x = modelAt(z);
    const extra = off ? off : z === recommendedText() ? "" : z === S.gate?.offer ? `${S.size} runs smoothly here: you can try this one` : gz?.warn ? `${gz.warn}${gz.slow ? ` (${gz.tps} tokens/s)` : ""}` : "";
    return `<button role="menuitemradio" aria-checked="${z === S.size}" data-size="${z}"${off ? ` disabled title="${esc(off)}"` : ""}><span class="llmtick" aria-hidden="true">${z === S.size ? "✓" : ""}</span><b>${z}</b> <span class="llmwhat"><span class="llmname">${esc(modelName(x))}</span>${z === recommendedText() ? ` <span class="llmrec" title="Recommended for this computer">Recommended</span>` : ""} <span class="small muted llmdoes">${esc(label(z))}${extra ? ` · ${esc(extra)}` : ""}</span></span> <span class="small llmfacts">${x.test ? `<span>${x.test.right}% right</span>` : ""} <span class="muted llmgb">${esc(sizeOnDisk(z))}</span></span></button>`;
  }).join("") + (canLoad ? `<button role="menuitem" class="llmload">Load ${esc(S.size)} now</button>` : "")
    + `<p class="small muted">${tested ? `Right answers in our own test (${esc(tested)}). ` : ""}${deviceSize() ? "Your choice is kept on this computer for every model" : `Not chosen yet: the recommended size (${esc(recommendedText())})${S.storageQuotaGB ? `, with ${S.storageQuotaGB.toFixed(1)} GB of browser storage for this site` : ""}`}; also under ⚙ Settings.</p>${assistant.gpuInfo?.ok === false ? `<p class="small">${esc(assistant.gpuInfo.reason)}</p>` : ""}`;
  lookOnDisk().then(() => { for (const el of m.querySelectorAll("button[data-size]")) el.querySelector(".llmgb").textContent = sizeOnDisk(el.dataset.size); });
  m.hidden = false;
  $("llm-state").setAttribute("aria-expanded", "true");
  (m.querySelector('button[aria-checked="true"]') ?? m.querySelector("button:not([disabled])"))?.focus();
  setTimeout(() => document.addEventListener("click", closeOnOutside, true), 0);
}
// A click on a size loads it, and downloads it first when it is not in this browser yet: the menu says how much.
S.onDisk = {};
const sizeOnDisk = (z) => (S.onDisk[z] ? "on this computer" : `${modelAt(z).downloadGB} GB to download`);
async function lookOnDisk() {
  for (const z of SIZES) S.onDisk[z] = loadedSize() === z || await weightsCached(globalThis.caches, modelAt(z).id).catch(() => false);
}
function closeOnOutside(e) { if (!e.target.closest("#llm-menu, #llm-state")) closeSizeMenu(false); }
function closeSizeMenu(focusChip) {
  const m = $("llm-menu");
  if (m) m.hidden = true;
  $("llm-state").setAttribute("aria-expanded", "false");
  document.removeEventListener("click", closeOnOutside, true);
  if (focusChip) $("llm-state").focus();
}
// The state of the language model next to the sizes. Not loaded yet: the pill
// says which size and that a click loads it (it also loads at the first
// question that needs it); a failed load can be tried again the same way.
function paintLlm() {
  const el = $("llm-state");
  if (!el) return;
  // The chip follows the language model that is really loaded (a question loads one too,
  // and another model keeps it): never "not loaded" while one is ready.
  if (S.llm.state !== "loading") {
    if (assistant.modelId) S.llm = { state: "ready", text: `${loadedSize() ?? shortModel(assistant.modelId)} ready` };
    else if (S.llm.state === "ready") S.llm = { state: "idle", text: "not loaded" };
  }
  const canLoad = S.llm.state === "idle" || (S.llm.state === "error" && assistant.gpuInfo?.ok);
  const canPick = canLoad || S.llm.state === "ready" || (S.llm.state === "error" && assistant.gpuInfo?.ok !== false);
  // Prepared in the background: one quiet line, only while there is nothing else to say (prepareAhead).
  const ahead = S.ahead?.state === "running" && S.llm.state === "idle", pct = ahead ? Math.floor((100 * S.ahead.got) / (S.ahead.all || 1)) : 0;
  $("llm-ahead-stop").hidden = !ahead;
  $("download-says").textContent = S.ahead?.state === "running" ? `Now: ${S.ahead.size}, ${(S.ahead.got / 1e9).toFixed(1)} of ${(S.ahead.all / 1e9).toFixed(1)} GB.` : "";
  el.textContent = ahead ? `Preparing assistant ${pct}% ▾` : S.llm.state === "idle" ? `${modelOff() ? "no language model" : `${S.size} not loaded`} ▾` : `${S.llm.text}${canPick ? " ▾" : ""}`;
  el.className = `pill llmstate ${S.llm.state}${canPick ? " clickable" : ""}${ahead ? " ahead" : ""}`;
  el.hidden = !el.textContent;
  // Not a live region: a screen reader read its long tooltip (why there is no
  // language model) at every question, over "Answer ready" (NVDA, 2026-12-18).
  // A click opens the size menu (owner, 2026-12-19).
  if (canPick) { el.setAttribute("role", "button"); el.setAttribute("aria-haspopup", "menu"); el.setAttribute("aria-label", `Assistant size ${S.size}: ${el.textContent.replace(" ▾", "")}. Choose a size`); }
  else { el.removeAttribute("role"); el.removeAttribute("aria-haspopup"); el.removeAttribute("aria-label"); }
  el.tabIndex = canPick ? 0 : -1;
  // ↻ also works while a size loads: a load that hangs is one of its reasons.
  $("llm-reload").hidden = !navigator.gpu;
  if (canLoad && modelOff()) el.title = modelOff();
  else if (ahead) el.title = `The language model for this computer (${S.ahead.size}, ${(S.ahead.all / 1e9).toFixed(1)} GB) is downloaded once, in the background, so that the assistant starts sooner. × stops it.`;
  else if (canLoad && S.llm.state === "idle") el.title = `Assistant size ${S.size}: choose a size or load it now (it also loads at the first question that needs it)`;
  else if (S.llm.state === "ready") el.title = `Assistant size ${S.size}: choose another size`;
}
$("llm-state").addEventListener("click", () => { if (!$("llm-state").classList.contains("clickable")) return; if ($("llm-menu") && !$("llm-menu").hidden) closeSizeMenu(false); else openSizeMenu(); });
$("llm-state").addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " " || e.key === "ArrowDown") && $("llm-state").classList.contains("clickable")) { e.preventDefault(); openSizeMenu(); } });
$("llm-reload").addEventListener("click", () => { reloadLlm().catch((e) => log("ERROR", "assistant", `not reloaded: ${e?.message ?? e}`)); });
// ↻ next to the size (owner, 2026-12-22): load the language model again without a page
// refresh, also when it loads or writes and no longer answers. A question at work ends and
// says so; what waited for the old load goes on with the new one.
async function reloadLlm() {
  log("INFO", "assistant", `loading the language model (size ${S.size}) after a reset of the GPU; it was ${S.llm.state}${S.asking ? ", with a question at work" : ""}`);
  const noGpu = assistant.gpuInfo?.ok === false;
  clearTries(); // asked by a person: a new set of attempts
  if (S.asking) S.reload = true; // the question at work loads it when it ends (ask)
  await assistant.abort();
  if (noGpu) { assistant.gpuInfo = null; await refineHardware(); } // the browser had no GPU at the start: look again
  if (assistant.gpuInfo?.ok === false) {
    const text = "The browser still gives no GPU for the language model. Refresh the page, or restart the browser.";
    toast(text); announce(text);
    return { reloading: false, size: S.size, text };
  }
  if (modelOff()) { toast(modelOff()); announce(modelOff()); return { reloading: false, size: S.size, text: modelOff() }; }
  if (!S.asking) preload(S.size);
  return { reloading: true, size: S.size, text: `The language model (size ${S.size}) is loading again.` };
}
function shortModel(id) { return String(id ?? "").replace(/-q4f(16|32)_1-MLC$/, "").replace(/-/g, " "); }
function llmReady() {
  if (assistant.modelId) S.llm = { state: "ready", text: `${loadedSize() ?? shortModel(assistant.modelId)} ready` };
  paintLlm();
  if (current() === "prompt") renderPrompt();
}
function preload(size, quiet = false) { // quiet: nobody asked for it, so without the bar (showBar)
  const run = async () => {
    if (size !== S.size || S.asking || modelOff()) return;
    S.quietLoad = quiet;
    S.llm = { state: "loading", text: `loading ${size}…` }; paintLlm();
    try {
      const first = S.datasets[0];
      if (first && !first.columns?.length) await profileSource(first).catch(() => {});
      const ds = promptDatasets(S.model, S.datasets).find((d) => d.columns?.length);
      await assistant.prepareFor(ds, size);
      setGpuBlocked(false);
      llmReady();
      log("INFO", "assistant", `size ${size} loaded${ds ? ` and prepared for ${ds.name}` : ""}`);
    } catch (e) {
      const why = e?.message ?? String(e); // WebLLM and WebGPU can reject with a value that is no Error
      if (e?.cause === "reloaded") { S.llm = { state: "idle", text: "not loaded" }; paintLlm(); return; } // ↻: reloadLlm loads it again
      if (e?.cause === "other_tab") { S.aiElsewhere = true; renderTabNote(); S.llm = { state: "idle", text: "in another tab" }; paintLlm(); log("INFO", "assistant", why); return; }
      // Too large for the GPU, or the GPU stopped: again or a smaller size, never hanging
      // (owner, 2026-12-20 and 2026-12-22; the same safety net on every platform).
      const next = e?.cause === "gpu_memory" || gpuMemoryError(e) ? nextAfter(size, e) : null;
      if (next) {
        S.llm = { state: "idle", text: next === size ? `${size} failed; trying again (${S.tries?.n ?? 1} of ${TRIES})` : `${size} failed; loading ${next}` };
        paintLlm();
        S.size = next; renderOverview();
        setTimeout(() => preload(next, quiet), 0); // after this load ends: preload chains one load at a time
        return;
      }
      S.llm = { state: "error", text: `${size} not loaded` };
      paintLlm();
      $("llm-state").title = `${size} could not be loaded: ${why}. Click to try again.`;
      log("ERROR", "assistant", `size ${size} not loaded: ${why}`);
    } finally { S.quietLoad = false; }
  };
  S.preload = (S.preload ?? Promise.resolve()).catch(() => {}).then(run);
  return S.preload;
}

function datasetsOfModel() {
  // Catalogue datasets, in a fixed order: those the model uses first (pipeline order), then the rest.
  const used = [];
  for (const s of S.model.pipeline.steps) {
    const ds = datasetFor(s);
    if (ds && !used.includes(ds)) used.push(ds);
  }
  // Tables stored in the model file that no step reads yet (typed, pasted or stored from a file).
  for (const [n, d] of Object.entries(S.model.data ?? {})) {
    const ds = d?.embedded ? datasetFor({ params: { data: n } }) : null;
    if (ds && !used.includes(ds)) used.push(ds);
  }
  return [...used, ...S.datasets.filter((d) => !used.includes(d))];
}
const embeddedDs = new Map(); // data name -> stable object (identity matters for the lists)
function datasetFor(step) {
  const name = step.params?.data, d = name !== undefined ? S.model.data?.[name] : null;
  if (d?.embedded) {
    const key = `${S.model.id}:${name}`;
    if (!embeddedDs.has(key) || embeddedDs.get(key).src !== d.embedded) {
      const e = d.embedded;
      embeddedDs.set(key, { id: `emb:${name}`, name, title: d.title || name, path: `model:${name}`, rows: e.rows.length, embedded: true, src: e,
        columns: e.columns.map((c, i) => colStats(typeof c === "string" ? c : c.name, e.rows.map((r) => r[i]))) });
    }
    return embeddedDs.get(key);
  }
  const wf = runnable({ steps: [step] }, S.model, S.baseDir);
  const p = wf.steps[0].params?.path;
  return p ? datasetOfStep({ params: { path: p } }, S.datasets) ?? { id: `path:${p}`, title: p.split("/").slice(-2).join("/"), path: p, rows: null } : null;
}
// Column statistics of a small embedded table, in the catalogue's shape (ADR-0010).
function colStats(name, vals) {
  const present = vals.filter((v) => v !== null && v !== "");
  const num = present.length && present.every((v) => typeof v === "number");
  const uniq = [...new Set(present)];
  return { name, type: num ? "number" : "string", missing: vals.length - present.length,
    ...(num ? { min: Math.min(...present), max: Math.max(...present) } : {}), ...(uniq.length <= 50 ? { values: uniq.slice(0, 50) } : {}) };
}
function readsMap(kind) {
  const wf = wfOf(kind);
  const ds = wf.steps.map(datasetFor).filter(Boolean);
  return dataReads(wf.steps.map((s) => (datasetFor(s) ? { ...s, params: { path: datasetFor(s).path } } : s)), ds);
}

function renderDataBlock() {
  const list = datasetsOfModel();
  const res = S.results[S.tab];
  const wf = wfOf(S.tab);
  const out = list.map((d) => {
    const st = dsStatus(d), warn = untrusted(d);
    return `<div class="ds dsrow" data-ds="ds:${esc(d.id)}" title="${esc(d.embedded ? "stored in the model file" : d.url ?? d.path)}"><div class="t">${warn ? `<span class="warnsign" title="${esc(warnText(d))}">⚠</span>` : ""}${esc(shortTitle(d))}</div><div class="m">${d.rows != null ? `${compact(d.rows)} rows · ` : ""}<span class="dstat ${st}">${esc(STATUS_TEXT[st] ?? st)}</span></div></div>`;
  });
  const inter = wf.steps.filter((s) => !datasetFor(s));
  if (inter.length) {
    out.push(`<div class="dsgrp">Step results <span title="By default only statistics and a small sample are kept (ADR-0021)">· stats + sample</span></div>`);
    for (const s of inter) {
      const outs = outputsOf(s);
      if (outs.length > 1) { // e.g. World3: one result per sector
        for (const o of outs) {
          const t = res?.tables?.[`${s.id}.${o}`];
          out.push(`<div class="ds inter" data-ds="step:${esc(s.id)}" data-out="${esc(o)}"><div class="t">${esc(stepLabel(s))} · ${esc(cap(o))}</div><div class="m">${t ? `${compact(t.num_rows)} rows · ${t.schema.length} col` : "not run yet"}</div></div>`);
        }
        continue;
      }
      const sm = res?.samples?.[s.id];
      out.push(`<div class="ds inter" data-ds="step:${esc(s.id)}"><div class="t">${esc(stepLabel(s))}</div><div class="m">${sm ? `${compact(sm.num_rows)} rows · ${sm.columns.length} col` : "not run yet"}</div></div>`);
    }
  }
  $("ov-data").innerHTML = out.join("");
  for (const el of $("ov-data").querySelectorAll(".ds")) {
    el.onmouseenter = () => hoverData(el.dataset.ds, true);
    el.onmouseleave = () => hoverData(null, false);
    el.onclick = () => { if (el.dataset.ds.startsWith("ds:")) { S.dataView = viewOf(el.dataset.ds.slice(3)); location.hash = "#data"; } };
    if (el.dataset.ds.startsWith("step:")) el.onclick = () => { S.sel[S.tab] = el.dataset.ds.slice(5); location.hash = S.tab === "analysis" ? "#analysis" : "#pipeline"; };
  }
  paintData();
}
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const outputsOf = (s) => (findDef(S.defs, s.module, s.version)?.outputs ?? []).map((o) => o.name);
const sectorsOf = (s) => findDef(S.defs, s.module, s.version)?.sectors ?? null;
// ------------------------------------------------------------ data references (ADR-0022)
const dataEntry = (d) => (d?.name !== undefined ? S.model.data?.[d.name] : null);
function dsStatus(d) {
  if (d.embedded) return "embedded";
  const e = dataEntry(d);
  if (!e) return sourceState[`path:${d.path}`] === "missing" ? "missing" : "local";
  return dataStatus(e, { entry: d.url ? S.cache?.entry(d.url) : null, missing: sourceState[d.name] === "missing" });
}
// Problems per step (broken dataset or input, missing parameter): a red ! with
// the explanation; a pipeline with problems does not run.
// A minus before a power without brackets, per formula of a step (power-sign.js): said, never blocking (owner, 2026-12-25).
function warningsOf(kind, s) {
  const wf = wfOf(kind), src = s?.module === "sim.system_dynamics" && wf?.steps.find((x) => x.id === String(s.inputs?.equations ?? "").split(".")[0]);
  const e = src && S.model?.data?.[src.params?.data]?.embedded, at = (n) => e?.columns.findIndex((c) => (typeof c === "string" ? c : c.name) === n);
  return formulaWarnings(s, findDef(S.defs, s?.module, s?.version), e ? e.rows.map((r) => ({ name: r[at("name")], equation: r[at("equation")] })) : []);
}
const formulaBox = (list) => (list.length ? `<div class="warnbox small"><b>⚠ A minus before a power</b><ul>${list.slice(0, 8).map((m) => `<li>${esc(m)}</li>`).join("")}</ul>${list.length > 8 ? `<p>And ${list.length - 8} more.</p>` : ""}<p>The step runs as it is; brackets show what you mean.</p></div>` : "");
const problemsOf = (kind) => { const wf = wfOf(kind); return wf ? stepProblems(wf, S.defs, S.model) : {}; };
const errSign = (kind, id, probs = problemsOf(kind)) => (probs[id]?.length ? `<span class="errsign" role="img" aria-label="Problem" title="${esc(probs[id].join("\n"))}">!</span>` : "");
const modTitle = (s) => findDef(S.defs, s.module, s.version)?.title || s.module;
const warnSign = (s) => { const d = stepData(s); return untrusted(d) ? `<span class="warnsign" title="${esc(warnText(d))}">⚠</span>` : ""; };
// Detail mode of a step that reads a data source: where it comes from, its
// recorded version, whether a local copy exists, and the trust warning.
function dataPanel(s) {
  const d = stepData(s);
  if (!d) return "";
  const e = dataEntry(d) ?? {}, st = dsStatus(d), c = d.url ? S.cache?.entry(d.url) : null;
  return `<h3>Data</h3><dl class="kv">
    <dt>Name</dt><dd>${d.name !== undefined ? esc(d.name) : `<span class="muted">no name (a path in the step)</span>`}</dd>
    <dt>Source</dt><dd class="mono wrap">${esc(d.url ?? d.source ?? d.path)}</dd>
    <dt>Status</dt><dd><span class="dstat ${st}">${esc(STATUS_TEXT[st] ?? st)}</span>${c?.stored ? ` · local copy ${fmtBytes(c.bytes)}${c.pinned ? " · pinned" : ""} · fetched ${esc(copyDate(c))}` : ""}</dd>
    <dt>Version</dt><dd class="mono wrap">${esc(e.fingerprint ?? "not recorded yet (recorded at the first run)")}${Number.isInteger(e.bytes) ? ` · ${fmtBytes(e.bytes)}` : ""}</dd></dl>
    ${untrusted(d) ? `<div class="warnbox"><b>⚠ Not a trusted source.</b> This data comes from <span class="mono">${esc(hostOf(d.url))}</span>, which is not in <span class="mono">app/data/trusted_hosts.json</span>. The browser fetches it read-only and sends nothing but the address, so your data cannot leak this way. But the content is whatever that host serves: it can change, be wrong or be gone. Every run checks the version; a changed file is used with a warning in the log. Add the host under Settings → Data hosts once you trust it; a model file cannot add it for you.</div>` : ""}`;
}
const untrusted = (d) => Boolean(d?.url) && !isUpload(d.url) && !isTrusted(d.url, S.trusted);
const warnText = (d) => S.hosts?.problem ? listMissingText(S.hosts.problem) : `From ${hostOf(d.url)}, which is not a trusted host (app/data/trusted_hosts.json). Check the source before you rely on results.`;
const stepData = (s) => { const d = datasetFor(s); return d && !d.embedded ? d : null; };
// Fetch a source address: straight from its host (A9b), SDMX as CSV.
// A failure throws an error whose message says what to do (source-fetch.js).
async function needHost(url) {
  if (!S.hosts.allows(url) && S.hosts.problem && !(await loadTrustedHosts()).problem) log("INFO", "data", "The list of trusted data hosts is loaded now.");
  if (!S.hosts.allows(url)) throw Object.assign(new Error(explainFetch(null, { url, allowed: false, listProblem: S.hosts.problem }).message), { kind: "not_allowed" });
}
async function fetchSource(url, opts = {}) {
  const q = request(url), source = sourceOfUrl(url), parked = parkedSource(url);
  if (parked) throw Object.assign(new Error(parkedText(parked.name)), { kind: "off" });
  if (source) needDataSource(source.id);
  await needHost(url);
  let r;
  const ask = () => fetch(q.url, { cache: "no-store", ...q.init, ...opts, headers: { ...(q.init.headers ?? {}), ...(opts.headers ?? {}) } });
  try { r = await (source?.adapter.startsWith("sdmx:") ? askSdmx(ask, { url, onWait: () => S.sourceAnswered?.() }) : ask()); }
  catch (e) { if (e.kind === "late") throw e; const x = explainFetch(e, { url, online: navigator.onLine }); throw Object.assign(new Error(x.message), { kind: x.kind }); }
  S.sourceAnswered?.(); // quietLimit: the source still answers
  return r;
}

// JSON from a source's host, with the same rules and messages as fetchSource.
async function getSourceJSON(url, opts = {}) {
  const r = await fetchSource(url, { ...opts, headers: { Accept: "application/json", ...(opts.headers ?? {}) } });
  if (!r.ok) throw Object.assign(new Error(explainFetch(null, { url, status: r.status }).message), { kind: "http", status: r.status });
  return r.json();
}

async function getSourceText(url, opts = {}) {
  const r = await fetchSource(url, { ...opts, headers: { Accept: "text/csv, */*;q=0.5", ...(opts.headers ?? {}) } });
  if (!r.ok) throw Object.assign(new Error(explainFetch(null, { url, status: r.status }).message), { kind: "http", status: r.status });
  return r.text();
}

// What open-data.js asks with. These sources drop a question now and then, or answer
// "too many" without a CORS header (data.gov.sg, NOAA; 2026-12-22): asked twice more.
async function patiently(ask) {
  for (const wait of [1500, 5000]) {
    try { return await ask(); }
    catch (e) { if (!(e.kind === "blocked" || e.status === 429 || e.status >= 500)) throw e; await new Promise((r) => setTimeout(r, wait)); }
  }
  return ask();
}
const openIo = { json: (url, opts) => patiently(() => getSourceJSON(url, opts)), text: (url, opts) => patiently(() => getSourceText(url, opts)), index: async () => (await sourceIndex()).items ?? [] };

// What the maps read (map-service.js, map-ui.js): parts of a map and pages of areas stay in memory
// for a while, so a next view asks only for what is new. The oldest goes when it is full.
const mapKept = new Map(), MAP_KEEP = 96 << 20;
async function keptPart(url, size, get) {
  const hit = mapKept.get(url);
  if (hit) { mapKept.delete(url); mapKept.set(url, hit); return hit.value; }
  const it = { size: 0, value: get() };
  mapKept.set(url, it);
  try { it.size = size(await it.value); } catch (e) { mapKept.delete(url); throw e; }
  let all = [...mapKept.values()].reduce((s, x) => s + x.size, 0);
  for (const [k, x] of mapKept) { if (all <= MAP_KEEP || k === url) break; mapKept.delete(k); all -= x.size; }
  return it.value;
}
const mapIo = {
  // A page of areas takes about six times its text in memory.
  json: (url) => keptPart(url, (x) => x.kept, () => patiently(async () => { const text = await getSourceText(url, { headers: { Accept: "application/geo+json, application/json" } }), x = JSON.parse(text); Object.defineProperty(x, "kept", { value: text.length * 6 }); return x; })),
  bytes: (url) => keptPart(url, (x) => x?.byteLength ?? 0, () => patiently(async () => {
    const r = await fetchSource(url);
    if (r.status === 404) return null; // the layer has nothing there
    const why = r.ok ? "" : await r.clone().text();
    if (/unable to read a coverage for the current request/i.test(why)) return null; // less than one square
    if (/too much data/i.test(why)) return undefined; // map-service.js asks for smaller parts
    if (!r.ok) throw Object.assign(new Error(explainFetch(null, { url, status: r.status }).message), { kind: "http", status: r.status });
    return r.arrayBuffer();
  })),
  text: getSourceText,
};
// Counts of large areas (map-overview.js): made beforehand and kept in the model, or remembered by this browser.
const mapCounts = createCounts(() => opfsStore("qs-map-counts")), mapOpened = new WeakMap(); // overview -> its unpacked counts
const mapEntry = (key) => mapData(S.model).find((d) => overviewKey(d.map_service) === key);
const keptOf = (ref) => (ref.kind === "wcs" ? mapCounts.of(overviewKey(ref)) : null);
function openedOf(ref) {
  const o = mapEntry(overviewKey(ref))?.overview;
  if (!fits(ref, o)) return null;
  if (!mapOpened.has(o)) mapOpened.set(o, openOverview(ref, o).catch((e) => { log("WARN", "map", `The counts made beforehand could not be read: ${e.message}`); return null; }));
  return mapOpened.get(o);
}
const mapCsv = async (url, opt) => { const ref = mapRefOf(url); return mapFetchCsv(url, mapIo, { ...opt, ready: ref && (await openedOf(ref)), kept: ref && keptOf(ref) }); };
// Counts a layer beforehand and keeps the counts in the model. One layer at a time; it can take
// a long time, so it goes on next to other work and a tool gets its answer at once.
function countMap({ name, remove = false, west, south, east, north } = {}) {
  const e = S.model.data?.[name], ref = e?.map_service;
  if (!ref) throw new Error(`no map service named '${name}'; there are ${mapData(S.model).map((d) => d.name).join(", ") || "none"}`);
  if (remove) {
    if (S.mapCount?.name === name) S.mapCount.stop.abort();
    if (!e.overview) return { ok: true, name, text: "There were no counts to remove." };
    const { overview: _gone, ...rest } = S.model.data[name];
    S.model.data[name] = rest; changedMap();
    return { ok: true, name, text: "The counts are removed; a large area is read from the service again." };
  }
  if (S.mapCount) throw new Error(`'${S.mapCount.name}' is being counted (${S.mapCount.text}); one layer at a time`);
  const given = [west, south, east, north].some((x) => x !== undefined && x !== null && x !== "") ? { west: Number(west), south: Number(south), east: Number(east), north: Number(north) } : null;
  if (given && areaProblem(given)) throw new Error(`the area ${areaProblem(given)}`);
  const model = S.model, job = S.mapCount = { name, text: "asking the service", stop: new AbortController() }, tell = (text) => { job.text = text; const el = $("map-count-text"); if (el) el.textContent = text; };
  job.done = (async () => {
    const extent = await askService(ref.address, mapIo, ref.kind).then((s) => s.layers.find((l) => l.layer === ref.layer)?.area).catch(() => null), area = given ?? extent;
    if (!area) throw new Error("the service does not say which area this layer covers; give west, south, east and north");
    const kept = keptOf(ref), o = await makeOverview(ref, area, mapIo, { signal: job.stop.signal, extent, kept, onPart: (n, of, rows) => tell(of ? `${n.toLocaleString("en")} of ${of.toLocaleString("en")} parts of the map` : `${rows.toLocaleString("en")} areas`) });
    await kept?.save();
    if (S.model !== model && S.model?.id !== model.id) throw new Error("another model was opened meanwhile");
    if (overviewKey(S.model.data?.[name]?.map_service ?? {}) !== o.key) throw new Error("the layer was changed meanwhile");
    S.model.data[name] = { ...S.model.data[name], overview: o }; changedMap();
    log("INFO", "map", `'${name}' is counted beforehand (${(o.gz.length / 1e6).toFixed(1)} MB in the model)`);
    toast(`${e.title || name}: counted. Save the model to keep it.`);
  })().catch((err) => { if (err.name === "AbortError") { log("INFO", "map", `Counting '${name}' was stopped; what was read is remembered`); return keptOf(ref)?.save(); } log("ERROR", "map", `Counting '${name}': ${err.message}`); toast(`${e.title || name}: ${err.message}`); })
    .finally(() => { if (S.mapCount === job) S.mapCount = null; if (current() === "data") renderData(); });
  if (current() === "data") renderData();
  return { ok: true, name, text: "Counting has started and goes on while you work; read_dataset tells how far it is. A country at squares of 10 metres takes about half an hour." };
}
function changedMap() { S.dirty = true; dataChanged(); remember(); if (current() === "data") renderData(); }
function mapCountText(name) {
  const e = S.model.data?.[name], o = e?.overview;
  if (!e?.map_service || e.map_service.kind === "wms") return "";
  return S.mapCount?.name === name ? `Being counted for large areas now: ${S.mapCount.text}.` : fits(e.map_service, o) ? `Counted beforehand for large areas on ${o.made}; a small area is read from the service itself.` : o ? "The counts made beforehand are of other classes or columns and are not used; count again (prepare_map_overview)." : "Not counted beforehand: a large area is read from the service part by part (prepare_map_overview makes it quick).";
}
function mapCountBar(d) {
  const e = S.model.data?.[d.name];
  if (!e?.map_service || e.map_service.kind === "wms") return "";
  return S.mapCount?.name === d.name ? `<span class="sep"></span><span class="small">Counting: <span id="map-count-text">${esc(S.mapCount.text)}</span></span><button id="map-count-stop">Stop</button>`
    : `<span class="sep"></span><button id="map-count" data-name="${esc(d.name)}" title="${esc(mapCountText(d.name).replace(/ \(prepare_map_overview[^)]*\)/, ""))} Counting a country can take half an hour; you can go on working.">${e.overview ? "Count large areas again" : "Count large areas beforehand"}</button>${e.overview ? `<span class="small muted">counted on ${esc(e.overview.made)}</span><button id="map-count-off" data-name="${esc(d.name)}">Remove counts</button>` : ""}`;
}
document.addEventListener("click", (ev) => {
  const b = ev.target.closest?.("#map-count, #map-count-off, #map-count-stop"), id = b?.id, name = b?.dataset.name;
  if (!id) return;
  try { if (id === "map-count-stop") S.mapCount?.stop.abort(); else countMap({ name, remove: id === "map-count-off" }); } catch (e) { toast(e.message); }
});
// ---- are there newer figures than the local copy? (owner, 2026-12-22; source-version.js)
const isMade = (url) => isCbs(url) || isJsonStat(url) || isPaged(url) || isWorldBank(url) || isOwid(url) || isOpenData(url) || isMap(url); // answers turned into one file in this page
const canMake = (url) => isMade(url) || isSdmx(url);
const makerOf = (url) => (isMap(url) ? hostOf(url) : isOpenData(url) ? OPEN_SOURCES[openRefOf(url)?.source]?.name ?? hostOf(url) : isWorldBank(url) ? "the World Bank" : isOwid(url) ? "Our World in Data" : isJsonStat(url) ? JSONSTAT_OFFICES[jsRefOf(url).office].name : isCbs(url) ? "CBS" : hostOf(url));
const copyDate = (entry) => new Date(entry.storedAt ?? 0).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" });
// What a source says about its columns goes with the data entry (column-names.js). Reading data
// is no change of the model, as with the statistics of its columns (profileSource).
function noteNames(d, titles, opt = {}) {
  const e = S.model.data?.[d.name];
  if (!e || !titles || (d.url && e.source !== d.url) || !keepSourceNames(e, titles, opt)) return false;
  log("INFO", "data", `Readable names of columns of '${d.name}' taken from the description of its source.`);
  if (S.dirty) remember(true);
  return true;
}
// The whole answer of a source as one file: {file, rows, version}.
const TITLES = new Map(); // address -> what the source said about its columns, until its copy is stored
async function makeFile(d, onTitles = (titles) => { if (titles) TITLES.set(d.url, titles); noteNames(d, titles); }) {
  const url = d.url;
  if (!isMade(url)) {
    const once = async () => { const r = await fetchSource(url); if (!r.ok) throw Object.assign(new Error(explainFetch(null, { url, status: r.status }).message), { kind: "http" }); return r.blob(); };
    const blob = await once().catch(async (err) => { if (err.kind !== "blocked") throw err; await new Promise((r) => setTimeout(r, 1500)); return once(); }); // offices drop a connection now and then
    return { file: new File([blob], `${d.name}.csv`, { type: blob.type }), rows: null, version: null };
  }
  if (isMap(url)) {
    const say = (text) => { S.sourceAnswered?.(); prepBar(`Reading ${d.title || d.name} · ${text}`); };
    const x = await mapCsv(url, { signal: S.runStop?.signal, onPart: (n, of, rows) => say(of ? `${n} of ${of} parts of the map` : `page ${n}, ${rows.toLocaleString("en")} areas`) });
    return { file: new File([x.csv], `${d.name}.csv`, { type: "text/csv" }), rows: x.rows, version: x.version };
  }
  if (isOpenData(url)) {
    const x = await openFetchCsv(url, openIo);
    onTitles(x.titles);
    return { file: new File([x.csv], `${d.name}.csv`, { type: "text/csv" }), rows: x.rows, version: x.version };
  }
  const js = isJsonStat(url) ? jsRefOf(url) : null, wb = isWorldBank(url);
  const got = isPaged(url) ? await fetchPages(url, getSourceJSON, { onPage: (n, rows) => { $("run-state").textContent = `fetching ${d.name}: page ${n}, ${rows.toLocaleString("en")} records`; prepBar(`Fetching ${d.title || d.name} · page ${n}, ${rows.toLocaleString("en")} records`); } }).then((x) => ({ csv: x.json, rows: x.rows, version: null, name: `${d.name}.json`, type: "application/json" }))
    : js ? await openIo.json(url.split("#")[0]).then((x) => { const r = jsToCsv(x); return { ...r, version: r.version ? `jsonstat:${js.office}:${js.table}:${r.version}` : null }; })
      : wb ? await wbFetchCsv(url, openIo.json) : isOwid(url) ? await owidFetchCsv(url, openIo.text, openIo.json).then((x) => ({ ...x, name: `${owidRefOf(url).chart}.csv` })) : await cbsFetchCsv(url, cbsJSON);
  onTitles(got.titles);
  return { file: new File([got.csv], got.name ?? `${wb ? wbRefOf(url).indicator : (js ?? cbsRefOf(url)).table}.csv`, { type: got.type ?? "text/csv" }), rows: got.rows, version: got.version };
}
// How a source is asked for the version of its figures: a function that gives the
// fingerprint, or null for a source that states none.
function statedVersion(url) {
  if (parkedSource(url)) return async () => { throw new Error(parkedText(parkedSource(url).name)); };
  if (isCbs(url)) return async () => { const { table } = cbsRefOf(url), r = await fetchSource(cbsVersionUrl(table)), v = r.ok ? (await r.json()).value?.[0]?.Version : null; return v ? `cbs:${table}:${v}` : ""; };
  if (isWorldBank(url)) return async () => { const { indicator, database } = wbRefOf(url); return wbVersionOf(indicator, wbAnswerOf(await getSourceJSON(wbVersionUrl(indicator, database)))[0]); };
  if (isOwid(url)) return async () => { const ref = owidRefOf(url); return owidMetaOf(ref, await getSourceJSON(owidMetadataUrl(ref))).version; };
  if (isJsonStat(url)) return async () => { const { office, table } = jsRefOf(url), v = jsTableOf(office, await getSourceJSON(jsMetadataUrl(office, table))).updated; return v ? `jsonstat:${office}:${table}:${v}` : ""; };
  if (isOpenData(url)) return statesVersion(url) ? () => openVersionOf(url, openIo) : null;
  const q = versionRequest(url);
  // One dataflow serves many keys and runs: asked once per quarter of an hour.
  return q && (async () => {
    const seen = (S.versionSeen ??= {})[q.url];
    if (seen && Date.now() - seen.at < SEEN_MS) return seen.version;
    const r = await fetchSource(q.url, { headers: { Accept: q.accept } });
    if (!r.ok) throw new Error(explainFetch(null, { url: q.url, status: r.status }).message);
    const version = q.read(await r.text());
    S.versionSeen[q.url] = { at: Date.now(), version };
    return version;
  });
}
// The stated version, or that of the local copy when the source does not say it in time.
async function versionNow(d, cached, ask, quiet, fresh = false, kept = null) {
  let why = "";
  try {
    const got = await within(ask(), CHECK_MS);
    if (got.value) return { fingerprint: got.value };
    why = got.late ? "it did not answer in time" : "it stated no version";
  } catch (err) {
    if (err.kind === "not_allowed" || (!cached?.stored && err.kind === "offline")) throw new Error(`data '${d.name}': ${err.message}`);
    why = err.message;
  }
  if (!cached?.stored) return {};
  if (fresh) throw new Error(`data '${d.name}': the source could not be asked for newer figures (${why.replace(/\.$/, "")})`);
  kept?.(d, why, cached);
  if (!quiet) log("INFO", "data", `'${d.name}' could not be checked for newer figures (${why.replace(/\.$/, "")}); the local copy of ${copyDate(cached)} is used.`);
  return { fingerprint: cached.fingerprint };
}
// A second answer of a source, fetched next to the local copy: {file}, {late: true} when it
// takes too long (it is kept and used by a next run), or {error}. Not tried again within
// a quarter of an hour after a failure.
async function newerFile(d, patient = false, age = SEEN_MS) { // patient: a person asked for new figures and waits for them
  const jobs = (S.newer ??= {}), failed = (S.newerFailed ??= {})[d.url];
  if (failed && Date.now() - failed.at < Math.min(SEEN_MS, age)) return { error: failed.error };
  const waiting = !!jobs[d.url];
  jobs[d.url] ??= makeFile(d).then(({ file }) => ({ file, at: Date.now() }), (err) => ({ error: err.message, at: Date.now() }));
  const got = await within(jobs[d.url], patient ? SOURCE_IDLE_S * 1000 : waiting ? 50 : REFRESH_MS);
  if (got.late) return { late: true };
  delete jobs[d.url];
  if (Date.now() - got.value.at > Math.min(SEEN_MS, age)) return newerFile(d, patient, age); // an answer nobody used in time is asked for again
  if (got.value.error) S.newerFailed[d.url] = { at: Date.now(), error: got.value.error.replace(/\.$/, "") };
  return got.value;
}
async function putFile(d, file, fingerprint, keep) {
  const put = await S.cache.put(d.url, file, { fingerprint, keep, linger: true });
  if (!put.ok) throw new Error(`data '${d.name}': ${put.reason}`);
  await S.cache.noteTitles(d.url, TITLES.get(d.url));
  return put;
}
// A source that states no version: its answer is fetched again when the local copy is
// older than six hours, and the two are compared. The version is the hash of the answer.
async function versionByContent(d, e, cached, { quiet, keep, fresh = false, age, kept = null }) {
  if (!S.cache || !cached?.stored) return {};
  const sized = !canMake(d.url) && Number.isInteger(e.bytes); // the size counts for a file, not for an answer made on request
  const mine = { fingerprint: cached.fingerprint, ...(sized ? { bytes: cached.bytes } : {}) };
  if (!fresh && !isOld(cached, Date.now(), age)) return mine;
  const got = await newerFile(d, fresh, age);
  if (!got.file) {
    if (fresh) throw new Error(`data '${d.name}': the source did not give its figures (${got.late ? "it is still answering; try again in a moment" : got.error})`);
    kept?.(d, got.late ? `${hostOf(d.url)} is still answering` : got.error, cached);
    if (!quiet) log("INFO", "data", `'${d.name}' could not be checked for newer figures (${got.late ? `${hostOf(d.url)} is still answering; a next run uses its answer` : got.error}); the local copy of ${copyDate(cached)} is used.`);
    return mine;
  }
  const old = await S.cache.file(d.url), hash = async (f) => `sha256:${await sha256Hex(await f.text())}`;
  const fingerprint = await hash(got.file);
  if (old && (await hash(old)) === fingerprint) { await S.cache.checked(d.url); return mine; }
  if (!e.fingerprint) log("WARN", "data", `Data '${d.name}' has changed at its source since the local copy of ${copyDate(cached)}. The new version is used; results can differ from earlier runs.`);
  await putFile(d, got.file, fingerprint, keep);
  return { fingerprint, ...(sized ? { bytes: got.file.size } : {}) };
}

// Check every data source a workflow reads before it runs, and find local
// copies. A source whose version changed is used anyway, with a warning, and
// the model's reference is updated (owner's rule). Returns {files} for the
// pool: refs path -> File. Throws when a remote source cannot be reached.
const SOURCE_IDLE_S = 90;
// A source made in this page (CBS, JSON-stat, the World Bank, Our World in Data, paged
// JSON, open data) asks its host one or more times: it is given up when no answer came
// for SOURCE_IDLE_S seconds, as a copied file is, or when the run is stopped (owner, 2026-12-22).
function quietLimit(work, d) {
  return new Promise((resolve, reject) => {
    let idle;
    const fail = () => reject(new Error(`${hostOf(d.url)} sent no answer for ${SOURCE_IDLE_S} seconds. The service is probably busy or down; try again later.`));
    const poke = () => { clearTimeout(idle); idle = setTimeout(fail, SOURCE_IDLE_S * 1000); };
    const end = () => { clearTimeout(idle); if (S.sourceAnswered === poke) S.sourceAnswered = null; };
    poke();
    S.sourceAnswered = poke;
    work.then((v) => { end(); resolve(v); }, (e) => { end(); reject(e); });
  });
}
// The version found at the source is noted in the open model, but looking at data or running is no
// change of the model (owner, 2026-12-22: whoever had only run an example kept that copy as unsaved
// work, also after the example was repaired). It goes into the file on a save or with a real change.
// own: {data, sets}: other sources than those of the model, asked for anew (refresh a stored table);
// the references of the model stay as they are, and an old copy is never taken for new figures.
// age: how old (ms) a local copy of a source without a version may be (a model that refreshes itself, ADR-0050).
// stale: the sources of which an older copy was used, because the source gave no answer.
async function prepareRun(wf, { quiet = false, own = null, age } = {}) {
  const fromSource = !!own;
  const files = {}, later = [], stale = [];
  const kept = (d, why, entry) => stale.push({ name: d.title || d.name, why: String(why).replace(/\.$/, ""), copy_of: entry ? copyDate(entry) : "" });
  // A large file without a version is copied again in blocks; the small ones are compared (versionByContent).
  const expire = async (d, cached) => { if (age === undefined || !isOld(cached, Date.now(), age)) return false; await S.cache.drop(d.url); return true; };
  let expired = false;
  const fresh = httpDatasetResolver(WORKSPACE.href); // no memory: sees a re-made file
  const sets = own?.sets ?? S.datasets, entries = () => own?.data ?? S.model.data;
  const keep = new Set([...S.datasets, ...(own?.sets ?? [])].filter((d) => d.url).map((d) => d.url));
  let changed = false;
  const reads = wf.steps.filter((x) => x.params?.path && sets.some((y) => y.path === x.params.path && entries()[y.name]));
  for (const step of wf.steps) {
    const p = step.params?.path;
    if (!p) continue;
    const d = sets.find((x) => x.path === p);
    const e = d && entries()[d.name];
    if (!e) continue;
    const say = (what) => prepBar(`Data ${reads.indexOf(step) + 1} of ${reads.length} · ${d.title || d.name} · ${what}`);
    say(d.url && !isUpload(d.url) ? `asking ${hostOf(d.url)} for the version of its figures` : "checking the file");
    if (isUpload(d.url)) { // a file added from the person's computer: only its copy in this browser
      const f = await S.cache?.file(d.url);
      if (!f) throw Object.assign(new Error(`data '${d.name}': ${String(d.url).slice(7)} was added from another computer or browser. Add it again: Data page, '${d.name}', Use a downloaded file.`), { kind: "upload_missing" });
      files[p] = f;
      continue;
    }
    let now;
    expired = false;
    if (d.url) {
      if (canMake(d.url)) delete e.bytes; // an answer made on request has no size to compare
      // A statistical API (SDMX) answers on request: no HEAD, its local copy is its version.
      // A HEAD that the host does not allow (no CORS) falls back on the local copy, or on the GET below.
      const cached = S.cache?.entry(d.url);
      const ask = statedVersion(d.url);
      if (ask) now = await versionNow(d, cached, ask, quiet, fromSource, kept);
      else if (isSdmx(d.url) || isPaged(d.url) || isOpenData(d.url) || isMap(d.url)) now = await versionByContent(d, e, cached, { quiet, keep, fresh: fromSource, age, kept }); // the ECB, OData, paged JSON and some of open-data.js state no version
      else {
        try {
          const r = await fetchSource(d.url, { method: "HEAD" });
          if (!r.ok) throw Object.assign(new Error(`data '${d.name}': ${explainFetch(null, { url: d.url, status: r.status }).message}`), { kind: "http" });
          now = { fingerprint: versionOf(r.headers), bytes: Number(r.headers.get("Content-Length")) };
          if (!Number.isFinite(now.bytes)) delete now.bytes;
          if (!now.fingerprint && cached?.stored && cached.bytes <= SMALL_BYTES) now = await versionByContent(d, e, cached, { quiet, keep, fresh: fromSource, age, kept });
          else if (!now.fingerprint && cached?.stored) expired = await expire(d, cached);
        } catch (err) {
          if (err.kind === "http" || err.kind === "not_allowed") throw new Error(`data '${d.name}': ${err.message}`);
          if ((!cached?.stored || fromSource) && err.kind === "offline") throw new Error(`data '${d.name}': ${err.message}`);
          if (!quiet) log("INFO", "data", `'${d.name}': ${hostOf(d.url)} gives no version information to a web page; ${cached?.stored ? "the local copy is used" : "the whole file is fetched"}.`);
          now = cached?.stored ? (cached.bytes <= SMALL_BYTES || fromSource ? await versionByContent(d, e, cached, { quiet, keep, fresh: fromSource, age, kept }) : navigator.onLine && (expired = await expire(d, cached)) ? {} : { fingerprint: cached.fingerprint }) : {};
        }
      }
    } else {
      now = { fingerprint: await fresh(p) };
      if (/^unversioned:/.test(now.fingerprint)) now.bytes = Number(now.fingerprint.split(":").pop());
      if (!Number.isInteger(e.bytes)) delete now.bytes;
    }
    // A version recorded before the institute's own publication date was read (2026-12-22) says nothing about it.
    if (/^sdmx:/.test(now.fingerprint ?? "") && !/^sdmx:/.test(e.fingerprint ?? "")) delete e.fingerprint;
    const cmp = compareRef(d.name, e, now);
    if (cmp.state !== "same") {
      if (cmp.state === "changed") log("WARN", "data", cmp.message);
      else if (!quiet) log("INFO", "data", cmp.message);
      if (now.fingerprint) e.fingerprint = now.fingerprint;
      if (Number.isInteger(now.bytes)) e.bytes = now.bytes;
      changed = true;
    }
    if (!d.url) continue;
    wf.refs[p].fingerprint = refFingerprint(e);
    // No version and no copy to compare with: the run must not take the result it has for the same source.
    if (age !== undefined && !now.fingerprint && (expired || !S.cache)) wf.refs[p].fingerprint += `:asked-${Date.now()}`;
    if (untrusted(d) && !quiet) log("WARN", "data", `Data '${d.name}' comes from ${hostOf(d.url)}, which is not in app/data/trusted_hosts.json.`);
    if (!S.cache) { // no local copies (a model on another website): an answer that this page asks for in its own way or turns into a file goes to the run as it is
      if (canMake(d.url)) {
        say(`fetching from ${makerOf(d.url)}`);
        files[p] = (await quietLimit(makeFile(d), d).catch((err) => { throw Object.assign(new Error(`data '${d.name}': ${err.message}`), { blocked: err.kind === "blocked" ? d.name : undefined }); })).file;
      }
      continue;
    }
    const entry = S.cache.entry(d.url);
    if (entry?.stored && entry.fingerprint !== (e.fingerprint ?? "")) { // old version: replaced only once the new one is here
      if (canMake(d.url) || (e.bytes ?? entry.bytes) <= SMALL_BYTES) {
        say(`fetching the newer figures from ${hostOf(d.url)}`);
        const got = await newerFile(d, fromSource, age);
        if (got.file) await putFile(d, got.file, e.fingerprint ?? "", keep);
        else if (fromSource) throw new Error(`data '${d.name}': there are newer figures, but ${got.late ? "they have not arrived yet; try again in a moment" : `they could not be fetched (${got.error})`}`);
        else {
          e.fingerprint = entry.fingerprint;
          if (!canMake(d.url)) e.bytes = entry.bytes;
          wf.refs[p].fingerprint = refFingerprint(e);
          kept(d, got.late ? "its newer figures have not arrived yet" : got.error, entry);
          log("WARN", "data", `'${d.name}' has newer figures at its source, but ${got.late ? "they have not arrived yet; a next run uses them" : `they could not be fetched (${got.error})`}. This run uses the local copy of ${copyDate(entry)}.`);
        }
      } else await S.cache.drop(d.url);
    }
    const madeHere = isMade(d.url); // answers turned into one file in this page
    // One copy at a time, and never a file that another read is still writing: a read
    // started while it is being made waits first (it read a half-written CSV, "no
    // complete header line", in the wizard test of 2026-12-19).
    if (madeHere && S.cbsBusy?.[d.url]) await S.cbsBusy[d.url].catch(() => {});
    let f = await S.cache.file(d.url);
    if (!f && madeHere && S.cbsBusy?.[d.url]) { await S.cbsBusy[d.url].catch(() => {}); f = await S.cache.file(d.url); }
    if (!f && parkedSource(d.url)) throw new Error(`data '${d.name}': there is no local copy, and ${parkedText(parkedSource(d.url).name)}`);
    if (!f && madeHere) { // CBS (cbs.js), JSON-stat (jsonstat.js), the World Bank (worldbank.js), Our World in Data (owid.js) or another source (open-data.js): turned into one CSV here
      let done; (S.cbsBusy ??= {})[d.url] = new Promise((r) => (done = r));
      try {
      const who = makerOf(d.url);
      log("INFO", "data", `Fetching '${d.name}' from ${who}…`);
      say(`fetching from ${who}`);
      const got = await quietLimit(makeFile(d), d).catch((err) => { throw Object.assign(new Error(`data '${d.name}': ${err.message}`), { blocked: err.kind === "blocked" ? d.name : undefined }); });
      const put = await S.cache.put(d.url, got.file, { fingerprint: e.fingerprint || got.version || "", keep });
      if (!put.ok) throw new Error(`data '${d.name}': ${put.reason}`);
      await S.cache.noteTitles(d.url, TITLES.get(d.url));
      if (!e.fingerprint && put.fingerprint) { e.fingerprint = put.fingerprint; changed = true; }
      log("INFO", "data", `'${d.name}': ${got.rows.toLocaleString("en")} ${isPaged(d.url) ? "records" : isOpenData(d.url) || isMap(d.url) ? "rows" : "figures"} from ${who}, kept on this computer.`);
      f = await S.cache.file(d.url);
      } finally { done(); delete S.cbsBusy[d.url]; }
    }
    if (!f && sourceOfUrl(d.url) && !dataSourceOn(sourceOfUrl(d.url).id)) throw new Error(`data '${d.name}': there is no local copy, and ${offText([sourceOfUrl(d.url).name])}`);
    // A source made in this page (CBS, JSON-stat, paged) is never copied as it is: its raw
    // answer is no CSV (a JSON-stat answer copied whole gave "no complete header line").
    if (!f && !madeHere && ((e.bytes ?? Infinity) <= SMALL_BYTES || isSdmx(d.url) || !Number.isInteger(e.bytes))) {
      log("INFO", "data", `Copying '${d.name}'${Number.isInteger(e.bytes) ? ` (${fmtBytes(e.bytes)})` : ""} to this computer…`);
      say(`copying from ${hostOf(d.url)} to this computer`);
      await needHost(d.url).catch((err) => { throw new Error(`data '${d.name}': ${err.message}`); });
      const q = request(d.url);
      // A source that sends nothing for SOURCE_IDLE_S seconds is given up: the ECB, for one, at times
      // accepts a request and never answers, and the run waited for ever (owner, 2026-12-22).
      const ac = new AbortController();
      let idle;
      const poke = () => { clearTimeout(idle); idle = setTimeout(() => ac.abort(), SOURCE_IDLE_S * 1000); };
      poke();
      S.runStop?.signal.addEventListener("abort", () => ac.abort(), { once: true });
      const got = await S.cache.store(d.url, { fingerprint: e.fingerprint, bytes: isSdmx(d.url) ? undefined : e.bytes, keep, fetchURL: q.url, init: { ...q.init, signal: ac.signal }, onProgress: poke, ...(isSdmx(d.url) ? { through: (ask) => askSdmx(ask, { url: d.url, onWait: poke }) } : {}), stated: /^sdmx:/.test(e.fingerprint ?? "") })
        .finally(() => clearTimeout(idle));
      if (!got.ok && ac.signal.aborted) throw Object.assign(new Error(`data '${d.name}': ${hostOf(d.url)} sent no answer for ${SOURCE_IDLE_S} seconds. The service is probably busy or down; try again later.`), { blocked: d.name });
      if (!got.ok && got.network) {
        const x = explainFetch(null, { url: d.url, online: navigator.onLine });
        throw Object.assign(new Error(`data '${d.name}': ${x.message}`), { blocked: d.name });
      }
      if (!got.ok && got.status) throw new Error(`data '${d.name}': ${explainFetch(null, { url: d.url, status: got.status }).message}`);
      got.evicted?.forEach((u) => log("INFO", "data", `Removed the local copy of ${u.split("/").pop()} to make room (least recently used).`));
      if (got.ok) f = await S.cache.file(d.url);
      else log("WARN", "data", `'${d.name}' is read remotely: ${got.reason}`);
    }
    if (f) files[p] = f;
    else later.push({ d, e });
  }
  if (changed && !own) dataChanged();
  if (changed && !own && S.dirty) remember(); // unsaved work keeps the version with it
  return { files, later, keep, stale };
}
// After a run that read big sets remotely: copy them in the background.
function cacheLater(later, keep) {
  for (const { d, e } of later) {
    if (!S.cache) return;
    S.cache.store(d.url, { fingerprint: e.fingerprint, bytes: e.bytes, keep, fetchURL: request(d.url).url, init: request(d.url).init }).then((got) => {
      got.evicted?.forEach((u) => log("INFO", "data", `Removed the local copy of ${u.split("/").pop()} to make room (least recently used).`));
      log(got.ok ? "INFO" : "WARN", "data", got.ok ? `'${d.name}' (${fmtBytes(got.bytes)}) is now on this computer; next runs read it locally.` : `'${d.name}' stays remote: ${got.reason}`);
      renderDataBlock();
      if (current() === "data") renderData();
    });
  }
}
const shortTitle = (d) => (d.title || d.id).replace(/^CBS\s+/, "CBS ").replace(/,\s*(converted|household).*/i, "");

function stepStatusDot(kind, id) {
  const st = S.stepState[kind][id];
  return `<span class="dot ${st === "run" ? "run" : st === "done" ? "done" : st === "cache" ? "cache" : st === "err" ? "err" : ""}"></span>`;
}
// Rows and columns of a step result; a step with several results (World3
// sectors) shows how many results and the rows of each.
function multiOut(kind, id) {
  const s = wfOf(kind).steps.find((x) => x.id === id);
  const outs = s ? outputsOf(s) : [];
  const t = outs.length > 1 ? S.results[kind]?.tables?.[`${id}.${outs[0]}`] : null;
  return t ? { n: outs.length, rows: t.num_rows } : null;
}
function stepRC(kind, id) {
  const mo = multiOut(kind, id);
  if (mo) return `<span class="rc" title="${mo.n} results of ${fmt.format(mo.rows)} rows each">${mo.n} × ${compact(mo.rows)}</span>`;
  const sm = S.results[kind]?.samples?.[id];
  return sm ? `<span class="rc" title="rows · columns of the output">${compact(sm.num_rows)} · ${sm.columns.length}</span>` : "";
}
function renderOverviewFlow() {
  const kind = S.tab;
  const wf = wfOf(kind);
  const byId = Object.fromEntries(wf.steps.map((s) => [s.id, s]));
  const changed = kind === "analysis" ? changedSteps() : new Set();
  $("ov-flow").innerHTML = groupedRows(wf.steps).map((row) => {
    const items = row.map((id) => {
      if (typeof id !== "string") return groupBox(kind, id, (sid) => vstepHTML(kind, byId, changed, sid), "v");
      return vstepHTML(kind, byId, changed, id);
    }).join("");
    return row.length > 1 ? `<div class="vpar">${items}</div>` : items;
  }).join("") + (kind === "analysis" ? `<button class="small" id="ov-run-analysis">▶ Run analysis</button>` : "");
  wireGroups($("ov-flow"), kind, renderOverviewFlow);
  for (const el of $("ov-flow").querySelectorAll(".vstep")) {
    el.onclick = () => { S.sel[kind] = el.dataset.step; location.hash = kind === "analysis" ? "#analysis" : "#pipeline"; };
    el.onmouseenter = () => hoverStep(el.dataset.step, true);
    el.onmouseleave = () => hoverStep(null, false);
  }
  $("ov-run-analysis")?.addEventListener("click", () => runPipeline("analysis"));
  overviewTail(kind, changed);
}
function vstepHTML(kind, byId, changed, id) {
  const sec = sectorsOf(byId[id]);
  return `<div class="vstep${sec ? " group" : ""}${changed.has(id) ? " changed" : ""}${S.sel[kind] === id ? " sel" : ""}" data-step="${esc(id)}">${stepStatusDot(kind, id)}${errSign(kind, id)}${warnSign(byId[id])}${esc(stepLabel(byId[id]))}${stepRC(kind, id)}${sec ? `<div class="sectors">${sec.map((x) => `<span>${esc(cap(x))}</span>`).join("")}</div>` : ""}</div>`;
}
// A group of steps (SPEC-002 §12) as one collapsible block. Closed: a header
// with the combined status and one chip per step; open: the steps themselves.
const groupKey = (kind, g) => `${kind}:${g}`;
function groupBox(kind, item, inner, cls) {
  const key = groupKey(kind, item.group), open = S.openGroups?.has(key);
  const st = groupState(item.ids.map((id) => S.stepState[kind][id]));
  const sel = item.ids.includes(S.sel[kind]);
  const chips = item.ids.map((id) => `<button data-gstep="${esc(id)}" class="${S.sel[kind] === id ? "on" : ""}" title="${esc(stepLabel(wfOf(kind).steps.find((s) => s.id === id)))}">${stepStatusDot(kind, id)}${esc(stepLabel(wfOf(kind).steps.find((s) => s.id === id)))}</button>`).join("");
  return `<div class="${cls}group${open ? " open" : ""}${sel ? " sel" : ""}" data-group="${esc(item.group)}">
    <div class="ghead" data-gtoggle="${esc(item.group)}" title="${open ? "Close" : "Open"} the ${item.ids.length} steps of ${esc(item.group)}"><span class="dot ${st}"></span><b>${esc(item.group)}</b><span class="muted small">${item.ids.length} steps</span><span class="gtog">${open ? "▾" : "▸"}</span></div>
    ${open ? `<div class="gbody">${item.ids.map(inner).join("")}</div>` : `<div class="gchips">${chips}</div>`}</div>`;
}
function wireGroups(root, kind, redraw) {
  root.querySelectorAll("[data-gtoggle]").forEach((h) => (h.onclick = (e) => {
    e.stopPropagation();
    S.openGroups ??= new Set();
    const k = groupKey(kind, h.dataset.gtoggle);
    if (S.openGroups.has(k)) S.openGroups.delete(k); else S.openGroups.add(k);
    redraw(kind);
    if (redraw === renderOverviewFlow) requestAnimationFrame(drawLinks);
  }));
  root.querySelectorAll("[data-gstep]").forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    S.sel[kind] = b.dataset.gstep;
    S.openGroups ??= new Set();
    S.openGroups.add(groupKey(kind, b.closest("[data-group]").dataset.group)); // show the step where you go
    if (redraw === renderOverviewFlow) location.hash = kind === "analysis" ? "#analysis" : "#pipeline";
    else { S.pending = null; drawGraph(kind); drawInspector(kind); }
  }));
}
function overviewTail(kind, changed) {
  const n = changed.size;
  $("tab-analysis").hidden = S.model.analyses[0].origin !== "question"; // only an answer has a pipeline of its own to show (owner, 2026-12-20)
  $("tab-analysis").innerHTML = `${S.model.analyses[0].origin === "question" ? "Answer pipeline" : "Try-out pipeline"} <span class="orig" title="${S.model.analyses[0].origin === "question" ? "made from a question" : "built by hand"}">${S.model.analyses[0].origin === "question" ? "✦" : "✎"}</span>${n ? ` <span class="chg">${n} change${n > 1 ? "s" : ""}</span>` : ""}`;
  document.querySelectorAll(".ptabs a[data-pt]").forEach((t) => t.classList.toggle("on", t.dataset.pt === kind));
  $("pipe-x").href = kind === "analysis" ? "#analysis" : "#pipeline";
}
document.querySelectorAll(".ptabs a[data-pt]").forEach((t) => (t.onclick = () => { S.tab = t.dataset.pt; renderDataBlock(); renderOverviewFlow(); requestAnimationFrame(drawLinks); }));

function changedSteps() {
  const a = Object.fromEntries(S.model.pipeline.steps.map((s) => [s.id, JSON.stringify([s.module, s.version, s.inputs, s.params])]));
  return new Set(S.model.analyses[0].pipeline.steps.filter((s) => a[s.id] !== JSON.stringify([s.module, s.version, s.inputs, s.params])).map((s) => s.id));
}

// ------------------------------------------------------------ data in use: blue, line, fade (ADR-0018)
const FADE_MS = 10000;
const use = { active: new Set(), usedAt: {}, ran: new Set(), clock: 0, on: false, last: null, hover: [] };
function readsOf(stepId) { return readsMap(S.tab)[stepId] ?? []; }
function setActive(stepIds) {
  const prev = use.active;
  use.active = new Set(stepIds.flatMap((id) => readsOf(id)));
  for (const d of prev) if (!use.active.has(d)) use.usedAt[d] = use.clock;
  for (const d of use.active) { use.ran.add(d); delete use.usedAt[d]; }
  use.activeSteps = stepIds;
  paintData();
  drawLinks();
  const el = document.querySelector(`#ov-data .ds[data-ds="${CSS.escape([...use.active][0] ?? "")}"]`);
  el?.scrollIntoView({ block: "nearest" });
}
function paintData() {
  for (const el of document.querySelectorAll("#ov-data .ds")) {
    const d = el.dataset.ds;
    el.classList.toggle("inuse", use.active.has(d));
    el.classList.toggle("ranused", use.ran.has(d));
    if (use.active.has(d)) { el.style.background = ""; el.style.color = ""; continue; }
    const at = use.usedAt[d];
    const a = at === undefined ? 0 : Math.max(0, 1 - (use.clock - at) / FADE_MS);
    el.style.background = a > 0 ? `color-mix(in srgb, var(--use) ${Math.round(a * 70)}%, var(--panel))` : "";
    el.style.color = a > 0.55 ? "#fff" : "";
  }
}
function fadeFrame(ts) {
  if (use.last !== null && use.on) use.clock += ts - use.last;
  use.last = ts;
  if (Object.keys(use.usedAt).length) paintData();
  if (!S.running && !use.active.size && Object.values(use.usedAt).every((t) => use.clock - t > FADE_MS)) use.on = false;
  requestAnimationFrame(fadeFrame);
}
requestAnimationFrame(fadeFrame);

function drawLinks() {
  const svg = $("links"), box = $("ovcols");
  if (!svg || !box.offsetParent) return;
  const b = box.getBoundingClientRect();
  let out = "";
  const pair = (d, st, cls) => {
    const de = document.querySelector(`#ov-data .ds[data-ds="${CSS.escape(d)}"]`);
    const se = document.querySelector(`#ov-flow .vstep[data-step="${CSS.escape(st)}"]`);
    if (!de || !se) return;
    const r1 = de.getBoundingClientRect(), r2 = se.getBoundingClientRect();
    if (r1.height === 0 || r2.height === 0) return;
    const x1 = r1.right - b.left, y1 = r1.top + r1.height / 2 - b.top, x2 = r2.left - b.left, y2 = r2.top + r2.height / 2 - b.top;
    const dx = Math.max(30, (x2 - x1) / 2);
    out += `<path class="${cls}" d="M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}"/><circle cx="${x2}" cy="${y2}" r="3"/>`;
  };
  for (const st of use.activeSteps ?? []) for (const d of readsOf(st)) pair(d, st, "");
  for (const [d, st] of use.hover) pair(d, st, "hover");
  svg.innerHTML = out;
}
window.addEventListener("resize", () => requestAnimationFrame(drawLinks));
document.addEventListener("scroll", () => requestAnimationFrame(drawLinks), true);
function hoverStep(id, on) {
  document.querySelectorAll(".hl").forEach((e) => e.classList.remove("hl"));
  use.hover = on ? readsOf(id).map((d) => [d, id]) : [];
  if (on) { document.querySelector(`#ov-flow .vstep[data-step="${CSS.escape(id)}"]`)?.classList.add("hl"); use.hover.forEach(([d]) => document.querySelector(`#ov-data .ds[data-ds="${CSS.escape(d)}"]`)?.classList.add("hl")); }
  drawLinks();
}
function hoverData(d, on) {
  document.querySelectorAll(".hl").forEach((e) => e.classList.remove("hl"));
  const m = readsMap(S.tab);
  use.hover = on ? Object.keys(m).filter((st) => m[st].includes(d)).map((st) => [d, st]) : [];
  if (on) { document.querySelector(`#ov-data .ds[data-ds="${CSS.escape(d)}"]`)?.classList.add("hl"); use.hover.forEach(([, st]) => document.querySelector(`#ov-flow .vstep[data-step="${CSS.escape(st)}"]`)?.classList.add("hl")); }
  drawLinks();
}

// ------------------------------------------------------------ running
const NO_RUN = "This website shows the model without calculating.";
async function ensurePool() {
  if (S.pool) return S.pool;
  if (embed.options?.run === "off") throw new Error(NO_RUN);
  const most = workerCount({ cores: navigator.hardwareConcurrency, deviceMemoryGB: navigator.deviceMemory, handheld: isHandheld(devicePlatform()) }), size = embed.on ? Math.min(2, most) : most; // a website may show several models
  const made = await createPool({ indexURL: config.indexURL, size, onLog: (t) => log("INFO", "workers", t) });
  S.pool = made.pool;
  log("INFO", "pool", `${size} Worker(s): cores − 1 = ${Math.max(1, (navigator.hardwareConcurrency || 2) - 1)}, memory budget ${navigator.deviceMemory ? `${navigator.deviceMemory} GB reported` : "unknown"}, ${MB_PER_WORKER} MB per Worker (${made.kind})`);
  return S.pool;
}

// A20: a sensitivity analysis runs its model many times; with more than one worker
// the runs are split: every worker runs a share (params.part) and the gathered
// outcomes go back to the step (params.given_outcomes), which then computes the indices once.
function sensitivityRuns(p = {}) {
  const k = (p.constants ?? []).length, m = p.method ?? "morris", n = Number(p.samples ?? (m === "sobol" ? 256 : 10));
  return m === "sobol" ? n * (k + 2) : m === "morris" ? n * (k + 1) : 2 * k + 1;
}
async function splitRuns(wf, pool, prep) {
  const size = pool.stats?.().size ?? 1;
  for (const [i, s] of wf.steps.entries()) {
    if (s.module !== "sim.sensitivity" || s.params?.given_outcomes) continue;
    const total = sensitivityRuns(s.params);
    if (size < 2 || total < 40) continue;
    const parts = Math.min(size, 8), t0 = performance.now();
    const prefix = wf.steps.slice(0, i + 1);
    const replies = await Promise.all([...Array(parts).keys()].map((index) => pool.runWorkflow(JSON.stringify({ ...wf, steps: prefix.map((x) => (x === s ? { ...s, params: { ...s.params, part: { index, of: parts } } } : x)) }),
      { label: `${s.id} share ${index + 1}/${parts}`, files: prep.files, cache: false })));
    const ys = new Array(total).fill(null);
    for (const r of replies) {
      const tb = r?.tables?.[`${s.id}.runs`];
      if (!tb) throw new Error(`${s.id}: a share of the runs failed${r?.errors?.length ? `: ${r.errors[0]}` : ""}`);
      for (const row of tb.rows) ys[row[0] - 1] = row[1];
    }
    s.params = { ...s.params, given_outcomes: ys };
    log("INFO", "run", `${s.id}: ${total} runs split over ${parts} workers in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  }
}
// refresh: started by the clock of a model that refreshes itself, or by Refresh now (ADR-0050): it stays in the
// background, keeps the figures on show when it fails, and its cell takes the place of the one before.
async function runPipeline(kind, { into = null, auto = false, refresh = false } = {}) {
  if (S.auto && !auto && kind === "model") return S.auto; // the story is calculating as it opened: that is this run
  if (S.running) return;
  if (embed.options?.run === "off") { log("INFO", "run", NO_RUN); return; }
  if (!wfOf(kind)?.steps.length) { log("INFO", "run", "Nothing to run yet: add data and steps first."); return; }
  const probs = problemsOf(kind);
  if (Object.keys(probs).length) {
    for (const [id, ms] of Object.entries(probs)) ms.forEach((m) => log("ERROR", "check", `${id}: ${m}`));
    $("run-state").textContent = "pipeline has problems, not run";
    announce(`The ${kind} pipeline has problems and was not run.`);
    return;
  }
  // A run shows its progress in the notebook: in a work mode without the notebook in view,
  // the notebook sidebar opens (owner, 2026-12-20). Closing it again is remembered as before.
  if (!refresh && current() !== "overview" && current() !== "output" && !S.nbOpen && !embed.closed.has("output")) { S.nbOpen = true; route(); }
  await refreshCodeApprovals();
  const srcWf = JSON.stringify(stripPriv(wfOf(kind))); // kept with the run, for ↶ restore (owner, 2026-12-20)
  const wf = runnable(wfOf(kind), S.model, S.baseDir);
  delete wf.__defs;
  S.tab = kind; renderOverviewFlow(); renderDataBlock();
  const model = S.model, before = S.stepState[kind], st = S.stepState[kind] = {};
  wf.steps.forEach((s) => (st[s.id] = "waiting"));
  S.running = { kind, t0: performance.now() };
  const guard = stoppable();
  if (refresh) areaFiles.clear();
  use.ran = new Set(); use.usedAt = {}; use.on = true;
  runBusy(true);
  $("run-state").textContent = `running ${kind}…`;
  runBar({ text: S.pool ? "Preparing the run" : "Preparing the run · the first run loads Python", pct: 0 });
  refreshFlows();
  log("INFO", "run", `${kind} “${wf.title || wf.id}” started`);
  let reply, prep = null;
  try {
    const pool = await guard(ensurePool());
    prepBar("Preparing the run · checking the data sources");
    const sources = wf.steps.filter((s) => !s.inputs || !Object.keys(s.inputs).length).map((s) => s.id);
    prep = await guard(prepareRun(wf, { age: kind === "model" ? maxAge(storyUI.refreshMinutes()) ?? (refresh ? 0 : undefined) : undefined }).catch((err) => { throw Object.assign(err, { expected: true }); })); // a data source the run cannot read: its own message
    expectRun(kind, wf);
    S.runCompute = true;
    await guard(splitRuns(wf, pool, prep));
    reply = await guard(pool.runWorkflow(JSON.stringify(wf), {
      label: kind, files: prep.files,
      onEvent: (ev) => {
        if (ev.state === "running" || (ev.state === "progress" && !use.activeSteps?.length)) {
          sources.forEach((id) => (st[id] = "run"));
          wf.steps.filter((s) => !sources.includes(s.id)).forEach((s) => (st[s.id] = st[s.id] === "waiting" ? "run" : st[s.id]));
          setActive(sources);
          refreshFlows();
        }
        if (ev.state === "progress" && ev.info?.phase === "libraries") { $("run-state").textContent = `loading the statistics libraries (${ev.info.packages.join(", ")})…`; runBar({ text: `Loading the statistics libraries (${ev.info.packages.join(", ")})`, pct: 0 }); }
        if (ev.state === "progress" && ev.info?.step) runBarStep(wf, ev.info);
        if (ev.state === "progress" && ev.info?.step && ev.info.step !== use.activeSteps?.[0]) { setActive([ev.info.step]); }
      },
    }));
  } catch (e) {
    if (e.expected) reply = { errors: [e.message] };
    else { const x = reportError(e, `run ${kind}`); reply = { errors: [`${x.title}. ${x.fix}`] }; }
  }
  if (reply.errors && !reply.step && /MemoryError|out of memory/i.test(reply.errors.join(" "))) reportError(new Error(reply.errors.join("; ")), `run ${kind}`);
  const secs = (performance.now() - S.running.t0) / 1000;
  (S.runSecs ??= {})[kind] = secs;
  if (prep?.later?.length && !reply.errors) cacheLater(prep.later, prep.keep);
  setActive([]);
  const stopped = !!S.runStop?.signal.aborted;
  if (!stopped && !refresh) repairs.note(kind, JSON.parse(srcWf), reply);
  const fresh = refresh && !stopped && !reply.errors; // its picture changes at once, when everything is calculated: publish below
  if (kind === "model" && !into && !fresh) storyUI.ran({ fingerprint: reply.fingerprint, error: stopped ? null : reply.errors?.[0], stopped, stale: prep?.stale });
  S.running = null; S.runStop = null; S.runCompute = false;
  runBusy(false);
  if (refresh && reply.errors) S.stepState[kind] = before; // the figures of the run before stay on show
  runBar(reply.errors && !stopped && !refresh ? { text: `Run failed · ${reply.errors[0]}`, pct: 100, error: true } : null);
  if (stopped) {
    wf.steps.forEach((s) => (st[s.id] = st[s.id] === "run" ? "waiting" : st[s.id]));
    log("INFO", "run", `${kind} stopped after ${secs.toFixed(1)} s`);
    $("run-state").textContent = `${kind} stopped`;
    announce(`The ${kind} run is stopped.`);
  } else if (reply.errors) {
    wf.steps.forEach((s) => (st[s.id] = reply.step === s.id ? "err" : st[s.id] === "run" ? "waiting" : st[s.id]));
    if (!reply.step) wf.steps.forEach((s) => (st[s.id] = "err"));
    reply.errors.forEach((e) => log("ERROR", kind, e, reply.step ?? ""));
    $("run-state").textContent = `${kind} failed`;
    if (!refresh) announce(`${kind} run failed: ${reply.errors[0]}`);
  } else {
    wf.steps.forEach((s) => (st[s.id] = reply.from_cache ? "cache" : "done"));
    if (!fresh) S.results[kind] = reply;
    S.preview = null; S.previewError = null;
    learnColumns(kind, JSON.parse(srcWf), reply);
    if (!reply.from_cache) try { localStorage.setItem("qs.speeds", JSON.stringify(learnRates(speeds(), reply.report?.steps))); } catch { /* storage is full: no speeds kept */ }
    for (const s of reply.report?.steps ?? []) {
      if (s.info?.checkpoint === "hit") st[s.id] = "cache";
      log("INFO", "step", `${s.module} ${s.version} · ${fmtNum(s.rows_in ?? null)} → ${fmtNum(s.rows_out ?? null)} rows · ${(s.seconds ?? 0).toFixed(2)} s${s.info?.checkpoint === "hit" ? " · cache" : ""}`, s.id);
    }
    log("INFO", "run", `${kind} finished in ${secs.toFixed(1)} s${reply.from_cache ? " (from cache)" : ""}`);
    $("run-state").textContent = `${kind} done · ${secs.toFixed(1)} s`;
    if (!into && !refresh) announce(`${kind === "analysis" ? "Analysis" : "Model"} run finished in ${secs.toFixed(1)} seconds. The result is in the notebook.`);
  }
  const cell = stopped || (refresh && reply.errors) ? null : addCell(kind, wf, reply, secs, into, refresh); // a stopped run leaves no cell
  if (cell) { cell.wf = srcWf; cell.pipeline ??= kind; }
  S.ran = true;
  if (!S.dirty) keepLast(); // a run is no change: no draft, but the next start finds the model
  keepResults();
  if (!into && kind === "model" && !reply.errors) {
    const all = await runScenarios(cell);
    if (!refresh) thinkAlong(cell);
    else if (all && S.model === model && JSON.stringify(stripPriv(wfOf(kind))) === srcWf) publishRefresh(kind, reply, cell, prep?.stale);
    else S.stepState[kind] = before; // stopped halfway, or the model changed meanwhile: the picture stays as it was
  }
  if (kind === "model" && !into) storyUI.calculated();
  refreshFlows();
  renderDataBlock();
  renderMode(current());
}
// Before a run that will take more than a minute, the bar and the log say how long it will
// be, from the rows of the data and how fast the steps went on this computer before (A56).
const speeds = () => { try { return JSON.parse(localStorage.getItem("qs.speeds")) ?? {}; } catch { return {}; } };
function expectRun(kind, wf) {
  const data = modelDatasets(S.model, S.baseDir), rowsOf = (s) => data.find((d) => d.path === s.params?.path)?.rows ?? (s.module === "io.embedded_source" ? s.params?.rows?.length ?? 0 : null);
  const e = estimateRun(wf.steps, rowsOf, speeds(), sharesOf(S.results[kind]?.report?.steps));
  S.running.expected = e && e.seconds >= TELL_FROM ? e.seconds : null;
  if (!S.running.expected) return;
  const slowest = wf.steps.find((s) => s.id === e.steps.reduce((a, b) => (b.seconds > a.seconds ? b : a)).id);
  log("INFO", "run", `This run will take ${durationText(e.seconds)}, most of it in "${stepLabel(slowest)}". You can stop it with the button on the bar.`);
  runBar({ text: `This run will take ${durationText(e.seconds)}`, pct: 0 });
}
// Run model shows a bar under the command bar while it runs, as the language model
// does while it loads: "Step k of n · step", filled by the steps' own progress
// (rows read, simulation steps); scenarios follow as "Scenario k of m" (owner, 2026-12-21).
function runBar(p) {
  const el = $("run-bar");
  if (!el) return;
  if (!p?.prep) clearInterval(S.prepTick);
  // A failed run keeps the bar, in red, with its first error, until it is closed or the next run starts.
  el.classList.toggle("err", !!p?.error);
  el.title = p?.error ? p.text : "";
  let x = el.querySelector(".lbx");
  if (!x) { x = document.createElement("button"); x.className = "lbx"; x.type = "button"; el.prepend(x); }
  const stoppable = !!(p && !p.error && S.running && S.runStop && !S.runStop.signal.aborted);
  x.hidden = !p?.error && !stoppable;
  x.classList.toggle("stop", stoppable);
  x.textContent = p?.error ? "×" : "■ Stop";
  x.setAttribute("aria-label", p?.error ? "Close the message" : "Stop the run");
  x.onclick = () => (p?.error ? runBar(null) : stopRun());
  el.hidden = !p;
  S.runProgress = p ? p.text : null; // read_run tells the assistant how far a run is
  if (!p) { S.runPct = 0; return; }
  const pct = Math.max(0, Math.min(100, Math.round(p.pct)));
  el.querySelector(".lbtext").textContent = p.text;
  el.querySelector(".lbtrack i").style.width = `${pct}%`;
  el.querySelector(".lbtrack").setAttribute("aria-valuenow", String(pct));
}
// Before the steps run, each data source is checked and, when needed, fetched or
// copied (prepareRun): the bar says which source and what it waits for, with the
// seconds it has waited, so a slow or silent statistics office shows (owner, 2026-12-22).
function prepBar(what) {
  if (!S.running || S.running.kind === "scenarios") return;
  clearInterval(S.prepTick);
  const t0 = performance.now();
  const show = () => { const s = Math.round((performance.now() - t0) / 1000); runBar({ text: `${what}${s >= 3 ? ` · ${s} s` : ""}`, pct: 0, prep: true }); };
  show();
  S.prepTick = setInterval(show, 1000);
}
// A run can be stopped (owner, 2026-12-22): the button on the bar, /stop or the stop_run tool.
// Waiting for a data source ends at once; a step that computes ends by stopping the
// Workers, so the next run loads Python again.
function stoppable() {
  const ac = new AbortController();
  S.runStop = ac;
  S.runCompute = false;
  const stopped = new Promise((_, no) => ac.signal.addEventListener("abort", () => no(Object.assign(new Error("You stopped the run."), { expected: true, stopped: true })), { once: true }));
  stopped.catch(() => {});
  return (work) => Promise.race([work, stopped]);
}
function stopRun() {
  if (!S.running || !S.runStop) return { text: "No run is going." };
  if (S.runStop.signal.aborted) return { text: "The run is already stopping." };
  S.runStop.abort();
  if (S.runCompute && S.pool) { S.pool.stop(); log("INFO", "run", "Stopped: the Workers were stopped; the next run loads Python again."); }
  runBar({ text: "Stopping the run…", pct: S.runPct ?? 0 });
  return { text: "The run is stopped." };
}
function runBarStep(wf, info) {
  const n = wf.steps.length, i = wf.steps.findIndex((s) => s.id === info.step);
  if (i < 0) return;
  const of = (a, b) => (Number(b) > 0 ? Math.min(1, Number(a) / Number(b)) : 0);
  const frac = info.steps_total ? of(info.steps_done, info.steps_total) : info.bytes_total ? of(info.bytes_done, info.bytes_total) : 0;
  const pct = ((i + frac) / n) * 100;
  if (pct < (S.runPct ?? 0) && !(info.round > 1)) return; // a lazily read source reports after the steps that read it: the bar never goes back
  S.runPct = Math.max(pct, S.runPct ?? 0);
  runBar({ text: `Step ${i + 1} of ${n} · ${stepLabel(wf.steps[i])}${frac > 0 && frac < 1 ? ` · ${Math.round(frac * 100)}%` : ""}${info.round > 1 ? ` · round ${info.round}` : ""}${S.running?.expected ? ` · ${durationText(S.running.expected)} in all` : ""}`, pct: S.runPct });
}
// Run model is disabled while a run (or its scenarios) goes. A disabled button
// loses the focus to the page itself, so a keyboard or screen reader user
// would start over at the top: it gets the focus back when the run ends
// (NVDA, 2026-12-18).
function runBusy(on) {
  const b = $("btn-run");
  if (on) { if (document.activeElement === b) S.runFocus = true; b.disabled = true; return; }
  b.disabled = false;
  if (S.runFocus && (document.activeElement === document.body || !document.activeElement)) b.focus();
  S.runFocus = false;
}
$("btn-run").onclick = () => runPipeline(S.tab === "analysis" && current() === "analysis" ? "analysis" : "model");
function refreshFlows() {
  renderOverviewFlow();
  if (current() === "pipeline") renderPipelineMode("model");
  if (current() === "analysis") renderPipelineMode("analysis");
  requestAnimationFrame(drawLinks);
}

// ------------------------------------------------------------ notebook cells
function addCell(kind, wf, reply, secs, into = null, refresh = false) {
  const n = chat.nextN();
  const chartSteps = new Set(wf.steps.filter((s) => s.module === "viz.chart" || FILE_STEPS.has(s.module)).map((s) => s.id));
  const files = wf.steps.filter((s) => FILE_STEPS.has(s.module)).map((s) => exportFile(reply, s)).filter(Boolean);
  for (const f of files) FILES.set(`cell${n}:${f.step}`, f);
  const cell = {
    n, kind: "run", pipeline: kind, title: wf.title || wf.id, at: new Date().toTimeString().slice(0, 5), seconds: secs,
    from_cache: !!reply.from_cache, fingerprint: reply.fingerprint ?? reply.report?.fingerprint ?? "",
    errors: reply.errors ?? null,
    // Wide results (World3's 147 variables) and chart data stay out of the cell; charts keep their primary lines.
    // The last step's result comes first: that is what the pipeline is for.
    tables: Object.fromEntries(Object.entries(reply.tables ?? {}).sort(([a], [b]) => (b.startsWith(`${wf.steps.at(-1)?.id}.`) ? 1 : 0) - (a.startsWith(`${wf.steps.at(-1)?.id}.`) ? 1 : 0)).filter(([k, t]) => t.schema.length <= 40 && !chartSteps.has(k.split(".")[0]) && !k.endsWith(".dominance")).map(([k, t]) => [k, { columns: t.schema.map((f) => f.name), rows: t.rows.slice(0, 200), num_rows: t.num_rows }])),
    charts: [...chartSteps].map((id) => {
      const st = wf.steps.find((x) => x.id === id), t = reply.tables?.[`${id}.series`], lab = reply.tables?.[`${id}.labels`];
      if (!t) return null;
      const names = t.schema.map((f) => f.name), type = st.params?.type ?? "line";
      const cols = isCombo(type) ? Charts.columnsFor(type, names.slice(1), (st.params?.primary ?? []).filter((n) => names.includes(n))) : (st.params?.primary ?? []).filter((n) => names.includes(n));
      const aux = isCombo(type) ? Charts.auxColumns(type, st.params ?? {}, names, cols) : [];
      const idx = [0, ...cols.map((n) => names.indexOf(n)), ...aux.map((n) => names.indexOf(n))];
      const origins = chartOrigins(kind, `${id}.series`, [names[0], ...cols, ...aux]);
      return { step: id, title: st.params?.title ?? "", type, ...(Object.keys(origins).length ? { origins } : {}), ...(st.params?.chart_size ? { size: st.params.chart_size } : {}), x: names[0], cols, aux, params: comboParams(st.params),  sources: sourcesFor(wfOf(kind) ?? wf, S.model, id).filter((x) => x.licence || x.attribution), rows: t.rows.map((r) => idx.map((i) => r[i])), labels: (lab?.rows ?? []).filter((r) => cols.includes(r[0])) };
    }).filter(Boolean),
    // A distribution step (viz.distribution) is a chart too: its small tables go with the cell, so the
    // notebook draws it as the step panel does (release suite, 2026-12-20).
    dists: wf.steps.filter((st) => st.module === "viz.distribution" && reply.tables?.[`${st.id}.box`]).map((st) => ({ step: st.id, params: st.params ?? {}, origins: drawnOrigins(kind, st, st.params?.column),
      tables: Object.fromEntries(["histogram", "box", "density", "qq"].map((o) => [o, reply.tables[`${st.id}.${o}`]]).filter(([, t]) => t).map(([o, t]) => [o, { schema: t.schema, rows: t.rows.slice(0, 2000), num_rows: t.num_rows }])) })),
    // A map step (viz.map) is a picture too (owner, 2026-12-22), and so is a kanban board (viz.kanban, 2026-12-30: board and counts instead of map and classes).
    // after: how many of the charts above come before it in the pipeline. With moments the cell keeps the last one only; the rest is in the result (pictureNow).
    maps: wf.steps.filter((st) => reply.tables?.[`${st.id}.${{ "viz.map": "map", "viz.kanban": "board" }[st.module]}`]).map((st) => ({ step: st.id, title: (st.module === "viz.kanban" ? st.params?.heading : st.params?.title) || stepLabel(st), origins: drawnOrigins(kind, st, st.params?.value),
      after: wf.steps.slice(0, wf.steps.indexOf(st)).filter((x) => x.module === "viz.chart" && reply.tables?.[`${x.id}.series`]).length,
      params: Object.fromEntries((st.module === "viz.kanban" ? ["columns", "lanes", "note", "amount", "amount_unit", "moment", "chart_size"] : ["region", "value", "level", "area", "country", "year", "show", "group", "group_order", "latitude", "longitude", "sizes", "label", "hint", "moment", "hold", "chart_size"]).filter((k) => st.params?.[k] !== undefined).map((k) => [k, st.params[k]])),
      sources: sourcesFor(wfOf(kind) ?? wf, S.model, st.id).filter((x) => x.licence || x.attribution),
      ...(st.module === "viz.kanban" ? Moving.boardLast(reply.tables[`${st.id}.board`], reply.tables[`${st.id}.counts`], st.params)
        : { map: Moving.mapAt(reply.tables[`${st.id}.map`].rows, st.params), classes: reply.tables[`${st.id}.classes`]?.rows ?? [] }) })),
    dominance: domOf(reply),
    files: files.map(({ step, name, mime, bytes, rows }) => ({ step, name, mime, bytes, rows })), // the bytes stay in memory (FILES), not in the notebook
    runbook: wf.steps.filter((s) => s.show && s.show.what !== "off").map((s) => {
      const src = s.show.what === "input" ? readsFrom(s)[0] : s.id;
      const sm = reply.samples?.[src];
      return { step: s.id, label: stepLabel(s), what: s.show.what, sample: sm ? { columns: sm.columns, rows: sm.rows.slice(0, s.show.rows ?? 5), num_rows: sm.num_rows } : null };
    }),
  };
  if (into) { // a run made for a question lands in that question's cell
    const { n: _n, kind: _k, at: _a, ...rest } = cell;
    Object.assign(into, rest);
    saveNotebook();
    return into;
  }
  if (refresh) return Object.assign(cell, { refreshed: true }); // publishRefresh puts it in the notebook
  S.cells.unshift(cell);
  saveNotebook();
  renderNotebooks();
  showCell(n);
  return cell;
}
// The figures of a refresh take the place of the ones on show in one go, after the last scenario, so there
// is always a picture (owner, 2027-01-01). All refreshes share one cell: a dashboard that is open all day
// does not fill the notebook.
function publishRefresh(kind, reply, cell, stale) {
  for (const old of S.cells.filter((c) => c.refreshed)) for (const f of old.files ?? []) FILES.delete(`cell${old.n}:${f.step}`);
  S.cells = [cell, ...S.cells.filter((c) => !c.refreshed)];
  S.results[kind] = reply;
  storyUI.ran({ fingerprint: reply.fingerprint, stale });
  keepResults();
  saveNotebook();
  renderNotebooks();
}
// A column as a person reads it: its readable name, with the name of the column itself behind it.
const bothNames = (column, name) => (typeof name === "string" && name ? `${esc(name)}${name.includes(`(${column})`) ? "" : ` <span class="cname mono">${esc(column)}</span>`}` : esc(column));
// A year is written without a thousands mark: 2024, not 2,024. Also in a column such as Perioden_title of the CBS or first_year, when it holds a year.
const isYear = (column) => { const plain = rx("(?:^|\\s){time_col}$").test(column), wide = rx("(?:^|_|\\s){time_col}(?:s|n|en)?(?:_title|_label)?$").test(column); return (v) => v !== null && (plain || (wide && Number.isInteger(v) && v >= 1500 && v <= 2500)); };
function tableHTML(t, maxRows, names = {}) {
  const yr = t.columns.map(isYear);
  return `<div class="tblwrap" tabindex="0" role="region" aria-label="Table: ${esc(t.columns.slice(0, 4).join(", "))}"><table class="prev"><tr>${t.columns.map((c) => `<th>${bothNames(c, names[c])}</th>`).join("")}</tr>${t.rows.slice(0, maxRows).map((r) => `<tr>${r.map((v, k) => `<td>${yr[k]?.(v) ? esc(v) : fmtNum(v)}</td>`).join("")}</tr>`).join("")}</table></div>`;
}
// A cell made from a question keeps the question and the explanation in words.
// The link from an answer to the pipeline that computed it (owner, 2026-12-20: no separate
// Analysis page; the steps of the last answer open in Pipeline). Only the latest answer has
// its pipeline: an older question's was replaced by the next one.
// ↶ in the head of a run: puts back the pipeline that run used (owner, 2026-12-20). Only
// shown when the pipeline has changed since; one line says what changes, Undo reverts it.
function restoreBtn(c) {
  if (!c.wf || c.status) return "";
  const kind = c.pipeline === "analysis" ? "analysis" : "model";
  if (kind === "analysis" && (S.model.analyses[0].origin !== "question" || S.model.analyses[0].question !== c.question)) return "";
  return `<button class="cellrestore" data-restorepipe="${c.n}"${c.wf === JSON.stringify(stripPriv(wfOf(kind))) ? " hidden" : ""} title="Restore the pipeline of this run" aria-label="Restore the pipeline of run ${c.n}">↶</button>`;
}
// After any edit: show ↶ on the runs whose pipeline now differs (cheap, no re-render).
function syncRestoreBtns() {
  const now = { model: JSON.stringify(stripPriv(S.model.pipeline)), analysis: JSON.stringify(stripPriv(S.model.analyses[0].pipeline)) };
  document.querySelectorAll("[data-restorepipe]").forEach((b) => {
    const c = S.cells.find((x) => x.n === Number(b.dataset.restorepipe));
    b.hidden = !c?.wf || c.wf === now[c.pipeline === "analysis" ? "analysis" : "model"];
  });
}
function pipelineDiff(from, to) {
  const key = (s) => JSON.stringify([s.module, s.version, s.inputs, s.params, s.title]);
  const a = new Map(from.steps.map((s) => [s.id, key(s)])), b = new Map(to.steps.map((s) => [s.id, key(s)]));
  const changed = [...b].filter(([id, k]) => a.has(id) && a.get(id) !== k).length;
  const added = [...b.keys()].filter((id) => !a.has(id)).length, removed = [...a.keys()].filter((id) => !b.has(id)).length;
  const parts = [changed && `${changed} step(s) changed`, added && `${added} added`, removed && `${removed} removed`].filter(Boolean);
  return parts.join(", ") || (JSON.stringify(from) === JSON.stringify(to) ? "no change" : "settings changed");
}
function restoreRunPipeline(n) {
  const c = S.cells.find((x) => x.n === n);
  if (!c?.wf) return { ok: false, reason: `Cell ${n} has no pipeline kept with it (only runs since 2026-12-20 have).` };
  const kind = c.pipeline === "analysis" ? "analysis" : "model";
  const now = stripPriv(wfOf(kind)), then = JSON.parse(c.wf);
  const what = pipelineDiff(now, then);
  if (what === "no change") return { ok: true, changes: what };
  snapshot(kind);
  setWf(kind, then);
  afterEdit(kind);
  const msg = `Pipeline of run [${n}] restored: ${what}.`;
  log("INFO", "pipeline", msg);
  toast(msg, () => undo(kind));
  syncRestoreBtns();
  return { ok: true, changes: what };
}
function answerLink(c) {
  const a = S.model.analyses[0];
  if (c.status || !a?.pipeline?.steps?.length) return "";
  return c.question && a.origin === "question" && a.question === c.question ? `<a class="small anslink" href="#analysis">⇣ Pipeline of this answer</a>` : "";
}
function cellQA(c) {
  if (!c.question || c.kind === "ask") return "";
  const a = c.answer;
  return `<div class="qa">✦ <i>${esc(c.question)}</i>${a?.before ? `<div>${esc(a.before)}${a.after ? ` ${esc(a.after)}` : ""}${a.bad?.length ? ` <span class="muted">⚠ unchecked: ${esc(a.bad.join(", "))}</span>` : ""}</div>` : ""}</div>`;
}
// KPI tiles above a run (approved mockup, A4): per main charted variable its
// last value and how far it is from its peak. Computed from the cell's chart data.
function kpiTiles(c) {
  const kf = (v) => (Math.abs(v) >= 1e4 ? compact(v) : String(Number(v.toPrecision(3))));
  const xf = (v) => (typeof v === "number" ? String(Math.round(v * 10) / 10) : String(v));
  const ch = c.charts?.[0];
  if (!ch?.rows?.length) return "";
  const own = Object.fromEntries((cellLook(c, ch).names ?? []).map((n) => [n?.column, n?.name])), readable = chartNames(ch), label = (col) => ch.labels?.find((r) => r[0] === col && r[1] !== col)?.[1];
  const tiles = ch.cols.slice(0, 4).map((col, i) => {
    const pts = ch.rows.filter((r) => r[i + 1] !== null && r[i + 1] !== undefined && r[i + 1] !== "").map((r) => [r[0], Number(r[i + 1])]).filter(([, y]) => Number.isFinite(y)); // a missing value is no 0: the tile shows the last year that has one
    if (!pts.length) return "";
    const tiny = 1e-12 * pts.reduce((a, [, y]) => Math.max(a, Math.abs(y)), 0); // a debt paid off ends at 1e-8, not at 0: a rounding error of the computer
    for (const x of pts) if (Math.abs(x[1]) < tiny) x[1] = 0;
    const [lx, last] = pts.at(-1), peak = pts.reduce((a, b) => (b[1] > a[1] ? b : a));
    const title = `${col === mainVariable()?.name ? "★ " : ""}${label(col) ?? (readable[col] && own[col] ? own[col] : readable[col]) ?? col}`;
    const also = aliasesOf(col).length ? `<div class="kn">${ed(`aliases_of.${col}`, aliasesOf(col).join(", "), { label: `the other names of ${col}`, display: `Also called: ${esc(aliasesOf(col).join(", "))}` })}</div>` : "";
    if (ch.type === "scatter" || Charts.TEXT_X.has(ch.type)) { // no time order: the highest and the lowest row
      const low = pts.reduce((a, b) => (b[1] < a[1] ? b : a));
      return `<div class="kpi"><div class="kl">${esc(title)}, highest</div><div class="kv">${esc(kf(peak[1]))}</div><div class="kn">${esc(`${xf(peak[0])}; lowest in this chart ${kf(low[1])} (${xf(low[0])}), ${pts.length} rows`)}</div>${also}</div>`;
    }
    const note = peak[0] === lx ? "highest so far" : `${kf(last - peak[1])} since the peak of ${kf(peak[1])} at ${xf(peak[0])}`;
    const status = yearStatus(lx, yearNow({ type: "chart", id: `cell${c.n}:${ch.step}:${col}`, step: ch.step, variable: col }, ch.x, pts.map((p) => p[0]))); // a year of a source that is not over
    return `<div class="kpi"><div class="kl">${esc(title)}, ${esc(xf(lx))}</div><div class="kv">${esc(kf(last))}</div><div class="kn">${esc(`${status ? `${xf(lx)}: ${status}; ` : ""}${note}`)}</div>${also}</div>`;
  }).join("");
  return tiles ? `<div class="kpis">${tiles}</div>` : "";
}
// Delete notebook cells (owner, 2026-12-18): one at a time with 🗑, or by the
// assistant ("delete answer 5", "delete all answers"). The last deletion can be
// restored until the next one.
function deleteCells(ns) {
  const set = new Set(ns), gone = S.cells.filter((c) => set.has(c.n) && !c.status);
  if (!gone.length) return 0;
  S.cells = S.cells.filter((c) => !gone.includes(c));
  S.cellTrash = gone;
  clearTimeout(S.cellTrashTimer); // the notice fades out after 30 s (owner, 2026-12-21)
  S.cellTrashTimer = setTimeout(fadeCellTrash, 30000);
  log("INFO", "notebook", `deleted cell(s) ${gone.map((c) => `[${c.n}]`).join(", ")}`);
  saveNotebook(); renderNotebooks(); if (current() === "home") renderHome();
  announce(`${gone.length === 1 ? `Cell ${gone[0].n}` : `${gone.length} cells`} deleted. Restore is above the notebook.`);
  return gone.length;
}
function fadeCellTrash() {
  document.querySelectorAll(".celltrash").forEach((el) => el.classList.add("fading"));
  S.cellTrashTimer = setTimeout(() => {
    S.cellTrash = null; S.cellTrashTimer = null;
    renderNotebooks(); if (current() === "home") renderHome();
  }, 600);
}
function restoreCells() {
  if (!S.cellTrash?.length) return 0;
  clearTimeout(S.cellTrashTimer); S.cellTrashTimer = null;
  const k = S.cellTrash.length;
  S.cells = [...S.cells, ...S.cellTrash].sort((a, b) => b.n - a.n);
  S.cellTrash = null;
  log("INFO", "notebook", `restored ${k} cell(s)`);
  saveNotebook(); renderNotebooks(); if (current() === "home") renderHome();
  return k;
}
function renderCells(root, compactView) {
  const trash = S.cellTrash?.length ? `<div class="celltrash small" role="status">${S.cellTrash.length === 1 ? `Cell [${S.cellTrash[0].n}] deleted.` : `${S.cellTrash.length} cells deleted.`} <button data-restorecells>↶ Restore</button></div>` : "";
  root.onclick = (e) => {
    const rp = e.target.closest("[data-restorepipe]");
    if (rp) { e.stopPropagation(); restoreRunPipeline(Number(rp.dataset.restorepipe)); return; }
    const d = e.target.closest("[data-delcell]");
    if (d) { e.stopPropagation(); deleteCells([Number(d.dataset.delcell)]); return; }
    if (e.target.closest("[data-restorecells]")) { e.stopPropagation(); restoreCells(); }
  };
  if (!S.cells.length) { root.innerHTML = `${trash}<div class="msg-empty">No results yet. Press <b>▶ Run model</b>; every run becomes a cell here.</div>`; return; }
  root.innerHTML = trash + S.cells.slice(0, compactView ? 12 : 40).map((c) => {
    if (c.kind === "ask") return `<div class="cell ask ${compactView ? "compact" : "cellfull"}${c.status ? " pending" : ""}" data-n="${c.n}"><div class="ch"><span class="no">[${c.n}]</span><b>✦ Question</b><span>· ${esc(c.at)}${!compactView && Number.isFinite(c.seconds) ? ` · ${c.seconds.toFixed(1)} s` : ""}</span>${c.status ? "" : `<button class="celldel" data-delcell="${c.n}" title="Delete this cell from the notebook" aria-label="Delete cell ${c.n}">🗑</button>`}</div><div class="cb">${askCellHTML(c, compactView)}${answerLink(c)}</div></div>`;
    const head = `<div class="ch"><span class="no">[${c.n}]</span><b>${c.pipeline === "analysis" ? (c.question ? "Answer" : "Try-out") : "Model"}</b><span>· ${esc(c.at)}${compactView || !Number.isFinite(c.seconds) ? "" : ` · ${c.seconds.toFixed(1)} s${c.from_cache ? " · from cache" : ""}`}</span>${restoreBtn(c)}<button class="celldel" data-delcell="${c.n}" title="Delete this cell from the notebook" aria-label="Delete cell ${c.n}">🗑</button></div>`;
    if (c.errors) return `<div class="cell compact" data-n="${c.n}">${head}<div class="cb"><ul class="errs">${c.errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>${repairs.cellHTML(c)}</div></div>`;
    // A text cell (a note in a notebook file) and a cell of an unknown shape show what they hold; they never stop the notebook.
    if (c.kind === "text" || !c.tables) return `<div class="cell compact" data-n="${c.n}"><div class="ch"><span class="no">[${c.n}]</span><b>Note</b>${c.at ? `<span>· ${esc(c.at)}</span>` : ""}</div><div class="cb"><p>${esc(storyUI.fill(String(c.text ?? c.title ?? "")))}</p></div></div>`;
    const tables = Object.entries(c.tables);
    const body = compactView
      ? `<div class="q">${esc(c.title)}</div>${cellQA(c)}${cellCharts(c, true)}${cellFiles(c)}${c.charts?.length || c.maps?.length ? "" : tables.slice(0, 1).map(([, t]) => tableHTML(t, 6)).join("")}${!c.charts?.length && !c.maps?.length && tables[0] && tables[0][1].num_rows > 6 ? `<div class="repline">${fmt.format(tables[0][1].num_rows)} rows</div>` : ""}${c.runbook.length ? `<details class="rbcell"><summary>${c.runbook.length} step output${c.runbook.length > 1 ? "s" : ""} (runbook)</summary><div class="in small muted">${c.runbook.map((r) => `${esc(r.label)} · ${r.sample ? fmt.format(r.sample.num_rows) : "?"} rows`).join("<br>")}</div></details>` : ""}`
      : `<div class="q">${ed(`cell.${c.n}.title`, c.title, { label: `the title of cell ${c.n}` })}</div>${kpiTiles(c)}${cellQA(c)}${cellCharts(c, false)}${cellFiles(c)}${(c.runbook ?? []).map((r) => `<details class="rbcell"><summary>${r.what === "input" ? "before" : "after"} <b>${esc(r.label)}</b> · ${r.sample ? `${fmt.format(r.sample.num_rows)} rows · ${r.sample.rows.length}-row sample` : "no sample"}</summary><div class="in">${r.sample ? tableHTML(r.sample, 1000) : ""}</div></details>`).join("")}
         ${tables.map(([k, t]) => `<h4 class="small">${esc(k)} <span class="muted">· ${fmt.format(t.num_rows)} rows</span></h4>${tableHTML(t, 200)}`).join("")}
         <div class="repline mono">${c.fingerprint ? `result ${esc(String(c.fingerprint).slice(0, 18))}…` : ""}</div>`;
    return `<div class="cell ${compactView ? "compact" : "cellfull"}" data-n="${c.n}">${head}<div class="cb">${body}${c.pipeline === "analysis" ? answerLink(c) : ""}</div></div>`;
  }).join("");
}

// ------------------------------------------------------------ log bar & log mode
function renderLogBar() {
  const err = S.log.find((l) => l.level === "ERROR");
  $("log-dot").classList.toggle("hidden", !err);
  $("rail-logbadge").classList.toggle("hidden", !err);
  const l = err ?? S.log[0];
  $("log-last").textContent = l ? `${l.t} ${l.source} · ${l.msg}` : "";
  $("log-lines").innerHTML = S.log.slice(0, 6).map((x) => `<div class="logline"><span class="lv ${x.level === "ERROR" ? "e" : x.level === "WARN" ? "w" : "i"}">${x.level}</span> ${esc(x.t)} ${esc(x.source)} · ${esc(x.msg)}</div>`).join("");
}
$("logbar-head").onclick = (e) => { if (!e.target.closest("#log-x")) $("b-log").classList.toggle("open"); };
let logFilter = "all";
function renderLog() {
  const v = $("v-log");
  const n = (lv) => S.log.filter((l) => l.level === lv).length;
  v.innerHTML = `<div class="page logpage"><div class="logtop"><b>Log</b>
    <div class="seg" id="logseg"><button data-f="all">All</button><button data-f="ERROR">Err ${n("ERROR")}</button><button data-f="WARN">Warn ${n("WARN")}</button><button data-f="INFO">Info</button></div>
    <input id="log-search" placeholder="search" value="${esc(S.logSearch ?? "")}"><span class="grow"></span>
    <button id="log-diag">Copy diagnostics</button><button id="log-copy" title="Copy">⧉</button><button id="log-dl" title="Download .jsonl">⇩</button><a class="small" href="#">Esc</a></div>
    <div class="loglist mono">${S.log.filter((l) => (logFilter === "all" || l.level === logFilter) && (!S.logSearch || JSON.stringify(l).toLowerCase().includes(S.logSearch.toLowerCase()))).map((l) => `<a class="lr ${l.level === "ERROR" ? "e" : l.level === "WARN" ? "w" : "i"}" ${l.step ? `href="#pipeline" data-step="${esc(l.step)}"` : ""}><span>${esc(l.t)}</span><span class="lv ${l.level === "ERROR" ? "e" : l.level === "WARN" ? "w" : "i"}">${l.level[0]}</span><span>${esc(l.source)}</span><span>${esc(l.step || "—")}</span><span>${esc(l.msg)}</span></a>`).join("") || `<div class="msg-empty">Nothing logged yet.</div>`}</div></div>`;
  v.querySelectorAll("#logseg button").forEach((b) => { b.classList.toggle("on", b.dataset.f === logFilter); b.onclick = () => { logFilter = b.dataset.f; renderLog(); }; });
  $("log-search").oninput = (e) => { S.logSearch = e.target.value; const p = e.target.selectionStart; renderLog(); $("log-search").focus(); $("log-search").setSelectionRange(p, p); };
  v.querySelectorAll(".lr[data-step]").forEach((a) => (a.onclick = () => { S.sel.model = a.dataset.step; }));
  $("log-copy").onclick = () => navigator.clipboard?.writeText(S.log.map((l) => `${l.t} ${l.level} ${l.source} ${l.step} ${l.msg}`).join("\n"));
  $("log-diag").onclick = () => copyDiagnostics();
  $("log-dl").onclick = () => download("quopt-studio-log.jsonl", S.log.map((l) => JSON.stringify(l)).join("\n") + "\n");
}
function download(name, text, type = "application/json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ------------------------------------------------------------ work mode header
const header = (title, sub, extra = "") => `<div class="ph"><h1>${title}</h1>${extra}<span class="muted small">${sub}</span><a class="back small" href="#">Esc · back to overview</a></div>`;

// ------------------------------------------------------------ pipeline & analysis mode (editable)
function renderPipelineMode(kind) {
  const v = $(kind === "analysis" ? "v-analysis" : "v-pipeline");
  const wf = wfOf(kind);
  const a = S.model.analyses[0];
  const changed = kind === "analysis" ? changedSteps() : new Set();
  const top = kind === "analysis"
    ? header(a.origin === "question" ? "Pipeline of an answer" : "Try-out pipeline", a.origin === "question" && a.question ? `The steps that answered “${a.question}”. Changing them never changes the model.` : "A copy of the model to try changes on; it never changes the model.", `<span class="pill" title="✦ made from a question · ✎ built by hand">${a.origin === "question" ? "✦ from a question" : "✎ built by hand"}</span><span class="pill">${changed.size} change(s) from model v${S.model.version}</span>`)
    : header("Model pipeline", "Every step in detail; edit it here. Saving the model makes a new version.", `<span class="pill">v${S.model.version}${S.dirty ? " · unsaved changes" : ""}</span>`);
  const tools = kind === "analysis"
    ? `<button data-act="back">← Model pipeline</button><button class="primary" data-act="run">▶ Run again</button><button data-act="undo">↶ Undo</button><span class="grow"></span><button data-act="propose" title="Copies these steps into the model pipeline after showing what changes">⇪ Save as model change…</button>`
    : `<button class="primary" data-act="run">▶ Run model</button><button data-act="undo">↶ Undo</button><span class="grow"></span><button data-act="save">💾 Save model (.qs)</button><button data-act="json">⇩ Pipeline JSON</button>`;
  v.innerHTML = `<div class="page">${top}<div class="toolbar">${tools}</div><div class="pb"><div class="col grow1 scrollcol"><div class="graph edit" id="g-${kind}"></div></div><aside class="pane half right inspector" id="i-${kind}"></aside></div></div>`;
  v.querySelector(".ph h1").dataset.pipe = kind; // ✦ on the pipeline as a whole
  drawGraph(kind);
  drawInspector(kind);
  v.querySelector(".toolbar").onclick = (e) => {
    const act = e.target.closest("button")?.dataset.act;
    if (!act) return;
    if (act === "run") runPipeline(kind);
    if (act === "back") { location.hash = "#pipeline"; return; }
    if (act === "undo") undo(kind);
    if (act === "propose") proposeAnalysis();
    if (act === "save") { S.model.version += S.dirty ? 1 : 0; S.dirty = false; saveModel(); remember(); renderPipelineMode("model"); }
    if (act === "json") download(`${S.model.pipeline.id}.json`, JSON.stringify(stripPriv(S.model.pipeline), null, 2) + "\n");
  };
}
const stripPriv = (wf) => JSON.parse(JSON.stringify(wf, (k, v) => (k.startsWith("__") ? undefined : v)));
function changedAll() { S.results.analysis = null; S.stepState.analysis = {}; remember(); keepResults(); renderOverviewFlow(); renderDataBlock(); }

// A step as a card (approved mockup, ROADMAP A4): what goes in, what it does,
// what comes out, and a badge with its state.
const READS_IN_BLOCKS = ["source", "transform", "streaming", "blocks"];
const KIND_GLYPH = { source: "IN", transform: "Y", streaming: "Σ", combine: "⋈", blocks: "⋈", simulation: "∿", in_memory: "Σ" };
const stepDoes = (s) => (S.pages[s.module]?.match(/^\*Module `[^`]+`\.\s*(.+?)\*\s*$/m)?.[1] ?? String(findDef(S.defs, s.module, s.version)?.description ?? "").split(/(?<=[.!?])\s+/)[0]) || "—";
function stepCard(kind, s, { broken, blocked, rep, sm }) {
  const def = findDef(S.defs, s.module, s.version);
  const k = s.module === "viz.chart" ? "chart" : def?.kind ?? "unknown";
  const glyph = { "viz.chart": "▤", "out.export": "⬇", "out.xmile": "⬇", "io.excel_source": "⊞", "stats.aggregate": "Σ", "data.sort": "⇅", "data.compute": "ƒ", "data.select": "▥" }[s.module] ?? (s.module.startsWith("sim.") ? "∿" : KIND_GLYPH[def?.kind] ?? "•");
  const st = S.stepState[kind]?.[s.id];
  let badge = "Not run", badgeCls = "";
  if (broken) { badge = "Broken"; badgeCls = "bad"; }
  else if (blocked) { badge = "Waiting"; badgeCls = "wait"; }
  else if (st === "run") { badge = "Running"; badgeCls = "run"; }
  else if (st === "err") { badge = "Failed"; badgeCls = "bad"; }
  else if (st === "cache") { badge = "Cached"; badgeCls = "cache"; }
  else if (st === "done") { badge = rep ? `Done · ${rep.seconds.toFixed(2)} s` : "Done"; badgeCls = "ok"; }
  const chips = [];
  if (s.params?.data !== undefined) {
    const gone = !S.model?.data?.[s.params.data];
    chips.push(`<span class="chip2 data${gone ? " gone" : ""}">${esc(s.params.data)}${gone ? " · missing" : ""}</span>`);
  }
  for (const r of Object.values(s.inputs ?? {})) if (typeof r === "string") chips.push(`<span class="chip2 step">${esc(r)}</span>`);
  // The page's summary line ("*Module `x`. Keeps the first n rows…*"), else the module's description.
  const does = stepDoes(s);
  const mo = multiOut(kind, s.id);
  let out = mo ? `${mo.n} results · ${fmt.format(mo.rows)} rows each` : sm ? `${fmt.format(sm.num_rows)} rows · ${sm.columns.length} columns` : "not run yet", outCls = sm || mo ? "" : "muted";
  if (broken) { out = "Nothing: fix the problem first"; outCls = "bad"; }
  else if (blocked) { out = "Waits for a step with a problem"; outCls = "wait"; }
  return { kind: k, glyph, badge, badgeCls, ins: chips.join(""), does, out, outCls };
}
function drawGraph(kind) {
  const g = $(`g-${kind}`);
  if (!g) return;
  const wf = wfOf(kind);
  const byId = Object.fromEntries(wf.steps.map((s) => [s.id, s]));
  const changed = kind === "analysis" ? changedSteps() : new Set();
  const res = S.results[kind];
  const probs = problemsOf(kind);
  // Steps that read a broken step wait for it (shown as "Waiting").
  const blocked = new Set();
  for (const st of wf.steps) if (Object.values(st.inputs ?? {}).some((r) => { const up = String(r).split(".")[0]; return probs[up] || blocked.has(up); })) blocked.add(st.id);
  const gap = (where) => `<div class="gap ${where}"><button class="plus" data-plus="${esc(where)}" title="Insert a step here">+</button></div>`;
  const node = (id) => {
    const s = byId[id], sm = res?.samples?.[id], rep = res?.report?.steps?.find((x) => x.id === id);
    const full = pipelineRows(wf.steps).find((r) => r.includes(id)).length >= MAX_PER_ROW;
    const card = stepCard(kind, s, { broken: !!probs[id], blocked: blocked.has(id), rep, sm });
    return `<div class="gnode card2 k-${card.kind}${S.sel[kind] === id ? " sel" : ""}${changed.has(id) ? " changed" : ""}${probs[id] ? " broken" : ""}" data-step="${esc(id)}">
      <div class="chead"><span class="glyph" aria-hidden="true">${card.glyph}</span><div class="cname"><div class="t">${stepStatusDot(kind, id)}${errSign(kind, id, probs)}${warnSign(s)}${esc(stepLabel(s))}</div><div class="m" title="${esc(`${s.module} ${s.version} · id ${id}`)}">${esc(modTitle(s))}</div></div><span class="badge2 ${card.badgeCls}">${esc(card.badge)}</span></div>
      <div class="cbody"><span class="ck">IN</span><span class="cin">${card.ins || `<span class="muted">nothing: a source</span>`}</span><span class="ck">DOES</span><span class="cdoes">${esc(card.does)}</span><span class="ck">OUT</span><span class="cout${card.outCls ? ` ${card.outCls}` : ""}">${esc(card.out)}</span></div>
      ${sectorsOf(s) ? `<div class="sectors" title="The sectors are coupled in every time step and run together (ADR-0020); each has its own result">${sectorsOf(s).map((x) => `<button data-out="${esc(x)}" class="${S.selOut?.[id] === x ? "on" : ""}">${esc(cap(x))}${res?.tables?.[`${id}.${x}`] ? ` <small>${res.tables[`${id}.${x}`].schema.length - 1}</small>` : ""}</button>`).join("")}</div>` : ""}
      ${s.show && s.show.what !== "off" ? `<div class="f"><span>runbook: ${esc(s.show.what)}</span></div>` : ""}
      <span class="ntools">${S.pageFile?.[s.module] ? `<button class="infobtn" data-explain="${esc(s.module)}" title="Explanation: what this step does and the theory" aria-label="Explanation of ${esc(modTitle(s))}">ⓘ</button>` : ""}<button class="trash" data-del="${esc(id)}" title="Delete step">🗑</button></span>
      ${full ? "" : `<button class="sideplus" data-side="${esc(id)}" title="Add a step that runs at the same time">+</button>`}</div>`;
  };
  const rows = groupedRows(wf.steps);
  const item = (it) => (typeof it === "string" ? node(it) : groupBox(kind, it, node, "g"));
  let html = gap(`first:0`);
  rows.forEach((row, k) => {
    html += row.length > 1 ? `<div class="gpar"><div class="lbl">These ${row.length} steps run at the same time</div><div class="row">${row.map(item).join("")}</div></div>` : item(row[0]);
    const lastIdx = Math.max(...rowIds(row).map((id) => wf.steps.findIndex((s) => s.id === id)));
    html += gap(`${k === rows.length - 1 ? "last" : "mid"}:${lastIdx + 1}`);
  });
  if (!rows.length) html = gap("first last:0");
  const nProb = Object.keys(probs).length;
  const rs = $("run-state");
  if (!nProb && rs?.textContent === "pipeline has problems, not run") rs.textContent = "";
  if (nProb) html = `<div class="probbar" role="alert"><span class="errsign">!</span> ${nProb === 1 ? "1 step has a problem" : `${nProb} steps have problems`}, so this pipeline cannot run. Click a step with a red ! to see what is wrong.</div>` + html;
  g.innerHTML = pipeTree(kind, wf, { probs, blocked, res }) + html;
  wireGroups(g, kind, drawGraph);
  wireTree(g, kind);
  g.onclick = (e) => {
    const plus = e.target.closest("[data-plus]");
    if (plus) { insertAt(kind, Number(plus.dataset.plus.split(":")[1]), null); return; }
    const side = e.target.closest("[data-side]");
    if (side) { insertAt(kind, wf.steps.findIndex((s) => s.id === side.dataset.side) + 1, side.dataset.side); return; }
    const del = e.target.closest("[data-del]");
    if (del) { deleteStep(kind, del.dataset.del); return; }
    const n = e.target.closest(".gnode");
    const o = e.target.closest("[data-out]");
    if (o && n) { S.selOut = { ...(S.selOut ?? {}), [n.dataset.step]: o.dataset.out }; }
    if (n) { S.sel[kind] = n.dataset.step; S.pending = null; drawGraph(kind); drawInspector(kind); }
  };
}

// The pipeline as a tree for screen readers and the keyboard (A14, 7m): one
// item per step in run order, its parts (in, does, out, state) one level down.
// Arrow keys move, Right opens and Left closes, Enter selects the step for the
// inspector. Hidden until it has the focus, then it shows as a list.
function pipeTree(kind, wf, { probs, blocked, res }) {
  if (!wf.steps.length) return "";
  S.treeOpen ??= { model: new Set(), analysis: new Set() };
  const cur = S.treeFocus?.[kind] ?? S.sel[kind] ?? wf.steps[0].id;
  const items = wf.steps.map((s, i) => {
    const sm = res?.samples?.[s.id], rep = res?.report?.steps?.find((x) => x.id === s.id);
    const c = stepCard(kind, s, { broken: !!probs[s.id], blocked: blocked.has(s.id), rep, sm });
    const ins = [...(s.params?.data !== undefined ? [`data ${s.params.data}`] : []), ...Object.values(s.inputs ?? {}).filter((r) => typeof r === "string").map((r) => `step ${r}`)];
    const open = S.treeOpen[kind].has(s.id), id = `tree-${kind}-${s.id}`;
    const parts = [`In: ${ins.join(", ") || "nothing, a source"}`, `Does: ${c.does}`, `Out: ${c.out}`, `State: ${c.badge}${probs[s.id] ? `, problem: ${probs[s.id]}` : ""}`];
    return `<li role="treeitem" id="${esc(id)}" data-ti="${esc(s.id)}" aria-level="1" aria-posinset="${i + 1}" aria-setsize="${wf.steps.length}" aria-expanded="${open}" aria-selected="${S.sel[kind] === s.id}" tabindex="${cur === s.id ? 0 : -1}">
      <span>${esc(stepLabel(s))}, ${esc(c.badge)}</span>
      <ul role="group"${open ? "" : " hidden"}>${parts.map((x, j) => `<li role="treeitem" data-ti="${esc(s.id)}" data-part="${j}" aria-level="2" aria-posinset="${j + 1}" aria-setsize="4" tabindex="-1">${esc(x)}</li>`).join("")}</ul></li>`;
  }).join("");
  return `<ul role="tree" class="pipetree" aria-label="${kind === "analysis" ? "Analysis" : "Pipeline"} steps in run order: arrow keys move, Enter selects">${items}</ul>`;
}
function wireTree(g, kind) {
  const tree = g.querySelector(".pipetree");
  if (!tree) return;
  const visible = () => [...tree.querySelectorAll('[role="treeitem"]')].filter((x) => !x.closest("[hidden]"));
  const focusOn = (el) => { if (!el) return; tree.querySelectorAll('[tabindex="0"]').forEach((x) => { x.tabIndex = -1; }); el.tabIndex = 0; el.focus(); (S.treeFocus ??= {})[kind] = el.dataset.ti; };
  const redraw = (sel) => { drawGraph(kind); $(`g-${kind}`)?.querySelector(sel)?.focus(); };
  tree.addEventListener("keydown", (e) => {
    const it = e.target.closest('[role="treeitem"]');
    if (!it) return;
    const list = visible(), i = list.indexOf(it), id = it.dataset.ti, top = !it.dataset.part;
    const open = S.treeOpen[kind];
    let done = true;
    if (e.key === "ArrowDown") focusOn(list[i + 1]);
    else if (e.key === "ArrowUp") focusOn(list[i - 1]);
    else if (e.key === "Home") focusOn(list[0]);
    else if (e.key === "End") focusOn(list.at(-1));
    else if (e.key === "ArrowRight" && top) { if (!open.has(id)) { open.add(id); S.treeFocus[kind] = id; redraw(`[data-ti="${CSS.escape(id)}"]:not([data-part])`); } else focusOn(list[i + 1]); }
    else if (e.key === "ArrowLeft") { if (!top) focusOn(tree.querySelector(`[data-ti="${CSS.escape(id)}"]:not([data-part])`)); else if (open.has(id)) { open.delete(id); redraw(`[data-ti="${CSS.escape(id)}"]:not([data-part])`); } }
    else if (e.key === "Enter" || e.key === " ") { S.sel[kind] = id; S.pending = null; (S.treeFocus ??= {})[kind] = id; drawInspector(kind); redraw(`[data-ti="${CSS.escape(id)}"]:not([data-part])`); announce(`${stepLabel(wfOf(kind).steps.find((s) => s.id === id))} selected; its settings are in the inspector.`); }
    else done = false;
    if (done) { e.preventDefault(); e.stopPropagation(); }
  });
}

// New step: choose a module in the inspector; it is connected to the step above
// (or, for a side +, to the same input as its neighbour, so both run at once).
function insertAt(kind, index, alongside) {
  S.pending = { kind, index, alongside };
  S.sel[kind] = null;
  drawGraph(kind);
  drawInspector(kind);
}
const undoStack = { model: [], analysis: [] };
function snapshot(kind) { undoStack[kind].push(JSON.stringify(stripPriv(wfOf(kind)))); if (undoStack[kind].length > 30) undoStack[kind].shift(); }
function undoDrop(kind) { undoStack[kind].pop(); }
function setWf(kind, wf) { wf.__defs = S.defs; if (kind === "analysis") S.model.analyses[0].pipeline = wf; else { S.model.pipeline = wf; S.dirty = true; } }
function undo(kind) {
  const t = undoStack[kind].pop();
  if (!t) return;
  setWf(kind, JSON.parse(t));
  afterEdit(kind);
}
function afterEdit(kind) {
  queueMicrotask(syncRestoreBtns);
  S.results[kind] = S.results[kind] && null;
  S.stepState[kind] = {};
  keepResults();
  remember();
  renderPipelineMode(kind);
  renderOverviewFlow(); renderDataBlock();
  if (current() === "output" && storyUI.has()) storyUI.draw(); // its figures belong to the run before the change
}
function deleteStep(kind, id) {
  snapshot(kind);
  const wf = wfOf(kind);
  removeStep(wf, id);
  afterEdit(kind);
  toast(`Step “${id}” deleted`, () => undo(kind));
}
let toastTimer = null;
function toast(msg, onUndo) {
  const t = $("toast");
  t.innerHTML = `<span>${esc(msg)}</span>${onUndo ? "<button>Undo</button>" : ""}`;
  t.hidden = false;
  if (onUndo) t.querySelector("button").onclick = () => { onUndo(); t.hidden = true; };
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 6000);
}
// A new step that reads a dataset of the model (Read data from the model file, a CSV or Excel
// source): it gets the Dataset choice with the first dataset of its kind that no step reads yet,
// instead of an empty table or path to type (found by the release suite, 2026-12-20).
function pickDataset(wf, step, def) {
  const props = def?.params?.properties ?? {};
  if (!("table" in props || "path" in props) || "data" in (step.params ?? {})) return;
  const data = Object.entries(S.model?.data ?? {});
  const fits = data.filter(([, d]) => ("table" in props ? !!d.embedded : !d.embedded && !!(d.source ?? d.path ?? d.url)));
  if (!fits.length) return;
  const read = new Set(wf.steps.map((x) => x.params?.data).filter(Boolean));
  const [name] = fits.find(([n]) => !read.has(n)) ?? fits[0];
  step.params = { data: name, ...Object.fromEntries(Object.entries(step.params ?? {}).filter(([k]) => k !== "table" && k !== "path")) };
}
// A chart nobody has changed yet starts again when it gets another table: what fitted the
// first table (its column along the bottom, bars for words) need not fit the next one.
function startChart(kind, s) {
  const was = (S.chartAuto ??= {})[s.id];
  if (was) for (const k of Object.keys(was)) delete s.params?.[k];
  const st = chartStart(choicesFor(s, colCtx(kind)).columns) ?? {};
  s.params = { ...(s.params ?? {}), ...st };
  S.chartAuto[s.id] = JSON.parse(JSON.stringify(st));
}
const chartUntouched = (s) => { const was = S.chartAuto?.[s.id]; return !!was && s.module === "viz.chart" && Object.entries(was).every(([k, v]) => JSON.stringify(s.params?.[k]) === JSON.stringify(v)) && Object.keys(s.params ?? {}).every((k) => k in was || isEmpty(s.params[k])); };
function addChosen(kind, modId) {
  const p = S.pending; if (!p) return;
  const def = S.latest.find((d) => d.id === modId);
  snapshot(kind);
  const wf = wfOf(kind);
  const step = addStep(wf, def, p.index);
  pickDataset(wf, step, def);
  if (p.alongside) {
    const nb = wf.steps.find((s) => s.id === p.alongside);
    if (nb?.inputs && step.inputs) for (const k of Object.keys(step.inputs)) step.inputs[k] = Object.values(nb.inputs)[0];
  } else if (step.inputs && def.outputs?.length) {
    // + between two steps: the step(s) right below now read the new step.
    const from = Object.values(step.inputs)[0];
    const at = wf.steps.indexOf(step);
    for (const nx of wf.steps.slice(at + 1)) {
      const keys = Object.keys(nx.inputs ?? {}).filter((k) => nx.inputs[k] === from);
      if (!keys.length) break;
      keys.forEach((k) => (nx.inputs[k] = `${step.id}.${def.outputs[0].name}`));
    }
  }
  // A new chart draws at once: what stands along the bottom and what goes up are filled in from the columns.
  if (def.id === "viz.chart") { delete S.chartAuto?.[step.id]; startChart(kind, step); }
  S.pending = null;
  S.sel[kind] = step.id;
  afterEdit(kind);
  previewSoon(kind, step.id);
}

// Which earlier result each input reads: a choice per input (data.join has two), to click.
function inputPickHTML(kind, wf, s, def, more = false) {
  const ins = def?.inputs ?? Object.keys(s.inputs ?? {}).map((name) => ({ name, type: "dataset" }));
  if (!ins.length) return "";
  const before = wf.steps.slice(0, wf.steps.indexOf(s)), stepOf = (ref) => before.find((b) => b.id === String(ref).split(".")[0]);
  const say = (ref) => { const b = stepOf(ref), outs = b ? findDef(S.defs, b.module, b.version)?.outputs ?? [] : []; return `${b ? stepLabel(b) : ref}${outs.length > 1 ? `: ${human(String(ref).slice(String(ref).indexOf(".") + 1))}` : ""}`; };
  const extra = ins.filter((i) => i.optional && !s.inputs?.[i.name]), one = (inp) => {
    const opts = before.flatMap((b) => (findDef(S.defs, b.module, b.version)?.outputs ?? [{ name: "data", type: "dataset" }]).filter((o) => o.type === inp.type).map((o) => `${b.id}.${o.name}`));
    const cur = s.inputs?.[inp.name] ?? "", name = ins.length - extra.length === 1 && !inp.optional ? "Works with" : INPUT_NAMES[inp.name] ?? human(inp.name), none = inp.optional || !cur;
    const all = [...(none ? [""] : []), ...opts, ...(cur && !opts.includes(cur) ? [cur] : [])], text = (o) => (o === "" ? "None" : say(o));
    if (all.length <= 1 && !inp.optional) return `<div class="inline"><span class="flab">${esc(name)}</span> <b title="${esc(cur)}">${esc(cur ? say(cur) : "—")}</b></div>`;
    return `<div class="pfield"><label class="flab" title="${esc(inp.description ?? "")}">${esc(name)}${inp.optional ? ` <span class="small muted">(not required)</span>` : ""}
      <select data-inp="${esc(inp.name)}">${all.map((o) => `<option value="${esc(o)}"${o === cur ? " selected" : ""}>${esc(text(o))}</option>`).join("")}</select></label></div>`;
  };
  if (more) return `${extra.length ? `<details class="fgroup" data-open="#extra"${S.formOpen?.has(`${kind}:${s.id}:#extra`) ? " open" : ""}><summary><b>Extra ${extra.length === 1 ? "table" : "tables"}</b><span class="small muted">not required</span></summary><div class="fgbody ins">${extra.map(one).join("")}</div></details>` : ""}`;
  return `<div class="ins">${ins.filter((i) => !extra.includes(i)).map(one).join("")}</div>`;
}
// Column names this step can choose from (step-columns.js): known before a run where the settings tell.
const columnsFor = (kind, s) => choicesFor(s, colCtx(kind)).columns.map((c) => c.name);
// One form control per parameter (step-check.js paramFields).
// ------------------------------------------------------------ code steps (ADR-0013, A19)
// The person approves the code of a code.python step on this computer; the
// page keeps the SHA-256 of each approved code in localStorage and fills
// codeApprovals (model-file.js) with the codes of this model that match, so
// runnable() can mark them approved. A model file cannot approve itself.
const APPROVALS_KEY = "qs.code-approvals";
const storedApprovals = () => { try { return new Set(JSON.parse(localStorage.getItem(APPROVALS_KEY) ?? "[]")); } catch { return new Set(); } };
const codeSteps = () => [S.model?.pipeline, ...(S.model?.analyses ?? []).map((a) => a.pipeline)].filter(Boolean).flatMap((w) => w.steps).filter((s) => CODE_MODULES.has(s.module));
async function refreshCodeApprovals() {
  const ok = storedApprovals();
  codeApprovals.clear();
  for (const s of codeSteps()) {
    const code = s.params?.code ?? "";
    if (code && ok.has(await sha256Hex(code))) codeApprovals.add(code);
  }
}
async function approveCode(kind, s, yes) {
  const code = s.params?.code ?? "";
  if (!code.trim()) return;
  const h = await sha256Hex(code), ok = storedApprovals();
  if (yes) ok.add(h); else ok.delete(h);
  try { localStorage.setItem(APPROVALS_KEY, JSON.stringify([...ok])); } catch { /* storage full or blocked: the approval lasts this session */ }
  if (yes) codeApprovals.add(code); else codeApprovals.delete(code);
  log("INFO", "code", `${yes ? "approved" : "withdrew the approval of"} the code of step ${s.id} (sha256 ${h.slice(0, 12)}…)`);
  announce(yes ? `The code of step ${stepLabel(s)} is approved on this computer. Run the pipeline to use it.` : `The approval of the code of step ${stepLabel(s)} is withdrawn.`);
  drawInspector(kind);
}
function codeApprovalHTML(s, pre) {
  const code = s.params?.code ?? "", yes = codeApprovals.has(code);
  return `<div class="probbox codeok" role="status"><b>${yes ? "Approved on this computer" : "Not approved yet"}</b>
    <p class="small">${yes ? "This exact code runs when the pipeline runs. Any change to it needs a new approval." : "Code steps run only after you have read the code and approved it here. A model file cannot approve its own code, and an assistant cannot approve it for you."}</p>
    ${code.trim() ? `<button id="${pre}btn-approve">${yes ? "Withdraw approval" : "Approve code"}</button>` : `<span class="small muted">Write the code first, then press Apply.</span>`}</div>`;
}
// What a step can be set to: every setting in the order of the page, its name there, what it
// holds now, and the columns to choose from, with or without a run.
async function stepOptions({ step, words = "", pipeline = "model" } = {}) {
  const wf = wfOf(pipeline), s = wf?.steps.find((x) => x.id === step), def = s && findDef(S.defs, s.module, s.version);
  if (!def) throw new Error(`no step “${step}” in the ${pipeline} pipeline; steps: ${(wf?.steps ?? []).map((x) => x.id).join(", ")}`);
  let c = choicesFor(s, colCtx(pipeline)), why = null;
  if (!c.known && !S.running) { const x = await peekColumns(pipeline, s); if (!x.ok) why = x.error; c = choicesFor(s, colCtx(pipeline)); }
  const fields = paramFields(def, s.params ?? {}, { datasets: Object.keys(S.model?.data ?? {}), columns: columnsFor(pipeline, s), usesData: "data" in (s.params ?? {}) });
  const l = layout(def, fields), slots = s.module === "viz.chart" ? chartSlots(s.params?.type ?? "line", { per: s.params?.per }) : null, w = lc(words).split(/\s+/).filter(Boolean);
  const one = (f, group) => ({ param: f.key, name: nameOf(def, f.key), group, ...(isEmpty(f.value) ? { now: null } : { now: f.value }), ...(needed(f) ? { still_to_choose: true } : {}), ...(isEmpty(f.default) ? {} : { default: f.default }), ...(f.options?.length ? { options: f.options.filter((o) => o !== "").slice(0, 40) } : {}), help: firstLine(f.help) });
  const all = [...l.main.map((f) => one(f, "main")), ...l.groups.flatMap((g) => g.fields.map((f) => one(f, g.title)))].filter((o) => !w.length || w.some((x) => lc(`${o.param} ${o.name} ${o.help}`).includes(x)));
  return { step: s.id, does: def.title, settings: all, ...(slots ? { this_chart_type_uses: slots.map((x) => x.key ?? x) } : {}), 
    columns: c.columns.slice(0, 100).map((k) => ({ name: k.name, type: k.type, ...(k.ex === undefined || k.ex === null ? {} : { example: k.ex }), ...(k.from ? { from: s.inputs?.[k.from] ?? k.from } : {}) })),
    ...(c.known ? {} : { columns_not_known: why ?? "a run is going" }), ...(c.how === "earlier" ? { columns_note: "as they were before the last change of a step above" } : {}), next: "set_params changes the settings." };
}
// Through the code line by line (code-steps.js): the steps above and this one run once more, and
// the Worker keeps what every line did. Only approved code runs, as in a run of the pipeline.
async function walkCode(kind, id) {
  const wf = wfOf(kind), s = wf?.steps.find((x) => x.id === id);
  if (!s) return { ok: false, error: `no step “${id}”` };
  if (!CODE_MODULES.has(s.module)) return { ok: false, error: `“${stepLabel(s)}” has no Python code of its own` };
  await refreshCodeApprovals();
  const code = s.params?.code ?? "", probs = problemsOf(kind), steps = [...upstream(wf, id), s], bad = steps.find((x) => probs[x.id]);
  if (bad) return { ok: false, error: `The step “${stepLabel(bad)}” is not ready yet: ${probs[bad.id][0]}` };
  if (!codeApprovals.has(code)) return { ok: false, error: "The code is not approved on this computer yet. Read it and press Approve code first." };
  if (S.running) return { ok: false, error: "The pipeline is running. Try again when it is done." };
  const reply = await runPart(kind, steps, `line by line through ${id}`, { follow_code: id }).catch((e) => ({ errors: [e.message] }));
  if (!reply.trace) return { ok: false, error: reply.errors?.[0] ?? "the code did not run" };
  S.walk = { key: `${kind}:${id}`, code, trace: reply.trace, at: startAt(reply.trace) };
  log("INFO", "code", `went line by line through the code of step ${id}: ${reply.trace.lines.length} lines${reply.trace.error ? `, ${reply.trace.error.text}` : ""}`, id);
  return { ok: true, trace: reply.trace };
}
const walkOf = (kind, s) => (S.walk?.key === `${kind}:${s.id}` && S.walk.code === (s.params?.code ?? "") ? S.walk : null);
function walkHTML(kind, s) {
  if (!codeApprovals.has(s.params?.code ?? "")) return "";
  const w = walkOf(kind, s);
  return w ? traceHTML(w.trace, w.at) : `<div class="row small"><button type="button" data-walkstart>▶ Go through the code line by line</button><span class="muted">See what every line does, and where it goes wrong.</span></div>`;
}
function walkTo(kind, s, to) {
  const w = walkOf(kind, s), el = $(`i-${kind}`)?.querySelector("[data-walk]");
  if (!w || !el) return;
  if (to === "end") { S.walk = null; drawInspector(kind); $(`i-${kind}`)?.querySelector("[data-walkstart]")?.focus(); return; }
  w.at = Math.max(0, Math.min(w.trace.lines.length - 1, Number(to)));
  const back = document.activeElement?.closest?.("[data-walkrange]") ? "[data-walkrange]" : Number(document.activeElement?.dataset?.walkto) < Number(to) && document.activeElement?.textContent.startsWith("←") ? "button" : "button.primary";
  el.outerHTML = walkHTML(kind, s);
  const now = $(`i-${kind}`).querySelector("[data-walk]"), f = now.querySelector(back);
  (f?.disabled ? now.querySelector("button:not([disabled])") : f)?.focus();
  const list = now.querySelector(".codelines"), li = now.querySelector(".here");
  if (list && li) list.scrollTop = li.offsetTop - list.clientHeight / 2; // inside the code only, the page stays where it is
}
// ------------------------------------------------------------ the form of a step (owner, 2026-12-23)
// The controls are in step-form.js, the names and the order in step-options.js. A click is saved
// at once and the form is drawn again, so what depends on it (the columns, the chart) follows;
// S.formOpen keeps which parts are open.
// The columns a step can choose from, with label: their readable name, where they have one.
function namedColumns(kind, s, columns) {
  const ctx = colCtx(kind), names = {}, by = {};
  if (!Object.keys(s.inputs ?? {}).length) Object.assign(names, datasetNames(S.model.data?.[s.params?.data], columns));
  for (const c of columns) if (c.from) (by[c.from] ??= []).push(c.name);
  for (const [input, list] of Object.entries(by)) Object.assign(names, readableNames(String(s.inputs?.[input] ?? ""), list, ctx));
  const label = bare(tellApart(names, columns.map((c) => c.name)));
  return columns.map((c) => (label[c.name] ? { ...c, label: label[c.name] } : c));
}
const formKey = (kind, s) => `${kind}:${s.id}:`;
const formOpen = (kind, s, key) => (S.formOpen ??= new Set()).has(formKey(kind, s) + key);
function formCtx(kind, s, pre) {
  const c = choicesFor(s, colCtx(kind));
  return { pre, columns: namedColumns(kind, s, c.columns), known: c.known, how: c.how, canPeek: Object.keys(s.inputs ?? {}).length > 0, isOpen: (key) => formOpen(kind, s, key) };
}
const TYPE_ICON = { line: "M3 22 L16 10 L28 17 L40 6 L53 12", lines: "M3 22 L16 12 L28 18 L40 8 L53 13 M3 10 L16 17 L28 7 L40 16 L53 22", area: "M3 25 V18 L16 8 L30 15 L53 5 V25 Z", band: "M3 12 L20 4 L36 9 L53 3 V17 L36 22 L20 18 L3 25 Z", step: "M3 22 H16 V10 H30 V16 H42 V6 H53", stacked_area: "M3 25 V18 L28 12 L53 16 V25 Z M3 18 V10 L28 3 L53 8 V16",
  column: "M8 25 V14 M22 25 V5 M36 25 V10 M50 25 V18", bar: "M4 4 H40 M4 11 H52 M4 18 H28 M4 25 H16", combo: "M8 25 V17 M22 25 V12 M36 25 V15 M50 25 V19 M4 10 L22 4 L36 7 L53 3", stacked_bar: "M7 25 V4 H17 V25 Z M7 15 H17 M33 25 V9 H43 V25 Z M33 18 H43", floating_bar: "M8 20 V10 M22 16 V4 M36 22 V9 M50 25 V15", waterfall: "M7 25 V18 M20 18 V11 M33 11 V4 M49 25 V4", pictogram: "M10 5 h.1 M10 11 V24 M22 5 h.1 M22 11 V24 M34 5 h.1 M34 11 V24 M46 5 h.1 M46 11 V24", pyramid: "M25 5 H14 M25 14 H4 M25 23 H10 M31 5 H40 M31 14 H52 M31 23 H46",
  radar: "M28 3 L45 12 L38 25 L18 25 L11 12 Z M28 9 L37 14 L33 21 L21 22 L18 13 Z", heatmap: "M5 4 H19 V13 H5 Z M21 4 H35 V13 H21 Z M37 4 H51 V13 H37 Z M5 16 H19 V25 H5 Z M21 16 H35 V25 H21 Z M37 16 H51 V25 H37 Z", pie: "M28 14 L28 3 A11 11 0 1 1 17.5 17 Z", doughnut: "M28 3 A11 11 0 1 1 27.9 3 Z M28 9 A5 5 0 1 1 27.9 9 Z", polar: "M28 14 L28 3 A11 11 0 0 1 39 14 Z M28 14 H35 A7 7 0 0 1 28 21 Z M28 14 V23 A9 9 0 0 1 19 14 Z",
  scatter: "M8 22 h.1 M17 17 h.1 M25 19 h.1 M32 11 h.1 M41 13 h.1 M49 5 h.1", bubble: "M8 20 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 M23 13 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0 M43 7 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0", histogram: "M8 25 V20 M18 25 V12 M28 25 V4 M38 25 V10 M48 25 V19", box: "M4 14 H16 M40 14 H52 M16 5 H40 V23 H16 Z M27 5 V23", density: "M3 25 C18 25 18 4 28 4 C38 4 38 25 53 25", qq: "M4 25 L52 3 M10 24 h.1 M20 17 h.1 M29 14 h.1 M38 9 h.1 M46 4 h.1" };
function goalHTML(s, type) {
  const g = goalOf(s.module, type), t = g.types.find(([x]) => x === type);
  return `<div class="pfield"><div class="fhead"><span class="flab">What do you want to show?</span></div><div class="goals" role="radiogroup" aria-label="What do you want to show?">${GOALS.map((x) => `<button type="button" role="radio" aria-checked="${x === g}" class="goal${x === g ? " on" : ""}" data-goal="${x.id}"><b>${esc(x.title)}</b><span class="small muted">${esc(x.text)}</span></button>`).join("")}</div></div>
    <div class="pfield"><div class="fhead"><span class="flab">Chart type</span></div><div class="types" role="radiogroup" aria-label="Chart type">${g.types.map(([id, label, why]) => `<button type="button" role="radio" aria-checked="${id === type}" class="ctype${id === type ? " on" : ""}" data-ctype="${id}" title="${esc(why)}"><svg viewBox="0 0 56 28" aria-hidden="true"><path d="${TYPE_ICON[id]}"/></svg><span>${esc(label)}</span></button>`).join("")}</div>
    <div class="help small muted">${esc(t?.[2] ?? "")}</div><input type="hidden" data-pf="type" value="${esc(type)}"></div>`;
}
// The names or colours of what the chart shows: its columns, or the parts of a pie.
function shownItems(kind, s, type) {
  if (!["pie", "doughnut", "polar"].includes(type)) return s.params?.primary ?? [];
  const t = resultOf(kind, `${s.id}.series`);
  return t ? [...new Set(t.rows.map((r) => String(r[0] ?? "")))].filter(Boolean).slice(0, 7) : [];
}
function chartFormHTML(kind, s, def, fields, ctx) {
  const type = s.params?.type ?? "line", per = s.params?.per ?? "", byKey = new Map(fields.map((f) => [f.key, f])), used = new Set(["type"]);
  const xcol = ctx.columns.find((c) => c.name === (s.params?.x ?? "time")), titles = { ...Object.fromEntries(ctx.columns.filter((c) => c.label).map((c) => [c.name, c.label])), ...Object.fromEntries((s.params?.names ?? []).map((n) => [n.column, n.name])) };
  const known = (n) => !ctx.columns.length || ctx.columns.some((c) => c.name === n);
  const place = (key, own = {}) => {
    const f = byKey.get(key);
    if (!f || used.has(key)) return null;
    used.add(key);
    const x = { ...f, name: nameOf(def, key), holds: ["x", "low", "high", "size"].includes(key) ? "column" : ["primary", "y2", "bars"].includes(key) ? "columns" : "", ...own };
    if (key === "x") { x.must = true; if (!known(f.value || "time")) x.default = undefined; if (!f.value && !xcol) x.value = ""; }
    if (key === "primary") x.must = true;
    if (key === "per") { const date = xcol?.type === "date" || (xcol?.type === "number" && /^\d{8}$/.test(String(xcol.ex))); x.none = "Every row"; x.optNames = { value: `Each ${xcol?.label ?? (xcol?.name ?? "value").replace(/_/g, " ")}` }; if (xcol?.type && !date) x.options = x.options.filter((o) => ["", "value", per].includes(o)); }
    if (key === "calc") { x.options = x.options.filter((o) => o !== ""); x.value = f.value || "mean"; x.optNames = { mean: "Average", sum: "Total", min: "Lowest", max: "Highest", median: "Middle value", count: "How many" }; }
    if ((key === "low" || key === "high") && per) x.none = key === "low" ? "Lowest value" : "Highest value";
    if ((key === "low" || key === "high") && !per && type === "floating_bar") x.must = true;
    if (key === "axis_start") x.optNames = { zero: "Zero", data: "The lowest value" };
    if (key === "legend") x.none = "Automatic";
    if (key === "chart_size") x.optNames = { full: "Full width" };
    if (key === "y2" || key === "bars") { x.only = s.params?.primary ?? []; x.none = key === "bars" ? "The first one" : "None"; }
    if (key === "names") Object.assign(x, { kind: "looks", looks: "name", items: [...new Set([...(s.params?.primary ?? []), ...(s.params?.y2 ?? [])])], titles: Object.fromEntries(ctx.columns.filter((c) => c.label).map((c) => [c.name, c.label])) });
    if (key === "colours") Object.assign(x, { kind: "looks", looks: "colour", items: shownItems(kind, s, type), titles });
    if (key === "max_points") x.name = "Draw at most this many points";
    return x;
  };
  const main = chartSlots(type, { per }).map(({ key, ...own }) => place(key, own)).filter(Boolean);
  const groups = chartGroups(type).map((g) => { const fs = g.keys.map((k) => place(k)).filter(Boolean); return { ...g, fields: fs, note: fs.map((f) => (f.kind === "looks" ? (f.value.length ? "Own" : "Automatic") : valueText(f))).join(" · ") }; }).filter((g) => g.fields.length);
  const rest = fields.filter((f) => !used.has(f.key)).map((f) => place(f.key)).filter(Boolean);
  if (rest.length) groups.push({ id: "other", title: "For other chart types", fields: rest, note: `${rest.length} not used by this chart` });
  return goalHTML(s, type) + formHTML(def, { main, groups }, ctx);
}
function stepFormHTML(kind, s, def, fields, pre) {
  const ctx = formCtx(kind, s, pre);
  if (s.module === "viz.chart") return chartFormHTML(kind, s, def, fields, ctx);
  if (s.module === "viz.distribution") return goalHTML(s, s.params?.type ?? "histogram") + formHTML(def, layout(def, fields.filter((f) => f.key !== "type")), ctx);
  return formHTML(def, layout(def, fields), ctx);
}
// Settings changed by a button of the form, not by a field.
function patchParams(kind, s, patch) {
  snapshot(kind);
  const before = s.params ?? {}, p = { ...before }, shown = S.results[kind] ?? previewOf(kind, s);
  for (const [k, v] of Object.entries(patch)) if (v === undefined) delete p[k]; else p[k] = v;
  s.params = p;
  if (kind === "model") S.dirty = true;
  changedParams(kind, s, before, shown);
}
// After the settings of a step changed: a chart that only looks different keeps its result.
function changedParams(kind, s, before, shown) {
  if (pageOnly(kind, s, before, shown)) { keepShown(kind); return; }
  afterEdit(kind);
  previewSoon(kind, s.id);
}
// The result (of a run or a preview) still belongs to the step: draw it again.
function keepShown(kind) {
  const p = S.preview?.[kind];
  if (p) p.was = p.text();
  remember();
  redrawCharts();
  drawInspector(kind);
}
// Another goal: the chart type that goes with it, and what that needs to draw at once. How
// values are spread is another step type (viz.distribution); it takes the place of this one.
function setChartGoal(kind, s, goalId, type = null) {
  const g = GOALS.find((x) => x.id === goalId), cols = choicesFor(s, colCtx(kind)).columns, p = s.params ?? {}, was = (S.goalType ??= {})[s.id] ??= {};
  was[goalOf(s.module, p.type ?? "line")?.id] = p.type;
  const t = type ?? (g.types.some(([x]) => x === was[g.id]) ? was[g.id] : g.types[0][0]);
  if (g.module !== s.module) {
    const readers = wfOf(kind).steps.filter((x) => Object.values(x.inputs ?? {}).some((r) => String(r).split(".")[0] === s.id));
    if (readers.length) { toast(`Another step reads the result of this one (${readers.map((x) => stepLabel(x)).join(", ")}). Add a new step for this chart instead.`); return { ok: false, error: "another step reads this one" }; }
    const def = S.latest.find((d) => d.id === g.module), kept = (S.chartKept ??= {})[s.id], start = chartStart(cols);
    snapshot(kind);
    const size = p.chart_size ? { chart_size: p.chart_size } : {};
    S.chartKept[s.id] = { module: s.module, params: p, column: p.column ?? p.primary?.[0] };
    s.params = g.module === "viz.distribution" ? { column: p.primary?.[0] ?? start?.primary?.[0] ?? "", type: t, ...size }
      : { ...(kept?.module === "viz.chart" ? kept.params : { ...start, ...(p.column ? { primary: [p.column] } : {}) }), type: t, ...size };
    s.module = def.id; s.version = def.version;
    s.inputs = { data: Object.values(s.inputs ?? {})[0] };
    if (kind === "model") S.dirty = true;
    afterEdit(kind); previewSoon(kind, s.id);
    return { ok: true, type: t };
  }
  if (s.module === "viz.distribution") { patchParams(kind, s, { type: t }); return { ok: true, type: t }; }
  patchParams(kind, s, { type: t, ...chartFit(t, p, cols) });
  return { ok: true, type: t };
}
// The settings a chart type needs to draw at once, as far as they are not there yet.
function chartFit(t, p, cols) {
  const g = goalOf("viz.chart", t).id, x = cols.find((c) => c.name === (p.x ?? "time")), plain = (n) => /^(id|lat|lon|latitude|longitude|year|month|day)$|_id$/i.test(n), nums = cols.filter((c) => c.type === "number" && c.name !== (p.x ?? "time")).map((c) => c.name).sort((a, b) => plain(a) - plain(b)), out = {};
  const shown = p.primary ?? [], more = nums.filter((n) => !shown.includes(n));
  if ((g === "groups" || g === "parts") && !p.per && x) Object.assign(out, { per: x.type === "date" ? "month" : "value", calc: p.calc ?? "sum" });
  if (g === "time") {
    if (p.per === "value") Object.assign(out, { per: undefined, calc: undefined });
    const d = cols.find((c) => c.type === "date");
    if (x?.type === "text" && d) out.x = d.name;
    if (t === "band" && !p.low && !(out.per ?? p.per) && (x?.type === "date" || out.x)) out.per = "month";
  }
  if (g === "pair") {
    Object.assign(out, { per: undefined, calc: undefined });
    if (x && x.type === "text") { const n = more[0]; if (n) out.x = n; }
  }
  if (!shown.length && nums.length) out.primary = nums.slice(0, 1);
  const now = out.primary ?? shown;
  if (t === "pyramid" && now.length !== 2 && nums.length > 1) out.primary = [...now, ...nums.filter((n) => !now.includes(n))].slice(0, 2);
  if (["combo", "stacked_bar", "stacked_area", "radar", "heatmap", "lines"].includes(t) && now.length < 2 && more.length) out.primary = [...now, ...more.filter((n) => !now.includes(n))].slice(0, 2);
  if (t === "bubble" && !p.size) { const z = nums.find((n) => !now.includes(n) && n !== out.x); if (z) out.size = z; }
  return out;
}
// Whether a change of settings only changes what the page draws, not the figures (owner,
// 2026-12-22 for the size; 2026-12-23 for the looks and the type of a chart).
function pageOnly(kind, s, before, reply = S.results[kind]) {
  const def = findDef(S.defs, s.module, s.version), same = (skip) => { const t = (p) => JSON.stringify(Object.entries({ ...Object.fromEntries(Object.entries(def?.params?.properties ?? {}).filter(([, x]) => x.default !== undefined).map(([k, x]) => [k, x.default])), ...p, calc: p.per ? p.calc ?? "mean" : undefined }).filter(([k, v]) => v !== undefined && !skip.includes(k)).sort(([a], [b]) => (a < b ? -1 : 1))); return t(before) === t(s.params ?? {}); };
  if (!SIZED.includes(s.module) || !reply) return false;
  if (same(["chart_size"])) return true;
  if (s.module !== "viz.chart") return false;
  if (same(["chart_size", "title", ...LOOK_KEYS])) return true;
  if (!same(["chart_size", "title", ...LOOK_KEYS, "type", "primary", "y2", "bars", "low", "high", "size", "total"])) return false;
  const t = reply.tables?.[`${s.id}.series`], a = before.type ?? "line", b = s.params?.type ?? "line", wide = (x) => x === "band" || x === "floating_bar";
  if (!t || (s.params?.per && (wide(a) || wide(b)))) return false; // the lowest and highest per point come from the step
  if (Charts.TEXT_X.has(b)) return Charts.TEXT_X.has(a) || t.schema[0].type !== "string";
  if (t.schema[0].type !== "string") return true;
  const d = Charts.dateAxis(t.rows.map((r) => r[0])); // a time axis needs the rows in order; the step sorts them
  return !!d && d.nums.every((v, i) => v !== null && (!i || v >= d.nums[i - 1]));
}
const resultOf = (kind, ref) => (S.results[kind] ?? S.preview?.[kind]?.reply)?.tables?.[ref] ?? null;

// ------------------------------------------------------------ the columns before a run, and a chart without pressing Run
// What earlier runs gave, per result (step-columns.js); it stays when a step is changed.
const colMem = (kind) => ((S.colMem ??= {})[kind] ??= {});
const colCtx = (kind) => ({ wf: wfOf(kind), model: S.model, defs: S.defs, mem: colMem(kind) });
const learnColumns = (kind, wf, reply) => { if (wf && reply && !reply.errors) rememberColumns(colMem(kind), wf, reply, S.defs); };
// Run a few steps apart, without a cell in the notebook: the steps above a step (to know its
// columns), or those and the step itself (a preview of a chart).
async function runPart(kind, steps, label, extra = null) {
  const src = JSON.parse(JSON.stringify(stripPriv(wfOf(kind)))), ids = new Set(steps.map((x) => x.id));
  src.steps = src.steps.filter((x) => ids.has(x.id));
  await refreshCodeApprovals();
  const wf = runnable(src, S.model, S.baseDir);
  delete wf.__defs;
  const pool = await ensurePool(), prep = await prepareRun(wf, { quiet: true });
  const reply = await pool.runWorkflow(JSON.stringify({ ...wf, ...extra }), { label, files: prep.files, ...(extra ? { cache: false } : {}) });
  learnColumns(kind, src, reply);
  return reply;
}
async function peekColumns(kind, s) {
  const above = upstream(wfOf(kind), s.id), probs = problemsOf(kind);
  const bad = above.find((x) => probs[x.id]);
  if (bad) return { ok: false, error: `The step “${stepLabel(bad)}” above this one is not ready yet: ${probs[bad.id][0]}` };
  const reply = await runPart(kind, above, `columns for ${s.id}`).catch((e) => ({ errors: [e.message] }));
  if (reply.errors) return { ok: false, error: reply.errors[0] };
  return { ok: true, columns: choicesFor(s, colCtx(kind)).columns };
}
// A chart follows its settings by itself when the model is quick to compute (the last run took a
// few seconds at most, or nothing above the chart computes a simulation) and Python is there.
let previewTimer = 0;
function previewSoon(kind, id) {
  clearTimeout(previewTimer);
  const s = wfOf(kind)?.steps.find((x) => x.id === id);
  if (!s || !SIZED.includes(s.module) || !S.pool || S.running || S.readOnly) return;
  const above = upstream(wfOf(kind), id);
  if ((S.runSecs?.[kind] ?? 99) > 8 && above.some((x) => /^(sim|opt|ml|world3|code)\./.test(x.module))) return;
  if (!above.every((x) => columnsOfRef(`${x.id}.${findDef(S.defs, x.module, x.version)?.outputs?.[0]?.name ?? "data"}`, colCtx(kind))?.how)) return;
  previewTimer = setTimeout(() => previewStep(kind, id), 500);
}
async function previewStep(kind, id) {
  const wf = wfOf(kind), s = wf?.steps.find((x) => x.id === id), probs = problemsOf(kind);
  if (!s || S.running) return { ok: false, error: "a run is going" };
  const steps = [...upstream(wf, id), s];
  const bad = steps.find((x) => probs[x.id]);
  if (bad) return { ok: false, error: probs[bad.id][0] };
  const text = () => JSON.stringify(steps.map((x) => [x.id, wfOf(kind)?.steps.find((y) => y.id === x.id)?.params, x.inputs])), was = text();
  S.previewing = `${kind}:${id}`; paintPreview(kind);
  const reply = await runPart(kind, steps, `preview of ${id}`).catch((e) => ({ errors: [e.message] }));
  S.previewing = null;
  if (text() !== was || S.results[kind]) { paintPreview(kind); return { ok: false, error: "the step changed meanwhile" }; }
  if (text() === was) repairs.note(kind, wfOf(kind), reply, steps.map((x) => x.id));
  if (reply.errors) S.previewError = { key: `${kind}:${id}`, text: reply.errors[0] };
  else { S.previewError = null; (S.preview ??= {})[kind] = { id, was, reply, text }; }
  if (wfOf(kind)?.steps.some((x) => x.id === id) && S.sel[kind] === id && !$(`i-${kind}`)?.contains(document.activeElement?.closest?.("input:not([type=radio]):not([type=checkbox]),textarea"))) drawInspector(kind);
  return reply.errors ? { ok: false, error: reply.errors[0] } : { ok: true };
}
const previewOf = (kind, s) => { const p = S.preview?.[kind]; return p?.id === s.id && p.text() === p.was ? p.reply : null; };
function paintPreview(kind) { const el = $(`i-${kind}`)?.querySelector("[data-preview]"); if (el) el.textContent = S.previewing ? "Drawing the chart…" : ""; }
// What goes in and what comes out (owner, 2026-12-23): the first rows of every table this step reads.
function inputTables(kind, s) {
  const ins = inputsOf(s, colCtx(kind));
  if (!ins.length) return "";
  return `<details class="fgroup io" data-open="#in"${formOpen(kind, s, "#in") ? " open" : ""}><summary><b>What goes in</b><span class="small muted">${esc(ins.map((i) => { const from = wfOf(kind).steps.find((x) => x.id === i.ref.split(".")[0]); return `${from ? stepLabel(from) : i.ref}${i.num_rows !== null ? `, ${fmt.format(i.num_rows)} rows` : ""}`; }).join(" · "))}</span></summary><div class="fgbody">${ins.map((i) => {
    const from = wfOf(kind).steps.find((x) => x.id === i.ref.split(".")[0]), named = i.columns ? readableNames(i.ref, i.columns, colCtx(kind)) : {};
    return `<div><div class="small"><b>${esc(human(i.input))}</b> from ${esc(from ? stepLabel(from) : i.ref)}${i.how === "earlier" ? ` <span class="muted">(as it was before your last change)</span>` : ""}</div>${i.rows && i.columns ? tableHTML({ columns: i.columns.map((c) => c.name), rows: i.rows.map((r) => r.slice(0, i.columns.length)) }, 5, named) : i.columns ? `<div class="chips">${i.columns.map((c) => `<span class="chip">${bothNames(c.name, named[c.name])}</span>`).join("")}</div>` : `<div class="small muted">Not known yet. <button type="button" data-getcols>Show me the columns</button></div>`}</div>`;
  }).join("")}</div></details>`;
}
// One step in the catalogue: its name and what it does, an ✦ to ask the assistant, an ⓘ for the theory.
// One sentence about a step for the lists; the whole description is its tooltip and is on the ⓘ page.
const stepSummary = (d) => d.summary || String(d.description ?? "").split(/(?<=\.)\s/)[0];
function paletteItem(d, category = "") {
  const name = esc(d.title || d.id);
  return `<article class="rowitem palitem"><div class="rowtext"><button type="button" class="rowname" data-mod="${esc(d.id)}" title="${esc(d.description ?? "")}">${name}</button><p>${category ? `<span class="palcat">${esc(category)}</span> · ` : ""}${esc(stepSummary(d))}</p></div>
    <button type="button" class="palai" data-palai="${esc(d.id)}" title="Ask the assistant about this step" aria-label="Ask the assistant about ${name}">✦</button>${S.pageFile?.[d.id] ? `<button type="button" class="infobtn" data-explain="${esc(d.id)}" title="What this step does and the theory behind it" aria-label="Explanation of ${name}">ⓘ</button>` : ""}</article>`;
}
const PAL_ICONS = { get: "M12 3v11m-4-4 4 4 4-4M4 17v3h16v-3", prepare: "M4 5h16l-6 8v6l-4-2v-4z", combine: "M4 5h6v6H4zM14 13h6v6h-6zM10 8h7v5", harmonise: "M12 4v16M5 8h14M5 8l-2 6h5zM19 8l-3 6h5z", describe: "M5 20V11M12 20V4M19 20v-6",
  test: "M3 19c4 0 4-13 7-13s3 13 7 13M12 19c3 0 3-9 5-9s2 9 4 9", regression: "M4 20 20 5M6 13h.01M10 17h.01M12 9h.01M17 12h.01", time: "M3 16l5-5 4 3 8-9M16 5h4v4", ml: "M12 4v4M12 8 6 13M12 8l6 5M6 13v6M18 13v6M4 19h4M16 19h4",
  psy: "M5 4h14v16H5zM8 9l1.5 1.5L12 8M14 9h2M8 15l1.5 1.5L12 14M14 15h2", politics: "M4 11h16v9H4zM8 11l2-7h6l-2 7M9 15h6", simulate: "M20 12a8 8 0 1 1-3-6.2M20 3v5h-5", places: "M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.500 7 12 7 12zM12 7v4",
  show: "M4 4v16h16M8 16v-4M12 16V8M16 16v-6", code: "M8 7l-5 5 5 5M16 7l5 5-5 5", other: "M6 12h.01M12 12h.01M18 12h.01" };
// Without a search: the categories, or the steps of the open one (S.pending.cat). Every step is in the page, the closed categories hidden.
function paletteHtml(q) {
  if (String(q ?? "").trim()) {
    const hits = searchSteps(S.latest, q);
    return hits.length ? `<p class="small muted" role="status">${hits.length} step${hits.length === 1 ? "" : "s"} fit. Enter adds the only one; a question goes to the assistant.</p><div class="rowlist">${hits.map((h) => paletteItem(h.def, h.category.title)).join("")}</div>`
      : `<p class="small muted" role="status">No step has these words. Press ✦ Ask to put the question to the assistant.</p>`;
  }
  const groups = grouped(S.latest), open = groups.find((g) => g.category.id === S.pending?.cat);
  return `<div class="rowlist palcats"${open ? " hidden" : ""}>${groups.map(({ category: c, defs }) => `<article class="rowitem palrow"><span class="palicon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PAL_ICONS[c.id] ?? PAL_ICONS.other}"/></svg></span><div class="rowtext"><button type="button" class="rowname" data-palopen="${esc(c.id)}"><b>${esc(c.title)}</b> <span class="muted">${defs.length}</span></button><p>${esc(c.text)}</p></div></article>`).join("")}</div>`
    + groups.map((g) => `<section class="palgroup" data-cat="${esc(g.category.id)}"${g === open ? "" : " hidden"}><button type="button" class="palback" data-palopen="">‹ All categories</button><h4>${esc(g.category.title)} <span class="muted">${g.defs.length}</span></h4><div class="rowlist">${g.defs.map((d) => paletteItem(d)).join("")}</div></section>`).join("");
}
function askCatalogue(q, module) {
  if (!String(q ?? "").trim()) return;
  ask(q, { type: "catalogue", id: module ?? "catalogue", module: module ?? null, label: module ? `Step ${module}` : "Step catalogue" });
}
// What the catalogue has for a question, or about one module: the facts for an answer.
function catalogueFacts(q, module) {
  const page = (id) => S.pageFile?.[id] ? "an ⓘ page with the theory" : "no ⓘ page";
  if (module) {
    const d = S.latest.find((x) => x.id === module);
    if (!d) return { text: `There is no step ${module}.`, tables: {} };
    const params = Object.entries(d.params?.properties ?? {}).map(([k, v]) => [k, v.description ?? "", (d.params?.required ?? []).includes(k) ? "yes" : ""]);
    return { text: `${d.title} (${d.id}, ${categoryOf(d.id).title}): ${d.description} It has ${page(d.id)}; add it with + in the pipeline (New step) or ask me to add it.`,
      tables: { settings: { columns: ["setting", "what it does", "required"], rows: params, num_rows: params.length },
        outputs: { columns: ["output", "what it holds"], rows: (d.outputs ?? []).map((o) => [o.name, o.description ?? ""]), num_rows: (d.outputs ?? []).length } } };
  }
  const hits = searchSteps(S.latest, q, { limit: 15 });
  if (!hits.length) {
    const cats = grouped(S.latest);
    return { text: `No step matches those words. The steps come in these categories: ${cats.map((g) => `${g.category.title} (${g.defs.length})`).join(", ")}. New step in the pipeline shows them all, with a search.`,
      tables: { categories: { columns: ["category", "steps", "what is in it"], rows: cats.map((g) => [g.category.title, g.defs.length, g.category.text]), num_rows: cats.length } } };
  }
  const rows = hits.map((h) => [h.def.title, h.def.id, h.category.title, stepSummary(h.def)]);
  return { text: `Steps that fit: ${hits.slice(0, 8).map((h) => `${h.def.title} (${h.def.id})`).join("; ")}${hits.length > 8 ? `, and ${hits.length - 8} more` : ""}. Each has an ⓘ page with the theory; add one with + in the pipeline (New step) or ask me to add it.`,
    tables: { steps: { columns: ["step", "id", "category", "what it does"], rows, num_rows: rows.length } } };
}
function drawInspector(kind) {
  const box = $(`i-${kind}`);
  if (!box) return;
  // The model and the analysis each have an inspector on the page at the same
  // time: ids are unique per inspector, and lookups stay inside this one.
  const pre = kind === "model" ? "" : "a-";
  const $b = (id) => box.querySelector(`#${pre}${id}`);
  const wf = wfOf(kind);
  if (S.pending?.kind === kind) {
    // The catalogue in categories, with a search over names and a question for the assistant (owner, 2026-12-19).
    const q = S.pending.q ?? "";
    box.innerHTML = `<div class="pad"><h3>New step</h3><p class="small muted">Choose what this step does. ${S.pending.alongside ? `It reads the same input as “${esc(S.pending.alongside)}”, so both run at the same time.` : "It reads from the step above."}</p>
      <div class="palsearch"><label class="sr-only" for="${pre}pal-q">Search the steps</label><input id="${pre}pal-q" type="search" value="${esc(q)}" placeholder="Search: a name, a word, or a question such as “which regression analyses are there?”" autocomplete="off">
      <button data-palask title="Ask the assistant which steps fit; the answer lands in the notebook">✦ Ask</button></div>
      <div class="palette" id="${pre}pal-list">${paletteHtml(q)}</div>
      <p><button data-cancel>Cancel</button></p></div>`;
    box.onchange = null;
    const input = $b("pal-q");
    input.oninput = () => { S.pending.q = input.value; $b("pal-list").innerHTML = paletteHtml(input.value); };
    input.onkeydown = (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      const hits = searchSteps(S.latest, input.value);
      if (/\?\s*$/.test(input.value) || !hits.length) askCatalogue(input.value); else if (hits.length === 1) addChosen(kind, hits[0].def.id);
    };
    box.onclick = (e) => {
      const ai = e.target.closest("[data-palai]");
      if (ai) { const d = S.latest.find((x) => x.id === ai.dataset.palai); askCatalogue(`What does the step “${d?.title ?? ai.dataset.palai}” do, and when do I use it?`, ai.dataset.palai); return; }
      const cat = e.target.closest("[data-palopen]");
      if (cat) {
        const was = S.pending.cat;
        S.pending.cat = cat.dataset.palopen;
        $b("pal-list").innerHTML = paletteHtml("");
        $b("pal-list").querySelector(S.pending.cat ? `[data-cat="${S.pending.cat}"] .palback` : `[data-palopen="${was}"]`)?.focus({ preventScroll: !!S.pending.cat });
        if (S.pending.cat) box.querySelector(".palsearch")?.scrollIntoView({ block: "nearest" });
        return;
      }
      if (e.target.closest("[data-palask]")) { askCatalogue(input.value.trim() || "Which steps are there, by category?"); return; }
      const a = e.target.closest("[data-mod]"); if (a) addChosen(kind, a.dataset.mod);
      if (e.target.closest("[data-cancel]")) { S.pending = null; drawGraph(kind); drawInspector(kind); }
    };
    if (q) input.focus();
    return;
  }
  const s = wf.steps.find((x) => x.id === S.sel[kind]) ?? wf.steps.at(-1);
  if (!s) { box.innerHTML = `<div class="pad msg-empty">No steps yet. Use + to add one.</div>`; return; }
  S.sel[kind] = s.id;
  const res = S.results[kind] ?? previewOf(kind, s);
  let sm = res?.samples?.[s.id];
  const rep = res?.report?.steps?.find((x) => x.id === s.id);
  const def = findDef(S.defs, s.module, s.version);
  const show = s.show ?? { what: "off", rows: 5, sample: "first" };
  const outs = (def?.outputs ?? []).map((o) => o.name);
  let outPick = "";
  if (outs.length > 1) { // several results (World3 sectors): choose which one to look at
    const cur = outs.includes(S.selOut?.[s.id]) ? S.selOut[s.id] : outs[0];
    const t = res?.tables?.[`${s.id}.${cur}`];
    sm = t ? { columns: t.schema.map((f) => f.name), rows: t.rows.slice(0, show.rows ?? 5), num_rows: t.num_rows } : null;
    outPick = `<span class="seg" id="${pre}out-pick">${outs.map((o) => `<button data-o="${esc(o)}" class="${o === cur ? "on" : ""}">${esc(cap(o))}</button>`).join("")}</span>`;
  }
  const probs = problemsOf(kind)[s.id] ?? [];
  // What is only still to choose is no mistake: it is said in the names of the form.
  const missing = probs.filter((m) => /^Parameter “.*” (is required|needs at least one entry)\.$/.test(m)), wrong = probs.filter((m) => !missing.includes(m));
  const todo = missing.map((m) => nameOf(def, m.match(/“(.*?)”/)[1]));
  const fields = def ? paramFields(def, s.params ?? {}, { datasets: Object.keys(S.model?.data ?? {}), columns: columnsFor(kind, s), usesData: "data" in (s.params ?? {}) }) : [];
  const panel = `${s.module === "viz.chart" ? `<h3>Charts</h3>${chartPanel(kind, s, res)}` : s.module === "viz.distribution" ? `<h3>Chart</h3>${res?.tables?.[`${s.id}.box`] ? distPanelOf(s, res.tables, true, drawnOrigins(kind, s, s.params?.column)) : noChartYet(kind, s)}` : s.module === "viz.map" ? `<h3>Map</h3>${res?.tables?.[`${s.id}.map`] ? mapPanel(namedMap(s, drawnOrigins(kind, s, s.params?.value)), res.tables) : noChartYet(kind, s)}` : s.module === "viz.kanban" ? `<h3>Board</h3>${res?.tables?.[`${s.id}.board`] ? boardPanel(s, res.tables) : noChartYet(kind, s)}` : s.module === "out.report" ? `<h3>Report</h3>${reportPanel(kind, s, res)}` : s.module === "out.publish" ? `<h3>Page to publish</h3>${reportPanel(kind, s, res)}<p class="small"><button id="${pre}btn-publish">⇩ Download the page (HTML)</button> <span class="muted">Put the file on a website, or send it round.</span></p>` : s.module === "viz.dashboard" ? `<h3>Dashboard</h3><div class="dash" id="${pre}dash" aria-live="polite">${res?.tables ? "Building the dashboard…" : `<div class="msg-empty">Run the pipeline to build the dashboard.</div>`}</div>` : FILE_STEPS.has(s.module) ? `<h3>File</h3>${exportPanel(kind, s, res)}` : `<h3>Output · statistics + sample</h3>${outPick}${sm && sm.rows.length ? tableHTML(sm, 5) : `<div class="msg-empty">Run the pipeline to see a sample.</div>`}`}`;
  box.innerHTML = `<div class="tabs"><a class="on">Step</a></div><div class="pad">
    <h4>${wrong.length ? `<span class="errsign">!</span>` : ""}${esc(stepLabel(s))}</h4><div class="small">${esc(def?.title || (S.defs.failed?.some((f) => f.id === s.module) ? `${s.module}: not loaded` : "Unknown module"))}${S.pageFile?.[s.module] ? ` <button class="infobtn" data-explain="${esc(s.module)}" title="What this step does and the theory behind it" aria-label="Explanation of ${esc(def?.title || s.module)}">ⓘ</button>` : ""}</div>
    ${todo.length ? `<div class="todobox small" role="status"><b>Still to choose:</b> ${esc(todo.join(", "))}</div>` : ""}
    ${wrong.length ? `<div class="probbox" role="alert"><b>What is wrong</b><ul>${wrong.map((m) => `<li>${esc(m)}</li>`).join("")}</ul></div>` : ""}
    ${repairs.paneHTML(kind, s)}
    <div data-formulas role="status">${formulaBox(warningsOf(kind, s))}</div>
    ${proposeUI.html(kind, s, def, pre)}
    ${readsData(s) ? nextUI.html({ kind, step: s.id }, !wf.steps.some((x) => Object.values(x.inputs ?? {}).some((ref) => String(ref).split(".")[0] === s.id))) : ""}
    ${inputPickHTML(kind, wf, s, def)}
    ${SIZED.includes(s.module) ? panel : ""}
    ${fields.length ? `<div class="pform" id="${pre}pform">${stepFormHTML(kind, s, def, fields, pre)}</div>` : `<p class="small muted">${def ? "This step needs no settings." : `${S.defs.failed?.some((f) => f.id === s.module) ? "This step type is not loaded" : "Unknown module"}: edit the parameters as JSON.`}</p>`}
    <div class="row small"><button id="${pre}btn-apply">Apply</button><span id="${pre}apply-msg" class="small" role="status">${esc(S.applied === s ? "Saved in the model." : "")}</span></div>
    ${CODE_MODULES.has(s.module) ? codeApprovalHTML(s, pre) + walkHTML(kind, s) : ""}
    ${SIZED.includes(s.module) ? "" : panel}
    ${inputPickHTML(kind, wf, s, def, true)}
    ${inputTables(kind, s)}
    ${dataPanel(s)}
    <details class="fgroup" data-open="#about"${formOpen(kind, s, "#about") ? " open" : ""}><summary><b>Name and details of this step</b><span class="small muted">${esc(s.id)}${rep ? ` · ${rep.seconds.toFixed(3)} s` : ""}</span></summary><div class="fgbody">
    <div class="mono muted small">${esc(s.module)} ${esc(s.version)}${def ? ` · ${esc(def.kind)}` : ""}</div>
    <dl class="kv">
      <dt><label for="${pre}in-title">Name</label></dt><dd><input id="${pre}in-title" value="${esc(s.title ?? "")}" placeholder="${esc(stepLabel({ id: s.id }))}" title="Short name shown in the pipeline (2–3 words)"></dd>
      <dt><label for="${pre}in-id">Id</label></dt><dd><input id="${pre}in-id" class="mono" value="${esc(s.id)}" title="Technical id: letters, digits, _ and -; other steps refer to it"><span id="${pre}id-msg" class="small"></span></dd>
      <dt>Output</dt><dd>${sm ? `${fmt.format(sm.num_rows)} rows · ${sm.columns.length} columns` : "not run yet"}</dd>
      <dt>Time</dt><dd>${rep ? `${rep.seconds.toFixed(3)} s${rep.info?.checkpoint ? ` · checkpoint ${esc(rep.info.checkpoint)}` : ""}` : "—"}</dd>
      <dt>Fingerprint</dt><dd class="mono">${rep?.fingerprint ? esc(rep.fingerprint.slice(0, 20)) + "…" : "—"}</dd>
    </dl>
    <details class="pjson"${def ? "" : " open"}><summary class="small">Edit as JSON</summary><textarea class="mono" id="${pre}in-params" spellcheck="false" aria-label="Parameters of this step (JSON)">${esc(JSON.stringify(s.params ?? {}, null, 2))}</textarea><button type="button" data-applyjson>Apply the JSON</button></details>
    </div></details>
    <div class="small muted">Kept: statistics and a small sample (ADR-0021). Writing the full result as Parquet comes later.</div>
    <h3>Show in runbook (saved in the workflow)</h3>
    <div class="showset">
      <span>Show</span><span class="seg" id="${pre}show-what">${["off", "input", "output"].map((w) => `<button data-w="${w}" class="${show.what === w ? "on" : ""}">${w}</button>`).join("")}</span>
      <span>Rows</span><input id="${pre}show-rows" aria-label="Rows to show in the runbook" type="number" min="1" max="1000" value="${show.rows ?? 5}">
      <span>Sample</span><select id="${pre}show-sample" aria-label="Which rows to show in the runbook"><option value="first">first rows</option><option value="random"${typeof show.sample === "object" ? " selected" : ""}>random, seed ${typeof show.sample === "object" ? show.sample.random : 42}</option></select>
    </div>
    <div class="small muted">Statistics are always shown. This setting changes what is shown, not what is computed.</div></div>`;
  proposeUI.wire(kind, s, box);
  if (readsData(s)) nextUI.wire({ kind, step: s.id }, box);
  if (s.module === "viz.chart") wireChartPanel(kind, s, box);
  if (s.module === "out.publish") $b("btn-publish")?.addEventListener("click", () => HANDLERS.download_publication({ step: s.id, pipeline: kind }).catch((e) => log("ERROR", "publish", e.message)));
  if (s.module === "viz.dashboard" && res?.tables) fillDashboard(kind, s, $b("dash")).catch((e) => { const el = $b("dash"); if (el) el.textContent = `The dashboard could not be built: ${e.message}`; });
  if (CODE_MODULES.has(s.module)) $b("btn-approve")?.addEventListener("click", () => approveCode(kind, s, !codeApprovals.has(s.params?.code ?? "")));
  box.querySelectorAll(".prows").forEach((pr) => pr.addEventListener("click", (e) => {
    const list = pr.querySelector(".rlist");
    if (e.target.closest("[data-rowadd]")) {
      list.append(pr.querySelector("template").content.cloneNode(true));
      list.lastElementChild.querySelector("[data-sub]")?.focus();
    } else if (e.target.closest("[data-rowdel]")) {
      e.preventDefault();
      const row = e.target.closest("[data-row]");
      if (list.children.length > 1) row.remove();
      else row.replaceWith(pr.querySelector("template").content.cloneNode(true));
      apply(true);
    }
  }));
  // Which parts of the form are open stays when it is drawn again.
  box.querySelectorAll("details[data-open]").forEach((d) => d.addEventListener("toggle", () => { const k = formKey(kind, s) + d.dataset.open; S.formOpen ??= new Set(); if (d.open) S.formOpen.add(k); else S.formOpen.delete(k); }));
  box.onclick = (e) => {
    const goal = e.target.closest("[data-goal]"), ct = e.target.closest("[data-ctype]"), done = e.target.closest("[data-slotdone]"), ins = e.target.closest("[data-ins]"), get = e.target.closest("[data-getcols]");
    if (S.readOnly && (goal || ct)) { refuseEdit(); return; }
    const walk = e.target.closest("[data-walkto]"), begin = e.target.closest("[data-walkstart]");
    if (walk) { walkTo(kind, s, walk.dataset.walkto); return; }
    if (begin) {
      begin.disabled = true; begin.textContent = "Running the code…";
      walkCode(kind, s.id).then((x) => { if (!x.ok) toast(x.error); if (S.sel[kind] === s.id) { drawInspector(kind); if (x.ok) walkTo(kind, s, S.walk.at); } });
      return;
    }
    const at = goal ? `[data-goal="${goal.dataset.goal}"]` : ct ? `[data-ctype="${ct.dataset.ctype}"]` : null;
    if (goal) setChartGoal(kind, s, goal.dataset.goal);
    else if (ct) setChartGoal(kind, s, goalOf(s.module, ct.dataset.ctype).id, ct.dataset.ctype);
    else if (done) { const d = done.closest("details"); d.open = false; d.querySelector("summary").focus(); }
    else if (ins) { const t = box.querySelector(`#${CSS.escape(ins.dataset.into)}`), a = t.selectionStart ?? t.value.length, z = t.selectionEnd ?? a; t.value = `${t.value.slice(0, a)}${ins.dataset.ins}${t.value.slice(z)}`; t.focus(); t.setSelectionRange(a + ins.dataset.ins.length, a + ins.dataset.ins.length); apply(true); }
    else if (get) {
      get.disabled = true; get.textContent = "Looking up the columns…";
      peekColumns(kind, s).then((x) => { if (!x.ok) { const m = `The columns are not known yet. ${x.error}`; log("WARN", "editor", m, s.id); toast(m); } if (S.sel[kind] === s.id) drawInspector(kind); });
    } else if (e.target.closest("[data-applyjson]")) apply(false);
    else if (e.target.closest("[data-drawchart]")) { e.target.closest("[data-drawchart]").disabled = true; previewStep(kind, s.id).then((x) => { if (!x.ok) toast(`The chart could not be drawn. ${x.error}`); }); paintPreview(kind); }
    if (at) $(`i-${kind}`)?.querySelector(at)?.focus();
  };
  box.oninput = (e) => { if (e.target.matches("[data-walkrange]")) walkTo(kind, s, e.target.value); };
  box.querySelectorAll("select[data-inp]").forEach((el) => (el.onchange = () => {
    snapshot(kind);
    const again = el.dataset.inp === "data" && chartUntouched(s);
    if (el.value) (s.inputs ??= {})[el.dataset.inp] = el.value; else delete s.inputs?.[el.dataset.inp];
    if (again) startChart(kind, s);
    afterEdit(kind);
    previewSoon(kind, s.id);
  }));
  const fail = (el, text) => { el.textContent = text; el.className = "status-bad small"; };
  $b("in-id").onchange = (e) => {
    const nid = e.target.value.trim();
    if (nid === s.id) return;
    if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(nid)) { fail($b("id-msg"), " Use letters, digits, _ and - (start with a letter)."); return; }
    snapshot(kind);
    const old = s.id;
    if (!renameStep(wfOf(kind), old, nid, kind === "model" ? S.model : null)) { undoDrop(kind); fail($b("id-msg"), ` “${nid}” is already used by another step.`); return; }
    S.sel[kind] = nid;
    if (S.selOut?.[old]) { S.selOut[nid] = S.selOut[old]; delete S.selOut[old]; }
    afterEdit(kind);
  };
  // Apply the form: on every change of a field (so a run, a save or a reload
  // never loses what was typed, owner 2026-12-18), and with the Apply button,
  // which also takes the JSON. auto: keep the inspector as it is (focus and an
  // empty new row stay) and only refresh what shows the parameters elsewhere.
  const drawn = { form: readParams(fields, readForm(box)).params, params: s.params ?? {} };
  const apply = (auto = false) => {
    let p;
    const msg = $b("apply-msg");
    box.querySelectorAll("[data-err]").forEach((el) => (el.textContent = ""));
    box.querySelectorAll(".pfield .bad").forEach((el) => { el.classList.remove("bad"); el.removeAttribute("aria-invalid"); });
    const jsonText = $b("in-params").value, jsonChanged = jsonText.trim() !== JSON.stringify(s.params ?? {}, null, 2).trim();
    if (!auto && (jsonChanged || !fields.length)) {
      try { p = JSON.parse(jsonText); } catch (e) { fail(msg, `not valid JSON: ${e.message}`); return false; }
    } else {
      const { params, errors } = readParams(fields, readForm(box));
      // Something that is still to choose does not keep the rest from being saved; the form and the step say what is missing.
      if (auto) for (const [k, m] of Object.entries(errors)) if (m === "Required." || m === "Add at least one row.") delete errors[k];
      if (Object.keys(errors).length) {
        for (const [k, m] of Object.entries(errors)) {
          const el = box.querySelector(`[data-err="${CSS.escape(k)}"]`); if (el) el.textContent = m;
          const inp = box.querySelector(`[data-pf="${CSS.escape(k)}"]`); if (inp) { inp.classList.add("bad"); inp.setAttribute("aria-invalid", "true"); }
        }
        fail(msg, "Not applied: fix the fields marked in red.");
        return false;
      }
      // Keys the form does not show (e.g. path filled in from the dataset) stay as they were.
      const shown = new Set(fields.map((f) => f.key));
      p = keepUntouched({ ...Object.fromEntries(Object.entries(s.params ?? {}).filter(([k]) => !shown.has(k))), ...params }, drawn);
    }
    const t = $b("in-title").value.trim();
    if (JSON.stringify(p) === JSON.stringify(s.params ?? {}) && (t || undefined) === s.title) { if (!auto) { msg.textContent = "No changes."; msg.className = "small muted"; } return; }
    const before = s.params ?? {}, renamed = (t || undefined) !== s.title, shown = S.results[kind] ?? previewOf(kind, s);
    snapshot(kind);
    s.params = p;
    if (t) s.title = t; else delete s.title;
    if (kind === "model") S.dirty = true;
    // Only how its charts look: nothing to compute again, so the result stays on screen.
    if (!renamed && pageOnly(kind, s, before, shown)) { keepShown(kind); return true; }
    if (!auto) { afterEdit(kind); previewSoon(kind, s.id); return true; }
    S.results[kind] = S.results[kind] && null;
    S.stepState[kind] = {};
    keepResults();
    remember();
    $b("in-params").value = JSON.stringify(s.params ?? {}, null, 2);
    const signs = box.querySelector("[data-formulas]"), said = formulaBox(warningsOf(kind, s));
    if (signs && signs.innerHTML !== said) signs.innerHTML = said;
    msg.textContent = "Saved in the model."; msg.className = "small status-good";
    drawGraph(kind);
    renderOverviewFlow(); renderDataBlock();
    previewSoon(kind, s.id);
    return true;
  };
  $b("btn-apply").onclick = () => apply(false);
  box.onchange = (e) => { // a property, not a listener: the box stays, its contents are redrawn
    const el = e.target;
    if (el.matches("[data-colsel]") && el.value === "\u0000") { // a column that is not in the list
      const inp = document.createElement("input");
      inp.dataset.sub = el.dataset.sub; inp.setAttribute("aria-label", el.getAttribute("aria-label")); inp.placeholder = "Name of the column";
      el.replaceWith(inp); inp.focus();
      return;
    }
    if (!el.closest(".pform") && el.id !== `${pre}in-title`) return;
    const slot = el.closest("details.slot"), one = slot && el.type === "radio", key = el.closest("[data-pf]")?.dataset.pf, val = el.value;
    if (one) (S.formOpen ??= new Set()).delete(formKey(kind, s) + slot.dataset.open);
    const ok = apply(true);
    // A click changes what the rest of the form shows: draw it again and keep the place. A list being filled in stays as it is.
    if (ok === false || !(el.type === "radio" || el.type === "checkbox" || el.tagName === "SELECT" || el.matches("[data-other]")) || el.closest(".prows")) return;
    if (ok) S.applied = s;
    drawInspector(kind);
    S.applied = null;
    const f = key && $(`i-${kind}`).querySelector(`[data-pf="${CSS.escape(key)}"]`);
    if (f) (one || el.matches("[data-other]") ? f.querySelector("summary") : [...f.querySelectorAll("input")].find((x) => x.value === val && (el.type !== "radio" || x.checked)) ?? f)?.focus({ preventScroll: true });
  };
  const setShow = (patch) => {
    snapshot(kind);
    const cur = { what: "off", rows: 5, sample: "first", ...(s.show ?? {}), ...patch };
    if (cur.what === "off") delete s.show; else s.show = { what: cur.what, rows: Math.max(1, Math.min(1000, Number(cur.rows) || 5)), sample: cur.sample };
    if (kind === "model") S.dirty = true;
    remember();
    drawGraph(kind); drawInspector(kind);
  };
  box.querySelectorAll(`#${pre}show-what button`).forEach((b) => (b.onclick = () => setShow({ what: b.dataset.w })));
  box.querySelectorAll(`#${pre}out-pick button`).forEach((b) => (b.onclick = () => { S.selOut = { ...(S.selOut ?? {}), [s.id]: b.dataset.o }; drawGraph(kind); drawInspector(kind); }));
  $b("show-rows").onchange = (e) => setShow({ rows: Number(e.target.value) });
  $b("show-sample").onchange = (e) => setShow({ sample: e.target.value === "random" ? { random: 42 } : "first" });
}

function proposeAnalysis() {
  const a = stripPriv(S.model.analyses[0].pipeline), m = stripPriv(S.model.pipeline);
  const ch = changedSteps();
  const removed = m.steps.filter((s) => !a.steps.find((x) => x.id === s.id)).map((s) => s.id);
  const msg = `Copy the analysis into the model pipeline? Changed or new: ${[...ch].join(", ") || "none"}. Removed: ${removed.join(", ") || "none"}. The model becomes version ${S.model.version + 1} when you save it.`;
  if (!confirmBar(msg, () => { snapshot("model"); setWf("model", JSON.parse(JSON.stringify(a))); S.model.pipeline.id = m.id; S.model.pipeline.title = m.title; afterEdit("model"); location.hash = "#pipeline"; })) return;
}
function confirmBar(msg, yes, { text = "Copy into model", not = "Cancel", no = () => {} } = {}) {
  const t = $("toast");
  t.innerHTML = `<span>${esc(msg)}</span><button data-y>${esc(text)}</button><button data-n>${esc(not)}</button>`;
  t.hidden = false;
  clearTimeout(toastTimer);
  t.querySelector("[data-y]").onclick = () => { t.hidden = true; yes(); };
  t.querySelector("[data-n]").onclick = () => { t.hidden = true; no(); };
  return true;
}

// ------------------------------------------------------------ data mode
function renderData() {
  const v = $("v-data"), place = wizPlace(v);
  grid?.destroy(); grid = null;
  const list = datasetsOfModel();
  const cur = list.find((d) => d.id === S.dataView.ds) ?? list[0];
  if (cur) S.dataView.ds = cur.id;
  // "What next?" stands above the rows of data that no step of the pipeline reads yet (A47).
  const nextFor = (d) => (S.model.data?.[d.name] && !usedBy(d).includes("model") ? { data: d.name } : null);
  const usedBy = (d) => [["model", S.model.pipeline], ["analysis", S.model.analyses[0].pipeline]].filter(([, w]) => w.steps.some((s) => datasetFor(s)?.id === d.id)).map(([k]) => k);
  v.innerHTML = `<div class="page">${header("Data", "View the datasets of this model, their statistics and their rows. Originals are read-only (ADR-0009).")}
   <div class="pb"><aside class="pane w250 scrollcol"><h3>Data of this model</h3>${S.removedData && !S.model.data?.[S.removedData.name] ? `<div class="pad small"><button id="btn-restore">↶ Restore “${esc(S.removedData.name)}”</button></div>` : ""}<div class="tree">${list.map((d) => `<a data-ds="${esc(d.id)}" class="${cur?.id === d.id ? "on" : ""}">${untrusted(d) ? `<span class="warnsign" title="${esc(warnText(d))}">⚠</span>` : ""}${esc(shortTitle(d))}<small>${d.rows != null ? `${fmt.format(d.rows)} rows · ` : ""}${esc(STATUS_TEXT[dsStatus(d)] ?? "")}${usedBy(d).length ? ` · used by ${usedBy(d).join(", ")}` : ""}</small></a>`).join("") || `<div class="pad small muted">None yet. A new workspace starts empty; add data below.</div>`}</div>
     <div class="pad"><button id="btn-adddata" aria-pressed="${!!S.dataView.add}">＋ Add data</button></div></aside>
   <div class="col grow1">${S.dataView.add || !cur ? `<div class="scrollcol">${addWizard()}</div>` : cur ? `<div class="toolbar"><b>${esc(cur.title)}</b><span class="muted small">${esc(cur.url ?? cur.path)}</span><span class="grow"></span>${dataTools(cur)}<button id="btn-def" aria-pressed="${S.dataView.def}">${S.dataView.def ? "Show rows" : "Definition"}</button>${cur.embedded || cur.url ? "" : `<a class="small" href="../${esc(cur.path)}" download>⇩ Download</a>`}</div>
     ${nextFor(cur) ? nextUI.html(nextFor(cur), true) : ""}${S.dataView.def ? "" : `${rowsBar(cur)}${dataTerms(cur)}`}
     <div class="scrollcol pad16${S.dataView.def ? "" : " rowspane"}" id="data-main"${S.dataView.def ? ` tabindex="0" aria-label="Definition of the dataset"` : ""}>${S.dataView.def ? `${cur.description ? `<p class="small">${esc(cur.description)}</p>` : ""}${defInfo(cur)}${colsTable(cur)}` : rowsView()}</div>` : `<div class="msg-empty">This model has no data yet. Add a workspace file or an https:// address on the left, or take a set from another model file (.qs).</div>`}</div>
   </div></div>`;
  v.querySelectorAll(".tree a[data-ds]").forEach((a) => (a.onclick = () => { S.dataView = viewOf(a.dataset.ds); renderData(); }));
  $("btn-def")?.addEventListener("click", () => { S.dataView.def = !S.dataView.def; renderData(); });
  if (cur && !S.dataView.def && !S.dataView.add) wireRows(cur);
  if (cur && S.dataView.def && !S.dataView.add && S.model.data?.[cur.name]) { wireNames(cur); columnsForNames(cur); }
  if (cur && !S.dataView.add && nextFor(cur)) nextUI.wire(nextFor(cur), v);
  $("btn-adddata").onclick = () => { S.dataView.add = !S.dataView.add; renderData(); if (S.dataView.add) $("wiz-h")?.focus(); };
  if (S.dataView.add || !cur) { wireAddWizard(); backToPlace(v, place); }
  v.querySelectorAll("[data-take]").forEach((a) => (a.onclick = () => {
    const n = a.dataset.take, e = S.fromQs.list.find(([k]) => k === n)?.[1];
    if (S.model.data?.[n] || !e) return;
    addData(n, null, JSON.parse(JSON.stringify(e)), { lenient: true }).then(() => { S.dataView.add = true; renderData(); }).catch((err) => log("ERROR", "data", err.message)); // stay in the list: take more
  }));
  v.querySelector("[data-pin]")?.addEventListener("click", async (ev) => { await S.cache.pin(cur.url, ev.target.dataset.pin === "1"); renderData(); });
  v.querySelector("[data-drop]")?.addEventListener("click", async () => { await S.cache.drop(cur.url); log("INFO", "data", `Local copy of '${cur.name}' removed.`); renderData(); renderDataBlock(); });
  v.querySelector("[data-dropfile]")?.addEventListener("change", async (ev) => {
    const f = ev.target.files?.[0];
    if (f) { const r = await useDownloadedFile(cur.name, f); if (!r.ok) log("ERROR", "data", r.error); renderData(); renderDataBlock(); }
  });
  v.querySelector("[data-usestep]")?.addEventListener("click", () => useInPipeline(cur));
  v.querySelector("[data-rmds]")?.addEventListener("click", () => removeData(cur.name));
  $("btn-restore")?.addEventListener("click", () => restoreData());
}
// A file the person downloaded from a source's own address (A9b): checked
// against the source, then kept as its local copy, as if it had been fetched.
async function useDownloadedFile(name, file) {
  const d = S.datasets.find((x) => x.name === name);
  if (!d?.url) return { ok: false, error: `'${name}' is no source on the web` };
  if (!S.cache) return { ok: false, error: "This browser keeps no local copies (the data cache is off)." };
  const lines = (await file.slice(0, 65536).text()).split(/\r?\n/);
  const m = matchesSource(d.url, file.name, lines[0], lines[1]);
  if (!m.ok) return { ok: false, error: `${file.name} does not match '${name}': ${m.why}.` };
  const got = await S.cache.put(d.url, file, { keep: new Set(S.datasets.filter((x) => x.url).map((x) => x.url)) });
  if (!got.ok) return { ok: false, error: got.reason };
  const e = S.model.data[name];
  if (isSdmx(d.url) || !e.fingerprint) { e.fingerprint = got.fingerprint; dataChanged(); S.dirty = true; remember(); }
  log("INFO", "data", `${file.name} (${fmtBytes(file.size)}) is now the local copy of '${name}'; runs read it from this computer.`);
  announce(`The downloaded file is used for ${name}.`);
  return { ok: true, name, bytes: file.size };
}
const debounce = (fn, ms) => { let h; return (...a) => { clearTimeout(h); h = setTimeout(() => fn(...a), ms); }; };
// ------------------------------------------------ sources for a research question (A9d)
async function sourceIndex() {
  S.sourceIndex ??= fetchJSON("app/data/source_index.json").catch((e) => { S.sourceIndex = null; throw e; });
  return S.sourceIndex;
}
// Candidates with what the person needs to judge them, and the tool call that adds each.
async function findSourcesForQuestion({ question, extra_words = [], providers = null, limit = 12 }) {
  const idx = await sourceIndex();
  const on = Object.keys(DISCOVER_PROVIDERS).filter(dataSourceOn);
  const r = discover(idx, question, { extraWords: extra_words, providers: on.filter((p) => !providers?.length || providers.includes(p)), limit, perProvider: 4 });
  const lic = (p) => (S.sources?.sources ?? []).find((s) => s.adapter === (p === "CBS" ? "cbs" : p === "WB" ? "worldbank" : p === "OWID" ? "owid" : hasOpenSource(p) ? `opendata:${p}` : `sdmx:${p}`))?.licence ?? "see the catalogue";
  return {
    concepts: r.concepts,
    index_built: idx.built,
    candidates: r.candidates.map((c) => ({ ...c, provider_name: DISCOVER_PROVIDERS[c.provider], licence: lic(c.provider),
      add_with: c.provider === "CBS" ? { tool: "add_cbs_data", table: c.id } : c.provider === "WB" ? { tool: "add_wb_data", indicator: c.id } : c.provider === "OWID" ? { tool: "add_owid_data", chart: c.id } : hasOpenSource(c.provider) ? { tool: "add_office_data", office: c.provider, table: c.id, note: "office_table gives its variables and codes" } : hasCodes(c.provider) ? { tool: "add_sdmx_data", provider: c.provider, flow: c.id, note: "sdmx_table gives its main series and codes" } : { tool: "add_sdmx_data", provider: c.provider, flow: c.id, note: "choose a key: the dimensions come from the institute's structure" } })),
  };
}
async function discoverFacts(q) {
  const r = await findSourcesForQuestion({ question: q });
  if (!r.candidates.length) return { text: `I found no table for “${q}” in the index of ${Object.keys(DISCOVER_PROVIDERS).filter(dataSourceOn).map((p) => DISCOVER_PROVIDERS[p]).join(", ") || "any source: all are switched off in Settings › Data sources"}. Name the subject in other words (such as unemployment, wages, prices, emissions), or search the catalogue on the Data page.`, tables: {} };
  const by = [...new Set(r.candidates.map((c) => c.provider_name))];
  return {
    text: `For “${q}” (${r.concepts.join(", ") || "plain words"}) these tables fit best, from ${by.join(", ")}. First per provider: ${by.map((p) => { const c = r.candidates.find((x) => x.provider_name === p); return `${p}: ${c.title} (${c.id})`; }).join("; ")}. The first of each provider is usually its main table. Add one with Add data on the Data page, or ask me to add it.`,
    tables: { candidates: { columns: ["provider", "table", "title", "years", "licence"], rows: r.candidates.map((c) => [c.provider_name, c.id, c.title, c.from ? `${c.from}–${c.to ?? ""}` : "", c.licence]), num_rows: r.candidates.length } },
    notes: ["Definitions can differ between providers (unemployment by the ILO definition or by registration, for instance): compare them before you put series side by side."],
  };
}

// ------------------------------------------------ the Add data wizard (A9c, ADR-0037)
// One place to add data. First: where does it come from? Then the same path
// for every source: find, choose, preview, add. Every step is also a tool.
const ADD_FROM = [
  ["public", "Public data source", "Statistical offices, international organisations and open-data portals, from a checked catalogue"],
  ["file", "A file from your computer", "CSV, Excel or Parquet; or a .qs model file to copy data from"],
  ["type", "Type or paste a table", "Rows copied from a spreadsheet, or CSV; stored in the model file"],
  ["url", "Your own web address", "A file or an API on the web (https://), at your own responsibility"],
  ["map", "A map service", "Noise, air, heat, borders and other maps: the address of a WCS, WFS, WMS or OGC API Features service"],
  ["workspace", "This workspace", "A file or a model file in the workspace folder"],
];
const wizMsg = (t, bad = false) => { const m = $("wiz-msg"); if (m) { m.textContent = t; m.className = `small${bad ? " status-bad" : ""}`; } };
function addWizard() {
  const from = S.addFrom ?? "public";
  return `<div class="pad16 addwiz"><h2 id="wiz-h" tabindex="-1">Add data</h2>
    <fieldset class="wizfrom"><legend>Where does it come from?</legend>${ADD_FROM.map(([k, title, sub]) => `<label class="wizopt"><input type="radio" name="addfrom" value="${k}"${from === k ? " checked" : ""}><span><b>${title}</b><small>${sub}</small></span></label>`).join("")}</fieldset>
    <div id="wiz-panel">${from === "public" ? catalogPanel() : from === "file" ? filePanel() : from === "type" ? typePanel() : from === "map" ? mapServicePanel() : from === "url" ? urlPanel(false) : urlPanel(true)}</div>
    <div class="small" id="wiz-msg" role="status"></div></div>`;
}
// What a person may do with data, in plain words (data-terms.js): closed under a chart, open where data is chosen.
// about: the data they are about, [{title, attribution}], where more than one dataset can be meant (owner, 2026-12-31).
function termsBox(t, open = true, about = [], several = about.length > 1) {
  const names = about.map((x) => `“${x.title}”`), few = names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} more`] : names, whose = few.length > 1 ? `${few.slice(0, -1).join(", ")} and ${few.at(-1)}` : few[0];
  const data = several ? `<p>This is about:</p><ul>${about.map((x) => `<li>${esc(x.title)}${x.attribution ? ` (${esc(x.attribution)})` : ""}</li>`).join("")}</ul>` : "";
  const link = (u, text) => (u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${text}</a>` : "");
  return `<details class="dterms small" data-terms="${t.state}"${open ? " open" : ""}><summary>${t.state === "open" ? "" : "⚠ "}<b>${whose ? `Terms for ${esc(whose)}:` : "Terms for you:"}</b> ${esc(t.summary)}.</summary>${data}${t.must.length ? `<ul>${t.must.map((x) => `<li>${esc(x)}.</li>`).join("")}</ul>` : ""}${t.not.length ? `<p>Mind: ${esc(t.not.join(". "))}.</p>` : ""}${t.url || t.page ? `<p>${link(t.url, "Full terms")}${link(t.page, "What the publisher says")}</p>` : ""}</details>`;
}
const LIC_TEXT = { A: "Open licence, works straight from the browser", B: "Licence fine; needs a key, a download, or a licence check per dataset", C: "Usable with a restriction: read the flag" };
// Search the catalogue: words in name, maintainer, themes, protocol and notes; filters as in ADR-0037.
function findSources({ query = "", theme = "", provider_type = "", licence_class = "", access = "" } = {}) {
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  const used = new Set(Object.values(S.model?.data ?? {}).map((d) => (d?.sdmx ? `sdmx:${d.sdmx.provider}` : d?.cbs ? "cbs" : d?.worldbank ? "worldbank" : d?.owid ? "owid" : d?.opendata ? `opendata:${d.opendata.source}` : "")).filter(Boolean));
  return (S.sources?.sources ?? []).filter((s) => {
    const hay = [s.id, s.name, s.maintainer, s.protocol, s.coverage, s.notes, ...(s.themes ?? [])].join(" ").toLowerCase();
    return words.every((w) => hay.includes(w)) && (!theme || s.themes.includes(theme)) && (!provider_type || s.provider_type === provider_type)
      && (!licence_class || s.licence_class === licence_class) && (!access || s.access === access);
  }).map((s) => ({ ...s, used: used.has(s.adapter ?? ""), off: !!dataSource(s.adapter) && !dataSourceOn(s.adapter) }))
    .sort((a, b) => (b.used - a.used) || (!!b.adapter - !!a.adapter) || a.licence_class.localeCompare(b.licence_class) || (S.sources.provider_types.indexOf(a.provider_type) - S.sources.provider_types.indexOf(b.provider_type)));
}
function catalogPanel() {
  const f = S.catFilter ??= {}, cat = S.sources ?? {};
  const sel = (id, label, opts, v) => `<label class="small">${label} <select id="${id}"><option value="">any</option>${opts.map((o) => `<option${o === v ? " selected" : ""}>${esc(o)}</option>`).join("")}</select></label>`;
  const list = findSources(f), cur = (cat.sources ?? []).find((s) => s.id === S.catPick);
  const d = S.discover;
  return `<div class="discover"><label class="small" for="disc-q">Describe what you want to study</label><div class="addform"><input id="disc-q" type="search" placeholder="the global trend in wage growth; werkloosheid in Europa…" value="${esc(d?.q ?? "")}"><button id="disc-go">Find tables</button></div>
    ${d?.candidates ? (d.candidates.length ? `<ul class="catlist" data-place="${esc(`candidates ${d.q}`)}" aria-label="Candidate tables">${d.candidates.map((c, i) => `<li><button data-cand="${i}"><b>${esc(c.title)}</b><small>${esc(c.provider_name)} · <span class="mono">${esc(c.id)}</span>${c.from ? ` · ${esc(c.from)}–${esc(c.to ?? "")}` : ""} · ${esc(c.licence)}</small></button></li>`).join("")}</ul>` : `<p class="small muted">No table found; try other words.</p>`) : ""}</div>
    <div class="catfind"><input id="cat-q" type="search" placeholder="search: unemployment, climate, exchange rates, CBS…" aria-label="Search the public sources" value="${esc(f.query ?? "")}">
      ${sel("cat-theme", "Theme", cat.themes ?? [], f.theme)}${sel("cat-type", "Provider", cat.provider_types ?? [], f.provider_type)}${sel("cat-class", "Licence class", ["A", "B", "C"], f.licence_class)}${sel("cat-access", "Access", ["direct", "key", "relay", "account"], f.access)}</div>
    <p class="small muted">${list.length} of ${(cat.sources ?? []).length} sources. Sources this model already uses come first, then those with a guided form. Left out on purpose: ${(cat.excluded ?? []).map((e) => esc(e.name)).join("; ")}.</p>
    <div class="catgrid"><ul class="catlist" data-place="${esc(`sources ${JSON.stringify(f)}`)}" aria-label="Public data sources">${list.map((s) => `<li><button data-src="${esc(s.id)}" aria-pressed="${s.id === S.catPick}"><b>${esc(s.name)}</b><small>${esc(s.maintainer)} · ${esc(s.protocol)} · <span class="lic lic-${s.licence_class}" title="${esc(LIC_TEXT[s.licence_class])}">${s.licence_class}</span> ${esc(s.licence)}${s.flag ? " · ⚠" : ""}${s.adapter ? " · guided" : ""}${s.used ? " · in this model" : ""}${s.off ? " · switched off" : ""}</small></button></li>`).join("") || `<li class="small muted">No source matches. Try fewer words, or another theme.</li>`}</ul>
    <div class="catdetail" id="cat-detail">${cur ? sourceDetail(cur) : `<p class="small muted">Choose a source to see its licence, coverage and how to add it.</p>`}</div></div>`;
}
function sourceDetail(s) {
  const allowed = S.hosts.allows(s.api);
  const how = dataSource(s.adapter) && !dataSourceOn(s.adapter) ? `<p class="small">${esc(offText([dataSource(s.adapter).name]))}</p><button data-sourceon="${esc(dataSource(s.adapter).id)}">Switch on</button>`
    : s.adapter?.startsWith("sdmx:") ? (hasCodes(s.adapter.slice(5)) ? sdmxTableForm(s.adapter.slice(5)) : sdmxForm(s.adapter.slice(5))) : s.adapter === "cbs" ? cbsForm() : s.adapter === "worldbank" ? wbForm() : s.adapter === "owid" ? owidForm() : /^(jsonstat|opendata):/.test(s.adapter ?? "") ? jsonstatForm(s.adapter.slice(9))
    : `<p class="small">No guided form for this source yet. Take a file or API address from its site and add it under <b>Your own web address</b>.${s.access === "key" ? " It needs a key of your own: do not put a key in a model file that you share." : s.access === "relay" ? " Its host does not let a web page read it: download the file and add it as a file from your computer." : ""}</p>
       <button data-useurl="${esc(s.api)}">Use its address</button>${allowed || s.access !== "direct" ? "" : ` <button data-allowhost="${esc(hostOfURL(s.api))}">Allow ${esc(hostOfURL(s.api))} as a data host</button>`}`;
  return `<h3>${esc(s.name)}</h3><dl class="kv">
    <dt>Maintainer</dt><dd>${esc(s.maintainer)} (${esc(s.provider_type)})</dd>
    <dt>Licence</dt><dd><span class="lic lic-${s.licence_class}">${s.licence_class}</span> ${esc(s.licence)} <span class="small muted">${esc(LIC_TEXT[s.licence_class])}</span></dd>
    <dt>Themes</dt><dd>${esc(s.themes.join(", "))}</dd>
    <dt>Coverage</dt><dd>${esc(s.coverage)} · ${esc(s.frequency)}</dd>
    <dt>Access</dt><dd>${esc(s.protocol)} · ${esc(s.access)}</dd>
    <dt>Links</dt><dd><a href="${esc(s.home)}" target="_blank" rel="noopener noreferrer">site</a> · <span class="mono small">${esc(s.api)}</span></dd></dl>
    ${s.notes ? `<p class="small">${esc(s.notes)}</p>` : ""}${s.flag ? `<div class="warnbox"><b>⚠ Restriction.</b> ${esc(s.flag)}</div>` : ""}
    ${s.adapter ? termsBox(termsOfSource(s.adapter, s.licence), false) : ""}
    ${how}`;
}
function filePanel() {
  const qs = S.fromQs?.file ? S.fromQs : null;
  return `<div class="addform"><label class="small" for="up-file">File</label><input type="file" id="up-file" accept=".csv,.txt,.xlsx,.parquet,.sav,.zsav,.dta,.qs">
    <input id="up-name" placeholder="name (letters, digits, _)" aria-label="Name in the model"><button id="up-go">Add</button></div>
    <p class="small muted">The file stays in this browser. The model file records its name and version; on another computer you add the file again on the Data page.</p>
    ${qs ? fromQsList(qs) : ""}`;
}
function typePanel() {
  return `<div class="addform typeform"><label class="small" for="type-text">The table: the first row holds the column names. Paste rows from a spreadsheet, or type them with commas or semicolons.</label>
    <textarea id="type-text" rows="8" spellcheck="false" placeholder="year,population&#10;2020,17.4&#10;2021,17.5"></textarea>
    <input id="type-name" placeholder="name (letters, digits, _)" aria-label="Name in the model"><input id="type-title" placeholder="title (optional)" aria-label="Title of the table"><button id="type-go">Add</button></div>
    <p class="small muted">The table is stored in the model file (up to ${MAX_TABLE_ROWS} rows), so it travels with the model and can get variants on the Scenarios page.</p>`;
}
// A map service (map-service.js): its address, then one of its layers.
function mapServicePanel() {
  const f = S.mapForm ??= { address: "", words: "", service: null, pick: null }, s = f.service, w = f.words.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = s ? s.layers.filter((l) => w.every((x) => `${l.layer} ${l.title} ${l.description}`.toLowerCase().includes(x))) : [], l = s?.layers.find((x) => x.layer === f.pick);
  const what = { wcs: "squares with a value each", features: "areas or places with their figures", wfs: "areas or places with their figures", wms: "only pictures, to look at on the map" };
  return `<div class="addform"><input id="map-address" type="url" placeholder="https://…/wcs, /wfs, /wms or /ogc/v1" aria-label="The https address of the map service" value="${esc(f.address)}"><button id="map-look">Look what is there</button></div>
    ${s ? `<p class="small">${s.layers.length} layer(s): ${what[s.kind]}.</p>${s.layers.length > 8 ? `<label class="small">Find <input id="map-words" type="search" value="${esc(f.words)}"></label>` : ""}
    <ul class="catlist" aria-label="Layers">${hit.slice(0, 60).map((x) => `<li><button data-maplayer="${esc(x.layer)}" aria-pressed="${x === l}"><b>${esc(x.title)}</b><small class="mono">${esc(x.layer)}</small></button></li>`).join("") || `<li class="small muted">No layer with these words.</li>`}</ul>${hit.length > 60 ? `<p class="small muted">The first 60 of ${hit.length}; type words to find another.</p>` : ""}` : ""}
    ${l ? `<h4>${esc(l.title)}</h4>${l.description ? `<p class="small">${esc(l.description)}</p>` : ""}<div class="addform">
      <input id="map-name" placeholder="name (letters, digits, _)" aria-label="Name in the model" value="${esc(l.title.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(\d)/, "_$1").slice(0, 30))}"><input id="map-title" placeholder="title" aria-label="Title" value="${esc(l.title)}">
      ${s.kind === "wcs" ? `<input id="map-unit" placeholder="unit, such as dB" aria-label="Unit" size="10"><input id="map-min" type="number" step="any" placeholder="lowest value" aria-label="Lowest value, for classes"><input id="map-max" type="number" step="any" placeholder="highest value" aria-label="Highest value, for classes">` : ""}
      ${s.kind === "features" ? `<input id="map-datetime" placeholder="moment, if there are more: 2024-06-01T00:00:00Z" aria-label="Moment, for a layer with more than one" size="30">` : ""}
      <input id="map-licence" placeholder="licence" aria-label="Licence" value="${esc(s.licence)}"><button id="map-add">Add</button></div>
      <p class="small muted">${s.kind === "wcs" ? "Lowest and highest value are only needed when the service has no classes of its own. " : ""}${s.kind === "wms" ? "A picture can be a layer of the map in a story. For figures, add the WCS, WFS or OGC API Features address." : "The model asks the service for one area: the one the map in the story opens with, or what is in view."}</p>` : ""}`;
}
function wireMapPanel() {
  const f = S.mapForm, fail = (e) => { wizMsg(e.message, true); if (e.kind === "not_allowed") offerHost(f.address); };
  $("map-look").onclick = async () => { f.address = $("map-address").value.trim(); try { wizMsg("Asking the service…"); f.service = await askService(f.address, mapIo); f.pick = null; f.words = ""; renderData(); wizMsg(""); } catch (e) { fail(e); } };
  $("map-address").onkeydown = (e) => { if (e.key === "Enter") $("map-look").click(); };
  $("map-words")?.addEventListener("change", () => { f.words = $("map-words").value; renderData(); $("map-words")?.focus(); });
  document.querySelectorAll("[data-maplayer]").forEach((b) => (b.onclick = () => { f.pick = b.dataset.maplayer; renderData(); $("map-name")?.focus(); }));
  $("map-add")?.addEventListener("click", async () => {
    const v = (id) => $(`map-${id}`)?.value.trim() || undefined;
    try { wizMsg("Reading the layer…"); await addMapData({ name: v("name"), address: f.address, layer: f.pick, title: v("title"), unit: v("unit"), min: v("min"), max: v("max"), datetime: v("datetime"), licence: v("licence") }); S.dataView.add = false; renderData(); } catch (e) { fail(e); }
  });
}
// A host that is not allowed yet: a button below the message allows it.
function offerHost(address) {
  const h = hostOfURL(address), b = document.createElement("button");
  if (!h) return;
  b.textContent = `Allow ${h}`;
  b.onclick = async () => { const r = await allowMapHosts([h]); if (r === "reload") wizMsg("Allowed. Reload the page once to use it."); else if (r) $("map-look")?.click(); };
  $("wiz-msg")?.append(" ", b);
}
async function addMapData({ name, address, layer, title, unit, min, max, datetime, missing_below, licence } = {}) {
  const s = await askService(address, mapIo), n = (x) => (x === undefined || x === null || x === "" ? undefined : Number(x));
  const area = S.model.notebook?.area && !areaProblem(S.model.notebook.area) ? S.model.notebook.area : firstArea(s.layers.find((l) => l.layer === layer)?.area);
  const entry = await entryOf(s, layer, { title, unit, min: n(min), max: n(max), datetime, missing_below: n(missing_below), licence }, area, mapIo);
  const had = S.model.notebook?.area;
  if (!had) S.model.notebook = { ...(S.model.notebook ?? {}), area };
  try { await addData(String(name ?? "").trim(), null, entry); } catch (e) { if (!had) delete S.model.notebook.area; throw e; }
  return { ok: true, name, title: entry.title, kind: entry.map_service.kind, ...(entry.licence ? { licence: entry.licence } : {}), area, next: storyUI.has() ? "edit_story_block or add_story_block with type map shows it on the map" : "add_story_block with type map shows it on a map" };
}
// A typed or pasted table (table-text.js) becomes named data stored in the model file.
async function addTableData({ name, text, title } = {}) {
  const t = parseTableText(text);
  await addData(String(name ?? "").trim(), null, { title: String(title ?? "").trim() || String(name ?? "").trim(), embedded: { columns: t.columns, rows: t.rows } });
  return { name, columns: t.columns, rows: t.rows.length, separator: t.separator, stored: "in the model file (embedded)" };
}
// With a stored table go its source, the selection made there, the step that read it and the date (ADR-0042).
function keptSource(name, e, step) {
  const r = refreshFrom(name, e, { module: step.module, version: step.version ?? defVersion(step.module) ?? "1.0.0", params: step.params }), d = new Date();
  return { ...(r ? { refresh: r } : {}), retrieved: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` };
}
const refreshUI = createRefresh({
  S, $, esc, log, toast, reader: () => storyUI.reader(),
  change: (id, params) => QS_API.do(id, params, { origin: "user" }).catch((e) => { toast(e.message); }),
  // The table as its recorded source and steps give it now; the model is not touched.
  fetchTable: async (name) => {
    while (S.running) await new Promise((r) => setTimeout(r, 40));
    const { data, steps } = JSON.parse(JSON.stringify(S.model.data[name].refresh)), last = steps.at(-1), out = outputsOf(last)[0];
    // A source as the last step is not read by itself: the rows are asked for, one more than fits.
    const rows = { id: "refresh_rows", module: "data.sample", version: defVersion("data.sample") ?? "1.0.0", inputs: { data: `${last.id}.${out?.name ?? out ?? "data"}` }, params: { method: "first", n: MAX_TABLE_ROWS + 1 } };
    for (const e of Object.values(data)) { delete e.fingerprint; delete e.bytes; }
    S.versionSeen = {}; S.newerFailed = {}; // asked by a person: what was remembered of the sources does not count
    const m = { ...S.model, data }, wf = runnable({ schema_version: "1.0", id: "refresh", title: `Refresh ${name}`, steps: [...steps, rows] }, m, S.baseDir);
    const prep = await prepareRun(wf, { quiet: true, own: { data, sets: modelDatasets(m, S.baseDir) } }).finally(() => prepBar(""));
    wf.table_rows = MAX_TABLE_ROWS + 1;
    const r = await (await ensurePool()).runWorkflow(JSON.stringify(wf), { label: "refresh", files: prep.files });
    if (r.errors) throw new Error(r.errors.join("; "));
    const t = Object.entries(r.tables).find(([k]) => k.startsWith("refresh_rows."))?.[1];
    if (!t) throw new Error("the recipe gives no table");
    if (t.num_rows > MAX_TABLE_ROWS) throw new Error(`there are more than ${MAX_TABLE_ROWS} rows now: too many to store in the model file`);
    return t;
  },
  replaced: (name, same) => {
    S.dirty = true; dataChanged(); remember();
    if (!same) afterEdit("model"); // the results of the old figures are no longer those of this model
    log("INFO", "data", `'${name}': ${same ? "no figure changed; the new date is recorded" : "the new figures are in the model file; run the model again"}.`);
    checkSources(); renderDataBlock(); if (current() === "data") renderData();
  },
});
// A file from the computer, the workspace or the web stored in the model file, so it can get variants.
async function embedData({ name } = {}) {
  const e = S.model.data?.[name];
  if (!e) throw new Error(`no data named '${name}'; the model has ${Object.keys(S.model.data ?? {}).join(", ") || "none"}`);
  if (e.embedded) return { name, text: `'${name}' is already stored in the model file.` };
  const d = S.datasets.find((x) => x.name === name) ?? { name };
  const readers = [S.model.pipeline, ...(S.model.analyses ?? []).map((a) => a.pipeline)].flatMap((wf) => wf?.steps ?? []).filter((x) => x.params?.data === name);
  const own = readers.find((x) => x.module !== "io.embedded_source") ?? null;
  if (readers.some((x) => JSON.stringify({ ...x.params, data: 0 }) !== JSON.stringify({ ...(own?.params ?? {}), data: 0 }))) throw new Error(`steps read '${name}' with different settings; store it by hand from one of them`);
  const t = await readHead(d, MAX_TABLE_ROWS + 1, own);
  if (t.rows.length > MAX_TABLE_ROWS) throw new Error(`'${name}' has more than ${MAX_TABLE_ROWS} rows: too large to store in the model file. Filter it in the pipeline instead.`);
  const plain = (v) => (typeof v === "bigint" ? Number(v) : v === undefined ? null : v);
  const { source, fingerprint, bytes, read_only, columns: _stats, sdmx, cbs, jsonstat, worldbank, owid, opendata, map_service, ...keep } = e; // the licence, title and attribution stay
  S.model.data[name] = { ...keep, embedded: { columns: t.schema.map((f) => f.name), rows: t.rows.map((r) => r.map(plain)) }, embedded_from: source, ...keptSource(name, e, own ?? { ...sourceStepFor(d), version: undefined }) };
  // The steps that read the file now read the stored table.
  for (const x of readers) { x.module = "io.embedded_source"; x.version = defVersion("io.embedded_source") ?? "1.0.0"; x.params = { data: name }; }
  S.dirty = true; S.dataView = viewOf(`emb:${name}`); remember();
  log("INFO", "data", `'${name}' is now stored in the model file (${t.rows.length} rows, from ${source}).`);
  checkSources(); renderData(); renderDataBlock();
  return { name, rows: t.rows.length, columns: t.schema.length, from: source, steps_changed: readers.map((x) => x.id), text: `'${name}' is stored in the model file now: it travels with the model and can get variants.` };
}
function urlPanel(workspace) {
  return `<div class="addform"><input id="add-src" placeholder="${workspace ? "data/…/file.parquet, .csv, .xlsx, .sav or .dta" : "https://…"}" aria-label="${workspace ? "A file of this workspace, relative to its root" : "An https:// address"}" value="${esc(workspace ? "" : S.wizURL ?? "")}">
    <input id="add-name" placeholder="name (letters, digits, _)" aria-label="Name in the model"><button id="add-go">Add</button><div class="small" id="add-msg"></div></div>
    ${workspace ? `<h3>From a model file</h3><div class="addform"><input id="from-qs" placeholder="models/other.qs" aria-label="A model file of this workspace" value="${esc(S.fromQs?.path ?? "")}"><button id="from-go">List its data</button></div>${S.fromQs && !S.fromQs.file ? fromQsList(S.fromQs) : ""}`
      : `<p class="small muted">The browser reads the address itself. A host that is not trusted or added under Settings → Data hosts is refused; the address of every request reaches that host.</p>`}`;
}
const fromQsList = (q) => `<p class="small">Data in <b>${esc(q.path)}</b>: click to copy it into this model.</p><div class="tree">${q.list.map(([n, e]) => `<a data-take="${esc(n)}" class="${S.model.data?.[n] ? "on" : ""}">${esc(e.title || n)}<small>${esc(n)} · ${e.embedded ? "embedded" : isRemote(e.source) ? "remote" : isUpload(e.source) ? "a file from a computer" : "workspace file"}${Number.isInteger(e.bytes) ? ` · ${fmtBytes(e.bytes)}` : ""}${S.model.data?.[n] ? " · added" : " · click to add"}</small></a>`).join("") || `<span class="small muted">No data in it.</span>`}</div>`;
function wireAddWizard() {
  document.querySelectorAll('input[name="addfrom"]').forEach((r) => (r.onchange = () => { S.addFrom = r.value; renderData(); }));
  const fail = (e) => wizMsg(e.message, true);
  if ($("cat-q")) {
    const upd = () => { S.catFilter = { query: $("cat-q").value, theme: $("cat-theme").value, provider_type: $("cat-type").value, licence_class: $("cat-class").value, access: $("cat-access").value }; renderData(); $("cat-q").focus(); const q = $("cat-q"); q.setSelectionRange(q.value.length, q.value.length); };
    const later = debounce(() => { if ($("cat-q")) $("cat-q").value = S.catFilter.query; upd(); }, 250);
    $("cat-q").oninput = () => { (S.catFilter ??= {}).query = $("cat-q").value; later(); }; // kept at once: a re-render meanwhile keeps it
    ["cat-theme", "cat-type", "cat-class", "cat-access"].forEach((id) => ($(id).onchange = upd));
    document.querySelectorAll("[data-src]").forEach((b) => (b.onclick = () => { S.catPick = b.dataset.src; renderData(); }));
    document.querySelector("[data-sourceon]")?.addEventListener("click", (ev) => { const r = setDataSource(ev.target.dataset.sourceon, true); renderData(); wizMsg(r.text); });
    document.querySelector("[data-useurl]")?.addEventListener("click", (ev) => { S.wizURL = ev.target.dataset.useurl; S.addFrom = "url"; renderData(); });
    document.querySelector("[data-allowhost]")?.addEventListener("click", (ev) => {
      const h = ev.target.dataset.allowhost;
      if (!window.confirm(`Add ${h} as a data host?\n\nThe browser may then fetch data from it. The address of every request is sent to that host.`)) return;
      const r = addDataHost(h); wizMsg(r.ok ? `${r.host} added. Reload the page to use it.` : r.problem, !r.ok);
    });
    $("disc-go").onclick = async () => {
      const q = $("disc-q").value.trim();
      if (!q) return;
      try { wizMsg("Searching the index…"); S.discover = { q, ...(await findSourcesForQuestion({ question: q })) }; wizMsg(`${S.discover.candidates.length} candidate table(s).`); renderData(); }
      catch (e) { wizMsg(e.message, true); }
    };
    document.querySelectorAll("[data-cand]").forEach((b) => (b.onclick = async () => {
      const c = S.discover.candidates[Number(b.dataset.cand)];
      if (c.provider === "CBS") {
        S.catPick = "cbs";
        try { S.cbsForm = { q: c.id, found: [], table: await cbsTable(c.id), sel: {} }; } catch (e) { wizMsg(e.message, true); }
      } else if (c.provider === "WB") { S.catPick = "worldbank"; S.wbForm = { q: c.id, found: [{ indicator: c.id, title: c.title }], pick: { indicator: c.id, title: c.title } }; }
      else if (c.provider === "OWID") { S.catPick = "owid"; S.owidForm = { q: c.title, found: [{ chart: c.id, title: c.title }], pick: { chart: c.id, title: c.title } }; }
      else if (hasOpenSource(c.provider)) {
        S.catPick = catalogueId(`opendata:${c.provider}`);
        S.jsForm = { office: c.provider, q: c.title, found: [{ id: c.id, label: c.title }], table: null };
        try { wizMsg("Reading the table's variables…"); S.jsForm.table = await jsonstatTable(c.provider, c.id); wizMsg(""); } catch (e) { renderData(); wizMsg(e.message, true); return; }
      }
      else if (hasCodes(c.provider)) {
        S.catPick = c.provider.toLowerCase();
        S.sdmxPrefill = null;
        try { wizMsg("Reading the codes of the dataflow; this can take a minute…"); await openSdmxTable(c.provider, c.id); wizMsg(""); }
        catch (e) { S.sdmxPrefill = { provider: c.provider, flow: c.id }; renderData(); wizMsg(e.message, true); return; } // the form for a key stays open
      } else { S.catPick = c.provider.toLowerCase() === "estat" ? "estat" : c.provider.toLowerCase(); S.sdmxPrefill = { provider: c.provider, flow: c.id, name: c.id.split(/[,@]/).filter(Boolean).slice(-2, -1)[0]?.toLowerCase() ?? "" }; }
      renderData();
      $("cat-detail")?.scrollIntoView({ block: "nearest" });
    }));
    if ($("sx-prov")) wireSdmxForm();
    if ($("cbs-q")) wireCbsForm();
    if ($("js-go")) wireJsonstatForm();
    if ($("wb-q")) wireWbForm();
    if ($("owid-q")) wireOwidForm();
    if ($("st-q")) wireSdmxTableForm();
  }
  if ($("map-look")) wireMapPanel();
  $("add-go")?.addEventListener("click", () => addData($("add-name").value.trim(), $("add-src").value.trim()).then(() => { S.dataView.add = false; renderData(); }).catch((e) => { $("add-msg").textContent = e.message; $("add-msg").className = "small status-bad"; }));
  $("from-go")?.addEventListener("click", () => listFromQs($("from-qs").value.trim()));
  $("up-file")?.addEventListener("change", async () => {
    const f = $("up-file").files?.[0];
    if (!f) return;
    if (/\.qs$/i.test(f.name)) { listFromQsText(await f.text(), f.name); return; }
    if (!$("up-name").value) $("up-name").value = f.name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_]+/g, "_").replace(/^(\d)/, "_$1").slice(0, 40);
  });
  $("type-go")?.addEventListener("click", () => QS_API.do("add_table_data", { name: $("type-name").value.trim(), text: $("type-text").value, title: $("type-title").value }, { origin: "user" }).then((r) => { S.dataView.add = false; renderData(); toast(`${r.name}: ${r.rows} rows stored in the model file`); }).catch(fail));
  $("up-go")?.addEventListener("click", () => { const f = $("up-file").files?.[0]; if (!f) { wizMsg("Choose a file first.", true); return; } addUpload($("up-name").value.trim(), f).then(() => { S.dataView.add = false; renderData(); }).catch(fail); });
}
function listFromQsText(text, label) {
  try { const { model } = parseModel(text); S.fromQs = { path: label, file: true, list: Object.entries(model.data ?? {}) }; }
  catch (e) { S.fromQs = { path: label, file: true, list: [] }; log("ERROR", "data", `${label}: ${e.message}`); }
  renderData();
}
// A file from the person's computer: kept in this browser, recorded by name (isUpload).
async function addUpload(name, file) {
  if (!S.cache) throw new Error("This browser keeps no local files (the data cache is off), so a file from your computer cannot be added.");
  if (!/\.(csv|txt|xlsx|parquet|sav|zsav|dta)$/i.test(file.name)) throw new Error("Add a CSV, Excel (.xlsx), Parquet, SPSS (.sav) or Stata (.dta) file. A .qs model file lists its data instead.");
  const source = `upload:${file.name.replace(/[/\\:*?"<>|]/g, "_")}`;
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error("A name is letters, digits and _, not starting with a digit.");
  if (S.model.data?.[name]) throw new Error(`The model already has data named '${name}'.`);
  const got = await S.cache.put(source, file, { keep: new Set(S.datasets.filter((x) => x.url).map((x) => x.url)) });
  if (!got.ok) throw new Error(got.reason);
  await addData(name, null, { title: file.name, source, read_only: true, fingerprint: got.fingerprint, bytes: file.size });
  log("INFO", "data", `${file.name} (${fmtBytes(file.size)}) is kept in this browser as '${name}'.`);
}
// ---- what a search found: every table, drawn FOUND_STEP at a time while the person scrolls (owner, 2026-12-26)
const FOUND_STEP = 200;
let foundNo = 0;
const foundRow = (x) => `<li><button data-found="${esc(x.id)}" aria-pressed="${!!x.on}"><b>${esc(x.title)}</b><small>${esc(x.sub)}</small></button></li>`;
// rows: [{id, title, sub, on}]; f keeps the words asked for (asked), which search it was (no) and how many rows are drawn (shown).
function foundList(f, rows, noun = "table") {
  if (f.asked === undefined && !rows.length) return "";
  if (!rows.length) return `<p class="small muted">No ${noun} found; try other words.</p>`;
  return `<p class="small muted" id="found-count">${foundText(f, noun)}</p><ul class="catlist" id="found-list" data-place="found${f.no ?? 0}" aria-label="Found: ${noun}s">${rows.slice(0, f.shown ?? FOUND_STEP).map(foundRow).join("")}</ul>`;
}
const foundText = (f, noun) => `${fmt.format(f.found.length)}${f.found.total ? ` of ${fmt.format(f.found.total)}` : ""} ${noun}${(f.found.total ?? f.found.length) === 1 ? "" : "s"}${f.asked === "" ? `, in alphabetical order. Type words to narrow the list.` : " found."}`;
function wireFound(f, rows, open) {
  const ul = $("found-list");
  if (!ul) return;
  ul.onclick = (ev) => { const b = ev.target.closest("[data-found]"); if (b) open(b.dataset.found); };
  ul.onscroll = () => {
    const at = ul.children.length;
    if (at >= f.found.length || ul.scrollTop + ul.clientHeight < ul.scrollHeight - 600) return;
    f.shown = at + FOUND_STEP;
    ul.insertAdjacentHTML("beforeend", rows().slice(at, f.shown).map(foundRow).join(""));
  };
}
// One search from a form: the page stays where it is, and the button says that it is busy.
async function findInForm(f, button, words, noun, ask) {
  if (f.busy) return;
  const b = $(button), was = b.textContent;
  f.q = words; f.busy = true; b.textContent = "Searching…"; wizMsg("");
  try {
    f.found = await ask(words);
    f.asked = words; f.no = ++foundNo; f.shown = FOUND_STEP;
    f.busy = false; renderData(); announce(f.found.length ? foundText(f, noun) : `No ${noun} found.`);
  } catch (e) { f.busy = false; b.textContent = was; wizMsg(e.message, true); }
}
// Where the person is in the wizard: how far the page and its lists are scrolled, and which control has the focus.
function wizPlace(v) {
  const wiz = v.querySelector(".addwiz");
  if (!wiz) return null;
  const a = wiz.contains(document.activeElement) ? document.activeElement : null, k = ["data-found", "data-src", "data-cand"].find((x) => a?.hasAttribute(x));
  return { top: wiz.parentElement.scrollTop, lists: [...wiz.querySelectorAll("[data-place]")].map((x) => [x.dataset.place, x.scrollTop]), focus: a?.id ? `#${CSS.escape(a.id)}` : k ? `[${k}="${CSS.escape(a.getAttribute(k))}"]` : null };
}
function backToPlace(v, at) {
  const wiz = v.querySelector(".addwiz");
  if (!at || !wiz) return;
  for (const [k, top] of at.lists) { const x = [...wiz.querySelectorAll("[data-place]")].find((y) => y.dataset.place === k); if (x) x.scrollTop = top; }
  wiz.parentElement.scrollTop = at.top;
  if (at.focus) wiz.querySelector(at.focus)?.focus({ preventScroll: true });
}
// --- CBS StatLine: search a table, choose codes per dimension, preview, add.
const cbsRows = (c) => c.found.map((x) => ({ id: x.Identifier, title: x.Title, sub: `${x.Identifier} · ${String(x.Modified ?? "").slice(0, 10)}`, on: x.Identifier === c.table?.id }));
function cbsForm() {
  const c = S.cbsForm ??= { q: "", found: [], table: null };
  const dimSel = (d) => `<label class="small cbsdim">${esc(d.title)} <span class="muted">(${d.codes.length})</span><select multiple size="${Math.min(6, Math.max(2, d.codes.length))}" data-dim="${esc(d.id)}" aria-label="${esc(d.title)}: codes to keep (none = all)">${d.codes.map((x) => `<option value="${esc(x.id)}"${(c.sel?.[d.id] ?? []).includes(x.id) ? " selected" : ""}>${esc(x.title)}${x.unit ? ` [${esc(x.unit)}]` : ""}</option>`).join("")}</select></label>`;
  return `<h3>A CBS table</h3><div class="addform"><input id="cbs-q" type="search" placeholder="words in the title (Dutch), or a table id such as 86161NED" aria-label="Search CBS tables" value="${esc(c.q)}"><button id="cbs-find">Search</button></div>
    ${foundList(c, cbsRows(c))}${c.asked && !c.found.length ? `<p class="small">This looks for words in the title of a table. For a subject, use <b>Describe what you want to study</b>.</p>` : ""}
    ${c.table ? `<h4>${esc(c.table.title)} <span class="mono small">${esc(c.table.id)}</span></h4><p class="small muted">Choose codes per dimension; none chosen means all. Hold Ctrl or Shift to choose more.</p>
      <div class="cbsdims">${c.table.dims.filter((d) => d.codes.length).map(dimSel).join("")}</div>
      <div class="addform"><input id="cbs-name" placeholder="name (letters, digits, _)" aria-label="Name in the model" value="${esc(c.name ?? `cbs_${c.table.id.toLowerCase()}`)}"><button id="cbs-preview">Preview</button><button id="cbs-add">Add</button></div>
      <div id="cbs-prev">${c.preview ?? ""}</div><p class="small">Licence: CC BY 4.0, Source: CBS.</p>${termsBox(termsOf({ licence: "CC BY 4.0" }, "cbs"))}` : ""}`;
}
const cbsSelection = () => {
  const sel = {};
  document.querySelectorAll("[data-dim]").forEach((s) => { const v = [...s.selectedOptions].map((o) => o.value); if (v.length && v.length < s.options.length) sel[s.dataset.dim] = v; }); // all codes: no filter
  const { Measure: measures, ...filter } = sel;
  return { table: S.cbsForm.table.id, filter, ...(measures ? { measures } : {}) };
};
const cbsJSON = (url) => patiently(() => getSourceJSON(url)); // CBS too drops a question now and then
async function cbsSearch(words) {
  const all = [];
  for (let next = cbsSearchUrl(words); next;) { const r = await cbsJSON(next); all.push(...(r.value ?? [])); next = r["@odata.nextLink"]; }
  const found = all.map(({ Identifier, Title, Modified, Language }) => ({ Identifier, Title, Modified, Language }));
  return String(words ?? "").trim() ? found : byTitle(found, (x) => x.Title);
}
async function cbsTable(table) {
  const id = String(table);
  const dims = (await cbsJSON(cbsDimensionsUrl(table))).value ?? [];
  const out = [];
  for (const d of [{ Identifier: "Measure", Title: "Measure (Onderwerp)" }, ...dims]) {
    const codes = [];
    let next = cbsHasCodeList(d) ? cbsCodesUrl(table, d.Identifier) : null;
    while (next) { const r = await cbsJSON(next); codes.push(...(r.value ?? []).map((x) => ({ id: x.Identifier, title: x.Title, ...(x.Unit ? { unit: x.Unit } : {}) }))); next = r["@odata.nextLink"]; }
    out.push({ id: d.Identifier, title: d.Title, codes });
  }
  const info = (await getSourceJSON(cbsSearchUrl(table)).catch(() => ({}))).value?.[0];
  return { id: table, title: info?.Title ?? `CBS ${id}`, dims: out };
}
async function cbsPreview(ref, n = 10) {
  const base = cbsQuestions(cbsEntry(ref).source)[0];
  const r = await cbsJSON(`${base}${base.includes("?") ? "&" : "?"}$top=${n}`).catch((e) => { throw e.status === 404 ? new Error(`CBS lists table ${ref.table} but gives no figures for it.`) : e; });
  return r.value ?? [];
}
function wireCbsForm() {
  const c = S.cbsForm;
  $("cbs-find").onclick = () => findInForm(c, "cbs-find", $("cbs-q").value.trim(), "table", cbsSearch);
  wireFound(c, () => cbsRows(c), async (id) => {
    try { wizMsg("Reading the dimensions of the table…"); c.table = await cbsTable(id); c.sel = {}; c.preview = ""; c.name = undefined; wizMsg(""); renderData(); }
    catch (e) { wizMsg(e.message, true); }
  });
  const keepSel = () => { const r = cbsSelection(); c.sel = { ...r.filter, ...(r.measures ? { Measure: r.measures } : {}) }; c.name = $("cbs-name").value.trim(); return r; };
  $("cbs-preview")?.addEventListener("click", async () => {
    const ref = keepSel();
    try {
      const rows = await cbsPreview(ref);
      const t = Object.fromEntries(c.table.dims.map((d) => [d.id, Object.fromEntries(d.codes.map((x) => [x.id, x.title]))]));
      const cols = c.table.dims.map((d) => d.id);
      c.preview = rows.length ? `<table class="grid"><tr>${cols.map((k) => `<th>${esc(k)}</th>`).join("")}<th>Value</th></tr>${rows.map((o) => `<tr>${cols.map((k) => `<td>${esc(t[k]?.[o[k]] ?? o[k])}</td>`).join("")}<td class="n">${esc(o.Value ?? o.StringValue ?? "")}</td></tr>`).join("")}</table>` : `<p class="small muted">No figures for this choice.</p>`;
      renderData();
    } catch (e) { wizMsg(e.message, true); }
  });
  $("cbs-add")?.addEventListener("click", () => {
    const ref = keepSel();
    addCbsData({ name: c.name, ...ref, title: c.table.title }).then(() => { S.dataView.add = false; renderData(); }).catch((e) => wizMsg(e.message, true));
  });
}
// --- Offices with JSON-stat (A10): search or name a table, choose codes, add.
const jsRows = (f) => f.found.map((x) => ({ id: x.id, title: x.label, sub: `${x.id}${x.firstPeriod ? ` · ${x.firstPeriod}–${x.lastPeriod ?? ""}` : ""}`, on: x.id === f.table?.id }));
function jsonstatForm(office) {
  const f = S.jsForm?.office === office ? S.jsForm : (S.jsForm = { office, q: "", found: [], table: null });
  if (hasOpenSource(office)) return openDataForm(office, f);
  const o = JSONSTAT_OFFICES[office], search = jsCanChoose(office);
  const n = f.table ? f.table.vars.reduce((a, v) => a * ((f.sel?.[v.id]?.length) || v.codes.length), 1) : 0;
  return `<h3>A ${esc(o.name)} table</h3><div class="addform"><input id="js-q" type="search" placeholder="words in the title, or a table id${search ? "" : ", such as CPM01"}" aria-label="Search tables" value="${esc(f.q)}"><button id="js-go">Search</button></div>
    ${foundList(f, jsRows(f))}
    ${f.table ? `<h4>${esc(f.table.title)} <span class="mono small">${esc(f.table.id)}</span></h4>
      ${search ? `<p class="small muted">Choose codes per variable; none chosen means all. Hold Ctrl or Shift to choose more.</p><div class="cbsdims">${f.table.vars.map((v) => `<label class="small cbsdim">${esc(v.title)} <span class="muted">(${v.codes.length})</span><select multiple size="${Math.min(6, Math.max(2, v.codes.length))}" data-jsdim="${esc(v.id)}" aria-label="${esc(v.title)}: codes to keep (none = all)">${v.codes.map((x) => `<option value="${esc(x.id)}"${(f.sel?.[v.id] ?? []).includes(x.id) ? " selected" : ""}>${esc(x.title)}</option>`).join("")}</select></label>`).join("")}</div>` : `<p class="small muted">The whole table is read: ${f.table.vars.map((v) => `${esc(v.title)} (${v.codes.length})`).join(", ")}.</p>`}
      <p class="small" id="js-count">About ${n.toLocaleString("en")} figures.</p>
      <div class="addform"><input id="js-name" placeholder="name (letters, digits, _)" aria-label="Name in the model" value="${esc(f.name ?? `${office.toLowerCase()}_${f.table.id.toLowerCase()}`)}"><button id="js-add">Add</button></div>
      <p class="small">Licence: ${esc(o.licence)}, ${esc(o.attribution)}.</p>${termsBox(termsOf(o, `jsonstat:${office}`))}` : ""}`;
}
// An office that reads a table whole (Ireland): its list is large, so a table id opens the table at once.
const isCsoId = (office, words) => !hasOpenSource(office) && !jsCanChoose(office) && /^[A-Z]{1,4}\d{2,4}[A-Z]?$/i.test(String(words ?? "").trim());
// The sources of open-data.js share this form and these functions.
async function jsonstatSearch(office, words) {
  needDataSource(office);
  if (hasOpenSource(office)) return openSearch(office, words, openIo);
  if (isCsoId(office, words)) return [{ id: String(words).trim().toUpperCase(), label: `Table ${String(words).trim().toUpperCase()}` }];
  return jsSearch(office, words, getSourceJSON);
}
async function jsonstatTable(office, table) {
  needDataSource(office);
  if (hasOpenSource(office)) return openTable(office, table, openIo);
  const t = jsTableOf(office, await getSourceJSON(jsMetadataUrl(office, table)));
  return { id: table, title: t.title ?? `${JSONSTAT_OFFICES[office].name} ${table}`, updated: t.updated, vars: t.vars };
}
// A source of open-data.js: variables with codes to choose from, and free ones to fill in.
const openName = (office, t) => `${office}_${/^(d_)?[0-9a-f-]{32,}$/.test(t.id) ? t.title : t.id.split("/").at(-1).replace(/\.px$/i, "")}`.toLowerCase().normalize("NFD").replace(/[^a-z0-9_]+/g, "_").replace(/_+$/, "").slice(0, 40);
function openDataForm(office, f) {
  const o = OPEN_SOURCES[office], t = f.table, chosen = (v) => f.sel?.[v.id] ?? [];
  const coded = t?.vars.filter((v) => v.codes.length) ?? [], fill = t?.vars.filter((v) => v.free) ?? [];
  const fixed = t?.vars.filter((v) => !v.free && !v.codes.length) ?? [];
  return `<h3>A table of ${esc(o.name)}</h3><div class="addform"><input id="js-q" type="search" placeholder="such as ${esc(o.example)}" aria-label="Search tables" value="${esc(f.q)}"><button id="js-go">Search</button></div>
    ${foundList(f, jsRows(f))}
    ${t ? `<h4>${esc(t.title)} <span class="mono small">${esc(t.id)}</span></h4>
      ${t.about && t.about !== t.title ? `<p class="small muted">${esc(t.about.slice(0, 300))}</p>` : ""}
      ${coded.length ? `<p class="small muted">Choose codes per variable; none chosen means all. Hold Ctrl or Shift to choose more.</p><div class="cbsdims">${coded.map((v) => `<label class="small cbsdim">${esc(v.title)} <span class="muted">(${v.codes.length})</span><select multiple size="${Math.min(6, Math.max(2, v.codes.length))}" data-jsdim="${esc(v.id)}" aria-label="${esc(v.title)}: codes to keep (none = all)">${v.codes.map((x) => `<option value="${esc(x.id)}"${chosen(v).includes(x.id) ? " selected" : ""}>${esc(x.title)}</option>`).join("")}</select></label>`).join("")}</div>` : ""}
      ${fill.length ? `<p class="small muted">Fill in what you want to keep; empty means everything. Put ; between several values.</p><div class="cbsdims">${fill.map((v) => `<label class="small cbsdim">${esc(v.title)}${v.required ? " (needed)" : ""}<input data-jsfree="${esc(v.id)}" placeholder="${esc(v.hint ?? "")}" value="${esc(f.sel ? chosen(v).join("; ") : v.default ?? "")}"></label>`).join("")}</div>` : ""}
      ${fixed.length ? `<p class="small muted">The whole table is read: ${fixed.map((v) => esc(v.title)).join(", ")}.</p>` : ""}
      ${t.rows ? `<p class="small" id="js-count">${t.rows.toLocaleString("en")} rows in the whole table.</p>` : ""}
      <div class="addform"><input id="js-name" placeholder="name (letters, digits, _)" aria-label="Name in the model" value="${esc(f.name ?? openName(office, t))}"><button id="js-add">Add</button></div>
      <p class="small">Licence: ${esc(t.licence)}, ${esc(t.attribution)}.${(o.notes ?? []).map((n) => ` ${esc(n)}`).join("")}</p>${termsBox(termsOf(t, `opendata:${office}`))}` : ""}`;
}
function wireJsonstatForm() {
  const f = S.jsForm, open_ = hasOpenSource(f.office);
  const keepSel = () => { const sel = {}; document.querySelectorAll("[data-jsdim]").forEach((s) => { const v = [...s.selectedOptions].map((x) => x.value); if (v.length) sel[s.dataset.jsdim] = v; }); document.querySelectorAll("[data-jsfree]").forEach((s) => { const v = s.value.split(";").map((x) => x.trim()).filter(Boolean); if (v.length) sel[s.dataset.jsfree] = v; }); f.sel = sel; f.name = $("js-name")?.value.trim(); return sel; };
  const open = async (id) => { try { wizMsg("Reading the table's variables…"); f.table = await jsonstatTable(f.office, id); f.sel = open_ ? undefined : {}; f.name = undefined; wizMsg(""); renderData(); } catch (e) { wizMsg(e.message, true); } };
  $("js-go").onclick = async () => {
    const q = $("js-q").value.trim();
    if (isCsoId(f.office, q)) { f.q = q; await open(q.toUpperCase()); return; }
    await findInForm(f, "js-go", q, "table", (w) => jsonstatSearch(f.office, w));
  };
  wireFound(f, () => jsRows(f), open);
  document.querySelectorAll("[data-jsdim]").forEach((s) => (s.onchange = () => { keepSel(); if (open_) return; const n = f.table.vars.reduce((a, v) => a * ((f.sel[v.id]?.length) || v.codes.length), 1); $("js-count").textContent = `About ${n.toLocaleString("en")} figures.`; }));
  $("js-add")?.addEventListener("click", () => {
    keepSel();
    addJsonstatData({ name: f.name, office: f.office, table: f.table.id, filter: f.sel, title: f.table.title }).then(() => { S.dataView.add = false; renderData(); }).catch((e) => wizMsg(e.message, true));
  });
}
// Every variable not chosen is asked for whole ("*"): PxWebApi 2 would otherwise pick a default, StatBank the total.
async function addJsonstatData({ name, office, table, filter = {}, title }) {
  office = String(office).toUpperCase();
  needDataSource(office);
  if (hasOpenSource(office)) {
    const t = await jsonstatTable(office, table), no = Object.keys(filter ?? {}).filter((k) => !t.vars.some((v) => v.id === k));
    if (no.length) throw new Error(`this table has no variable ${no.map((k) => `'${k}'`).join(", ")}; it has ${t.vars.map((v) => v.id).join(", ")}`);
    const closed = t.vars.filter((v) => !v.free && !v.codes.length && [].concat(filter?.[v.id] ?? []).length);
    if (closed.length) throw new Error(`this table is read whole: it cannot be asked for a part by ${closed.map((v) => v.id).join(", ")}. Add it without a filter and filter it in the pipeline`);
    return addData(name, null, openDataEntry({ source: office, table: t.id, filter: withDefaults(t, filter) }, { title: title || t.title, licence: t.licence, attribution: t.attribution }), { lenient: true });
  }
  let full = filter;
  if (JSONSTAT_OFFICES[office] && jsCanChoose(office)) {
    const t = await jsonstatTable(office, table);
    full = Object.fromEntries(t.vars.map((v) => [v.id, filter[v.id]?.length ? filter[v.id] : ["*"]]));
    title ||= t.title;
  } else full = {};
  return addData(name, null, jsonstatEntry({ office, table, filter: full }, { title: title || `${JSONSTAT_OFFICES[office]?.name ?? office} ${table}` }), { lenient: true });
}
async function addCbsData({ name, table, filter = {}, measures, title }) {
  const ref = { table, filter, ...(measures?.length ? { measures } : {}) };
  const entry = cbsEntry(ref, { title: title || `CBS ${table}` });
  await cbsCheckSelection(entry.source, cbsJSON);
  return addData(name, null, entry, { lenient: true });
}
// --- World Bank: search an indicator in the index, choose countries and years, preview, add.
async function wbSearch(words) {
  needDataSource("worldbank");
  const idx = await sourceIndex(), found = searchIndicators(idx, words);
  if (found.length) return found;
  return discover(idx, String(words ?? ""), { providers: ["WB"], perProvider: 15, limit: 15 }).candidates.map((c) => ({ indicator: c.id, title: c.title }));
}
async function wbCountries() {
  S.wbCountries ??= getSourceJSON(wbCountriesUrl()).then(wbCountriesOf).catch((e) => { S.wbCountries = null; throw e; });
  return S.wbCountries;
}
// ISO codes from codes or English names ("NLD", "nl", "Netherlands", "World"); an unknown one is said, not skipped.
async function wbCodes(countries) {
  const want = [].concat(countries ?? []).flatMap((c) => String(c).split(/[;]/)).map((c) => c.trim()).filter(Boolean);
  if (!want.length || want.some((c) => /^all$/i.test(c))) return [];
  const list = await wbCountries();
  return want.map((w) => {
    const u = w.toUpperCase(), hit = list.find((c) => c.code === u || c.code2 === u) ?? list.find((c) => c.name.toUpperCase() === u);
    if (!hit) throw new Error(`'${w}' is no country or region of the World Bank; give an ISO code such as NLD, or WLD for the world`);
    return hit.code;
  });
}
async function wbIndicator(id) {
  const rec = wbAnswerOf(await getSourceJSON(wbIndicatorUrl(id)))[1][0] ?? {};
  return { indicator: rec.id ?? id, title: String(rec.name ?? id).trim(), database: rec.source?.value ?? "", definition: String(rec.sourceNote ?? "").trim(), origin: String(rec.sourceOrganization ?? "").trim() };
}
async function wbPreview({ indicator, countries, start, end } = {}) {
  const info = await wbIndicator(indicator), codes = await wbCodes(countries);
  const idx = await sourceIndex(), lic = wbLicenceOf(idx, info.indicator), database = wbDatabaseIn(idx, info.indicator);
  const url = worldBankEntry({ indicator: info.indicator, database, countries: codes, start, end }).source.split("#")[0].replace(/per_page=\d+/, "per_page=100");
  const [head, recs] = wbAnswerOf(await getSourceJSON(url));
  const rows = wbRowsOf(recs, await wbCountries()), cols = ["ref_area", "country", "year", "value"].map((c) => WB_COLUMNS.indexOf(c));
  const short = (t, n) => (t.length > n ? `${t.slice(0, n)}…` : t);
  return { indicator: info.indicator, title: info.title, database: idx.databases?.WB?.[database] ?? info.database, updated: head.lastupdated, licence: lic.licence, ...(lic.restricted ? { warning: "Restricted licence: it may forbid commercial use." } : {}), definition: short(info.definition, 220), origin: short(info.origin, 100),
    figures: Number(head.total), rows: { columns: ["ref_area", "country", "year", "value"], rows: rows.slice(0, 10).map((r) => cols.map((i) => r[i])), num_rows: rows.length } };
}
async function addWbData({ name, indicator, countries, start, end, title } = {}) {
  const info = await wbIndicator(indicator), codes = await wbCodes(countries);
  const idx = await sourceIndex(), lic = wbLicenceOf(idx, info.indicator), database = wbDatabaseIn(idx, info.indicator);
  await addData(name, null, worldBankEntry({ indicator: info.indicator, database, countries: codes, start, end }, { title: title || info.title, licence: lic.licence, definition: { measure: info.title, ...(info.definition ? { notes: info.definition.slice(0, 400) } : {}) } }), { lenient: true });
  if (lic.restricted || !lic.checked) log("WARN", "data", `'${name}': licence ${lic.licence}. Check it before you publish or sell anything made with these figures.`);
  return { ok: true, name, title: title || info.title, licence: lic.licence, terms: termsOfData(name) };
}
const wbFoundRows = (f) => f.found.map((x) => ({ id: x.indicator, title: x.title, sub: `${x.indicator}${x.database ? ` · ${x.database}` : ""}`, on: x.indicator === f.pick?.indicator }));
function wbForm() {
  const f = S.wbForm ??= { q: "", found: [], pick: null };
  return `<h3>A World Bank indicator</h3><div class="addform"><input id="wb-q" type="search" placeholder="words in the title (English), such as life expectancy, or an id such as SP.POP.TOTL" aria-label="Search World Bank indicators" value="${esc(f.q)}"><button id="wb-find">Search</button></div>
    ${foundList(f, wbFoundRows(f), "indicator")}
    ${f.pick ? `<h4>${esc(f.pick.title)} <span class="mono small">${esc(f.pick.indicator)}</span></h4>
      <div class="addform"><input id="wb-countries" placeholder="countries: NLD; DEU; World (empty = all)" aria-label="Countries, separated by ;" value="${esc(f.countries ?? "")}"><input id="wb-start" placeholder="from year" aria-label="From year" size="8" value="${esc(f.start ?? "")}"><input id="wb-end" placeholder="to year" aria-label="To year" size="8" value="${esc(f.end ?? "")}">
      <input id="wb-name" placeholder="name (letters, digits, _)" aria-label="Name in the model" value="${esc(f.name ?? `wb_${f.pick.indicator.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`)}"><button id="wb-preview">Preview</button><button id="wb-add">Add</button></div>
      <div id="wb-prev">${f.preview ?? ""}</div><p class="small">Licence: ${esc(f.licence ?? "CC BY 4.0")}, Source: World Bank. Regions and income groups are rows too; the column is_aggregate tells them apart.</p>${termsBox(termsOf({ licence: f.licence ?? "CC BY 4.0" }, "worldbank"))}` : ""}`;
}
function wireWbForm() {
  const f = S.wbForm;
  const keep = () => { for (const k of ["countries", "start", "end", "name"]) f[k] = $(`wb-${k}`).value.trim(); return { indicator: f.pick.indicator, countries: f.countries, start: f.start, end: f.end }; };
  $("wb-find").onclick = () => findInForm(f, "wb-find", $("wb-q").value.trim(), "indicator", async (q) => { const r = await wbSearch(q); f.pick = null; f.preview = ""; return r; });
  wireFound(f, () => wbFoundRows(f), async (id) => {
    f.pick = f.found.find((x) => x.indicator === id); f.name = undefined; f.preview = "";
    f.licence = wbLicenceOf(await sourceIndex(), f.pick.indicator).licence;
    renderData();
  });
  $("wb-preview")?.addEventListener("click", async () => {
    const ref = keep();
    try {
      wizMsg("Asking the World Bank…");
      const r = await wbPreview(ref);
      f.licence = r.licence;
      f.preview = `<p class="small">${esc(r.definition)} <span class="muted">${esc(r.database)}, updated ${esc(r.updated ?? "")}.</span></p>${r.rows.rows.length ? `<table class="grid"><tr>${r.rows.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr>${r.rows.rows.map((x) => `<tr>${x.map((v, i) => `<td${i === 3 ? " class=\"n\"" : ""}>${esc(v)}</td>`).join("")}</tr>`).join("")}</table>` : `<p class="small muted">No figures for this choice.</p>`}`;
      wizMsg(""); renderData();
    } catch (e) { wizMsg(e.message, true); }
  });
  $("wb-add")?.addEventListener("click", () => {
    const ref = keep();
    addWbData({ ...ref, name: f.name }).then(() => { S.dataView.add = false; renderData(); }).catch((e) => wizMsg(e.message, true));
  });
}
// --- Our World in Data: search a chart, choose countries and years, preview, add.
// The site's own search; without an answer the charts of the index.
async function owidSearch(words) {
  const q = String(words ?? "").trim();
  needDataSource("owid");
  try {
    // 100 charts per answer; without words all that the site gives (the first 1,000), else the best 100.
    const first = await getSourceJSON(owidSearchUrl(q)), more = q ? [] : Array.from({ length: Math.max(0, (first.nbPages ?? 1) - 1) }, (_, i) => i + 1);
    const found = [first, ...(await Promise.all(more.map((i) => getSourceJSON(owidSearchUrl(q, i)))))].flatMap(owidSearchResults);
    const out = q ? found : byTitle(found, (x) => x.title);
    if (first.nbHits > found.length) out.total = first.nbHits;
    return out;
  } catch (e) {
    if (!q) throw e;
    const found = discover(await sourceIndex(), q, { providers: ["OWID"], perProvider: 15, limit: 15 }).candidates.map((c) => ({ chart: c.id, title: c.title }));
    if (found.length) return found;
    throw e;
  }
}
// What a chart holds, with the licence that each maker of its figures gives.
async function owidChart(chart) {
  const ref = chartOf(chart), id = chartId(ref);
  return ((S.owidCharts ??= {})[id] ??= (async () => {
    const meta = owidMetaOf(ref, await getSourceJSON(owidMetadataUrl(ref)));
    // A chart of many indicators: the first 12 are asked for; more leave the licence unchecked.
    const parts = await Promise.all(meta.indicators.slice(0, 12).map((i) => getSourceJSON(owidIndicatorUrl(i)).catch(() => null)));
    const lic = owidLicenceOf([...parts, ...(meta.indicators.length > 12 ? [null] : [])]);
    return { ref, ...meta, lic };
  })().catch((e) => { delete S.owidCharts[id]; throw e; }));
}
const OWID_REFUSED = "Our World in Data may not pass on the figures of this chart (the terms of their maker), so they cannot be added. Look for another chart on the subject.";
async function owidRows(c, { countries, start, end } = {}) {
  if (c.lic.refused) throw new Error(OWID_REFUSED);
  const list = [].concat(countries ?? []).flatMap((x) => String(x).split(";")).map((x) => x.trim()).filter((x) => x && !/^all$/i.test(x));
  const entry = owidEntry({ ...c.ref, countries: list, start, end });
  const text = await (c.file ??= getSourceText(owidFileUrl(c.ref)).catch((e) => { c.file = null; throw e.status === 403 ? new Error(OWID_REFUSED) : e; }));
  return { ref: entry.owid, ...owidTableOf(text, entry.owid) };
}
async function owidPreview({ chart, ...choice } = {}) {
  const c = await owidChart(chart), t = await owidRows(c, choice);
  const newest = [...t.rows].sort((a, b) => (Number(b[3]) - Number(a[3]) || String(b[3]).localeCompare(String(a[3]))) || String(a[1]).localeCompare(String(b[1])));
  return { chart: chartId(c.ref), title: c.title, about: c.about.slice(0, 260), origin: c.citation.slice(0, 200), updated: c.updated, licence: c.lic.licence, ...(c.lic.restricted ? { warning: "Restricted licence: it may forbid commercial use." } : {}),
    columns: c.columns.slice(0, 12), figures: t.rows.length, rows: { columns: t.columns.slice(0, 8), rows: newest.slice(0, 10).map((r) => r.slice(0, 8)), num_rows: t.rows.length } };
}
async function addOwidData({ name, chart, countries, start, end, title } = {}) {
  const c = await owidChart(chart), t = await owidRows(c, { countries, start, end });
  if (!t.rows.length) throw new Error("the chart has no figures for this choice of countries and years");
  const units = c.columns.filter((x) => x.unit).map((x) => `${x.title || x.name}: ${x.unit}`).slice(0, 6).join("; ");
  await addData(name, null, owidEntry(t.ref, { title: title || c.title, licence: c.lic.licence, attribution: `Source: ${c.citation ? `${c.citation}, ` : ""}processed by Our World in Data`,
    definition: { measure: c.title, ...(units ? { unit: units } : {}), ...(c.about ? { notes: c.about.slice(0, 400) } : {}) } }), { lenient: true });
  if (c.lic.restricted || !c.lic.checked) log("WARN", "data", `'${name}': licence ${c.lic.licence}. Check it before you publish or sell anything made with these figures.`);
  return { ok: true, name, title: title || c.title, licence: c.lic.licence, terms: termsOfData(name), rows: t.rows.length, columns: t.columns };
}
const owidFoundRows = (f) => f.found.map((x) => ({ id: x.chart, title: x.title, sub: x.origin ?? x.chart, on: x.chart === f.pick?.chart }));
function owidForm() {
  const f = S.owidForm ??= { q: "", found: [], pick: null };
  return `<h3>A chart of Our World in Data</h3><div class="addform"><input id="owid-q" type="search" placeholder="words in English, such as child mortality, or the address of a chart" aria-label="Search charts of Our World in Data" value="${esc(f.q)}"><button id="owid-find">Search</button></div>
    ${foundList(f, owidFoundRows(f), "chart")}
    ${f.pick ? `<h4>${esc(f.pick.title)} <span class="mono small">${esc(f.pick.chart)}</span></h4>
      <div class="addform"><input id="owid-countries" placeholder="countries: Kenya; IND; World (empty = all)" aria-label="Countries, separated by ;" value="${esc(f.countries ?? "")}"><input id="owid-start" placeholder="from year" aria-label="From year" size="8" value="${esc(f.start ?? "")}"><input id="owid-end" placeholder="to year" aria-label="To year" size="8" value="${esc(f.end ?? "")}">
      <input id="owid-name" placeholder="name (letters, digits, _)" aria-label="Name in the model" value="${esc(f.name ?? `owid_${f.pick.chart.split("?")[0].toLowerCase().replace(/[^a-z0-9]+/g, "_")}`)}"><button id="owid-preview">Preview</button><button id="owid-add">Add</button></div>
      <div id="owid-prev">${f.preview ?? ""}</div><p class="small">${f.licence ? `Licence: ${esc(f.licence)}.` : "The licence is read when you preview or add the chart."} Regions and income groups are rows too; the column is_aggregate tells them apart.</p>${f.licence ? termsBox(termsOf({ licence: f.licence }, "owid")) : ""}` : ""}`;
}
function wireOwidForm() {
  const f = S.owidForm;
  const keep = () => { for (const k of ["countries", "start", "end", "name"]) f[k] = $(`owid-${k}`).value.trim(); return { chart: f.pick.chart, countries: f.countries, start: f.start, end: f.end }; };
  $("owid-find").onclick = () => findInForm(f, "owid-find", $("owid-q").value.trim(), "chart", async (q) => {
    const r = /^https:\/\//i.test(q) ? [await owidChart(q)].map((c) => ({ chart: chartId(c.ref), title: c.title })) : await owidSearch(q);
    f.pick = null; f.preview = ""; f.licence = "";
    return r;
  });
  wireFound(f, () => owidFoundRows(f), (id) => { f.pick = f.found.find((x) => x.chart === id); f.name = undefined; f.preview = ""; f.licence = ""; renderData(); });
  $("owid-preview")?.addEventListener("click", async () => {
    const ref = keep();
    try {
      wizMsg("Asking Our World in Data…");
      const r = await owidPreview(ref);
      f.licence = r.licence;
      f.preview = `<p class="small">${esc(r.about)} <span class="muted">${esc(r.origin)}, updated ${esc(r.updated)}.</span></p>${r.warning ? `<div class="warnbox"><b>⚠ Restriction.</b> ${esc(r.warning)}</div>` : ""}${r.rows.rows.length ? `<table class="grid"><tr>${r.rows.columns.map((x) => `<th>${esc(x)}</th>`).join("")}</tr>${r.rows.rows.map((x) => `<tr>${x.map((v, i) => `<td${i > 3 ? " class=\"n\"" : ""}>${esc(v)}</td>`).join("")}</tr>`).join("")}</table>` : `<p class="small muted">No figures for this choice.</p>`}`;
      wizMsg(""); renderData();
    } catch (e) { wizMsg(e.message, true); }
  });
  $("owid-add")?.addEventListener("click", () => {
    const ref = keep();
    addOwidData({ ...ref, name: f.name }).then(() => { S.dataView.add = false; renderData(); }).catch((e) => wizMsg(e.message, true));
  });
}
// --- An SDMX institute (Eurostat, OECD, ILO, ABS, ECB): search a dataflow, choose codes, preview, add.
async function sdmxSearch(provider, words) {
  const p = String(provider).toUpperCase(), idx = await sourceIndex();
  profileOf(p);
  needDataSource(p);
  if (!(idx.items ?? []).some((r) => r[0] === p)) throw new Error(`the dataflows of ${p} are not in the search index; use find_sources_for_question for the institutes that are`);
  const ws = String(words ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const all = idx.items.filter((r) => r[0] === p && ws.every((w) => `${r[1]} ${r[2]}`.toLowerCase().includes(w))).map((r) => ({ flow: r[1], title: r[2] }));
  if (!ws.length) return byTitle(all, (x) => x.title);
  if (all.length) return all;
  return discover(idx, String(words ?? ""), { providers: [p], perProvider: 15, limit: 15 }).candidates.map((c) => ({ flow: c.id, title: c.title }));
}
// The answer as text. none: true gives null when the institute says that nothing has these codes.
async function sdmxText(url, what, { none = false } = {}) {
  let r;
  // The institutes drop a connection now and then and answer seconds later (Eurostat, 2026-12-22).
  const again = none ? [1500] : [1500, 4000];
  for (let i = 0; !r; i++) try { r = await fetchSource(url); }
  catch (e) { if (e.kind === "blocked" && i < again.length) { await new Promise((res) => setTimeout(res, again[i])); continue; } if (e.kind === "blocked") throw Object.assign(new Error(`${what}: no answer. The institute has nothing under this dataflow or key, or it did not answer this time.`), { kind: "blocked" }); throw e; }
  if (!r.ok) {
    const why = none || r.status === 413 ? await r.text().catch(() => "") : "";
    // OECD, ILO and ABS: 404 NoRecordsFound or NoResultsFound; the ECB and UNICEF: 404 with these words; Eurostat: 400 with this fault.
    if (none && ((r.status === 404 && /^No(Records|Results)Found|No Series was returned|No data for data query/i.test(why.trim())) || /INVALID_QUERY_DIMENSION_VALUE/.test(why))) return null;
    if (r.status === 413 || /ASYNCHRONOUS_RESPONSE/.test(why)) throw new Error(`${what}: too much to give at once. Choose codes for more dimensions.`);
    if (r.status === 429) throw new Error(`${what}: the institute allows no more requests for now (HTTP 429). Try again later.`);
    throw new Error(`${what}: ${explainFetch(null, { url, status: r.status }).message}`);
  }
  return r.text();
}
// The code lists last read of each dataflow stay in this browser (OPFS), for when the
// institute does not answer (owner, 2026-12-22). They are read again every time the page is new.
const CODES_WAIT = 15000, CODES_RETRY = 300000, MAX_CODE_COPIES = 200; // ms before a copy is used, ms before the institute is asked again; the oldest copies go first
async function codeCopies() {
  if (!S.cache) return null; // local copies are off, or this browser has no OPFS
  return (S.codeStore ??= opfsStore("qs-codelists"));
}
async function keepCodes(k, table) {
  const st = await codeCopies();
  if (!st) return;
  try {
    await st.set(draftId(k), JSON.stringify({ key: k, readAt: new Date().toISOString(), table }));
    const all = await st.keys();
    if (all.length <= MAX_CODE_COPIES) return;
    const aged = await Promise.all(all.map(async (x) => { try { return [x, JSON.parse(await st.get(x)).readAt ?? ""]; } catch { return [x, ""]; } }));
    for (const [x] of aged.sort((a, b) => a[1].localeCompare(b[1])).slice(0, all.length - MAX_CODE_COPIES)) await st.del(x);
  } catch (e) { log("WARN", "data", `The code lists of ${k} could not be kept in this browser: ${e.message}`); }
}
async function keptCodes(k) {
  try { const v = JSON.parse((await (await codeCopies())?.get(draftId(k))) ?? "null"); return v?.key === k ? { ...v.table, kept: v.readAt } : null; } catch { return null; }
}
const keptNote = (t) => (t.kept ? `The institute did not answer; these are the code lists as read on ${new Date(t.kept).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.` : "");
// Live from the institute; its last copy when it fails or takes longer than CODES_WAIT.
async function readCodes(p, f, k) {
  const live = sdmxText(sdmxCodesUrl({ provider: p, flow: f }), `${p} ${f}`).then((x) => { const t = { flow: f, ...sdmxTableOf(x) }; keepCodes(k, t); S.sdmxTables[k] = Promise.resolve(t); return t; });
  live.catch(() => {}); // handled below, once the copy is looked up
  const old = await keptCodes(k);
  if (!old) return live;
  let timer;
  const wait = new Promise((res) => { timer = setTimeout(() => res(old), CODES_WAIT); });
  try { return await Promise.race([live.catch((e) => { log("WARN", "data", `${e.message} The code lists kept in this browser are used.`); return old; }), wait]); }
  finally { clearTimeout(timer); }
}
async function sdmxTable(provider, flow) {
  const p = String(provider).toUpperCase(), f = String(flow ?? "").trim(), k = `${p}:${f}`;
  if (!hasCodes(p)) return { flow: f, title: f, dims: dimensionsOf(await sdmxText(structureUrl({ provider: p, flow: f }), `${p} ${f}`)).map((id) => ({ id, codes: [] })) };
  S.sdmxTables ??= {};
  // A copy counts for a few minutes; then the institute is asked again.
  S.sdmxTables[k] ??= readCodes(p, f, k).then((t) => { if (t.kept) setTimeout(() => { S.sdmxTables[k]?.then((x) => { if (x.kept) delete S.sdmxTables[k]; }); }, CODES_RETRY); return t; }, (e) => { delete S.sdmxTables[k]; throw e; });
  return S.sdmxTables[k];
}
// For the assistant: the main series, and per dimension a few codes; with dim (and words) the codes of one dimension.
async function sdmxTableFacts({ provider = "ECB", flow, dim, words, key, filter } = {}) {
  if (!dim && (key || Object.keys(filter ?? {}).length)) return sdmxPreview({ provider, flow, key, filter });
  const p = String(provider).toUpperCase(), t = await sdmxTable(p, flow);
  if (dim) {
    const d = t.dims.find((x) => x.id.toUpperCase() === String(dim).toUpperCase());
    if (!d) throw new Error(`${t.flow} has no dimension ${dim}; dimensions: ${t.dims.map((x) => x.id).join(", ")}`);
    const ws = String(words ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    const hit = d.codes.filter((c) => ws.every((w) => `${c.id} ${c.title}`.toLowerCase().includes(w)));
    return { dimension: d.id, ...(d.name ? { name: d.name } : {}), found: hit.length, codes: hit.slice(0, 12).map((c) => `${c.id} = ${c.title}`), ...(t.kept ? { note: keptNote(t) } : {}) };
  }
  const main = profileOf(p).main?.[t.flow] ?? [];
  return { flow: t.flow, title: t.title, key_order: t.dims.map((d) => d.id).join("."), ...(main.length ? { main_series: main.map(([k, x]) => `${k} = ${x}`) } : {}),
    ...(t.kept ? { note: keptNote(t) } : {}),
    dimensions: t.dims.map((d) => `${d.id}${d.name && d.name.toUpperCase() !== d.id.toUpperCase() ? ` "${d.name}"` : ""} (${d.codes.length} codes)${d.codes.length ? `: ${d.codes.slice(0, 3).map((c) => `${c.id} ${c.title}`.slice(0, 40)).join("; ")}` : ""}`) };
}
// {provider, flow, key} from a key, or from a filter {dimension: [codes]}.
async function sdmxRef({ provider = "ECB", flow, key, filter, start }) {
  const p = String(provider).toUpperCase(), chosen = filter && Object.keys(filter).length > 0;
  profileOf(p);
  const t = chosen || (hasCodes(p) && key) ? await sdmxTable(p, flow).catch((e) => { if (chosen) throw e; log("WARN", "data", `${e.message} The key is used as it is, unchecked.`); return null; }) : null, dims = t?.dims.map((d) => d.id) ?? null;
  if (chosen) {
    const own = (d) => dims.find((x) => x.toUpperCase() === d.toUpperCase()) ?? d; // Eurostat writes them in lower case
    filter = Object.fromEntries(Object.entries(filter).map(([d, c]) => [own(d), [].concat(c).map(String)]));
    for (const d of t.dims) for (const c of filter[d.id] ?? []) if (d.codes.length && !d.codes.some((x) => x.id === c)) throw new Error(`${d.id} has no code '${c}'; sdmx_table with dim ${d.id} and words finds codes`);
  }
  const k = chosen ? buildKey(dims, filter) : key || "all";
  if (dims && k !== "all" && k.split(".").length !== dims.length) throw new Error(`the key '${k}' has ${k.split(".").length} part(s), ${t.flow} has ${dims.length} dimensions: ${dims.join(".")}`);
  const keep = dims ? keepOf(dims, k) : [];
  return { dims, ref: { provider: p, flow, key: k, ...(start ? { start: String(start) } : {}), ...(keep.length ? { keep } : {}) } };
}
async function sdmxPreview(p) {
  const { ref } = await sdmxRef(p), t = await sdmxTable(ref.provider, ref.flow), dims = t.dims.map((d) => d.id);
  if (ref.key === "all" || /^\.*$/.test(ref.key)) throw new Error(`choose codes for at least one dimension (${dims.join(", ")}); the whole dataflow is too much to ask for`);
  const csv = await sdmxText(sdmxPreviewUrl(ref), `${ref.provider} ${ref.flow} ${ref.key}`, { none: true });
  const list = csv == null ? [] : describeSeries(sdmxSeriesOf(csv, dims), t);
  return { ...(list.length ? {} : { note: "No series has this combination of codes; choose fewer codes or others." }), flow: ref.flow, key: ref.key, licence: sdmxEntry(ref).licence, series: list.length, rows: { columns: ["key", "title", "last_period", "last_value", "unit"], rows: list.slice(0, 10).map((x) => [x.key, x.title.slice(0, 110), x.period, x.value, x.unit]), num_rows: list.length } };
}
async function addSdmxData({ name, provider, flow, key, filter, start, title } = {}) {
  const { ref } = await sdmxRef({ provider, flow, key, filter, start });
  const main = profileOf(ref.provider).main?.[ref.flow]?.find(([k]) => k === ref.key)?.[1], limit = profileOf(ref.provider).limit;
  if (limit) log("INFO", "data", `${profileOf(ref.provider).name} allows at most ${limit.per_hour} downloads per hour; the local copy avoids asking again.`);
  const entry = sdmxEntry(ref, title || main ? { title: title || `${profileOf(ref.provider).name}: ${main}` } : {});
  await addData(name, null, entry, { lenient: true });
  if (profileOf(ref.provider).thirdParty?.(ref.flow, ref.key)) log("WARN", "data", `'${name}': ${entry.licence}. Check it before you publish or sell anything made with these figures.`);
  return { ok: true, name, licence: entry.licence, terms: termsOfData(name) };
}
async function openSdmxTable(provider, flow) {
  const t = await sdmxTable(provider, flow), { found = [], asked, no, shown } = S.stForm?.provider === provider ? S.stForm : {};
  S.stForm = { provider, q: flow, found, asked, no, shown, table: t, sel: {} };
}
// The options of one dimension: those that hold the words typed above the list, and what is chosen.
function stOptions(f, d) {
  const ws = String(f.find?.[d.id] ?? "").toLowerCase().split(/\s+/).filter(Boolean), on = f.sel?.[d.id] ?? [];
  return d.codes.filter((x) => on.includes(x.id) || ws.every((w) => `${x.id} ${x.title}`.toLowerCase().includes(w))).map((x) => `<option value="${esc(x.id)}"${on.includes(x.id) ? " selected" : ""}>${esc(x.title)} [${esc(x.id)}]</option>`).join("");
}
// A name to start with, from a dataflow id such as OECD.SDD.TPS,DSD_LFS@DF_IALFS_UNE_M,1.0.
const flowName = (provider, flow) => { const f = String(flow).split(","); return `${provider}_${(f[1] ?? f[0]).split("@").at(-1)}`.toLowerCase().replace(/[^a-z0-9_]+/g, "_").slice(0, 40); };
const stRows = (f) => f.found.map((x) => ({ id: x.flow, title: x.title, sub: x.flow, on: x.flow === f.table?.flow }));
function sdmxTableForm(provider) {
  const p = PROFILES[provider], f = S.stForm?.provider === provider ? S.stForm : (S.stForm = { provider, q: "", found: [], table: null, sel: {} });
  const main = f.table ? p.main?.[f.table.flow] ?? [] : [];
  const dimSel = (d) => { const name = d.name || d.id; return `<div class="small cbsdim"><span title="${esc(d.id)}">${esc(name)} <span class="muted">(${d.codes.length})</span></span>${d.codes.length > 12 ? `<input type="search" data-stfind="${esc(d.id)}" placeholder="find in this list" aria-label="${esc(name)}: find in the list" value="${esc(f.find?.[d.id] ?? "")}">` : ""}<select multiple size="${Math.min(6, Math.max(2, d.codes.length))}" data-stdim="${esc(d.id)}" aria-label="${esc(name)}: codes to keep (none = all)">${stOptions(f, d)}</select></div>`; };
  return `<h3>A table of ${/^(OECD|European|Australian)/.test(p.name) ? "the " : ""}${esc(p.name)}</h3><div class="addform"><input id="st-q" type="search" placeholder="subject, such as ${esc(p.example)}" aria-label="Search dataflows" value="${esc(f.q)}"><button id="st-find">Search</button></div>
    ${foundList(f, stRows(f))}
    ${f.table ? `<h4>${esc(f.table.title)} <span class="mono small">${esc(f.table.flow)}</span></h4>
      ${main.length ? `<p class="small">Main series: ${main.map(([k, x]) => `<button data-stmain="${esc(k)}">${esc(x)}</button>`).join(" ")}</p>` : ""}
      ${f.table.kept ? `<div class="warnbox">${esc(keptNote(f.table))}</div>` : ""}
      <p class="small muted">Choose from each list. Not every combination exists: Preview shows the series that do. Hold Ctrl or Shift to choose more.</p>
      <div class="cbsdims">${f.table.dims.map(dimSel).join("")}</div>
      <div class="addform"><input id="st-start" placeholder="from year (optional)" aria-label="Start period" size="8" value="${esc(f.start ?? "")}"><input id="st-name" placeholder="name (letters, digits, _)" aria-label="Name in the model" value="${esc(f.name ?? flowName(provider, f.table.flow))}"><button id="st-preview">Preview</button><button id="st-add">Add</button></div>
      <div id="st-prev">${f.preview ?? ""}</div><p class="small">Licence: ${esc(p.licence)}, ${esc(p.attribution)}.${p.limit ? ` At most ${p.limit.per_hour} data requests per hour; a preview counts as one.` : ""}</p>${termsBox(termsOf({ licence: f.licence ?? p.licence }, `sdmx:${provider}`))}` : ""}
    <details class="small"${S.sdmxPrefill?.provider === provider ? " open" : ""}><summary>I know the key</summary>${sdmxForm(provider)}</details>`;
}
function wireSdmxTableForm() {
  const f = S.stForm;
  const keep = () => {
    f.sel = {};
    document.querySelectorAll("[data-stfind]").forEach((x) => { (f.find ??= {})[x.dataset.stfind] = x.value; });
    document.querySelectorAll("[data-stdim]").forEach((s) => { const v = [...s.selectedOptions].map((o) => o.value); if (v.length) f.sel[s.dataset.stdim] = v; });
    f.name = $("st-name").value.trim(); f.start = $("st-start").value.trim();
    return { provider: f.provider, flow: f.table.flow, filter: f.sel };
  };
  $("st-find").onclick = () => findInForm(f, "st-find", $("st-q").value.trim(), "table", async (q) => { const r = await sdmxSearch(f.provider, q); f.table = null; return r; });
  wireFound(f, () => stRows(f), async (flow) => {
    try { wizMsg("Reading the codes of the dataflow; this can take a minute…"); await openSdmxTable(f.provider, flow); wizMsg(""); renderData(); } catch (e) { wizMsg(e.message, true); }
  });
  // Kept at once: a re-render meanwhile keeps the choices.
  document.querySelectorAll("[data-stdim], #st-start, #st-name").forEach((x) => x.addEventListener("input", keep));
  document.querySelectorAll("[data-stfind]").forEach((x) => (x.oninput = () => {
    keep();
    const d = f.table.dims.find((y) => y.id === x.dataset.stfind);
    document.querySelector(`[data-stdim="${CSS.escape(d.id)}"]`).innerHTML = stOptions(f, d);
  }));
  document.querySelectorAll("[data-stmain]").forEach((b) => (b.onclick = () => {
    keep();
    f.sel = Object.fromEntries(b.dataset.stmain.split(".").map((c, i) => [f.table.dims[i].id, [c]]));
    f.preview = ""; renderData();
  }));
  $("st-preview")?.addEventListener("click", async () => {
    const ref = keep();
    try {
      wizMsg(`Asking ${PROFILES[f.provider].name}…`);
      const r = await sdmxPreview(ref);
      f.licence = r.licence;
      f.preview = !r.series ? `<p class="small">${esc(r.note)}</p>` : `<p class="small">${r.series} series${r.series > 10 ? ", the first 10" : ""}. Licence: ${esc(r.licence)}.</p><div class="stprev"><table class="grid"><tr><th>Last period</th><th>Value</th><th>Series</th><th>Key</th></tr>${r.rows.rows.map(([k, t, pe, v, u]) => `<tr><td>${esc(pe)}</td><td class="n">${esc(v ?? "")} ${esc(u)}</td><td>${esc(t)}</td><td class="mono">${esc(k)}</td></tr>`).join("")}</table></div>`;
      wizMsg(""); renderData();
    } catch (e) { wizMsg(e.message, true); }
  });
  $("st-add")?.addEventListener("click", () => {
    const ref = keep();
    if (!Object.keys(ref.filter).length) { wizMsg("Choose codes for at least one dimension first.", true); return; }
    addSdmxData({ ...ref, name: f.name, start: f.start }).then(() => { S.dataView.add = false; renderData(); }).catch((e) => wizMsg(e.message, true));
  });
}
// Remove a dataset from the model (the original file stays). The last removed one
// can be put back; steps that read it show a red ! until then.
function removeData(name) {
  const e = S.model.data?.[name];
  if (!e) return;
  S.removedData = { name, entry: e };
  delete S.model.data[name];
  S.dirty = true; S.dataView = viewOf(Object.keys(S.model.data)[0]);
  const users = [["model", S.model.pipeline], ["analysis", S.model.analyses[0]?.pipeline]].flatMap(([k, w]) => (w?.steps ?? []).filter((s) => s.params?.data === name).map((s) => `${k}: ${s.id}`));
  log(users.length ? "WARN" : "INFO", "data", `Dataset '${name}' removed from the model.${users.length ? ` Steps that read it now have a problem (${users.join(", ")}).` : ""} Restore puts it back.`);
  remember(); renderData(); renderDataBlock(); renderOverviewFlow();
}
function restoreData() {
  const r = S.removedData;
  if (!r || S.model.data?.[r.name]) return;
  (S.model.data ??= {})[r.name] = r.entry;
  S.removedData = null; S.dirty = true; S.dataView = viewOf(r.name);
  log("INFO", "data", `Dataset '${r.name}' restored.`);
  remember(); renderData(); renderDataBlock(); renderOverviewFlow();
}
// Buttons for a data set: a source step for it; pin or drop a local copy.
function dataTools(d) {
  const rm = d.name !== undefined && S.model.data?.[d.name] ? `<button data-rmds title="Remove this dataset from the model file (the original file is not touched). Steps that read it get a red !">Remove from model</button>` : "";
  if (d.embedded) return rm;
  const used = S.model.pipeline.steps.some((s) => datasetFor(s)?.id === d.id);
  let out = used || d.name === undefined ? "" : `<button data-usestep>＋ Source step</button>`;
  if (d.url && S.cache) {
    const c = S.cache.entry(d.url);
    out += `<button data-pin="${c?.pinned ? "0" : "1"}" title="A pinned copy is never removed to make room">${c?.pinned ? "📌 Unpin" : "📌 Keep on this computer"}</button>`;
    if (c?.stored) out += `<button data-drop title="Remove the local copy; it is fetched again when needed">Remove local copy</button>`;
    // A9b: a host that does not let a web page read it (no CORS): download it yourself and drop it here.
    if (!isUpload(d.url)) out += `<a class="btnlike" href="${esc(request(d.url).url)}" target="_blank" rel="noopener noreferrer" download title="Opens the exact source address; save the file">⇩ Direct download</a>
`;
    out += `<label class="btnlike">⇪ Use a downloaded file<input type="file" data-dropfile hidden accept=".csv,.txt,.json,.xlsx,.parquet,.sav,.zsav,.dta,.xml"></label>`;
  }
  return out + rm;
}
// The step that reads a data source, by its kind: SDMX answer, Parquet, Excel
// (.xlsx, A6) or CSV. {module, params}: the params besides data/path.
const sourceStep = (d) => { const k = sourceStepFor(d); return { ...k, version: defVersion(k.module) }; }; // with the version, for a pipeline the assistant writes
function sourceStepFor(d) {
  const p = String(d.path ?? d.source ?? "");
  if (S.model?.data?.[d.name]?.sdmx || d.sdmx) { const keep = (S.model?.data?.[d.name]?.sdmx ?? d.sdmx).keep; return { module: "io.sdmx_source", params: keep?.length ? { keep } : {} }; }
  if (isCbs(p) || isJsonStat(p) || isWorldBank(p) || isOwid(p) || isOpenData(p) || isMap(d.url ?? p)) return { module: "io.csv_source", params: {} }; // the long CSV made in this page
  const from = String(d.url ?? d.source ?? p); // the address: the path in the Worker (remote/<name>) has lost its #odata, #json-pages or .json
  if (isOData(from)) return { module: "io.odata_source", params: {} }; // all pages, stored as one JSON file (A19)
  if (isPaged(from) || [p, from].some((x) => /\.(json|jsonl|ndjson)$/i.test(x.split("?")[0]))) return { module: "io.json_source", params: {} };
  if (/\.parquet$/i.test(p)) return { module: "io.parquet_source", params: {} };
  if (/\.(sav|zsav|dta)$/i.test(p)) return { module: "io.stat_file_source", params: {} };
  const miss = d.missing_values?.length ? { missing_values: d.missing_values } : {};
  if (/\.xlsx$/i.test(p)) return { module: "io.excel_source", params: { ...(d.sheet ? { sheet: d.sheet } : {}), ...(d.header_row ? { header_row: d.header_row } : {}), ...miss } };
  return { module: "io.csv_source", params: { ...(d.delimiter ? { delimiter: d.delimiter } : {}), ...miss } };
}
const defVersion = (id) => (findDef(S.defs, id, null) ?? S.latest.find((x) => x.id === id))?.version;
function useInPipeline(d) {
  const steps = S.model.pipeline.steps;
  const k = sourceStepFor(d), version = defVersion(k.module);
  if (!version) { log("ERROR", "data", "No source module found."); return; }
  const step = { id: uniqueId(steps, d.name), module: k.module, version, params: { data: d.name, ...k.params } };
  steps.unshift(step);
  S.dirty = true; S.sel.model = step.id; S.results.model = null;
  remember();
  log("INFO", "pipeline", `source step '${step.id}' added for data '${d.name}'; connect a step to it with + below it`);
  location.hash = "#pipeline";
}
async function listFromQs(path) {
  try {
    const { model } = parseModel(await fetchText(path));
    S.fromQs = { path, list: Object.entries(model.data ?? {}) };
  } catch (e) { S.fromQs = { path, list: [] }; log("ERROR", "data", `${path}: ${e.message}`); }
  renderData();
}
// Add a named data source to the model (SPEC-004 §2b). src: a workspace path or
// an https:// address; or entry: a data entry taken from another model file.
// The version and size are recorded now, so a later change is noticed.
const termsOfData = (name) => termsText(termsOf(S.model.data?.[name]));
async function addData(name, src, entry = null, { lenient = false } = {}) {
  const m = S.model;
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error("A name is letters, digits and _, not starting with a digit.");
  if (m.data?.[name]) throw new Error(`The model already has data named '${name}'.`);
  entry ??= { source: src, read_only: true };
  // An OData service address (…/odata/…) is read page by page (A19).
  if (typeof entry.source === "string" && isRemote(entry.source) && !entry.source.includes("#") && /\/odata\//i.test(entry.source)) entry.source += ODATA_HINT;
  if (entry.source !== undefined && !isUpload(entry.source)) { // an upload is checked by addUpload
    const s = String(entry.source);
    if (!isRemote(s) && (/^[a-z]+:/i.test(s) || s.startsWith("/") || s.split(/[\\/]/).includes(".."))) throw new Error("Give a path relative to the workspace root (without ..) or an https:// address.");
    if (isRemote(s) && sourceOfUrl(s)) needDataSource(sourceOfUrl(s).id);
    let r, why = "";
    try { r = isRemote(s) ? (isSdmx(s) || isCbs(s) || isJsonStat(s) || isPaged(s) || isWorldBank(s) || isOwid(s) || isOpenData(s) || isMap(s) ? { ok: true, headers: new Headers() } : await fetchSource(s, { method: "HEAD" })) : await fetch(new URL(s, WORKSPACE), { method: "HEAD", cache: "no-store" }); }
    catch (err) { if (err.kind === "not_allowed" || !lenient) throw err; r = { ok: false, status: 0, headers: new Headers() }; why = `${s}: ${err.message}`; }
    why ||= r.ok ? "" : `${s}: ${isRemote(s) ? explainFetch(null, { url: s, status: r.status }).message : `HTTP ${r.status}${r.status === 404 ? " (not found)" : ""}`}`;
    if (why && !lenient) throw new Error(why);
    if (why) log("WARN", "data", `${why}. '${name}' is added anyway; runs that read it fail until the file is there.`);
    const now = !r.ok ? {} : isRemote(s) ? { fingerprint: versionOf(r.headers), bytes: Number(r.headers.get("Content-Length")) } : { fingerprint: await httpDatasetResolver(WORKSPACE.href)(s), bytes: Number(r.headers.get("Content-Length")) };
    const cmp = compareRef(name, entry, now);
    if (cmp.state === "changed") log("WARN", "data", cmp.message);
    if (now.fingerprint) entry.fingerprint = now.fingerprint;
    if (Number.isFinite(now.bytes)) entry.bytes = now.bytes;
    if (isRemote(s) && !isTrusted(s, S.trusted)) log("WARN", "data", `'${name}' comes from ${hostOf(s)}, which is not in app/data/trusted_hosts.json. It can be used; check the source.`);
  }
  m.data = { ...(m.data ?? {}), [name]: entry };
  S.dirty = true; S.dataView = viewOf(name);
  remember();
  log("INFO", "data", `data '${name}' added to the model${entry.source !== undefined ? ` (${entry.source})` : ""}`);
  if (entry.licence) log("INFO", "data", `'${name}', terms for you: ${termsOfData(name)}`);
  checkSources();
  { const x = S.datasets.find((y) => y.name === name), known = x?.url && S.cache?.entry(x.url)?.titles; if (known) noteNames(x, known); } // a copy that is here already is not fetched again
  renderData(); renderDataBlock();
  if (/\.(sav|zsav|dta)$/i.test(String(entry.source ?? "")) || (entry.sdmx && S.sdmxTables?.[`${entry.sdmx.provider}:${entry.sdmx.flow}`])) namesFromSource(name).catch((e) => log("INFO", "data", `The names of the columns of '${name}' could not be read from its source: ${e.message}`));
}
// ---- readable names of columns (A49, column-names.js): on the Data page and for the assistant
const PROPOSED = new WeakMap(); // model -> {data: {column: name}}: proposals of the language model, never in the model file
const proposedNames = (name) => { if (!PROPOSED.has(S.model)) PROPOSED.set(S.model, {}); return (PROPOSED.get(S.model)[name] ??= Object.create(null)); };
const ASKED = new WeakMap(); // data entry -> the columns the language model was asked about in this session
const askedNames = (e) => { if (!ASKED.has(e)) ASKED.set(e, new Set()); return ASKED.get(e); };
const columnsOfData = (name) => { const e = S.model.data?.[name]; return e?.embedded ? embCols(e.embedded) : (S.datasets.find((x) => x.name === name)?.columns ?? e?.columns ?? []).map((c) => c.name); };
// Can the source of this data tell what its columns mean?
const describesColumns = (e) => { const s = String(e?.source ?? ""); return !!e?.sdmx || (isMade(s) && !isPaged(s)) || /\.(sav|zsav|dta)$/i.test(s); };
async function namesFromSource(name, opt = {}) {
  const e = S.model.data?.[name], d = S.datasets.find((x) => x.name === name);
  if (!e || !d || !describesColumns(e)) return false;
  while (S.running) await new Promise((r) => setTimeout(r, 40)); // the Workers are busy with a run
  if (e.sdmx) return noteNames(d, dimTitles((await sdmxTable(e.sdmx.provider, e.sdmx.flow)).dims), opt);
  if (!/\.(sav|zsav|dta)$/i.test(String(e.source))) { const was = JSON.stringify(e.column_names ?? null); const got = await makeFileTitles(d); noteNames(d, got, opt); return JSON.stringify(e.column_names ?? null) !== was; }
  const wf = runnable({ schema_version: "1.0", id: "names", title: "Names of columns", steps: [{ id: "src", module: "io.stat_file_source", version: defVersion("io.stat_file_source") ?? "1.0.0", params: { data: name, read: "dictionary" } },
    { id: "labels", module: "data.sample", version: defVersion("data.sample") ?? "1.0.0", inputs: { data: "src.data" }, params: { method: "first", n: 5000 } }] }, S.model, S.baseDir); // a source as the last step is not read by itself
  wf.table_rows = 5000;
  const prep = await prepareRun(wf, { quiet: true }), r = await (await ensurePool()).runWorkflow(JSON.stringify(wf), { label: "names", files: prep.files });
  if (r.errors) throw new Error(r.errors.join("; "));
  const t = Object.entries(r.tables ?? {}).find(([k]) => k.startsWith("labels."))?.[1], at = (n) => t.schema.findIndex((f) => f.name === n);
  return noteNames(d, Object.fromEntries((t?.rows ?? []).map((x) => [x[at("variable")], x[at("label")] ?? ""])), opt);
}
// The names a person asks for again: the source is asked for its answer, whose figures are not used.
async function makeFileTitles(d) { let titles = null; await makeFile(d, (t) => { titles = t; }); return titles; }
function dataForNames(data) {
  if (!S.model.data?.[data]) throw new Error(`no data named '${data}'; the model has ${Object.keys(S.model.data ?? {}).join(", ") || "none"}`);
  return S.model.data[data];
}
// The column of a dataset, by its own name or its readable name.
function columnForNames(data, column) {
  const e = dataForNames(data), cols = columnsOfData(data), hit = columnNamed(column, cols, datasetNames(e, cols)) ?? (Object.hasOwn(e.column_names ?? {}, column) ? column : null);
  if (!hit) throw new Error(`'${data}' has no column “${column}”; it has ${cols.join(", ") || "no known columns yet"}`);
  return hit;
}
// Names changed: what shows them is drawn again; results stay as they are.
function namesChanged(text) {
  S.dirty = true; remember();
  log("INFO", "data", text);
  renderNotebooks(); renderMode(current());
}
const nameTools = {
  read_column_names: ({ data = null } = {}) => {
    if (data) dataForNames(data);
    const rows = [], from = { source: "the source", user: "the person", model: "a proposal the person accepted" };
    for (const name of data ? [data] : Object.keys(S.model.data ?? {})) {
      const e = S.model.data[name], cols = columnsOfData(name), prop = proposedNames(name);
      for (const c of new Set([...cols, ...Object.keys(e.column_names ?? {})])) {
        const has = nameIn(e, c), gone = cols.length && !cols.includes(c);
        if (has || prop[c] || data) rows.push([name, c, has ?? "", has ? `${from[e.column_names[c].from]}${gone ? "; this column is no longer in the data" : ""}` : prop[c] ? `proposed, not accepted yet: ${prop[c]}` : ""]);
      }
    }
    const n = rows.filter((r) => r[2]).length, p = rows.filter((r) => /^proposed/.test(r[3])).length;
    return { text: rows.length ? `${n} readable name${n === 1 ? "" : "s"}${p ? `, ${p} proposed` : ""}. Steps and formulas use the column's own name.` : "No column has a readable name yet.",
      ...(rows.length ? { tables: { names: { columns: ["data", "column", "readable name", "from"], rows: rows.slice(0, 200), num_rows: rows.length } } } : {}) };
  },
  set_column_name: ({ data, column, name } = {}) => {
    const e = dataForNames(data), c = columnForNames(data, column), prop = proposedNames(data), text = String(name ?? prop[c] ?? "").replace(/\s+/g, " ").trim();
    if (!text) throw new Error(`give the readable name for “${c}”; remove_column_name takes a name away`);
    if (text.length > MAX_NAME) throw new Error(`a readable name has at most ${MAX_NAME} characters`);
    const kept = setName(e, c, text, prop[c] === text ? "model" : "user");
    if (!kept) throw new Error("this name has no readable text");
    delete prop[c];
    namesChanged(`'${data}': ${c} shows as “${kept}”`);
    return { data, column: c, name: kept, text: `${c} shows as “${kept}” now. Steps and formulas keep using ${c}.` };
  },
  remove_column_name: ({ data, column } = {}) => {
    const e = dataForNames(data), c = columnForNames(data, column), prop = proposedNames(data), had = nameIn(e, c);
    if (!had && !prop[c]) return { data, column: c, text: `${c} has no readable name.` };
    if (!had) { delete prop[c]; renderMode(current()); return { data, column: c, text: `The proposal for ${c} is gone.` }; }
    setName(e, c, "");
    if (columnsOfData(data).length && !columnsOfData(data).includes(c)) { const { [c]: _gone, ...rest } = e.column_names ?? {}; if (Object.keys(rest).length) e.column_names = rest; else delete e.column_names; }
    namesChanged(`'${data}': ${c} shows with its own name again`);
    return { data, column: c, text: `${c} shows with its own name again.` };
  },
  refresh_column_names: async ({ data } = {}) => {
    const e = dataForNames(data);
    if (!describesColumns(e)) return { data, text: `The source of '${data}' gives no description of its columns to this app. Type a name, or ask for a proposal.` };
    const changed = await namesFromSource(data, { again: true }), n = Object.values(e.column_names ?? {}).filter((x) => x.from === "source").length;
    if (changed) namesChanged(`'${data}': names of columns read from the source`);
    return { data, text: n ? `${n} column${n === 1 ? " has" : "s have"} a name from the source's own description${changed ? "" : "; nothing changed"}.` : `The source of '${data}' says nothing about its columns that their names do not say already.` };
  },
  // names: proposals the language model gives itself in the tool call; without them it is asked here.
  propose_column_names: async ({ data, columns = null, names = null } = {}) => {
    const e = dataForNames(data), prop = proposedNames(data);
    let cols = columnsOfData(data);
    if (!cols.length) { const d = S.datasets.find((x) => x.name === data); if (d) await profileSource(d); cols = columnsOfData(data); }
    // Where the name comes from the source, the proposal is a simpler one; the source's name stays in use until the person accepts.
    const sourced = (c) => (e.column_names && Object.hasOwn(e.column_names, c) && e.column_names[c].from === "source" ? nameIn(e, c) ?? "" : "");
    const wanted = names && typeof names === "object" ? Object.keys(names) : columns?.length ? columns : null, own = wanted?.map((c) => columnForNames(data, c));
    const kept = own?.filter((c) => nameIn(e, c) && !mayPropose(e, c)) ?? [], keptText = kept.length ? ` ${kept.join(", ")} ${kept.length === 1 ? "keeps the name" : "keep the names"} the person chose.` : "";
    let asked = own ? own.filter((c) => !kept.includes(c)) : toPropose(e, cols);
    let got = {}, later = 0;
    if (own && !asked.length) return { data, text: `No proposal.${keptText}` };
    if (names && typeof names === "object") got = readProposals({ names: Object.entries(names).map(([column, name]) => ({ column: columnForNames(data, column), name })) }, asked.map((c) => ({ name: c, source: sourced(c) })));
    else {
      if (!asked.length) return { data, text: `The columns of '${data}' have a readable name or speak for themselves. Name a column to get a proposal for it anyway.` };
      if (!modelHere()) throw new Error("a proposal needs a language model, and there is none in this browser; type a name instead");
      const known = S.datasets.find((x) => x.name === data)?.columns ?? e.columns ?? [], rows = e.embedded?.rows ?? [], all = columnsOfData(data);
      // At most 24 columns a time; the next time those that were not asked yet come first.
      const seen = askedNames(e), fresh = asked.filter((c) => !seen.has(c));
      if (!own && fresh.length) asked = fresh; else if (!own) seen.clear();
      later = Math.max(0, asked.length - 24);
      const facts = asked.slice(0, 24).map((c) => { const k = known.find((x) => x.name === c), i = all.indexOf(c); return { name: c, type: k?.type, source: sourced(c), examples: rows.length ? [...new Set(rows.slice(0, 50).map((r) => r[i]))].filter((v) => v !== null && v !== "").slice(0, 3) : Array.isArray(k?.values) ? k.values.slice(0, 3) : typeof k?.min === "number" ? [k.min, k.max] : [] }; });
      for (let i = 0; i < facts.length; i += 8) Object.assign(got, readProposals(await assistant.json(proposalMessages({ title: e.title ?? data, about: e.description }, facts.slice(i, i + 8)), PROPOSAL_SCHEMA, { size: S.size }), facts.slice(i, i + 8)));
      for (const f of facts) seen.add(f.name);
    }
    if (S.model.data?.[data] !== e) return { data, text: "Another model was opened meanwhile." };
    for (const [c, n] of Object.entries(got)) { if (nameIn(e, c) === n || (nameIn(e, c) && !mayPropose(e, c))) delete got[c]; else prop[c] = n; } // the person may have typed one meanwhile
    renderMode(current());
    const list = Object.entries(got).map(([c, n]) => `${c}: ${n}${sourced(c) ? ` (now the source's name “${sourced(c)}”)` : ""}`), more = later ? ` ${later} more column${later === 1 ? "" : "s"}: ask again.` : "";
    return { data, proposals: got, ...(list.length ? { note: `${list.length} proposal${list.length === 1 ? "" : "s"} in the table below. Accept or refuse each one; until then nothing changes.${more}` } : {}), text: list.length ? `Proposed, not in use yet: ${list.join("; ")}. The person accepts or refuses them on the Data page under Definition; set_column_name does it too.${keptText}${more}` : `No proposal for ${asked.slice(0, 8).join(", ")}${asked.length > 8 ? " and others" : ""}: the name is plain already, or the meaning does not show from the data.${keptText}${more}` };
  },
};
Object.assign(HANDLERS, nameTools);
// The cell of a column in the definition of a dataset: its readable name, to change or remove.
function nameCell(d, c, i) {
  const e = S.model.data[d.name], x = nameIn(e, c) ? e.column_names[c] : null, p = proposedNames(d.name)[c], a = `data-col="${esc(c)}"`;
  const by = { source: "from the source", user: "yours", model: "proposed, accepted by you" }[x?.from];
  return `<div class="colname"><input ${a} data-colname maxlength="${MAX_NAME}" id="cn-${i}" value="${esc(x?.name ?? "")}" placeholder="${esc(c)}" aria-label="Readable name of ${esc(c)}">${x ? `<button ${a} data-colunname title="Show ${esc(c)} again" aria-label="Remove the readable name of ${esc(c)}">✕</button><span class="small muted">${by}</span>` : ""}
    ${p ? `<div class="small colprop"><span class="ctag">Proposal</span> ${esc(p)}${x?.from === "source" ? ` <span class="muted">instead of the source's “${esc(x.name)}”</span>` : ""} <button ${a} data-colyes>Use this name</button> <button ${a} data-colno>Refuse</button></div>` : ""}</div>`;
}
function namesBar(d) {
  const e = S.model.data?.[d.name], gone = d.columns?.length ? Object.keys(e?.column_names ?? {}).filter((c) => nameIn(e, c) && !d.columns.some((x) => x.name === c)) : [];
  return `<div class="toolbar namesbar">${describesColumns(e) ? `<button id="cn-source" title="Ask the source again what its columns mean; names you typed stay, accepted proposals make way">Names from the source</button>` : ""}<button id="cn-propose"${modelHere() ? "" : " disabled"} title="The language model proposes names for difficult columns, and simpler ones where the source's name is technical; you accept or refuse each one">✦ Propose names</button><span class="small muted" id="cn-msg" role="status">${modelHere() ? "A proposal is only used after you accept it." : "Proposals need a language model; you can always type a name."}</span></div>
    ${gone.length ? `<p class="small">Names of columns that are no longer in the data: ${gone.map((c) => `${bothNames(c, nameIn(e, c))} <button data-col="${esc(c)}" data-colunname aria-label="Remove the readable name of ${esc(c)}">✕</button>`).join(", ")}</p>` : ""}`;
}
// The definition of data just fetched has no columns yet, so there would be nothing to name: they are read
// from the copy on this computer. Without a copy nothing is fetched; the page says to show the rows first.
const columnsTried = new WeakSet(); // data entries, so a file that cannot be read is tried once
function columnsForNames(d) {
  const e = S.model.data[d.name];
  if (d.columns?.length || d.embedded || !d.url || !S.cache?.entry(d.url) || columnsTried.has(e)) return;
  columnsTried.add(e);
  profileSource(d).then(() => { if (S.model.data?.[d.name] === e && current() === "data" && S.dataView.def) renderData(); }, (err) => log("WARN", "data", `Could not read the columns of '${d.name}': ${err.message}`));
}
function wireNames(d) {
  const box = $("data-main"), msg = (t, bad = false) => { const m = $("cn-msg"); if (m) { m.textContent = t; m.className = `small ${bad ? "status-bad" : "muted"}`; } };
  // The page is drawn again after a change: the message goes to the new page.
  const act = (id, p, wait = "") => { if (wait) msg(wait); return QS_API.do(id, { data: d.name, ...p }, { origin: "user" }).then((r) => msg(r.note ?? r.text), (err) => msg(err.message, true)); };
  box.querySelectorAll("[data-colname]").forEach((i) => (i.onchange = () => {
    const c = i.dataset.col, v = i.value.trim(), to = document.activeElement?.id;
    act(v ? "set_column_name" : "remove_column_name", { column: c, ...(v ? { name: v } : {}) }).then(() => { if (to && document.activeElement === document.body) $(to)?.focus(); });
  }));
  box.querySelectorAll("[data-colunname]").forEach((b) => (b.onclick = () => act("remove_column_name", { column: b.dataset.col })));
  box.querySelectorAll("[data-colyes]").forEach((b) => (b.onclick = () => act("set_column_name", { column: b.dataset.col, name: proposedNames(d.name)[b.dataset.col] })));
  box.querySelectorAll("[data-colno]").forEach((b) => (b.onclick = () => { delete proposedNames(d.name)[b.dataset.col]; renderData(); }));
  $("cn-source")?.addEventListener("click", () => act("refresh_column_names", {}, "Asking the source…"));
  $("cn-propose")?.addEventListener("click", () => act("propose_column_names", {}, "The language model is reading the columns…"));
}
function colsTable(d) {
  const cols = d.columns ?? [], own = d.name !== undefined && !!S.model.data?.[d.name];
  if (!cols.length) return `<p class="small muted">No statistics recorded for this set yet. Show the first rows to look at it.</p>`;
  return `${own ? namesBar(d) : ""}<table class="grid"><tr><th>Column</th>${own ? "<th>Readable name</th>" : ""}<th>Type</th><th>Missing</th><th>Min</th><th>Max</th><th>Values</th></tr>${cols.map((c, i) => `<tr><td class="mono">${esc(c.name)}</td>${own ? `<td>${nameCell(d, c.name, i)}</td>` : ""}<td>${esc(c.type)}</td><td class="n">${fmtNum(c.missing ?? null)}</td><td class="n">${fmtNum(c.min ?? null)}</td><td class="n">${fmtNum(c.max ?? null)}</td><td class="small muted">${Array.isArray(c.values) ? esc(c.values.slice(0, 8).join(", ")) + (c.values.length > 8 ? ` … (${c.values.length})` : "") : ""}</td></tr>`).join("")}</table><p class="small muted">${d.embedded ? "Statistics of the table stored in the model file." : cols.length ? "Statistics at rest, recorded in the model file (ADR-0010). Rows are read only when you ask for them." : "No statistics recorded for this set yet. Show the first rows to look at it."}</p>`;
}
// The first n rows of a data source, read in a compute Worker.
async function readHead(d, n, step = null) {
  const at = d.name !== undefined && S.model.data?.[d.name] ? { data: d.name } : { path: d.path };
  const k = sourceStepFor(d);
  // A step of the model that reads this data (embed_data) is read with its own settings (sheet, header row…).
  const src = step ? { id: "src", module: step.module, version: step.version ?? defVersion(step.module) ?? "1.0.0", params: { ...step.params } }
    : { id: "src", module: k.module, version: defVersion(k.module) ?? "1.0.0", params: { ...at, ...k.params } };
  // data.head keeps at most 1000 rows; more (embed_data) come from data.sample, method first.
  const head = n <= 1000 ? { id: "head", module: "data.head", version: "1.0.0", inputs: { data: "src.data" }, params: { n } }
    : { id: "head", module: "data.sample", version: defVersion("data.sample") ?? "1.0.0", inputs: { data: "src.data" }, params: { method: "first", n } };
  const wf = runnable({ schema_version: "1.0", id: "rows", title: "First rows", steps: [src, head] }, S.model, S.baseDir);
  const prep = await prepareRun(wf, { quiet: true });
  if (n > 1000) wf.table_rows = n; // a reply holds at most 1000 rows of a table, unless the run asks for more
  const r = await (await ensurePool()).runWorkflow(JSON.stringify(wf), { label: "rows", files: prep.files });
  if (r.errors) throw new Error(r.errors.join("; "));
  // total: every row of the source, counted in the same read; num_rows counts only the first n.
  return { ...(r.tables["head.table"] ?? r.tables["head.data"]), total: r.report?.steps?.find((s) => s.id === "head")?.rows_in ?? null };
}
// A source added without statistics gets its columns from its first rows, so
// the assistant knows what it can ask for (types, and values when few).
async function profileSource(d) {
  const t = await rowsReader(d)({ from: 0, count: 1000 }); // as on the Data page: every series of a statistical source
  const names = t.schema.map((f) => f.name);
  const e = S.model.data[d.name];
  e.columns = names.map((nm, i) => colStats(nm, t.rows.map((r) => r[i])));
  e.columns_from = t.total >= 1000 ? "first 1000 rows" : "all rows";
  dataChanged();
  if (S.dirty) remember(true); // reading the columns is no change of the model
  log("INFO", "data", `Columns of '${d.name}' recorded from its ${e.columns_from}, so the assistant can use them.`);
}
// Data page (ROADMAP 7q, 7h, A42): a table opens on its rows, which scroll on
// through the whole dataset (rows.js); the definition is behind a button.
// Embedded tables can be edited as a named variant (ADR-0032): the original
// stays as it is, the changes are data in the .qs.
function viewOf(ds) { return { ds, pos: 0, def: false, filter: "", find: "", sort: null, variant: null }; }
// Reads blocks of rows of a dataset for the grid and the assistant's tools: a table in
// the model file here, every other dataset in a compute Worker (qstudio/rowview.py).
const rowReaders = new Map(); // dataset id -> {key, prep}
function rowsReader(d, variant = null) {
  if (d.embedded) {
    const e = S.model.data[d.name].embedded, v = () => variant && S.model.variants?.[variant];
    return localReader(e.columns.map((c) => (typeof c === "string" ? { name: c } : c)), () => (v() ? applyVariant(e, v()) : e).rows);
  }
  let asked = false; // each opening of the rows, and each tool call, asks the source once for newer figures
  return async (view) => {
    const entry = () => S.model.data?.[d.name], c = d.url && S.cache?.entry(d.url);
    const key = () => JSON.stringify([d.path, sourceStepFor(d), entry()?.source, entry()?.fingerprint, c?.stored, c?.fingerprint]);
    if (!asked || rowReaders.get(d.id)?.key !== key()) rowReaders.delete(d.id);
    asked = true;
    if (!rowReaders.has(d.id)) { // not at every block: a check for newer figures each time would be slow
      const k = sourceStepFor(d), at = entry() ? { data: d.name } : { path: d.path };
      const src = { id: "src", module: k.module, version: defVersion(k.module) ?? "1.0.0", params: { ...at, ...k.params } };
      const wf = runnable({ schema_version: "1.0", id: "rows", title: "Rows", steps: [src] }, S.model, S.baseDir);
      // The version names the source too: two models can have a dataset with the same name, and one
      // publication date holds for every selection of a table (owner, 2026-12-22).
      const own = entry(), mine = { key: key(), prep: prepareRun(wf, { quiet: true }).then((p) => { mine.key = key(); return { wf, files: p.files, version: own ? refFingerprint(own) : "" }; }) };
      rowReaders.set(d.id, mine);
      mine.prep.catch(() => rowReaders.delete(d.id));
    }
    const { wf, files, version } = await rowReaders.get(d.id).prep;
    const r = await (await ensurePool()).runWorkflow(JSON.stringify({ ...wf, rows_view: { ...view, version } }), { label: "rows", files, cache: false });
    if (r.errors) throw new Error(r.errors.join("; "));
    return r.rows_view;
  };
}
// A dataset of the model by name, for the tools.
function dataNamed(name) {
  const d = datasetsOfModel().find((x) => x.name === name) ?? (S.model.data?.[name]?.embedded ? { id: `emb:${name}`, name, embedded: true, src: S.model.data[name].embedded } : null);
  if (!d) throw new Error(`no data named '${name}'; the model has ${Object.keys(S.model.data ?? {}).join(", ") || "none"}`);
  return d;
}
const embCols = (e) => e.columns.map((c) => (typeof c === "string" ? c : c.name));
const variantsOf = (d) => Object.entries(S.model.variants ?? {}).filter(([, v]) => v.of === d.name);
function rowsBar(d) {
  const vs = d.embedded ? variantsOf(d) : [], cur = S.dataView.variant, v = cur && S.model.variants?.[cur];
  const vbar = refreshUI.barHTML(d) + mapCountBar(d) + (!d.embedded ? (d.name !== undefined && S.model.data?.[d.name] ? `<span class="sep"></span><button id="emb-go" data-emb="${esc(d.name)}" title="Copy the rows into the model file, so the table travels with the model and can get variants">Store in the model file</button><span class="small muted">for variants</span>` : "") : `<span class="sep"></span><label class="small" for="var-sel">Variant</label><select id="var-sel"><option value="">Base · original, read-only</option>${vs.map(([n, x]) => `<option value="${esc(n)}"${n === cur ? " selected" : ""}>${esc(x.title || n)} · ${x.changes?.length ?? 0} change(s)</option>`).join("")}</select>${v ? `<button id="var-del" title="Remove this variant from the model">🗑 Delete variant</button><span class="small muted">Edit a cell to change this variant.</span>` : `<input id="var-name" placeholder="new variant name" aria-label="Name of a new variant" size="16"><button id="var-new">＋ New variant</button>`}`);
  return `<div class="toolbar rowsbar"><label class="small" for="rows-filter">Filter</label><input id="rows-filter" type="search" value="${esc(S.dataView.filter)}" placeholder="text in any column" size="16" title="Show only the rows with this text"><span class="sep"></span><label class="small" for="rows-find">Search</label><input id="rows-find" type="search" value="${esc(S.dataView.find)}" placeholder="in the whole dataset" size="18" title="Enter: next hit, Shift+Enter: previous hit" aria-describedby="find-msg"><button id="find-prev" title="Previous hit (Shift+Enter)" aria-label="Previous hit" disabled>↑</button><button id="find-next" title="Next hit (Enter)" aria-label="Next hit" disabled>↓</button><span class="small" id="find-msg" role="status"></span><span class="sep"></span><label class="small" for="rows-goto">Go to row</label><input id="rows-goto" inputmode="numeric" size="7" title="A row number of the # column, then Enter">${vbar}<span class="small" id="var-msg" role="status"></span></div>`;
}
// Above the rows, for data with a licence or from a connected source; a file of your own says it in its definition.
function dataTerms(d) {
  const e = S.model.data?.[d.name];
  return e?.licence || adapterOf(e) ? `<div class="dtermsbar">${termsBox(termsOf(e), false)}</div>` : "";
}
function defInfo(d) {
  const e = d.name !== undefined ? S.model.data?.[d.name] : null;
  const src = d.embedded ? "Stored in the model file" : esc(d.url ?? d.path);
  return `<table class="grid deftbl"><tr><th scope="row">Source</th><td>${src}</td></tr>${d.name !== undefined ? refreshUI.infoHTML(d) : ""}${d.rows != null ? `<tr><th scope="row">Rows</th><td>${fmt.format(d.rows)}</td></tr>` : ""}<tr><th scope="row">Columns</th><td>${(d.columns ?? []).length || "?"}</td></tr>${e?.fingerprint ? `<tr><th scope="row">Version</th><td class="mono small">${esc(String(e.fingerprint).slice(0, 40))}</td></tr>` : ""}${Number.isInteger(e?.bytes) ? `<tr><th scope="row">Size</th><td>${fmtBytes(e.bytes)}</td></tr>` : ""}${e?.licence || e?.license ? `<tr><th scope="row">Licence</th><td>${esc(e.licence ?? e.license)}</td></tr>` : ""}${e ? `<tr><th scope="row">Terms</th><td>${termsBox(termsOf(e))}</td></tr>` : ""}${e?.sdmx ? `<tr><th scope="row">Institute</th><td>${esc(PROFILES[e.sdmx.provider]?.name ?? e.sdmx.provider)} · dataflow <span class="mono">${esc(e.sdmx.flow)}</span> · key <span class="mono">${esc(e.sdmx.key ?? "all")}</span></td></tr>${e.attribution ? `<tr><th scope="row">Attribution</th><td>${esc(e.attribution)}</td></tr>` : ""}${e.definition ? Object.entries(e.definition).map(([k, v]) => `<tr><th scope="row">${esc(cap(k))}</th><td>${esc(v)}</td></tr>`).join("") : ""}` : ""}${d.embedded ? `<tr><th scope="row">Variants</th><td>${variantsOf(d).map(([n]) => esc(n)).join(", ") || "none"}</td></tr>` : ""}</table>`;
}
let grid = null; // the grid on the Data page (rows.js)
function rowsView() {
  return `<div class="pager small"><span id="rows-at" role="status">Reading the rows…</span><span id="rows-note" class="muted"></span></div><div class="tblwrap vgrid" id="rows-grid" tabindex="0" role="region" aria-label="Rows of the dataset"></div>`;
}
function headCells(schema, d) {
  const so = S.dataView.sort, names = datasetNames(S.model.data?.[d?.name], schema);
  return schema.map(({ name: c }) => { const on = so?.col === c; return `<th aria-sort="${on ? (so.dir === "desc" ? "descending" : "ascending") : "none"}"><button class="sortbtn" data-sort="${esc(c)}" title="Sort by ${esc(c)}">${bothNames(c, names[c])}${on ? (so.dir === "desc" ? " ▼" : " ▲") : ""}</button></th>`; }).join("");
}
function mountGrid(d) {
  const vn = d.embedded ? S.dataView.variant : null, v = () => vn && S.model.variants?.[vn], base = d.embedded ? S.model.data[d.name].embedded : null;
  let cols = [], yr = [], changed = new Set();
  const marks = () => { changed = new Set((v()?.changes ?? []).map((c) => `${findRow(base, c)}:${cols.indexOf(c.column)}`)); };
  const view = S.dataView;
  grid = rowGrid($("rows-grid"), {
    read: rowsReader(d, vn), view,
    head: (schema) => { cols = schema.map((c) => c.name); yr = cols.map(isYear); marks(); return headCells(schema, d); },
    cells: (r, i, isHit) => r.map((x, k) => {
      const chg = changed.has(`${i}:${k}`), cls = `${chg ? "chg" : ""}${isHit(x) ? " found" : ""}`;
      if (v()) return `<td class="${cls}"><input class="cellin" data-r="${i}" data-c="${k}" value="${esc(x ?? "")}" aria-label="${esc(cols[k])}, row ${i + 1}${chg ? `, changed from ${esc(base.rows[i]?.[k] ?? "")}` : ""}"></td>`;
      return `<td class="${cls}${typeof x === "number" ? " n" : ""}">${yr[k]?.(x) ? esc(x) : fmtNum(x)}</td>`;
    }).join(""),
    afterDraw: (host) => {
      host.querySelectorAll("[data-sort]").forEach((b) => (b.onclick = () => {
        const c = b.dataset.sort, so = view.sort;
        view.sort = so?.col !== c ? { col: c, dir: "asc" } : so.dir === "asc" ? { col: c, dir: "desc" } : null;
        grid.reload();
      }));
      host.querySelectorAll("input.cellin").forEach((inp) => (inp.onchange = () => { editCell(d, +inp.dataset.r, +inp.dataset.c, inp); marks(); grid.changed(); }));
    },
    onState: (s) => {
      if (S.dataView !== view || !$("rows-at")) return;
      const n = (x) => fmt.format(x), hits = s.hits?.length ?? 0;
      $("rows-at").className = s.error ? "status-bad" : "";
      $("rows-at").textContent = s.error ?? (s.shown ? `Rows ${n(s.first)}–${n(s.last)} of ${n(s.shown)}` : "No rows match");
      $("rows-note").textContent = s.error ? "" : [s.shown < s.total ? `filtered from ${n(s.total)}` : "", d.embedded ? `stored in the model file${vn ? ` · variant '${vn}'` : ""}` : "", s.note].filter(Boolean).join(" · ");
      $("find-msg").textContent = !view.find.trim() ? "" : s.finding ? "Searching…" : !hits ? (s.hits ? "Not found" : "") : `${s.hit < 0 ? "" : `${n(s.hit + 1)} of `}${n(s.hitCount)} row${s.hitCount === 1 ? "" : "s"}${s.hitCount > hits ? ` (the first ${n(hits)} can be visited)` : ""}`;
      for (const id of ["find-prev", "find-next"]) $(id).disabled = !hits;
    },
  });
}
function editCell(d, r, k, inp) {
  const vn = S.dataView.variant, v = S.model.variants?.[vn];
  if (!v) return;
  const cols = embCols(d.src), was = d.src.rows[r][k], raw = inp.value.trim();
  let value = raw === "" ? null : raw;
  if (typeof was === "number" || (was === null && d.columns?.[k]?.type === "number")) {
    if (raw !== "" && !Number.isFinite(Number(raw))) { $("var-msg").textContent = `'${raw}' is not a number; ${cols[k]} holds numbers.`; $("var-msg").className = "small status-bad"; inp.focus(); return; }
    if (raw !== "") value = Number(raw);
  }
  S.model.variants[vn] = setCell(v, d.src, r, cols[k], value);
  S.dirty = true; remember();
  const n = S.model.variants[vn].changes.length;
  const signs = cols[k] === "equation" ? powerWarnings(value, "sd") : [];
  $("var-msg").textContent = `Saved in variant '${vn}' · ${n} change(s).${signs.length ? ` ⚠ ${signs.join(" ")}` : ""}`; $("var-msg").className = "small";
  const opt = $("var-sel")?.querySelector(`option[value="${CSS.escape(vn)}"]`);
  if (opt) opt.textContent = `${v.title || vn} · ${n} change(s)`;
  inp.parentElement.classList.toggle("chg", value !== was);
}
function wireRows(d) {
  const later = (fn) => { let t = 0; return () => { clearTimeout(t); t = setTimeout(fn, 300); }; }; // not at every letter
  const f = $("rows-filter"), q = $("rows-find"), go = $("rows-goto"), view = S.dataView;
  f.oninput = later(() => { if (view.filter !== f.value) { view.filter = f.value; grid.reload(); } });
  const search = () => { if (view.find === q.value) return false; grid.find(q.value); return true; };
  q.oninput = later(search);
  q.onkeydown = (e) => { if (e.key !== "Enter") return; e.preventDefault(); if (!search()) grid[e.shiftKey ? "previous" : "next"](); };
  $("find-prev").onclick = () => grid.previous();
  $("find-next").onclick = () => grid.next();
  go.onkeydown = (e) => { const n = Number(go.value.replace(/[\s,.]/g, "")); if (e.key === "Enter" && Number.isInteger(n) && go.value.trim()) { e.preventDefault(); grid.goRow(n); } };
  $("var-sel")?.addEventListener("change", (e) => { S.dataView.variant = e.target.value || null; renderData(); });
  refreshUI.wire();
  $("emb-go")?.addEventListener("click", () => { const n = $("emb-go").dataset.emb; $("var-msg").textContent = "Reading the rows…"; QS_API.do("embed_data", { name: n }, { origin: "user" }).then((r) => toast(r.text)).catch((e) => { if ($("var-msg")) $("var-msg").textContent = e.message; }); });
  $("var-new")?.addEventListener("click", () => {
    const n = $("var-name").value.trim(), msg = $("var-msg");
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(n)) { msg.textContent = "A name is letters, digits and _, not starting with a digit."; msg.className = "small status-bad"; return; }
    if (S.model.variants?.[n]) { msg.textContent = `There is already a variant '${n}'.`; msg.className = "small status-bad"; return; }
    S.model.variants = { ...(S.model.variants ?? {}), [n]: { of: d.name, key: suggestKey(d.src), changes: [] } };
    S.dataView.variant = n; S.dirty = true; remember();
    log("INFO", "data", `variant '${n}' of '${d.name}' added; edit cells to change it`);
    renderData();
  });
  $("var-del")?.addEventListener("click", () => {
    const n = S.dataView.variant;
    delete S.model.variants[n];
    for (const [sn, sc] of Object.entries(S.model.scenarios ?? {})) {
      if (sc.variants?.includes(n)) { sc.variants = sc.variants.filter((x) => x !== n); log("WARN", "data", `scenario '${sn}' no longer uses variant '${n}'`); }
    }
    S.dataView.variant = null; S.dirty = true; remember();
    log("INFO", "data", `variant '${n}' removed`);
    renderData();
  });
  mountGrid(d);
}

// ------------------------------------------------------------ scenarios (7h, ADR-0032)
// A scenario is the model pipeline run with one or more variants of its embedded
// tables. After a base model run every scenario runs too, and the base cell gets
// one comparison chart per primary variable: base solid, scenarios dashed.
const SC_DASH = ["", "6 3", "2 3", "8 3 2 3"];
const SC_MAX = 3;
// The rows of the charts of a run in another calculation of the same model: [{step, rows}].
const scenarioSeries = (charts, tables) => charts.map((ch) => {
  const t = tables?.[`${ch.step}.series`];
  if (!t) return null;
  const nm = t.schema.map((f) => f.name), idx = [0, ...[...ch.cols, ...(ch.aux ?? [])].map((n) => nm.indexOf(n))];
  return { step: ch.step, rows: t.rows.map((r) => idx.map((i) => (i < 0 ? null : r[i]))) };
}).filter(Boolean);
async function runScenarios(base) {
  const names = Object.keys(S.model.scenarios ?? {});
  if (!names.length || !base?.charts?.length || S.running) return true;
  S.running = { kind: "scenarios", t0: performance.now() };
  const guard = stoppable();
  runBusy(true);
  base.scenarios = [];
  for (const name of names) {
    if (S.runStop.signal.aborted) break;
    const sc = S.model.scenarios[name], t0 = performance.now();
    $("run-state").textContent = `scenario ${name}…`;
    runBar({ text: `Scenario ${names.indexOf(name) + 1} of ${names.length} · ${sc.title || name}`, pct: (names.indexOf(name) / names.length) * 100 });
    log("INFO", "run", `scenario '${name}' started (${(sc.variants ?? []).join(", ") || "no variants"})`);
    let reply;
    try {
      await refreshCodeApprovals();
      const wf = runnable(S.model.pipeline, scenarioModel(S.model, name), S.baseDir);
      delete wf.__defs;
      const prep = await guard(prepareRun(wf, { quiet: true }));
      const pool = await guard(ensurePool());
      S.runCompute = true;
      reply = await guard(pool.runWorkflow(JSON.stringify(wf), { label: `scenario ${name}`, files: prep.files }));
    } catch (e) { reply = { errors: [e.message] }; }
    S.runCompute = false;
    if (S.runStop.signal.aborted) break;
    const secs = (performance.now() - t0) / 1000;
    if (reply.errors) reply.errors.forEach((e) => log("ERROR", "scenario", `${name}: ${e}`));
    else log("INFO", "run", `scenario '${name}' finished in ${secs.toFixed(1)} s`);
    const figures = reply.errors ? {} : storyUI.scenarioFigures(name, reply.tables ?? {}); // the tables a story reads figures from
    base.scenarios.push({ name, title: sc.title || name, variants: sc.variants ?? [], seconds: secs, errors: reply.errors ?? null, ...(Object.keys(figures).length ? { figures } : {}),
      charts: reply.errors ? [] : scenarioSeries(base.charts, reply.tables) });
    saveNotebook(); renderNotebooks();
  }
  const stopped = S.runStop.signal.aborted;
  S.running = null; S.runStop = null;
  runBar(null);
  runBusy(false);
  $("run-state").textContent = stopped ? `scenarios stopped (${base.scenarios.length} of ${names.length} done)` : `${names.length} scenario(s) done`;
  if (stopped) log("INFO", "run", `scenarios stopped; ${base.scenarios.length} of ${names.length} done`);
  saveNotebook(); renderNotebooks();
  if (!base.refreshed) renderMode(current());
  return !stopped;
}
// ------------------------------------------------------------ the size of charts (owner, 2026-12-22)
// The parameter chart_size of a chart step: small (side by side, as small multiples are),
// medium (two on a row) or full (one per row). Without it the type decides: small
// multiples are small, one chart of several columns is full. Only the page reads it: a
// change draws the charts again, without a run.
const CHART_SIZES = ["small", "medium", "full"], SIZE_TEXT = { small: "small", medium: "medium", full: "full width" };
const SIZED = ["viz.chart", "viz.distribution", "viz.map", "viz.kanban"];
const chartsClass = (size) => `charts${CHART_SIZES.includes(size) ? ` sz-${size}` : ""}`;
// A narrow place (the step pane, the overview) draws a full chart as a medium one, so its text stays readable.
const narrower = (size, narrow) => (narrow && size === "full" ? "medium" : size);
// The drawing area of a small multiple: larger charts get room for values on the y axis.
function chartDims(size, small) {
  const W = { medium: 480, full: 960 }[size];
  return W ? { W, H: W === 480 ? 200 : 300, P: { l: 48, r: 10, t: 20, b: 16 }, big: true } : { W: 240, H: small, P: { l: 6, r: 6, t: 20, b: 14 }, big: false };
}
const yGrid = (lo, hi, y, W, P) => niceTicks(lo, hi, 4).map((v) => `<line class="ygrid" x1="${P.l}" x2="${W - P.r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="ax" x="${P.l - 5}" y="${(y(v) + 3).toFixed(1)}" text-anchor="end">${esc(v === 0 ? "0" : compactVal(v))}</text>`).join("");
// A run in the notebook follows the step as it is now, so a new size shows on the charts that
// are there; an older answer's pipeline, or a step that is gone, keeps the size of its run.
function cellChartSize(c, step, kept) {
  const kind = c.pipeline === "analysis" ? "analysis" : "model";
  if (kind === "analysis" && S.cells.find((x) => x.pipeline === "analysis" && x.kind === "run")?.n !== c.n) return kept;
  const s = wfOf(kind)?.steps?.find((x) => x.id === step && SIZED.includes(x.module));
  return s ? s.params?.chart_size : kept;
}
// The looks of a chart in the notebook (names, colours, legend, where the axis starts) follow the step in the same way.
function cellLook(c, ch) {
  const kind = c.pipeline === "analysis" ? "analysis" : "model", kept = ch.params ?? {};
  if (kind === "analysis" && S.cells.find((x) => x.pipeline === "analysis" && x.kind === "run")?.n !== c.n) return kept;
  const s = wfOf(kind)?.steps?.find((x) => x.id === ch.step && x.module === "viz.chart");
  return s ? { ...kept, ...Object.fromEntries(LOOK_KEYS.map((k) => [k, s.params?.[k]])) } : kept;
}
// Every chart on screen now, in page order: {key, title, step, kind, el}.
function chartsOnPage() {
  return [...document.querySelectorAll(".zoombtn[data-zoom]")].filter((b) => b.getClientRects().length && !b.closest("#chartzoom")).map((b) => {
    const el = b.closest(".secchart"), o = chartObject(el);
    return { key: b.dataset.zoom, title: el.querySelector(".mt span")?.textContent.trim() ?? "", step: o?.step ?? null, kind: o?.kind ?? "model", el };
  });
}
// The chart a person means with "this chart": the one of the last ✦, else the one closest to the middle of the window.
function chartInView(all = chartsOnPage()) {
  const o = S.cmdCtx?.type === "chart" ? S.cmdCtx : null;
  const asked = o && (all.find((x) => x.key === o.id) ?? all.find((x) => x.step && x.step === o.step && x.key.endsWith(`:${o.variable}`)));
  if (asked) return asked;
  const mid = window.innerHeight / 2, off = (x) => { const r = x.el.getBoundingClientRect(); return r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid)); };
  return all.reduce((a, x) => (!a || off(x) < off(a) ? x : a), null);
}
// Set the size of these steps and draw their charts again; the results stay.
function applyChartSize(kind, steps, size) {
  for (const s of steps) { s.params = { ...(s.params ?? {}) }; if (size) s.params.chart_size = size; else delete s.params.chart_size; }
  if (kind === "model") S.dirty = true;
  remember();
  redrawCharts();
}
function redrawCharts() {
  renderNotebooks();
  renderMode(current());
}
// size: small, medium, full, auto (as the chart type does), larger or smaller; step: a chart
// step, "all", or empty for the chart the person means (the ✦, the selected step, the one in view).
function setChartSize(size, step = null, pipeline = null) {
  const no = (msg) => { log("INFO", "chart", msg); toast(msg); announce(msg); return { ok: false, error: msg }; };
  const of = (k) => (wfOf(k)?.steps ?? []).filter((x) => SIZED.includes(x.module));
  if (![...CHART_SIZES, "auto", "larger", "smaller"].includes(size)) return { ok: false, error: `size must be one of ${CHART_SIZES.join(", ")}, auto, larger, smaller` };
  if (S.readOnly) { refuseEdit(); return { ok: false, error: READ_ONLY_MSG }; }
  const ctx = cmdContext(), seen = chartInView();
  let kind = pipeline === "analysis" || pipeline === "model" ? pipeline : ctx?.type === "step" || (ctx?.type === "chart" && ctx.kind) ? ctx.kind ?? "model" : current() === "analysis" ? "analysis" : seen?.kind ?? "model";
  if (!pipeline && step && step !== "all" && !of(kind).some((x) => x.id === step)) kind = kind === "model" ? "analysis" : "model";
  const all = of(kind);
  if (step && step !== "all" && !all.some((x) => x.id === step)) return { ok: false, error: `no chart step “${step}”; chart steps: ${[...of("model"), ...of("analysis")].map((x) => x.id).join(", ") || "none"}` };
  if (!all.length) return no("This model has no chart step; add one with + in the pipeline.");
  const pick = (id) => all.find((x) => x.id === id);
  const steps = step === "all" ? all : [pick(step) ?? pick(ctx?.type === "chart" ? ctx.step : ctx?.type === "step" ? ctx.id : null) ?? pick(seen?.kind === kind ? seen.step : null) ?? pick(kind === "model" ? mainVariable()?.chart : null) ?? all[0]];
  const now = (s) => s.params?.chart_size ?? (s.module === "viz.map" ? "medium" : s.module === "viz.kanban" ? "full" : s.module === "viz.chart" && isCombo(s.params?.type) ? "full" : "small");
  const next = (s) => (size === "auto" ? undefined : size === "larger" || size === "smaller" ? CHART_SIZES[Math.min(2, Math.max(0, CHART_SIZES.indexOf(now(s)) + (size === "larger" ? 1 : -1)))] : size);
  const plan = steps.map((s) => ({ s, before: s.params?.chart_size, to: next(s), same: size === "auto" ? s.params?.chart_size === undefined : now(s) === next(s) }));
  const names = steps.length === 1 ? `The charts of “${stepLabel(steps[0])}”` : `The charts of ${steps.length} steps`;
  const sizeOf = (p) => (p.to ? SIZE_TEXT[p.to] : `automatic (${SIZE_TEXT[now({ ...p.s, params: { ...p.s.params, chart_size: undefined } })]})`);
  const done = () => ({ step: steps.map((s) => s.id).join(", "), pipeline: kind, size: [...new Set(steps.map(now))].join(", "), sizes: CHART_SIZES });
  if (plan.every((p) => p.same)) {
    const top = size === "larger" ? " Click ⤢ on a chart, or say “full size”, to see it on the whole screen." : "";
    no(`${names} are already ${[...new Set(plan.map(sizeOf))].join(" and ")}.${top}`);
    return { ok: true, changed: false, ...done() };
  }
  snapshot(kind);
  for (const p of plan) applyChartSize(kind, [p.s], p.to);
  const msg = `${names} are now ${[...new Set(plan.map(sizeOf))].join(" and ")}.`;
  log("INFO", "chart", msg, steps[0].id);
  toast(msg, () => { undoDrop(kind); for (const p of plan) applyChartSize(kind, [p.s], p.before); });
  announce(msg);
  return { ok: true, changed: true, ...done() };
}
// Several series on one small chart, one axis. The base series is registered for hover and ✦.
function compareChart(key, title, xs, series, size = "") {
  const rawXs = xs, date = Charts.dateAxis(xs), fx = date?.fmt ?? fmtX; // dates stand on a time axis
  if (date) xs = date.nums;
  const { W, H, P, big } = chartDims(size, 92);
  const all = series.flatMap((s) => s.ys.filter((v) => v !== null && Number.isFinite(v)));
  if (!all.length) return `<div class="secchart" data-ckey="${esc(key)}"><div class="mt">${esc(title)}</div><div class="small muted">no values</div></div>`;
  const x0 = xs[0], x1 = xs.at(-1) === x0 ? x0 + 1 : xs.at(-1);
  let lo = Math.min(0, ...all), hi = Math.max(...all);
  if (hi === lo) hi = lo + 1;
  hi += (hi - lo) * 0.08;
  const x = (v) => P.l + ((v - x0) / (x1 - x0)) * (W - P.l - P.r), y = (v) => H - P.b - ((v - lo) / (hi - lo)) * (H - P.t - P.b);
  const pts = (ys) => xs.map((xv, i) => [xv, ys[i]]).filter((p) => p[1] !== null && Number.isFinite(p[1]));
  const base = pts(series[0].ys), last = base.at(-1) ?? [x1, 0];
  // All series for the full-size view (owner, 2026-12-19: it showed only the base).
  // Under a name of its own: the notebook may draw the chart of the run alone under the same key.
  CHARTS.set(`cmp:${key}`, { pts: base, x0, x1, lo, hi, W, H, P, title, date, series: series.map((s) => ({ name: s.name, pts: pts(s.ys) })) });
  if (CHARTS.size > 600) CHARTS.delete(CHARTS.keys().next().value);
  const paths = series.map((s, k) => { const p = pts(s.ys); return p.length ? `<path class="ln sc${k}" ${SC_DASH[k] ? `stroke-dasharray="${SC_DASH[k]}"` : ""} d="${p.map((q, i) => `${i ? "L" : "M"}${x(q[0]).toFixed(1)},${y(q[1]).toFixed(1)}`).join("")}"/>` : ""; }).reverse().join("");
  const ends = series.map((s) => { const p = pts(s.ys).at(-1); return p ? `${s.name} ${compactVal(p[1])}` : null; }).filter(Boolean).join(", ");
  const lastText = `${compactVal(last[1])} ${Charts.onOrIn(fx(last[0]))}`;
  return `<div class="secchart"><div class="mt"><span>${esc(title)}</span>${ZOOM(key, title)}</div>${chartTextBlock(title, rawXs, series)}
    <svg viewBox="0 0 ${W} ${H}" class="minisvg chartsvg cmp" data-chart="${esc(key)}" role="img" aria-label="${esc(title)} from ${fx(x0)} to ${fx(last[0])}; last values: ${esc(ends)}">
      ${big ? yGrid(lo, hi, y, W, P) : ""}${timeLine(x, x0, x1, P, H, date)}<line class="base" x1="${P.l}" x2="${W - P.r}" y1="${H - P.b}" y2="${H - P.b}"/>${paths}
      <line class="cross hidden" x1="0" x2="0" y1="${P.t - 4}" y2="${H - P.b}"/><circle class="hov hidden" r="3.5"/>
      <text class="ax" x="${P.l}" y="${H - 2}">${esc(fx(x0))}</text><text class="ax" x="${W - P.r}" y="${H - 2}" text-anchor="end">${esc(fx(x1))}</text>
      <text class="val" x="${W - P.r}" y="12" text-anchor="end" data-last="${esc(lastText)}">${esc(lastText)}</text></svg></div>`;
}
function scenarioCharts(c, compactView) {
  const scs = (c.scenarios ?? []).filter((s) => s.charts.length).slice(0, SC_MAX);
  const legend = `<div class="sclegend small" data-ask="scenarios" data-cell="${c.n}"><b>${c.live ? "Next to your choices" : "Scenarios compared"}</b>${[{ title: "Base" }, ...scs].map((s, k) => `<span class="sckey"><svg width="26" height="8" aria-hidden="true"><line class="sc${k}" x1="1" x2="25" y1="4" y2="4" ${SC_DASH[k] ? `stroke-dasharray="${SC_DASH[k]}"` : ""}/></svg>${esc(s.title)}</span>`).join("")}${(c.scenarios ?? []).length > SC_MAX ? `<span class="muted">${c.scenarios.length - SC_MAX} more in the table</span>` : ""}${(c.scenarios ?? []).filter((s) => s.errors).map((s) => `<span class="status-bad">⚠ ${esc(s.title)} failed: ${esc(s.errors[0])}</span>`).join("")}</div>`;
  if (!scs.length) return legend;
  return legend + (c.charts ?? []).map((ch) => (scenarioView(c, ch) === "own" ? layCharts([chartItem(c, ch, compactView), ...mineItem(c, ch, compactView)]) : `<div class="${chartsClass(cellChartSize(c, ch.step, ch.size))}">${scenarioCards(c, ch, compactView).join("")}</div>${originalsLine(chartNames(ch), usedColumns({ ...ch, cols: ch.cols.filter((n) => !(cellLook(c, ch).names ?? []).some((x) => x?.column === n && x.name) && !(ch.labels ?? []).some((r) => r[0] === n && r[1] !== n)) }))}`)).join("") + `${!compactView && !c.live ? tableHTML(scenarioTable(c), 200) : ""}`;
}
// A chart that has no place for a second line, such as little figures: that of the choices below that of the run.
const mineItem = (c, ch, compactView) => { const mine = c.live && c.scenarios[0].charts.find((x) => x.step === ch.step); return mine && JSON.stringify(mine.rows) !== JSON.stringify(ch.rows) ? [chartItem(c, { ...ch, rows: mine.rows, title: `${ch.title || Charts.TYPE_NAMES[ch.type]}, with your choices` }, compactView)] : []; };
// How a chart of this run is drawn next to its scenarios: "lines", "columns" or "own" (charts.js).
const shownScenarios = (c) => (c.scenarios ?? []).filter((s) => s.charts?.length).slice(0, SC_MAX);
const scenarioView = (c, ch) => (shownScenarios(c).length ? Charts.scenarioView(ch, shownScenarios(c).map((s) => s.charts.find((x) => x.step === ch.step)?.rows ?? [])) : "own");
// The type a chart of this run is really drawn in, for the assistant.
const drawnType = (c, ch) => ({ lines: "line", columns: "column" })[scenarioView(c, ch)] ?? ch.type;
// One card per charted column of a chart step: the base run and the scenarios together.
function scenarioCards(c, ch, compactView) {
  const scs = shownScenarios(c), columns = scenarioView(c, ch) === "columns";
  const cd = chartData({ columns: [ch.x, ...ch.cols], rows: ch.rows }, { rows: ch.labels }, cellLook(c, ch).names, chartNames(ch));
  const size = cellChartSize(c, ch.step, ch.size);
  return (compactView ? ch.cols.slice(0, 6) : ch.cols).map((n, j) => {
      const series = [{ name: "Base", ys: cd.col(n) }, ...scs.map((s) => { const sc = s.charts.find((x) => x.step === ch.step); return { name: s.title, ys: cd.xs.map((xv) => { const r = sc?.rows.find((q) => q[0] === xv); return r ? r[j + 1] : null; }) }; })];
      if (columns) return comboChart(`cell${c.n}:${ch.step}:${n}`, cd.title(n), { xs: cd.xs, names: series.map((_, k) => `s${k}`), col: (k) => series[Number(k.slice(1))].ys, title: (k) => series[Number(k.slice(1))].name }, series.map((_, k) => `s${k}`), "column");
      return compareChart(`cell${c.n}:${ch.step}:${n}`, cd.title(n), cd.xs, series, narrower(size, compactView));
  });
}
// ------------------------------------------------------------ loop dominance (ROADMAP 7l)
// A step that computes loop dominance (sim.system_dynamics with the parameter
// dominance, sim.world3_explain for a why-question) gives two tables: per time
// step and per period. The cell keeps the periods and the share of reinforcing
// loops per step; the bar shows which loop dominates when, coloured by polarity
// (two categorical slots, never status colours) and numbered, with the list of
// periods as its text version.
function domOf(reply) {
  const k = Object.keys(reply.tables ?? {}).find((x) => x.endsWith(".dominance_periods"));
  if (!k) return null;
  const step = k.split(".")[0], per = reply.tables[k], st = reply.tables[`${step}.dominance`];
  const ix = (t, n) => t.schema.findIndex((f) => f.name === n);
  const P = per.rows.map((r) => ({ from: r[ix(per, "from")], to: r[ix(per, "to")], loop: r[ix(per, "loop")], name: r[ix(per, "name")] ?? "", polarity: r[ix(per, "polarity")], share: r[ix(per, "share_pct")] }));
  const R = st ? st.rows.map((r) => [r[ix(st, "time")], r[ix(st, "reinforcing_pct")]]) : [];
  return P.length ? { step, periods: P, reinforcing: R } : null;
}
function shortLoop(l) {
  const p = String(l).split("->").map((x) => x.trim()), n = p.length - 1;
  return n <= 6 ? p.join(" → ") : `${p.slice(0, 3).join(" → ")} → … → ${p.at(-2)} → ${p.at(-1)} (${n} links)`;
}
const DOM_CLS = { reinforcing: "dom0", balancing: "dom1" };
const loopLabel = (p) => S.model?.assistant?.loop_names?.[p.loop] || p.name || "";
function dominanceBar(c, compactView) {
  const d = c.dominance;
  if (!d?.periods?.length) return "";
  const per = d.periods, W = 480, H = 40, P = { l: 4, r: 4, t: 4, b: 14 };
  const x0 = per[0].from, x1 = per.at(-1).to > x0 ? per.at(-1).to : x0 + 1;
  const x = (v) => P.l + ((v - x0) / (x1 - x0)) * (W - P.l - P.r);
  const segs = per.map((p, i) => {
    const a = x(p.from), b = i + 1 < per.length ? x(per[i + 1].from) : x(x1), w = Math.max(1, b - a - 2), lab = loopLabel(p);
    return `<g><title>${i + 1}. ${fmtX(p.from)}–${fmtX(p.to)}: ${esc(lab ? `${lab}: ` : "")}${esc(shortLoop(p.loop))} (${esc(p.polarity)}, ${Math.round(p.share)}% of the loop strength)</title><rect class="dom ${DOM_CLS[p.polarity] ?? "dom2"}" x="${(a + 1).toFixed(1)}" y="${P.t}" width="${w.toFixed(1)}" height="${H - P.t - P.b}" rx="3"/>${w >= 14 ? `<text class="domn ${DOM_CLS[p.polarity] ?? ""}" x="${(a + 1 + w / 2).toFixed(1)}" y="${P.t + 14}" text-anchor="middle">${i + 1}</text>` : ""}</g>`;
  }).join("");
  const desc = per.map((p, i) => `${i + 1}. ${fmtX(p.from)}–${fmtX(p.to)} ${p.polarity}`).join("; ");
  const list = per.map((p, i) => { const lab = loopLabel(p); return `<li><span class="domkey ${DOM_CLS[p.polarity] ?? "dom2"}" aria-hidden="true"></span>${fmtX(p.from)}–${fmtX(p.to)}: ${lab ? `<b>${esc(lab)}</b> · ` : ""}<span class="mono">${esc(shortLoop(p.loop))}</span> <span class="muted">${esc(p.polarity)}, ${Math.round(p.share)}%</span></li>`; }).join("");
  return `<div class="dombox" data-ask="dominance" data-cell="${c.n}"><div class="sclegend small"><b>Which feedback loop dominates</b><span class="sckey"><span class="domkey dom0" aria-hidden="true"></span>reinforcing</span><span class="sckey"><span class="domkey dom1" aria-hidden="true"></span>balancing</span><span class="muted">Loops That Matter · ${per.length} period(s)</span></div>
    <svg viewBox="0 0 ${W} ${H}" class="domsvg" role="img" aria-label="Dominant feedback loop over time: ${esc(desc)}"><line class="base" x1="${P.l}" x2="${W - P.r}" y1="${H - P.b + 1}" y2="${H - P.b + 1}"/>${segs}
      <text class="ax" x="${P.l}" y="${H - 2}">${fmtX(x0)}</text><text class="ax" x="${W - P.r}" y="${H - 2}" text-anchor="end">${fmtX(x1)}</text></svg>
    <details class="chtxt" ${compactView ? "" : "open"}><summary class="small">The periods as text (${per.length})</summary><ol class="domlist small">${list}</ol></details></div>`;
}
// Assistant tool: the loop dominance as facts (ADR-0027). Computed, never guessed.
function dominanceFacts(c) {
  const d = c.dominance, per = d.periods;
  const pol = (p) => (p === "reinforcing" ? "reinforcing" : "balancing");
  const longest = [...per].sort((a, b) => (b.to - b.from) - (a.to - a.from)).slice(0, 3);
  const marks = [];
  if (d.reinforcing.length) {
    const t0 = d.reinforcing[0][0], t1 = d.reinforcing.at(-1)[0], every = (t1 - t0) / 4;
    for (let k = 0; k <= 4; k++) { const t = t0 + k * every; const r = d.reinforcing.reduce((best, q) => (Math.abs(q[0] - t) < Math.abs(best[0] - t) ? q : best)); marks.push(`${fmtX(r[0])} ${Math.round(r[1])}%`); }
  }
  const text = `The model computed loop dominance (Loops That Matter) in step ${d.step}: ${per.length} period(s) from ${fmtX(per[0].from)} to ${fmtX(per.at(-1).to)}. `
    + `It starts with ${pol(per[0].polarity)} loop ${shortLoop(per[0].loop)}${loopLabel(per[0]) ? ` (${loopLabel(per[0])})` : ""} and ends with ${pol(per.at(-1).polarity)} loop ${shortLoop(per.at(-1).loop)}${loopLabel(per.at(-1)) ? ` (${loopLabel(per.at(-1))})` : ""}. `
    + `Longest periods: ${longest.map((p) => `${fmtX(p.from)}–${fmtX(p.to)} ${shortLoop(p.loop)} (${p.polarity}, ${Math.round(p.share)}%)`).join("; ")}.`
    + (marks.length ? ` Share of reinforcing loops in all loop strength: ${marks.join(", ")}.` : "");
  const table = { columns: ["from", "to", "loop", "name", "polarity", "share %"], rows: per.map((p) => [p.from, p.to, p.loop, loopLabel(p), p.polarity, Math.round(p.share * 10) / 10]), num_rows: per.length };
  return { text, notes: ["A loop's share is its part of the strength of all loops found at that moment; the loops are found as strongest paths (Eberlein and Schoenberg 2020), so a loop that never matters may be missing."], tables: { dominance: table } };
}
// Assistant tool: the scenarios against the base, as numbers (ADR-0027).
function scenarioFacts(c) {
  const t = scenarioTable(c);
  if (!t.rows.length) return { text: "There are no scenario results yet. Define a scenario on the Model page and run the model.", tables: {} };
  const big = t.rows.filter((r) => r[5] !== null && r[5] !== 0).sort((a, b) => Math.abs(b[5]) - Math.abs(a[5])).slice(0, 4);
  const text = `${c.scenarios.length} scenario(s) ran next to the base: ${c.scenarios.map((s) => `${s.title} (${s.variants.join(", ") || "no variants"})`).join("; ")}. `
    + (big.length ? `Largest differences at the end of the run: ${big.map((r) => `${r[0]} in ${r[1]} ${r[5] > 0 ? "+" : ""}${r[5]}% (${compactVal(r[4])} against ${compactVal(r[3])} in ${r[2]})`).join(", ")}.` : "The scenarios end at the same values as the base.");
  const notes = c.scenarios.flatMap((s) => (s.variants ?? []).map((vn) => { const v = S.model.variants?.[vn]; return v ? `Variant ${vn} changes ${v.changes.length} value(s) in ${v.of}: ${v.changes.slice(0, 4).map((ch) => `${ch.match ? Object.values(ch.match).join("/") : `row ${ch.row + 1}`} ${ch.column} ${ch.was} → ${ch.value}`).join("; ")}.` : null; })).filter(Boolean);
  return { text, notes, tables: { scenarios: t } };
}
function scenariosCard(m) {
  const vs = Object.entries(m.variants ?? {}), scs = Object.entries(m.scenarios ?? {});
  return `<div class="card"><h4>Scenarios <span class="muted small">· the model run with variants of its data; they run after every model run and are compared with the base</span></h4>
    ${scs.length ? `<div class="looplist">${scs.map(([n, s]) => `<div class="looprow"><b>${ed(`scenario.${n}.title`, s.title || n, { label: `the title of scenario ${n}` })}</b><span class="small muted">${esc((s.variants ?? []).join(", ") || "no variants")}</span><button class="mk" data-scdel="${esc(n)}" title="Remove this scenario" aria-label="Remove scenario ${esc(n)}">🗑</button></div>`).join("")}</div>` : ""}
    ${vs.length ? `<div class="scform"><input id="sc-name" placeholder="scenario name" aria-label="Name of a new scenario" size="18">${vs.map(([n, v]) => `<label class="small"><input type="checkbox" data-scvar="${esc(n)}"> ${esc(v.title || n)} <span class="muted">(${esc(v.of)}, ${v.changes?.length ?? 0} change(s))</span></label>`).join("")}<button id="sc-add">＋ Add scenario</button><button id="sc-run"${scs.length ? "" : " disabled"}>▶ Run model with scenarios</button><span class="small" id="sc-msg" role="status"></span></div>`
      : `<p class="small muted">No variants yet. Open a table on the <a href="#data">Data</a> page, make a variant and edit its cells; then combine variants into a scenario here.</p>`}</div>`;
}
function wireScenarios(v) {
  $("sc-add")?.addEventListener("click", () => {
    const n = $("sc-name").value.trim(), msg = $("sc-msg"), chosen = [...v.querySelectorAll("[data-scvar]:checked")].map((i) => i.dataset.scvar);
    const bad = (t) => { msg.textContent = t; msg.className = "small status-bad"; };
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(n)) return bad("A name is letters, digits and _, not starting with a digit.");
    if (S.model.scenarios?.[n]) return bad(`There is already a scenario '${n}'.`);
    if (!chosen.length) return bad("Choose at least one variant.");
    const ofs = chosen.map((x) => S.model.variants[x].of);
    if (new Set(ofs).size < ofs.length) return bad("Choose at most one variant per table.");
    S.model.scenarios = { ...(S.model.scenarios ?? {}), [n]: { title: n.replace(/_/g, " "), variants: chosen } };
    S.dirty = true; remember();
    log("INFO", "model", `scenario '${n}' added (${chosen.join(", ")})`);
    renderMode(current());
  });
  v.querySelectorAll("[data-scdel]").forEach((b) => (b.onclick = () => { delete S.model.scenarios[b.dataset.scdel]; S.dirty = true; remember(); log("INFO", "model", `scenario '${b.dataset.scdel}' removed`); renderMode(current()); }));
  $("sc-run")?.addEventListener("click", () => runPipeline("model").then(() => renderMode(current())));
}
// The Scenarios page (A4): variants of the data, the scenarios made of them,
// and the latest comparison with the base. Scenarios are orange throughout.
function renderScenarios() {
  const v = $("v-scenarios"), m = S.model;
  const vs = Object.entries(m.variants ?? {});
  const last = S.cells.find((c) => c.scenarios?.length);
  const facts = last ? scenarioFacts(last) : null;
  v.innerHTML = `<div class="page scenpage">${header("Scenarios", "The model run with variants of its data. Every model run also runs the scenarios and compares them with the base.")}
   <div class="pb"><div class="col grow1 scrollcol pad16">
    ${scenariosCard(m)}
    <div class="card"><h4>Variants <span class="muted small">· changed copies of a table; make one on the Data page</span></h4>
      ${vs.length ? `<ul class="varlist">${vs.map(([n, x]) => `<li><b>${ed(`variant.${n}.title`, x.title || n, { label: `the title of variant ${n}` })}</b> <span class="small muted">of ${esc(x.of)} · ${x.changes?.length ?? 0} change(s)</span>
        <ul class="small">${(x.changes ?? []).slice(0, 6).map((ch) => `<li>${esc(ch.match ? Object.values(ch.match).join(" / ") : `row ${ch.row + 1}`)}: ${esc(ch.column)} ${esc(String(ch.was ?? ""))} → ${esc(String(ch.value ?? ""))}</li>`).join("")}${(x.changes?.length ?? 0) > 6 ? `<li class="muted">and ${x.changes.length - 6} more</li>` : ""}</ul></li>`).join("")}</ul>`
        : `<p class="small muted">No variants yet. Open a table on the <a href="#data">Data</a> page and choose <i>New variant</i>.</p>`}</div>
    <div class="card"><h4>Latest comparison</h4>${facts ? `<p>${esc(facts.text)}</p>${tableHTML(facts.tables.scenarios, 60)}<p class="small"><a href="#output">The charts are in the notebook.</a></p>`
      : `<p class="small muted">${Object.keys(m.scenarios ?? {}).length ? "Run the model to compare the scenarios with the base." : "Make a scenario above, then run the model."}</p>`}</div>
   </div></div></div>`;
  wireScenarios(v);
}

// ------------------------------------------------------------ external statistical sources (7p, ADR-0032)
const sdmxSources = () => Object.entries(S.model.data ?? {}).filter(([, d]) => d?.sdmx).map(([name, d]) => ({ name, provider: d.sdmx.provider, title: d.title || name, definition: d.definition, licence: d.licence, attribution: d.attribution, d }));
// Assistant tool: the external sources of the model, their licences and where their definitions differ.
function sourcesFacts() {
  const src = sdmxSources();
  if (!src.length) { const rel = relationsFacts(); return rel.text ? { text: rel.text, tables: rel.tables } : { text: "This model has no sources from statistical institutes (SDMX).", tables: {} }; }
  const diff = definitionDiffs(src);
  const list = { columns: ["data", "institute", "dataflow", "key", "licence"], rows: src.map((s) => [s.name, PROFILES[s.provider]?.name ?? s.provider, s.d.sdmx.flow, s.d.sdmx.key ?? "all", s.licence ?? "not stated"]), num_rows: src.length };
  const text = `${src.length} source(s) from statistical institutes: ${src.map((s) => `${s.title} (${PROFILES[s.provider]?.name ?? s.provider}, ${s.licence ?? "licence not stated"})`).join("; ")}. ${src.length > 1 ? diff.text : ""}`;
  const notes = [...new Set(src.flatMap((s) => [s.attribution, ...(PROFILES[s.provider]?.notes ?? [])]).filter(Boolean))];
  const rel = relationsFacts();
  return { text: `${text}${rel.text ? ` ${rel.text}` : ""}`, notes, tables: { sources: list, ...(diff.rows.length ? { definitions: { columns: diff.columns, rows: diff.rows, num_rows: diff.rows.length } } : {}), ...rel.tables } };
}
// A short name for a source: its office, else the start of its title.
function sourceLabel(n) {
  const d = S.model?.data?.[n];
  if (!d) return n;
  if (d.sdmx) return PROFILES[d.sdmx.provider]?.name?.replace(/ \(.*\)$/, "") ?? d.sdmx.provider;
  if (d.cbs) return "CBS";
  if (d.worldbank) return "World Bank";
  if (d.owid) return "Our World in Data";
  if (d.opendata) return OPEN_SOURCES[d.opendata.source]?.name ?? d.opendata.source;
  if (d.jsonstat) return JSONSTAT_OFFICES[d.jsonstat.office]?.name ?? d.jsonstat.office;
  return d.title?.split(",")[0] || n;
}
// How the model's sources of one concept relate: confirmed relations, and proposals that wait for a person.
function relationsFacts() {
  const pairs = S.model?.data ? comparablePairs(S.model, Object.keys(S.model.data).filter((n) => conceptFor(S.model, n))) : [];
  if (!pairs.length) return { text: "", tables: {}, pairs };
  const title = sourceLabel;
  const open = pairs.filter((r) => !r.confirmed).length;
  return { pairs, text: `Relations between the sources: ${pairs.map((r) => relationLine(S.model, r, title)).join("; ")}.${open ? ` ${open} relation(s) are not confirmed by a person yet and count as Unknown.` : ""}${(() => { const conv = pairs.filter((r) => r.relation === "Convertible" && r.corrections?.length); return conv.length ? ` To make a Convertible pair comparable, add the correction steps: ${conv.map((r) => `${title(r.a)} ↔ ${title(r.b)}: ${r.corrections.map((c) => `${c.step} (${c.facet})`).join(", ")}`).join("; ")}.` : ""; })()}`,
    tables: { relations: { columns: ["a", "b", "relation", "confirmed_by", "proposed", "differs", "reason", "note", "correction_steps"], rows: pairs.map((r) => [r.a, r.b, r.relation, r.confirmed_by ?? "", r.proposed, (r.differs ?? []).join(", "), r.reason, r.note ?? "", (r.corrections ?? []).map((c) => c.step).join(", ")]), num_rows: pairs.length } } };
}
// A line the assistant adds to every answer in a model that combines sources with different definitions.
function definitionWarning() {
  const src = sdmxSources();
  if (src.length < 2) return "";
  const diff = definitionDiffs(src);
  return diff.rows.length ? `⚠ Sources differ in definition (${diff.rows.map((r) => r[0]).join(", ")}): ${diff.text}` : "";
}
function sourcesCard(m) {
  const src = sdmxSources(), cats = Object.entries(m.catalogues ?? {}).filter(([, c]) => PROFILES[String(c.sdmx?.provider ?? "").toUpperCase()]); // without a source that is parked
  if (!src.length && !cats.length && !relationsFacts().pairs.length) return "";
  const diff = src.length > 1 ? definitionDiffs(src) : null;
  return `<div class="card"><h4 data-ask="sources">External sources <span class="muted small">· statistical institutes over SDMX; definitions and licences travel with the model (ADR-0032)</span></h4>
    ${src.map((s) => `<div class="srcrow"><span class="dot done"></span><div><b>${esc(s.name)}</b> → ${esc(s.title)}<div class="src">${esc(PROFILES[s.provider]?.name ?? s.provider)} · ${esc(s.d.sdmx.flow)} · key ${esc(s.d.sdmx.key ?? "all")} · ${esc(s.licence ?? "licence not stated")}${s.definition ? ` · ${esc([s.definition.measure, s.definition.age && `age ${s.definition.age}`, s.definition.method].filter(Boolean).join(", "))}` : ""}</div></div><div></div></div>`).join("")}
    ${diff?.rows.length ? `<p class="small"><b>Definitions differ</b> in ${diff.rows.length} point(s); the assistant names this when it compares the sources.</p><div class="tblwrap" tabindex="0" role="region" aria-label="Definitions that differ"><table class="prev"><tr>${diff.columns.map((c) => `<th scope="col">${esc(c)}</th>`).join("")}</tr>${diff.rows.map((r) => `<tr>${r.map((v, i) => (i ? `<td>${esc(v)}</td>` : `<th scope="row">${esc(v)}</th>`)).join("")}</tr>`).join("")}</table></div>` : ""}
    ${relationsPanel()}
    ${cats.length ? `<p class="small muted">Catalogues: ${cats.map(([n, c]) => `${esc(c.title ?? n)} (<span class="mono">${esc(catalogueUrl(c.sdmx.provider))}</span>)`).join("; ")}. Searching them from the workspace comes later.</p>` : ""}</div>`;
}
function relationsPanel() {
  const { pairs } = relationsFacts();
  if (!pairs.length) return "";
  const title = sourceLabel;
  return `<h4 class="relhead">Compare and harmonise <span class="muted small">· how sources of one concept relate; a relation counts only when a person confirms it (ADR-0036)</span></h4>
    <div class="tblwrap" tabindex="0" role="region" aria-label="Relations between sources"><table class="prev reltable"><tr><th scope="col">Sources</th><th scope="col">Concept</th><th scope="col">Relation</th><th scope="col">Proposal</th><th scope="col">Confirm as</th></tr>
    ${pairs.map((r) => `<tr><th scope="row">${esc(title(r.a))} ↔ ${esc(title(r.b))}</th><td>${esc(CONCEPTS[conceptFor(S.model, r.a)]?.title ?? "")}</td>
      <td><span class="rel rel-${r.relation.toLowerCase()}" title="${esc(RELATION_TEXT[r.relation])}">${esc(r.relation)}</span>${r.confirmed ? `<div class="small muted">by ${esc(r.confirmed_by)}, ${esc(r.confirmed_at ?? "")}${r.note ? `: ${esc(r.note)}` : ""}</div>` : ""}</td>
      <td class="small">${esc(r.proposed)}${r.differs?.length ? ` · differs in ${esc(r.differs.join(", "))}` : ""}<div class="muted">${esc(r.reason)}</div></td>
      <td><select data-relpick="${esc(r.a)}|${esc(r.b)}" aria-label="Relation of ${esc(title(r.a))} and ${esc(title(r.b))}">${RELATIONS.map((x) => `<option${x === (r.confirmed ? r.relation : r.proposed) ? " selected" : ""}>${x}</option>`).join("")}</select>
        <input data-relnote="${esc(r.a)}|${esc(r.b)}" placeholder="why (optional)" aria-label="Why" size="14" value="${esc(r.note ?? "")}"><button data-relok="${esc(r.a)}|${esc(r.b)}">Confirm</button></td></tr>`).join("")}</table></div>`;
}
function wireRelations(root = document) {
  root.querySelectorAll("[data-relok]").forEach((b) => (b.onclick = () => {
    const [a, c] = b.dataset.relok.split("|"), rel = root.querySelector(`[data-relpick="${CSS.escape(b.dataset.relok)}"]`).value;
    const note = root.querySelector(`[data-relnote="${CSS.escape(b.dataset.relok)}"]`)?.value.trim();
    QS_API.do("confirm_relation", { a, b: c, relation: rel, ...(note ? { note } : {}) }, { origin: "user" }).then(() => toast(`${a} ↔ ${c}: ${rel}, confirmed`)).catch((e) => toast(e.message));
  }));
}
function sdmxForm(pick) {
  return `<h3>A dataflow</h3><div class="addform">
    <label class="small" for="sx-prov">Institute</label><select id="sx-prov">${Object.entries(PROFILES).map(([k, p]) => `<option value="${k}"${k === pick ? " selected" : ""}>${esc(p.name)} · ${esc(p.licence)}</option>`).join("")}</select>
    <input id="sx-flow" placeholder="dataflow, e.g. une_rt_a" aria-label="Dataflow id" value="${esc(S.sdmxPrefill?.provider === pick ? S.sdmxPrefill.flow : "")}">
    <input id="sx-key" placeholder="key, e.g. A.Y15-74.PC_ACT.T.NL" aria-label="Key (codes per dimension, . between dimensions, + between codes)">
    <input id="sx-start" placeholder="from year (optional)" aria-label="Start period" size="8">
    <input id="sx-name" placeholder="name (letters, digits, _)" aria-label="Name in the model">
    <button id="sx-dims" title="Ask the institute for the dimensions of this dataflow, in key order">Dimensions</button><button id="sx-add">Add</button>
    <div class="small" id="sx-msg" role="status"></div></div>`;
}
function wireSdmxForm() {
  const msg = (t, bad = false) => { $("sx-msg").textContent = t; $("sx-msg").className = `small${bad ? " status-bad" : ""}`; };
  const ref = () => ({ provider: $("sx-prov").value, flow: $("sx-flow").value.trim(), key: $("sx-key").value.trim() || "all", ...($("sx-start").value.trim() ? { start: $("sx-start").value.trim() } : {}) });
  $("sx-dims").onclick = async () => {
    try {
      msg("Asking the institute for the structure…");
      const r = await fetchSource(structureUrl(ref()));
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      msg(`Dimensions in key order: ${dimensionsOf(await r.text()).join(" . ")}`);
    } catch (e) { msg(`Could not read the structure: ${e.message}`, true); }
  };
  $("sx-add").onclick = () => {
    try {
      const r = ref(), entry = sdmxEntry(r);
      if (PROFILES[r.provider].limit) log("INFO", "data", `${PROFILES[r.provider].name} allows at most ${PROFILES[r.provider].limit.per_hour} downloads per hour; the local copy avoids asking again.`);
      addData($("sx-name").value.trim(), null, entry, { lenient: true }).then(() => { S.dataView.add = false; renderData(); }).catch((e) => msg(e.message, true));
    } catch (e) { msg(e.message, true); }
  };
}

// ------------------------------------------------------------ output mode
function renderOutput() {
  const v = $("v-output"), story = storyUI.has();
  const tools = `<div class="toolbar"><button id="nb-base">Save notebook into the model as base</button><button id="nb-md" title="Markdown, for a report or a wiki">⇩ Markdown</button><button id="nb-html" title="One HTML file with tables and charts, opens in any browser">⇩ HTML</button><button id="nb-export" title="The cells as JSON">⇩ JSON</button><button id="nb-clear">Clear notebook</button><span class="grow"></span><span class="small muted">${S.cells.length} cell(s) · kept in this browser</span></div>`;
  const head = header("Notebook", "Every run and every answer becomes a cell: this is the conversation with the assistant and the log of what ran. It is yours; you can save it into the model as a base for others.");
  const cells = `<div class="suggest" id="full-suggest"></div><div id="nb-full"></div>`;
  if (!story) {
    v.innerHTML = `<div class="page">${head}
    ${storyUI.refreshBar()}${tools}
    <div class="pb"><div class="col grow1 scrollcol pad16">${cells}</div></div></div>`;
    renderCells($("nb-full"), false);
  } else { // a model with a story (ADR-0039): the story first, the runs and answers under it
    const top = v.querySelector(".storycol")?.dataset.model === S.model.id ? v.querySelector(".storycol").scrollTop : 0, open = v.querySelector("details.storycells")?.open ?? false;
    v.innerHTML = `<div class="page">${storyUI.reader() ? "" : header("Notebook", "The story of this model, as a reader sees it; click a text to change it. Runs and answers are below it.")}
    <div class="pb"><div class="col grow1 scrollcol storycol" data-model="${esc(S.model.id)}" tabindex="0" role="region" aria-label="The story of this model"><article class="story" id="story"></article>
    <details class="storycells"${open ? " open" : ""}><summary>Runs and answers (${S.cells.length})</summary>${tools}${cells}</details></div></div></div>`;
    storyUI.draw($("story"));
    const box = v.querySelector("details.storycells"), fillCells = () => { if (box.open) renderCells($("nb-full"), false); };
    fillCells(); box.addEventListener("toggle", fillCells);
    v.querySelector(".storycol").scrollTop = top;
  }
  renderSuggest();
  $("nb-dot").classList.add("hidden");
  $("nb-base").onclick = () => { S.model.notebook = { ...(S.model.notebook ?? {}), cells: cellsToSave(S.cells, S.model, storyUI.ranHere()?.cell) }; remember(); const text = `${S.model.notebook.cells.length} cell(s) stored in the model. Now save the model (Model page, Save model) to keep them in the .qs file.`; log("INFO", "notebook", text); toast(text); announce(text); };
  $("nb-export").onclick = () => download(`${S.model.id}-notebook.json`, JSON.stringify({ cells: S.cells.map(namedCell) }, null, 2) + "\n");
  $("nb-md").onclick = () => exportNotebook("md");
  $("nb-html").onclick = () => exportNotebook("html");
  $("nb-clear").onclick = () => { S.cells = []; S.suggest = null; saveNotebook(); renderOutput(); renderNotebooks(); };
}
// A cell with the readable names of the columns of its charts, for the JSON export: {column: name}, as read_cell gives them.
const namedCell = (c) => (c.charts?.length ? { ...c, charts: c.charts.map((ch) => { const names = chartNames(ch); return Object.keys(names).length ? { ...ch, readable: names } : ch; }) } : c);
// The notebook as a Markdown or an HTML file, with the story of the model first when it has one.
async function exportNotebook(format) {
  const meta = { title: storyUI.has() ? S.model.title : `${S.model.title} · notebook`, model: S.model.title, version: S.model.version, at: new Date().toLocaleString(), fill: storyUI.fill, names: chartNames };
  const story = await storyUI.forExport();
  if (story) meta.story = story;
  const pictures = format === "html" ? await notebookPictures(S.cells) : null;
  if (pictures) download(`${S.model.id}-notebook.html`, toHTML(S.cells, { ...meta, pictures }), "text/html");
  else download(`${S.model.id}-notebook.md`, toMarkdown(S.cells, meta), "text/markdown");
  return { pictures, story };
}
// The list under the command bar: every question with its answer, and the cards of what the assistant asks back (chat.js).
function goCell(n) {
  if (storyUI.dashOn()) storyUI.showView("reader"); // a dashboard has no notebook
  if (current() !== "overview" && current() !== "output" && !S.nbOpen) { S.nbOpen = true; route(); }
  renderNotebooks();
  if ([...document.querySelectorAll(`.cell[data-n="${n}"]`)].some((el) => el.offsetParent)) return showCell(n);
  location.hash = "#output";
  setTimeout(() => showCell(n), 120);
}
installHints();
const storyUI = createStoryUI({
  S, $, esc, md: mdToHTML, stepLabel, log, announce, plainSteps: () => stripPriv(wfOf("model") ?? {}).steps ?? [],
  startEdit: (el) => el && startEdit(el),
  render: () => { route(); },
  run: (o) => runPipeline("model", o), embed,
  toast, compute: computeChoices, series: scenarioSeries, computeArea, keepArea, allowHosts: allowMapHosts, reload: reloadHere, io: mapIo, toRead: mapToRead, outlines: mapOutlines, counted: mapCounted, allows: (url) => S.hosts.allows(url),
  page: () => current(), rows: (steps) => pipelineRows(steps), table: (t, n) => tableHTML(t, n), does: stepDoes,
  change: (id, params) => QS_API.do(id, params).catch((e) => { toast(e.message); }), formulas: (id) => EXPLAINED.includes(S.model?.pipeline.steps.find((s) => s.id === id)?.module),
  changed: (r) => { S.dirty = true; remember(); log("INFO", "model", "the story or the view of the notebook changed"); storyUI.applyView(); renderMode(current()); return r; },
  // The charts of one step of a run, drawn as the notebook draws them; scenarios: next to the scenarios of the run.
  chartHTML: (cell, b) => storyCharts(cell, b),
  pictures: async (cell, b) => (await notebookPictures([storyCell(cell, b)]))[cell.n] ?? [],
});
// How the model is calculated, with the formulas and the figures of the last run (/formula).
const formulasUI = createFormulasUI({
  S, $, announce, download, fetchJSON, version: APP_VERSION, explained: EXPLAINED, label: stepLabel, does: stepDoes,
  outputsOf, openStep: (id) => { S.sel.model = id; S.tab = "model"; if (current() === "pipeline") { drawGraph("model"); drawInspector("model"); } else location.hash = "#pipeline"; },
  dataOf: (id) => { const s = S.model.pipeline.steps.find((x) => x.id === id); return s && datasetFor(s) ? s.params?.data ?? null : null; },
  runMore: async (s, n) => { if (S.running) throw new Error("The model is running. Try again when it is done."); return runPart("model", [...upstream(wfOf("model"), s.id), s], `rows of ${s.id}`, { table_rows: n, preview_rows: n }); },
  steps: () => stripPriv(wfOf("model") ?? {}).steps ?? [], defOf: (s) => findDef(S.defs, s.module, s.version), fileOf: (module) => S.pageFile[module].replace(/help\.md$/, "explain.json"),
  // A table in the model file that an input reads as it is, for the words of the constants.
  tableOf: (ref) => { const s = S.model?.pipeline.steps.find((x) => x.id === String(ref ?? "").split(".")[0]), e = S.model?.data?.[s?.params?.data]?.embedded; return e ? { columns: e.columns.map((c) => c?.name ?? c), rows: e.rows } : null; },
  sources: () => { const used = new Set(S.model.pipeline.steps.map((s) => s.params?.data).filter(Boolean)); return Object.entries(S.model.data ?? {}).filter(([n]) => used.has(n)).map(([n, d]) => ({ title: d.title || n, source: d.attribution, licence: d.licence })); },
  ranAt: () => S.cells.find((c) => c.kind === "run" && c.pipeline === "model" && !c.errors)?.at ?? "",
  run: () => runPipeline("model"), change: (id, params) => QS_API.do(id, params).catch((e) => { toast(e.message); }),
  runAt: async (s, time) => { if (S.running) throw new Error("The model is running. Try again when it is done."); return runPart("model", [...upstream(wfOf("model"), s.id), s], `one moment of ${s.id}`, { explain_at: { step: s.id, time } }); },
});
// The model calculated with the choices of the sliders: next to the last run, which stays as it is.
// The data the run read are used again, so moving a slider asks no source for anything.
async function computeChoices(model) {
  const seen = storyUI.mapArea(); // a story with a map: the choices are calculated for the area of the figures on show
  if (seen) return computeArea(withArea(model, seen), { label: "your choices" });
  while (S.running) await new Promise((r) => setTimeout(r, 40));
  await refreshCodeApprovals();
  const wf = runnable(stripPriv(model.pipeline), model, S.baseDir), base = S.results.model;
  if (S.choicePrep?.base !== base) S.choicePrep = { base, files: (await prepareRun(wf, { quiet: true })).files };
  return (await ensurePool()).runWorkflow(JSON.stringify(wf), { label: "your choices", files: S.choicePrep.files });
}
// The model calculated for the area in view of the map (map-ui.js): what the map services give for that
// area, and the other data as the last run read them. signal: another view is asked for meanwhile.
const areaFiles = new Map(); // address with its area -> file; small tables, the newest ones
async function computeArea(model, { signal, onPart, skip = [], label = "the area in view" } = {}) {
  const halt = () => { if (signal?.aborted) throw Object.assign(new Error("stopped"), { name: "AbortError" }); };
  while (S.running) { await new Promise((r) => setTimeout(r, 40)); halt(); }
  await refreshCodeApprovals();
  const plan = stripPriv(model.pipeline), wf = runnable({ ...plan, steps: withoutMaps(plan.steps, skip) }, model, S.baseDir), sets = modelDatasets(model, S.baseDir), base = S.results.model;
  const mapped = sets.filter((d) => isMap(d.url) && wf.steps.some((s) => s.params?.path === d.path));
  if (S.areaPrep?.base !== base || S.areaPrep?.pipeline !== S.model.pipeline) S.areaPrep = { base, pipeline: S.model.pipeline, files: await (async () => { const all = runnable(plan, model, S.baseDir); return (await prepareRun({ ...all, steps: all.steps.filter((s) => !isMap(all.refs?.[s.params?.path]?.url)) }, { quiet: true })).files; })() };
  const files = { ...S.areaPrep.files }, nothing = [];
  halt();
  const at = new Map(), tell = () => onPart?.(`Reading the map: ${[...at.values()].join(" · ")}`);
  await Promise.all(mapped.map(async (d) => {
    let f = areaFiles.get(d.url);
    if (f === undefined) {
      const x = await mapCsv(d.url, { signal, together: 6, onPart: (n, of, rows) => { at.set(d.name, `${d.title || d.name} ${of ? `${n} of ${of}` : `${rows.toLocaleString("en")} areas`}`); tell(); } }).catch((e) => { throw e.name === "AbortError" ? e : new Error(`${d.title || d.name}: ${e.message}`); });
      f = x.rows ? new File([x.csv], `${d.name}.csv`, { type: "text/csv" }) : null; // null: there is nothing here
      areaFiles.set(d.url, f);
      if (areaFiles.size > 40) areaFiles.delete(areaFiles.keys().next().value);
    }
    if (f) files[d.path] = f; else nothing.push(d.name);
  }));
  halt();
  while (S.running) { await new Promise((r) => setTimeout(r, 40)); halt(); }
  onPart?.("Calculating this view…");
  // Where a service has no areas, what is calculated from them does not exist either: those steps are left out.
  if (nothing.length) wf.steps = withoutMaps(wf.steps.map((s) => { const d = mapped.find((x) => x.path === s.params?.path); return d ? { ...s, params: { ...s.params, data: d.name } } : s; }), nothing).map((s) => { const { data, ...params } = s.params ?? {}; return mapped.some((x) => x.name === data) ? { ...s, params } : s; });
  if (!wf.steps.length) return { tables: {} };
  return (await ensurePool()).runWorkflow(JSON.stringify(wf), { label, files });
}
// For the map (map-ui.js): how many parts of a layer a view still asks from the service; the borders from
// the counts, when there are many; and when a layer was counted beforehand.
function mapToRead(d, area) { const k = keptOf(d.map_service); if (!k.loaded()) k.ready.then(() => storyUI.followMap()); return blocksToRead(d.map_service, area, fits(d.map_service, d.overview) ? coverOf(d.overview) : null, k.has); }
async function mapOutlines(ref, area) { const o = await openedOf(ref), list = o?.areas ? touching(o, area) : []; return list.length > FAR_AREAS ? outlinesOf(list) : null; }
function mapCounted(d, area) { return fits(d.map_service, d.overview) && blocksToRead(d.map_service, area, null) !== blocksToRead(d.map_service, area, coverOf(d.overview)) ? d.overview.made : null; }
// The area in which the map opens, kept in the model: the sources of its map services follow from it.
function keepArea(area) {
  const bad = areaProblem(area);
  if (bad) throw new Error(`the area ${bad}`);
  S.model.notebook = { ...(S.model.notebook ?? {}), area: cleanArea(area) };
  S.model.data = withArea(S.model, area).data;
  dataChanged();
  return { area: S.model.notebook.area, text: "The map of this model opens here now. Save the model to keep it." };
}
// The hosts of a map, allowed by the person who looks. true: they can be asked now; "reload": after a reload; false: not.
async function allowMapHosts(hosts) {
  if (!hosts.length || !window.confirm(`Allow ${hosts.join(" and ")}?\n\nThe browser may then fetch data from ${hosts.length > 1 ? "them" : "it"}. The address of every request, with the area you look at, is sent to that host.`)) return false;
  for (const h of hosts) { const r = addDataHost(h); if (!r.ok) { toast(r.problem); return false; } }
  if (hosts.every((h) => S.hostsAtLoad.includes(h))) return true;
  // The page's own policy may still refuse a host that was not known when it loaded: one question tells.
  let refused = false;
  const saw = (e) => { if (hosts.some((h) => e.blockedURI.includes(h))) refused = true; };
  document.addEventListener("securitypolicyviolation", saw);
  await Promise.all(hosts.map((h) => fetch(`https://${h}/`, { mode: "no-cors", cache: "no-store" }).catch(() => {})));
  await new Promise((r) => setTimeout(r, 50));
  document.removeEventListener("securitypolicyviolation", saw);
  if (!refused) S.hostsAtLoad = [...S.hostsAtLoad, ...hosts];
  return refused ? "reload" : true;
}
// A run cell with only the charts of one step.
const storyCell = (c, b) => ({ ...c, charts: (c.charts ?? []).filter((x) => x.step === b.step).map((x) => ({ ...x, sources: onceEach(x.sources) })), dists: (c.dists ?? []).filter((x) => x.step === b.step),
  maps: (c.maps ?? []).filter((x) => x.step === b.step).map((x) => ({ ...x, after: 0, sources: onceEach(x.sources) })), dominance: null, scenarios: b.scenarios ? c.scenarios : undefined });
// In running text a source is named once under a chart, not once per table.
const onceEach = (sources = []) => { const m = new Map(); for (const x of sources) { const y = { ...x, attribution: String(x.attribution ?? "").replace(/^source:\s*/i, "") }; m.set(`${y.attribution || y.title}|${y.licence}`, y); } return [...m.values()]; };
function storyCharts(cell, b) {
  const c = storyCell(cell, b);
  MARK = c.charts.length ? storyUI.chosen(c.charts[0].x) : null;
  try { return c.charts.length || c.dists.length || c.maps.length ? cellCharts(c, false) : ""; } finally { MARK = null; }
}

// ------------------------------------------------------------ model mode (7b)
// The main chart (★, assistant.main_variable): chosen here, with /review, or by the set_main_variable tool.
function mainChartRow() {
  const vars = variableChoices(), set = S.model.assistant?.main_variable ?? "";
  if (!vars.length) return "";
  const cur = mainVariable()?.name ?? "";
  return `<dt>Main chart</dt><dd><select id="m-mainvar" aria-label="Variable of the main chart"><option value=""${set ? "" : " selected"}>Chosen by the app${!set && cur ? ` (now ${esc(vars.find((v) => v.name === cur)?.title ?? cur)})` : ""}</option>${vars.map((v) => `<option value="${esc(v.name)}"${v.name === set ? " selected" : ""}>★ ${esc(v.title)}${v.title !== v.name ? ` (${esc(v.name)})` : ""}</option>`).join("")}</select></dd>`;
}
function renderModel() {
  const v = $("v-model");
  const m = S.model;
  const data = Object.entries(m.data ?? {});
  const stateDot = (n) => ({ ok: "done", missing: "err", url: "done", embedded: "done" })[sourceState[n]] ?? "";
  v.innerHTML = `<div class="page">${header("Model", "What is loaded and from where. A model is a .qs file: named data plus pipelines (SPEC-004).")}
   <div class="toolbar"><button id="m-new">＋ New model</button><button class="primary" id="m-open">📂 Open model…</button><input id="m-url" placeholder="models/world3.qs or a URL on this server"><button id="m-openurl">Open</button><span class="sep"></span><button id="m-save">💾 Save model as .qs</button><span class="grow"></span><button id="m-check">↻ Check sources</button></div>
   <div class="pb"><div class="col grow1 scrollcol pad16">
    <div class="card modelcard"><h4>${ed("title", m.title, { label: "the title" })} <span class="muted small">· version ${m.version}${S.dirty ? " · unsaved changes" : ""}</span></h4>
      <dl class="kv"><dt>Opened from</dt><dd class="mono">${esc(S.source)}</dd><dt>Id</dt><dd class="mono">${lockedHTML(m.id, "The id is locked: drafts, results and links find the model by it")}</dd>
      <dt>Assistant</dt><dd>size ${esc(S.size)} (recommended for this computer: ${esc(recommendedText())})</dd>
      ${mainChartRow()}
      <dt>Problems</dt><dd>${checkModel(m).map(esc).join("<br>") || "none"}</dd></dl></div>
    <div class="card"><h4>Data sources <span class="muted small">· the pipeline refers to these names, never to a path</span></h4>
      ${data.length ? data.map(([n, d]) => `<div class="srcrow"><span class="dot ${stateDot(n)}"></span><div>${untrusted(S.datasets.find((x) => x.name === n)) ? `<span class="warnsign" title="${esc(warnText(S.datasets.find((x) => x.name === n)))}">⚠</span>` : ""}<b>${esc(n)}</b> → ${ed(`data.${n}.title`, d.title, { label: `the title of ${n}`, placeholder: "add a title" })}${d.licence ? ` ${lockedHTML(d.licence, "The licence of the data is locked: it states on which terms the data may be used")}` : ""}<div class="small">${ed(`data.${n}.description`, d.description, { multi: true, label: `the description of ${n}`, placeholder: "add a description" })}</div><div class="src">${d.embedded ? `embedded · ${d.embedded.rows.length} rows × ${d.embedded.columns.length} columns` : `${isRemote(d.source) ? "url" : "file"}: ${esc(d.source)}${Number.isInteger(d.bytes) ? ` · ${fmtBytes(d.bytes)}` : ""} · ${esc(STATUS_TEXT[dsStatus(S.datasets.find((x) => x.name === n) ?? { name: n })] ?? "")}`}${sourceState[n] === "missing" ? " · not found" : ""}</div></div><div>${d.read_only ? `<span class="pill ro">read-only</span>` : ""}</div></div>`).join("")
        : S.model.pipeline.steps.some((st) => st.params?.path) ? `<p class="small muted">This model has no named data yet: its steps still contain paths (an older workflow). <button id="m-name">Name the data of this model</button></p>` : `<p class="small muted">No data yet. Add it on the <a href="#data">Data</a> page: a workspace file, an https:// address, or a set from another model file (.qs).</p>`}
    </div>
    <div class="card"><h4>Pipelines</h4>
      <div class="srcrow"><span class="dot done"></span><div><b>Model pipeline</b> · ${m.pipeline.steps.length} steps<div class="src">${esc(m.pipeline.id)}</div></div><div><a class="small" href="#pipeline">open ▸</a></div></div>
      <div class="srcrow"><span class="dot done"></span><div><b>Analysis</b> · ${m.analyses[0].pipeline.steps.length} steps<div class="src">${m.analyses[0].origin === "question" ? "✦ from a question" : "✎ built by hand"}</div></div><div><a class="small" href="#analysis">open ▸</a></div></div>
      <div class="srcrow"><span class="dot"></span><div><b>Base notebook</b><div class="src">${m.notebook?.cells?.length ? `${m.notebook.cells.length} cell(s)` : "none"}</div></div><div></div></div>
    </div>
    ${sourcesCard(m)}
    <div class="card"><h4>Scenarios</h4><p class="small">${Object.keys(m.scenarios ?? {}).length} scenario(s) and ${Object.keys(m.variants ?? {}).length} variant(s). Make and compare them on the <a href="#scenarios">Scenarios</a> page.</p></div>
    <div class="card"><h4>Guided tour</h4><p class="small">${tourOf() ? `${esc(tourOf().title ?? "Tour")}: ${tourOf().steps.length} step(s). <button id="m-tour">Open the tour</button> Change, add or remove steps under “Edit this tour” in its panel.` : "No tour yet. Make one from the notebook with /maketour, or start one here."} <button id="m-tourstep">＋ Add a tour step</button></p></div>
    ${storyUI.cardHTML()}
    ${loopsCard(m)}
    ${aboutCard(m)}
   </div>
   <aside class="pane w320 right" tabindex="0" aria-label="Open an example"><h3>Build my own</h3><div class="pad"><button class="primary" id="m-recipe">✦ Start your own pipeline</button> <button id="m-recipes">Browse all recipes</button><div class="small muted">Choose your data; the app looks at it, proposes what to do with it and builds the pipeline with you.${m.recipe?.id ? `<br>Built with “${esc(recipes.recipeTitle(m.recipe.id))}”. <button id="m-rerun">Run that recipe again</button>` : ""}</div></div>
   <h3>Open an example</h3><div class="pad" id="m-examples"><button id="m-exopen">Browse all examples</button><div class="small muted">Models to look at and change, by subject, each with a sentence about it.</div>${EXAMPLES.map(([f, t]) => `<div class="tree"><a data-ex="${esc(f)}">${esc(t)}<small>workflows/examples/${esc(f)}</small></a></div>`).join("")}</div>
   <h3>Start link</h3><div class="pad small muted">Open the workspace with a model: <span class="mono">workspace.html?model=models/…qs</span>. Everyone who opens that link sees the same model.</div>
   <h3>Before it runs</h3><div class="pad small muted">Opening a model reads only the file and the statistics at rest. Nothing runs until you press Run.</div></aside></div></div>`;
  wireRelations($("v-model") ?? document);
  storyUI.wireCard(v);
  $("m-open").onclick = () => $("file-open").click();
  $("m-new").onclick = () => { openEmpty(); location.hash = "#data"; };
  $("m-openurl").onclick = () => openFromURL($("m-url").value.trim()).catch((e) => log("ERROR", "model", e.message));
  $("m-save").onclick = () => { if (S.dirty) S.model.version += 1; S.dirty = false; saveModel(); remember(); renderModel(); };
  $("m-check").onclick = checkSources;
  $("m-recipe").onclick = () => recipes.open();
  $("m-recipes").onclick = () => recipes.openCatalogue().catch((e) => toast(e.message));
  $("m-rerun")?.addEventListener("click", () => recipes.handlers.rerun_recipe().then(() => recipes.open()).catch((e) => toast(e.message)));
  $("m-tour")?.addEventListener("click", () => { startTour(true); saveTour(); });
  $("m-tourstep")?.addEventListener("click", () => QS_API.do("add_tour_step", { title: "New step", text: "" }, { origin: "user" }).then(() => { renderModel(); $("tour")?.querySelector(".tour-edit")?.setAttribute("open", ""); }).catch((e) => toast(e.message)));
  $("m-mainvar")?.addEventListener("change", (e) => { editModelText("main_variable", e.target.value, { label: "the main chart" }); renderModel(); });
  $("m-name")?.addEventListener("click", nameData);
  v.querySelectorAll("[data-loopname]").forEach((i) => (i.onchange = () => setLoopName(i.dataset.loopname, i.value.trim())));
  v.querySelectorAll("[data-loopdel]").forEach((b) => (b.onclick = () => setLoopName(b.dataset.loopdel, "")));
  v.querySelectorAll("[data-ex]").forEach((a) => (a.onclick = () => openExample(a.dataset.ex).then(() => (location.hash = shownFirst()))));
  $("m-exopen").onclick = () => examples.open().catch((e) => toast(e.message));
}
// The example models by field (models/index.json, written by
// python/tools/make_teaching_models.py), for examples-ui.js. Without the
// index: the short list below.
async function loadModelIndex() {
  try { S.modelIndex = JSON.parse(await fetchText("models/index.json")); } catch { S.modelIndex = { fields: [], models: MODELS.map(([file, title]) => ({ file, title, field: "" })) }; }
  return S.modelIndex;
}
// The feedback loops of the model with their names (assistant.loop_names). The
// language model names a loop the first time it uses one; you rename or remove
// it here. The names travel with the .qs file.
function loopsCard(m) {
  const names = Object.entries(m.assistant?.loop_names ?? {});
  if (!names.length && !canExplain()) return "";
  return `<div class="card"><h4>Feedback loops <span class="muted small">· named by the assistant when it first uses a loop; rename or remove them here</span></h4>
    ${names.length ? `<div class="looplist">${names.map(([loop, name]) => `<div class="looprow"><input data-loopname="${esc(loop)}" value="${esc(name)}" aria-label="Name of the loop ${esc(loop)}"><span class="mono small muted">${esc(loop)}</span><button class="mk" data-loopdel="${esc(loop)}" title="Remove this name">🗑</button></div>`).join("")}</div>`
      : `<p class="small muted">No loops named yet. Ask a why-question at size M (for example with ✦ on a chart); the loops the assistant uses get a name here.</p>`}</div>`;
}
function setLoopName(loop, name) {
  const ln = { ...(S.model.assistant?.loop_names ?? {}) };
  if (name) ln[loop] = name.slice(0, 60); else delete ln[loop];
  S.model.assistant = { ...(S.model.assistant ?? {}), loop_names: ln };
  S.dirty = true;
  remember();
  log("INFO", "model", name ? `loop renamed: “${name}”` : `loop name removed for ${loop}`);
  renderModel();
}
// ------------------------------------------------------------ in-place editing (owner, 2026-12-19)
// Click a text to change it; Enter (Ctrl+Enter in a longer text) or clicking
// away keeps it as a draft in this browser, Esc cancels; only "Save model"
// writes the .qs file. Paths: model-edit.js; cell.<n>.title|question are the
// notebook's, aliases_of.<variable> all other names of one variable.
function ed(path, value, { multi = false, label = path, placeholder = "click to add", tag = "span", display = null } = {}) {
  const v = value == null ? "" : String(value);
  const shown = display ?? (v ? esc(v) : "");
  return `<${tag} class="ed${multi ? " multi" : ""}${v ? "" : " empty"}" data-edit="${esc(path)}"${multi ? ' data-multi="1"' : ""} data-label="${esc(label)}" tabindex="0" role="button" title="Click to edit${multi ? "; Ctrl+Enter keeps it" : ""}">${shown || `<span class="muted">${esc(placeholder)}</span>`}<span class="sr-only"> (edit ${esc(label)})</span></${tag}>`;
}
const lockedHTML = (value, why) => `<span class="locked" title="${esc(why)}"><span aria-hidden="true">🔒</span> ${esc(value)}<span class="sr-only"> (locked)</span></span>`;
const aliasesOf = (v) => Object.entries(S.model?.assistant?.aliases ?? {}).filter(([, x]) => x === v).map(([w]) => w);
function readAny(path) {
  const cm = /^cell\.(\d+)\.(title|question)$/.exec(path);
  if (cm) return S.cells.find((c) => c.n === Number(cm[1]))?.[cm[2]];
  if (path.startsWith("aliases_of.")) return aliasesOf(path.slice(11)).join(", ");
  return readText(S.model, path);
}
function editModelText(path, value, { quiet = false, label } = {}) {
  path = String(path ?? "");
  const before = readAny(path) ?? "";
  const cm = /^cell\.(\d+)\.(title|question)$/.exec(path);
  if (cm) {
    const c = S.cells.find((x) => x.n === Number(cm[1]));
    if (!c) throw new Error(`no notebook cell [${cm[1]}]`);
    const v = String(value ?? "").trim().slice(0, 2000);
    if (!v) throw new Error("this text cannot be empty");
    c[cm[2]] = v;
    saveNotebook();
  } else if (path.startsWith("aliases_of.")) {
    const v = path.slice(11), want = new Set(String(value ?? "").split(/[,;\n]/).map((w) => w.trim().toLowerCase()).filter(Boolean));
    const al = { ...(S.model.assistant?.aliases ?? {}) };
    for (const [w, x] of Object.entries(al)) if (x === v && !want.has(w)) delete al[w];
    for (const w of want) al[w] = v;
    S.model.assistant = { ...(S.model.assistant ?? {}), aliases: al };
  } else editText(S.model, path, value);
  const after = readAny(path) ?? "";
  if (String(before) === String(after)) return { path, before, after, changed: false };
  if (!cm) { S.dirty = true; remember(); }
  log("INFO", "model", `edited ${path}`);
  if (!quiet) toast(`Changed ${label ?? path}`, () => { editModelText(path, before, { quiet: true }); });
  render();
  if (S.tour) renderTour();
  return { path, before, after, changed: true };
}
function startEdit(el) {
  if (el.classList.contains("editing")) return;
  const path = el.dataset.edit, multi = !!el.dataset.multi, label = el.dataset.label || path;
  const old = String(readAny(path) ?? "");
  const f = document.createElement(multi ? "textarea" : "input");
  f.className = "edfield"; f.value = old; f.setAttribute("aria-label", `Edit ${label}`);
  if (multi) f.rows = Math.min(14, Math.max(3, old.split("\n").length + 1));
  const keep = el.innerHTML;
  el.classList.add("editing"); el.removeAttribute("role"); el.innerHTML = ""; el.append(f);
  f.focus(); if (!multi) f.select();
  let done = false;
  const finish = (save) => {
    if (done) return; done = true;
    if (save && f.value !== old) { try { editModelText(path, f.value, { label }); if (el.isConnected) { el.classList.remove("editing"); el.setAttribute("role", "button"); el.innerHTML = esc(f.value); } return; } catch (err) { toast(err.message); } }
    el.classList.remove("editing"); el.setAttribute("role", "button"); el.innerHTML = keep; el.focus();
  };
  f.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(false); }
    else if (e.key === "Enter" && (!multi || e.ctrlKey || e.metaKey)) { e.preventDefault(); finish(true); }
    e.stopPropagation();
  });
  f.addEventListener("blur", () => finish(true));
  f.addEventListener("click", (e) => e.stopPropagation());
}
document.addEventListener("click", (e) => {
  const el = e.target.closest?.("[data-edit]");
  if (el && !e.target.closest("a,button,input,textarea")) { e.preventDefault(); e.stopPropagation(); startEdit(el); }
}, true);
document.addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === "F2") && e.target?.matches?.("[data-edit]")) { e.preventDefault(); startEdit(e.target); }
});
// The texts of the model that teach: title, field, description, theory,
// references and exercises, each editable in place; the id stays locked.
function aboutCard(m) {
  const p = m.provenance && typeof m.provenance === "object" ? m.provenance : { notes: m.provenance ?? "" };
  const ol = (xs) => (xs?.length ? `<ol class="edlist">${xs.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : "");
  return `<div class="card about"><h4>About this model <span class="muted small">· click a text to change it; Save model writes the file</span></h4>
    <dl class="kv"><dt>Field</dt><dd>${ed("field", m.field, { label: "the field", placeholder: "for example biology" })}</dd>
    <dt>Description</dt><dd>${ed("description", m.description, { multi: true, label: "the description", placeholder: "what the model shows, in two or three sentences" })}</dd>
    <dt>Theory</dt><dd>${ed("theory", p.theory, { multi: true, label: "the theory", placeholder: "the theory behind the model" })}</dd>
    <dt>References</dt><dd>${ed("references", (p.references ?? []).join("\n"), { multi: true, tag: "div", label: "the references (one per line)", placeholder: "one reference per line", display: ol(p.references) })}</dd>
    <dt>Exercises</dt><dd>${ed("exercises", (p.exercises ?? []).join("\n"), { multi: true, tag: "div", label: "the exercises (one per line)", placeholder: "one exercise per line", display: ol(p.exercises) })}</dd>
    ${p.notes && !p.theory ? `<dt>Notes</dt><dd>${ed("notes", p.notes, { multi: true, label: "the notes" })}</dd>` : ""}
    ${p.data ? `<dt>Data</dt><dd class="small">${esc(p.data)}</dd>` : ""}</dl></div>`;
}

// ------------------------------------------------------------ what the assistant learns (owner, 2026-12-19)
// Other names: after "which variable do you mean?" the next why-question that
// finds one teaches the word; a toast says so, with Undo. The main chart
// follows from use: a variable asked about three times, more than the current
// main one, becomes it (★). Both are in the model file (assistant.aliases,
// assistant.main_variable) and are reviewed with Ctrl+K "Review concepts and relations".
function learnFrom(q, plan) {
  const pend = S.aliasAsk;
  S.aliasAsk = null;
  if (!pend || Date.now() - pend.at > 10 * 60000) return null;
  const word = learnAlias(pend.q, q, plan.target, { labels: plan.labels, aliases: S.model.assistant?.aliases ?? {}, noise: words("question_words") });
  if (!word) return null;
  editModelText(`alias.${word}`, plan.target.name, { quiet: true });
  log("INFO", "assistant", `remembered: ${word} = ${plan.target.name}`);
  toast(`Remembered: ${word} = ${plan.target.title}`, () => editModelText(`alias.${word}`, "", { quiet: true }));
  return word;
}
const useKey = () => `qs.use.${S.model?.id}`;
function noteUse(v, title = v) {
  if (!v || !S.model) return;
  let use = {};
  try { use = JSON.parse(localStorage.getItem(useKey()) ?? "{}") || {}; } catch { /* */ }
  use[v] = (use[v] ?? 0) + 1;
  try { localStorage.setItem(useKey(), JSON.stringify(use)); } catch { /* */ }
  const cur = mainVariable()?.name;
  if (v === cur || use[v] < 3 || use[v] <= (use[cur] ?? 0)) return;
  const before = S.model.assistant?.main_variable ?? "";
  editModelText("main_variable", v, { quiet: true });
  log("INFO", "assistant", `main chart is now ${v} (asked about ${use[v]} times)`);
  toast(`Main chart: ${title} ★`, () => editModelText("main_variable", before, { quiet: true }));
}
// The variables a person can pick: the why-labels of a simulation, else the charted columns.
function variableChoices() {
  const labs = canExplain() ? whyLabels() : [];
  if (labs.length) return labs.map((l) => ({ name: l.name, title: l.title || l.name }));
  const names = [...new Set((S.model?.pipeline?.steps ?? []).filter((x) => x.module === "viz.chart").flatMap((x) => x.params?.primary ?? []))];
  return names.map((n) => ({ name: n, title: n }));
}

// ------------------------------------------------------------ Ctrl+K: make tour from notebook, review concepts and relations
function makeTour() {
  const old = S.model.notebook?.tour ? JSON.parse(JSON.stringify(S.model.notebook.tour)) : null;
  const tour = tourFromCells(S.cells, { title: S.model.title, description: S.model.description ?? "" });
  S.model.notebook = { ...(S.model.notebook ?? {}), tour };
  S.dirty = true;
  remember();
  log("INFO", "model", `tour made from the notebook: ${tour.steps.length} steps${old ? " (it replaces the old tour)" : ""}`);
  startTour(true); saveTour();
  render();
  toast(`Tour made from the notebook: ${tour.steps.length} steps`, () => {
    if (old) S.model.notebook.tour = old; else delete S.model.notebook.tour;
    S.dirty = true; remember(); S.tour = null; renderTour(); render();
    log("INFO", "model", "tour from the notebook undone");
  });
  return { steps: tour.steps.length, replaced: !!old, tour };
}
function openReview() {
  let dlg = $("review-dlg");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "review-dlg"; dlg.className = "explain reviewdlg";
    dlg.setAttribute("aria-labelledby", "review-title");
    document.body.append(dlg);
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg || e.target.closest("[data-close]")) { dlg.close(); return; }
      const b = e.target.closest("[data-rev]");
      if (b) reviewAct(b).catch((err) => toast(err.message));
    });
  }
  paintReview();
  if (!dlg.open) dlg.showModal();
  dlg.querySelector("[data-close]").focus();
  log("INFO", "model", "Review concepts and relations opened");
}
function paintReview() {
  const dlg = $("review-dlg");
  if (!dlg) return;
  const items = reviewList(S.model, relationsFacts().pairs), vars = variableChoices();
  const opts = (sel) => vars.map((v) => `<option value="${esc(v.name)}"${v.name === sel ? " selected" : ""}>${esc(v.title)}${v.title !== v.name ? ` (${esc(v.name)})` : ""}</option>`).join("") + (sel && !vars.some((v) => v.name === sel) ? `<option value="${esc(sel)}" selected>${esc(sel)}</option>` : "");
  const row = (it) => {
    const k = esc(it.key), del = `<button class="mk" data-rev="del" data-kind="${it.kind}" data-key="${k}" aria-label="Delete: ${esc(it.label)}" title="Delete">🗑</button>`;
    if (it.kind === "alias") return `<li class="revrow"><span class="revk">Other name</span><input data-f="word" value="${k}" aria-label="Other word"> means <select data-f="var" aria-label="Variable">${opts(it.value)}</select><button data-rev="save" data-kind="alias" data-key="${k}">Save</button>${del}</li>`;
    if (it.kind === "loop") return `<li class="revrow"><span class="revk">Loop</span><input data-f="name" value="${esc(it.value)}" aria-label="Name of loop ${k}"><span class="mono small muted">${k}</span><button data-rev="save" data-kind="loop" data-key="${k}">Save</button>${del}</li>`;
    if (it.kind === "main") return `<li class="revrow"><span class="revk">Main chart</span><select data-f="var" aria-label="Variable of the main chart">${opts(it.value)}</select><button data-rev="save" data-kind="main" data-key="${k}">Save</button>${del}</li>`;
    return `<li class="revrow"><span class="revk">Relation</span><span>${esc(it.a)} ↔ ${esc(it.b)}</span><select data-f="rel" aria-label="Relation of ${esc(it.a)} and ${esc(it.b)}">${RELATIONS.map((r) => `<option${r === it.value ? " selected" : ""}>${r}</option>`).join("")}</select><button data-rev="save" data-kind="relation" data-key="${k}">${it.confirmed ? "Save" : "Confirm"}</button>${del}<div class="small muted">${it.confirmed ? "confirmed" : "proposed, not confirmed"}${it.reason ? ` · ${esc(it.reason)}` : ""}</div></li>`;
  };
  dlg.innerHTML = `<div class="explain-head"><span id="review-title">Review concepts and relations</span><span class="grow"></span><button data-close aria-label="Close">✕</button></div>
    <div class="explain-body" tabindex="0"><p class="small muted">What the assistant learned or proposed for this model. Confirm, change or delete each; changes are a draft until you save the model.</p>
    ${items.length ? `<ul class="revlist">${items.map(row).join("")}</ul>` : `<p class="small">Nothing learned or proposed yet. Other names are learned when you name a variable after “which variable do you mean?”; the main chart follows the variables you ask about.</p>`}
    ${vars.length && !items.some((x) => x.kind === "main") ? `<h4>Main chart</h4><div class="revrow"><span class="small muted">Now: ${esc(mainVariable()?.title ?? "the first chart")} (chosen by the app)</span> <select id="rev-main" aria-label="Variable of the main chart">${opts(mainVariable()?.name ?? "")}</select><button data-rev="main">Set</button></div>` : ""}
    ${vars.length ? `<h4>Add another name</h4><div class="revrow"><input id="rev-word" placeholder="word, for example bevolking" aria-label="New other word"> means <select id="rev-var" aria-label="Variable">${opts("")}</select><button data-rev="add">Add</button></div>` : ""}</div>`;
}
async function reviewAct(b) {
  const li = b.closest(".revrow"), kind = b.dataset.kind, key = b.dataset.key, act = b.dataset.rev;
  const f = (n) => li?.querySelector(`[data-f="${n}"]`)?.value ?? "";
  if (act === "main") {
    editModelText("main_variable", $("rev-main").value, { quiet: true });
    toast(`Main chart: ${$("rev-main").selectedOptions[0]?.textContent ?? ""} ★`);
  } else if (act === "add") {
    const w = $("rev-word").value.trim();
    if (!w) throw new Error("type the other word first");
    editModelText(`alias.${w}`, $("rev-var").value, { quiet: true });
    toast(`Remembered: ${w.toLowerCase()} = ${$("rev-var").selectedOptions[0]?.textContent ?? ""}`);
  } else if (kind === "alias") {
    if (act === "del" || f("word").trim().toLowerCase() !== key) editModelText(`alias.${key}`, "", { quiet: true });
    if (act === "save") editModelText(`alias.${f("word")}`, f("var"), { quiet: true });
    toast(act === "del" ? `Forgot “${key}”` : "Other name saved");
  } else if (kind === "loop") {
    editModelText(`loop.${key}`, act === "del" ? "" : f("name"), { quiet: true });
    toast(act === "del" ? "Loop name removed" : "Loop name saved");
  } else if (kind === "main") {
    editModelText("main_variable", act === "del" ? "" : f("var"), { quiet: true });
    toast(act === "del" ? "Main chart back to the first chart" : "Main chart saved");
  } else if (kind === "relation") {
    const [a, c] = key.split("|");
    if (act === "del") await QS_API.do("delete_relation", { a, b: c }, { origin: "user" });
    else await QS_API.do("confirm_relation", { a, b: c, relation: f("rel") }, { origin: "user" });
    toast(act === "del" ? `${a} ↔ ${c}: deleted` : `${a} ↔ ${c}: ${f("rel")}, confirmed`);
  }
  paintReview();
  $("review-dlg")?.querySelector("[data-close]")?.focus();
}
const MODELS = [["models/world3.qs", "World3: the Limits to Growth model (1974)"], ["models/epidemic_sd.qs", "Epidemic with a behavioural response (system dynamics)"], ["models/world3_sd.qs", "World3 as an equations table (system dynamics)"], ["models/clinic_des.qs", "Walk-in clinic: one day, and 20 days with a 95 % interval (discrete events)"], ["models/labour_market.qs", "The labour market as a Markov chain"], ["models/penguins.qs", "Palmer penguins: groups, tests and a paradox"], ["models/anscombe.qs", "Anscombe's quartet: same statistics, different data"], ["models/bathtub_sd.qs", "Bathtub: when is it full? (stocks and flows)"], ["models/rabbits_foxes_sd.qs", "Rabbits and foxes (stocks and flows)"], ["models/supermarket_des.qs", "Supermarket checkout on Saturday (discrete events)"], ["models/rich_and_poor.qs", "Rich and poor in the Netherlands (CBS income data)"]];
// A model that opens with its story (notebook.view.open) stays on the notebook; any other goes to the page All.
const shownFirst = () => (storyUI.startPage() === "#output" ? "#output" : "#");
$("file-open").onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try { openModelText(await f.text(), `file ${f.name} (relative data paths are read from the workspace root)`, ""); location.hash = shownFirst(); }
  catch (err) { log("ERROR", "model", `${f.name}: ${err.message}`); }
  e.target.value = "";
};
// Turn path-based sources into named data (ADR-0019): one name per distinct path.
function nameData() {
  const m = S.model;
  m.data ??= {};
  for (const w of [m.pipeline, ...m.analyses.map((a) => a.pipeline)]) for (const s of w.steps) {
    const p = s.params?.path;
    if (!p) continue;
    let name = Object.keys(m.data).find((k) => m.data[k].source === p);
    if (!name) {
      const ds = datasetOfStep({ params: { path: p } }, S.datasets);
      name = uniqueName(m.data, (ds?.id ?? p.split("/").pop().split(".")[0]).replace(/^cbs_/, "").replace(/\W+/g, "_"));
      m.data[name] = { source: p, read_only: true, ...(ds ? { title: ds.title } : {}) };
    }
    s.params.data = name;
    delete s.params.path;
  }
  S.dirty = true;
  remember();
  log("INFO", "model", `named data: ${Object.keys(m.data).join(", ")}`);
  checkSources();
  render();
}
function uniqueName(obj, base) { let n = base || "data", k = 2; while (n in obj) n = `${base}_${k++}`; return n; }

// ------------------------------------------------------------ assistant page
// Settings only: questions are asked in the command bar and answered in the
// notebook (ADR-0028).
function renderPrompt() {
  const g = assistant.gpuInfo;
  const asks = S.cells.filter((c) => c.kind === "ask").length;
  $("v-prompt").innerHTML = `<div class="page">${header("Assistant", "Ask in the command bar at the top (Ctrl+K) or with ✦ on any object. Every answer lands in the notebook; the modules compute every number, never the language model.")}
    <div class="pb"><div class="col grow1 pad16 scrollcol">
      <div class="card"><h4>How to ask</h4><ul class="small">
        <li><b>Ctrl+K</b> puts the cursor in the command bar, on every page. In a work mode the bar knows the step or dataset you are looking at; × or Esc asks without it.</li>
        <li><b>✦</b> appears when you point at a step, a dataset, a chart, a log line or an error. Clicking it asks about that object.</li>
        <li>Short commands work too: <span class="mono">run</span>, <span class="mono">run analysis</span>, <span class="mono">data</span>, <span class="mono">log</span>, <span class="mono">notebook</span>, <span class="mono">dark</span>.</li>
        <li>After a model run the app marks the peaks and turning points itself and offers questions about them above the notebook.</li></ul>
        <p class="small muted">${asks} question(s) in the notebook of this model. <a class="u" href="#output">Open the notebook</a></p></div></div>
    <div class="col pane w280 pad16"><div class="card"><h4>Language model</h4>
      <p class="small">Size ${esc(S.size)} (recommended for this computer: ${esc(recommendedText())})</p>
      <p class="small">${assistant.modelId ? `Loaded: <span class="mono">${esc(assistant.modelId)}</span>` : "Not loaded; it loads at the first question that needs it."}</p>
      <p class="small muted">${g ? (g.ok ? `WebGPU: ${esc(g.gpu)} · 16-bit floats ${g.f16 ? "yes" : "no"}` : esc(g.reason)) : "checking WebGPU…"}</p>
      <p class="small muted">XS builds the pipeline; S and M also explain the result in words; M looks into causes and feedback loops themselves. Summaries and “first N rows” need no language model.</p>
      ${assistant.modelId ? `<button id="pr-free">Free GPU memory</button>` : ""}</div></div></div></div>`;
  $("pr-free")?.addEventListener("click", async () => { await assistant.unload(); S.llm = { state: "idle", text: "" }; paintLlm(); log("INFO", "assistant", "language model unloaded"); renderPrompt(); });
}

// ------------------------------------------------------------ run page (7d)
// ------------------------------------------------------------ run page (ROADMAP 7d)
// Step through the model pipeline: one stop per step, and one per checkpoint
// year for a simulation (World3). Breakpoints pause before a stop. Basic view:
// steps, the current result and mini charts per sector. Nerd view adds the
// Workers, the main-thread frame gap, cache and fingerprints.
const SECTOR_LINES = { population: ["pop"], capital: ["iopc", "sopc"], agriculture: ["fpc"], pollution: ["ppolx"], resource: ["nrfr"] };
const LINE_NAMES = { pop: "population", iopc: "industrial output per person", sopc: "services per person", fpc: "food per person", ppolx: "pollution index (1970 = 1)", nrfr: "resources left (fraction)" };
const R = { stops: [], at: -1, bp: new Set(), state: "ready", reply: null, done: {}, nerd: false, cache: true, frames: [], gaps: [], lanes: {}, hits: 0, t0: 0, off: null };
function runStopsFor() {
  const wf = runnable(S.model.pipeline, S.model, S.baseDir);
  delete wf.__defs;
  return { wf, stops: planStops(wf.steps, (m, v) => findDef(S.defs, m, v)) };
}
function renderRunPage() {
  const { stops } = runStopsFor();
  if (R.model !== S.model || R.stops.length !== stops.length) Object.assign(R, { stops, at: -1, reply: null, done: {}, state: "ready", model: S.model });
  const v = $("v-run");
  document.body.classList.toggle("nerd", R.nerd);
  v.innerHTML = `<div class="page">${header("Run model", "Step through the model pipeline; a simulation stops at every checkpoint year.", `<span class="seg" id="run-view"><button data-v="basic" class="${R.nerd ? "" : "on"}">Basic</button><button data-v="nerd" class="${R.nerd ? "on" : ""}">Nerd</button></span>`)}
    <div class="runctl"><button class="primary" id="r-play">▶ Run</button><button id="r-step" title="Run only the next stop">⤼ Step</button><button id="r-pause">❚❚ Pause</button><button id="r-reset">↺ Reset</button>
      <label class="small row"><input type="checkbox" id="r-cache"${R.cache ? " checked" : ""}> use cache</label><div class="prog"><i id="r-bar"></i></div><span class="small mono" id="r-prog"></span></div>
    <div class="pb"><aside class="pane w320"><h3>Steps <span class="small muted">· click ● for a breakpoint</span></h3><ul class="steplist" id="r-steps"></ul></aside>
      <div class="col grow1 scrollcol pad16 runmain">
        <div class="card"><h4 id="r-title"></h4><div class="small muted" id="r-desc"></div></div>
        <div class="card"><h4>Result of this stop</h4><div id="r-result" class="small muted">Shown after each stop.</div></div>
        <div class="card nerdonly" data-ask="run"><h4>Workers</h4><div class="small muted" id="r-formula"></div><div class="lanes" id="r-lanes"></div></div>
        <div class="card nerdonly" data-ask="run"><h4>Runtime</h4><div class="kpis">
          <div class="kpi"><div class="l">frame gap (last 1 s)</div><div class="v" id="k-fg">—</div></div>
          <div class="kpi"><div class="l">tasks queued / running / done</div><div class="v" id="k-tasks">—</div></div>
          <div class="kpi"><div class="l">Worker memory (est.)</div><div class="v" id="k-mem">—</div></div>
          <div class="kpi"><div class="l">cache hits</div><div class="v" id="k-cache">0</div></div></div>
          <div class="small muted fgnote">Longest pause of this page per animation frame, live. The line marks 50 ms.</div><canvas id="fgplot" width="800" height="56"></canvas></div>
        <div class="card nerdonly"><h4>Current stop · internals</h4><dl class="kv mono" id="r-internals"><dt>fingerprint</dt><dd>—</dd></dl></div>
      </div></div></div>`;
  v.querySelectorAll("#run-view button").forEach((b) => (b.onclick = () => { R.nerd = b.dataset.v === "nerd"; renderRunPage(); }));
  $("r-play").onclick = () => runPlay(false);
  $("r-step").onclick = () => runPlay(true);
  $("r-pause").onclick = () => { if (R.state === "running") R.state = "pausing"; drawRun(); };
  $("r-reset").onclick = () => { if (R.state === "running") return; Object.assign(R, { at: -1, reply: null, done: {}, state: "ready" }); drawRun(); };
  $("r-cache").onchange = (e) => (R.cache = e.target.checked);
  $("r-steps").onclick = (e) => {
    const li = e.target.closest("li[data-i]");
    if (!li) return;
    const key = R.stops[Number(li.dataset.i)].key;
    if (e.target.closest(".bp")) { R.bp.has(key) ? R.bp.delete(key) : R.bp.add(key); drawRun(); }
  };
  drawRun();
  startFrameMeter();
}
function drawRun() {
  if (current() !== "run") return;
  const n = R.stops.length;
  let lastStep = null;
  $("r-steps").innerHTML = R.stops.map((st, i) => {
    const s = S.model.pipeline.steps[st.index];
    const head = st.year !== undefined && lastStep !== st.step ? `<li class="grp">${esc(stepLabel(s))} · checkpoints</li>` : "";
    lastStep = st.step;
    const d = R.done[st.key];
    const label = st.year !== undefined ? `${st.from}–${st.year}` : esc(stepLabel(s));
    return `${head}<li data-i="${i}" class="${i === R.at ? "cur" : ""}${st.year !== undefined ? " sub" : ""}"><span class="no">${i + 1}</span><span class="bp${R.bp.has(st.key) ? " on" : ""}" title="Breakpoint: pause before this stop"></span><span>${stepStatusDotFor(d)}${label}</span><span class="tm">${d ? `${d.seconds.toFixed(2)} s${d.cached ? " · cache" : ""}` : ""}</span></li>`;
  }).join("");
  $("r-bar").style.width = `${(100 * (R.at + 1)) / Math.max(1, n)}%`;
  $("r-prog").textContent = `${R.at + 1} / ${n}`;
  $("r-play").disabled = $("r-step").disabled = R.state === "running" || R.state === "pausing" || R.at >= n - 1;
  $("r-pause").disabled = R.state !== "running";
  $("r-reset").disabled = R.state === "running" || R.state === "pausing";
  const st = R.stops[R.at];
  const s = st ? S.model.pipeline.steps[st.index] : null;
  $("r-title").textContent = R.state === "ready" ? "Ready" : R.at >= n - 1 && R.state !== "running" ? "Run complete" : s ? `${stepLabel(s)}${st.year !== undefined ? ` · ${st.from}–${st.year}` : ""}` : "";
  $("r-desc").textContent = R.state === "ready" ? "Run goes through every stop; Step runs one. A breakpoint pauses before its stop. Results come from the same Workers and cache as the top-bar Run."
    : R.state === "paused" ? `Paused${R.bp.has(R.stops[R.at + 1]?.key) ? " at a breakpoint" : ""}. Press Run or Step to go on.` : R.state === "running" ? "Running…" : "";
  $("r-result").innerHTML = st && R.reply ? runResultHTML(st, s, R.reply) : `<span class="small muted">Shown after each stop.</span>`;
  drawNerd(st);
}
const stepStatusDotFor = (d) => `<span class="dot ${!d ? "" : d.err ? "err" : d.cached ? "cache" : "done"}"></span>`;
function runResultHTML(st, s, reply) {
  if (reply.errors) return `<div class="errs">${reply.errors.map(esc).join("<br>")}</div>`;
  const outs = outputsOf(s);
  if (s.module === "viz.chart" && reply.tables?.[`${s.id}.series`]) {
    const t = reply.tables[`${s.id}.series`], names = t.schema.map((f) => f.name), cd = chartData({ columns: names, rows: t.rows }, reply.tables[`${s.id}.labels`], s.params?.names, seriesNames("model", s.id, names));
    return `${relationNote(s)}<div class="${chartsClass(s.params?.chart_size)}">${isCombo(s.params?.type) ? comboChart(`run:${s.id}:${s.params.type}`, s.params?.title || Charts.autoTitle(s.params, cd), cd, s.params?.primary ?? [], s.params.type, comboParams(s.params)) : (s.params?.primary ?? []).filter((n) => cd.names.includes(n)).map((n) => lineChart(`run:${s.id}:${n}`, cd.title(n), cd.xs, cd.col(n), { type: s.params?.type, look: s.params, size: narrower(s.params?.chart_size, true) })).join("")}</div>${originalsLine(cd.readable, usedColumns({ x: cd.x, cols: s.params?.primary ?? [], params: s.params }))}<div class="small muted">Open the Charts step in the pipeline to show any of the ${cd.names.length} variables.</div>`;
  }
  if (s.module === "viz.distribution" && reply.tables?.[`${s.id}.box`]) return distPanelOf(s, reply.tables, true, drawnOrigins("model", s, s.params?.column));
  if (s.module === "viz.map" && reply.tables?.[`${s.id}.map`]) return mapPanel(namedMap(s, drawnOrigins("model", s, s.params?.value)), reply.tables);
  if (s.module === "viz.kanban" && reply.tables?.[`${s.id}.board`]) return boardPanel(s, reply.tables);
  if (s.module === "out.report" && reply.tables?.[`${s.id}.outline`]) return reportPanel(s.pipeline ?? "model", s, reply);
  if (FILE_STEPS.has(s.module)) return exportPanel("run", s, reply);
  if (sectorsOf(s)) {
    const y1 = st.to, y0 = st.from;
    return `<div class="sparks">${sectorsOf(s).map((sec) => miniChart(sec, reply.tables?.[`${s.id}.${sec}`], y0, y1, s.id)).join("")}</div><div class="small muted">Up to ${st.year}. The axes span the whole run, ${y0}–${y1}, so the lines grow from stop to stop.</div>`;
  }
  const sm = reply.samples?.[s.id];
  const t = outs.length ? reply.tables?.[`${s.id}.${outs[0]}`] : null;
  // A step with several tables: its first one, because the sample holds rows of all of them.
  if (sm?.rows?.length && !(t && outs.length > 1)) return `${fmt.format(sm.num_rows)} rows · ${sm.columns.length} columns${tableHTML(sm, 5)}`;
  if (t) return `${fmt.format(t.num_rows)} rows${tableHTML({ columns: t.schema.map((f) => f.name), rows: t.rows }, 5)}`;
  return "No rows.";
}
// ------------------------------------------------------------ export step (out.export, A6)
// The file an export step made: one row of its "file" table. The bytes live in
// memory only (FILES); the notebook keeps name and size.
const FILES = new Map(); // "<where>:<step id>" -> {step, name, mime, bytes, rows, b64}
const FILE_STEPS = new Set(["out.export", "out.xmile"]); // steps whose output is one file to download
function exportFile(res, s) {
  const t = res?.tables?.[`${s.id}.file`];
  const r = t?.rows?.[0];
  if (!r) return null; // a large file has a row per piece
  const cols = t.schema ? t.schema.map((f) => f.name) : t.columns;
  const g = (k) => r[cols.indexOf(k)];
  return { step: s.id, name: g("name"), mime: g("mime"), bytes: g("bytes"), rows: g("rows"), b64: t.rows.map((x) => x[cols.indexOf("base64")]) };
}
const sizeText = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : b >= 1024 ? `${Math.round(b / 1024)} KB` : `${b} bytes`);
function downloadButton(key, f) {
  return `<span class="dl"><button class="btn" data-download="${esc(key)}">⬇ Download ${esc(f.name)}</button><span class="small muted">${sizeText(f.bytes)} · ${fmt.format(f.rows)} ${/\.xmile$/.test(f.name) ? "variables" : "rows"}</span></span>`;
}
function exportPanel(kind, s, res) {
  const f = exportFile(res, s);
  if (!f) return `<div class="msg-empty">Run the pipeline to make the file.</div>`;
  FILES.set(`${kind}:${s.id}`, f);
  return `${downloadButton(`${kind}:${s.id}`, f)}<div class="small muted">Made in your browser from the last run; nothing was sent anywhere.</div>`;
}
function cellFiles(c) {
  return (c.files ?? []).map((f) => FILES.has(`cell${c.n}:${f.step}`) ? `<div>${downloadButton(`cell${c.n}:${f.step}`, f)}</div>`
    : `<div class="small muted">File ${esc(f.name)} (${sizeText(f.bytes)}) was made in this run; run again to download it.</div>`).join("");
}
function saveFile(f) {
  const parts = f.b64.map((b64) => {
    const bin = atob(b64), buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    return buf;
  });
  const url = URL.createObjectURL(new Blob(parts, { type: f.mime }));
  const a = document.createElement("a");
  a.href = url; a.download = f.name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  log("INFO", "export", `file '${f.name}' downloaded (${sizeText(f.bytes)}, ${f.rows} rows)`);
}
document.addEventListener("click", (e) => {
  const b = e.target.closest?.("[data-download]");
  if (!b) return;
  const f = FILES.get(b.dataset.download);
  if (f) saveFile(f); else log("WARN", "export", "the file is no longer in memory; run the pipeline again");
});
// ------------------------------------------------------------ report step (out.report, A17)
// The report is built here from the last run of the step's pipeline: each item
// is a step's table, or its chart (distribution, map, chart) with its text line.
function reportStep(step, pipeline = "model") {
  const steps = wfOf(pipeline).steps, s = step ? steps.find((x) => x.id === step) : steps.find((x) => x.module === "out.report");
  if (!s || s.module !== "out.report") throw new Error(step ? `'${step}' is not a report step of the ${pipeline} pipeline` : `the ${pipeline} pipeline has no report step; add one with add_step "Build report"`);
  if (!S.results[pipeline]?.tables) throw new Error("run the pipeline first: the report is built from its last run");
  return s;
}
async function reportParts(kind, s, res) {
  const wf = wfOf(kind), parts = [];
  for (const it of s.params?.items ?? []) {
    const st = wf.steps.find((x) => x.id === it.step), def = st && findDef(S.defs, st.module, st.version);
    const caption = (it.caption && storyUI.fill(it.caption)) || (st ? `${stepLabel(st)} (${def?.title ?? st.module})` : it.step);
    if (!st) { parts.push({ caption, error: `There is no step '${it.step}' in this pipeline.` }); continue; }
    const tables = res?.tables ?? {};
    const textOf = (html) => (/<div class="chtxt">([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "").replace(/<table[\s\S]*?<\/table>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
    const svgOf = (html) => [...html.matchAll(/<svg[\s\S]*?<\/svg>/g)].map((m) => m[0]).join("") + (/<div class="maplegend[\s\S]*?<\/div>/.exec(html)?.[0] ?? "") + (/Boundaries: (?:CBS|Natural Earth)[^<]*/.exec(html) ? `<p class="m">${/Boundaries: (?:CBS|Natural Earth)[^<]*/.exec(html)[0]}</p>` : "");
    const legendOf = (html) => { const l = /<div class="chlegend[\s\S]*?<\/div>/.exec(html)?.[0] ?? ""; return l.split('class="lg"').length > 2 ? l : ""; }; // one series needs no legend
    if (!it.output && ["viz.distribution", "viz.map", "viz.chart", "viz.kanban"].includes(st.module)) {
      let html = "", own = "";
      const drawn = st.params?.[st.module === "viz.map" ? "value" : "column"], drawnAs = st.module === "viz.chart" ? {} : originNames(drawnOrigins(kind, st, drawn), [drawn]);
      if (st.module !== "viz.chart") own = originalsText(drawnAs, [drawn]);
      if (st.module === "viz.distribution") html = distPanel(st, tables, true, drawnAs[drawn]);
      else if (st.module === "viz.map") {
        const t = tables[`${st.id}.map`];
        if (t) { const geo = await loadGeo(...geoOf(st)); html = mapSvg({ ...st, valueName: drawnAs[drawn] }, geo, mapRows(t.rows, st.params), mapClasses(tables[`${st.id}.classes`]?.rows), { at: st.params?.moment ? Moving.lastMoment(t.rows, 4) : null, groups: Moving.mapGroups(t.rows, st.params), file: true }); }
      } else if (st.module === "viz.kanban") {
        if (tables[`${st.id}.board`]) { const m = boardPicture(st, tables), whole = Moving.forFile(boardHTML(m)); parts.push({ caption, svg: whole.slice(whole.indexOf('<div class="kanban"')), legend: "", text: textOf(whole) }); continue; }
      } else {
        const ser = tables[`${st.id}.series`];
        if (ser) { const names = ser.schema.map((f) => f.name), cd = chartData({ columns: names, rows: ser.rows }, tables[`${st.id}.labels`], st.params?.names, seriesNames(kind, st.id, names)); own = originalsText(cd.readable, usedColumns({ x: cd.x, cols: st.params?.primary ?? cd.names.slice(0, 1), params: st.params })); html = isCombo(st.params?.type) ? comboChart(`report:${st.id}:${st.params.type}`, st.params?.title || Charts.autoTitle(st.params, cd), cd, st.params?.primary ?? [], st.params.type, comboParams(st.params)) : (st.params?.primary ?? cd.names.slice(0, 1)).filter((n) => cd.names.includes(n)).map((n) => lineChart(`report:${st.id}:${n}`, cd.title(n), cd.xs, cd.col(n), { type: st.params?.type, look: st.params })).join(""); }
      }
      if (!html || /msg-empty/.test(html)) parts.push({ caption, error: "Run the pipeline first: this step has no result yet." });
      else parts.push({ caption, svg: svgOf(html), legend: legendOf(html), text: [textOf(html), own].filter(Boolean).join(" ") });
      continue;
    }
    const out = it.output || outputsOf(st)[0];
    const tb = tables[`${st.id}.${out}`];
    if (!tb) { parts.push({ caption, error: `No result '${out}' of step '${it.step}' yet: run the pipeline first.` }); continue; }
    parts.push({ caption, table: { columns: tb.schema.map((f) => f.name), rows: tb.rows, num_rows: tb.num_rows ?? tb.rows.length } });
  }
  return parts;
}
// ------------------------------------------------------------ dashboards (viz.dashboard, A19)
S.dashFilter ??= {};
function dashboardStep(step, pipeline = "model") {
  const steps = wfOf(pipeline).steps, s = step ? steps.find((x) => x.id === step) : steps.find((x) => x.module === "viz.dashboard");
  if (!s || s.module !== "viz.dashboard") throw new Error(step ? `'${step}' is not a dashboard step of the ${pipeline} pipeline` : `the ${pipeline} pipeline has no dashboard step; add one with add_step "Make dashboard"`);
  if (!S.results[pipeline]?.tables) throw new Error("run the pipeline first: the dashboard is built from its last run");
  return s;
}
async function dashboardParts(kind, s) {
  const parts = await reportParts(kind, s, S.results[kind]);
  const filters = Object.fromEntries((s.params?.filters ?? []).map((c) => [c, S.dashFilter[`${kind}:${s.id}`]?.[c] ?? ""]));
  return { all: parts, parts: filterParts(parts, filters), filters };
}
async function fillDashboard(kind, s, box) {
  if (!box) return;
  const { all, parts, filters } = await dashboardParts(kind, s);
  const cols = Math.min(3, Math.max(1, Number(s.params?.columns ?? 2)));
  const sel = Object.keys(filters).map((c, i) => { const id = `dashf-${s.id}-${i}`; return `<label for="${id}">${esc(c)}</label><select id="${id}" data-dashf="${esc(c)}"><option value="">all</option>${filterValues(all, c).map((v) => `<option${v === filters[c] ? " selected" : ""}>${esc(v)}</option>`).join("")}</select>`; }).join("");
  box.innerHTML = `${sel ? `<div class="dashfilters small">${sel}</div>` : ""}<div class="dashgrid c${cols}">${parts.map((p, i) => {
    const w = Math.min(cols, Math.max(1, Number(s.params?.items?.[i]?.width ?? 1)));
    return `<figure class="dashitem w${w}">${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ""}${p.legend ?? ""}${p.svg ? `<div class="dashsvg" role="img" aria-label="${esc(p.text ?? p.caption ?? "chart")}">${p.svg}</div>` : ""}${p.text ? `<p class="small muted">${esc(p.text)}</p>` : ""}${p.table ? tableHTML(p.table, 50) : ""}${p.note ? `<p class="small muted">${esc(p.note)}</p>` : ""}${p.error ? `<p class="small status-bad">${esc(p.error)}</p>` : ""}</figure>`;
  }).join("")}</div><p class="small"><button data-dashdl>⇩ Download the dashboard (HTML)</button></p>`;
  box.querySelectorAll("[data-dashf]").forEach((el) => (el.onchange = () => { setDashFilter(kind, s.id, el.dataset.dashf, el.value); fillDashboard(kind, s, box); }));
  box.querySelector("[data-dashdl]").onclick = () => HANDLERS.download_dashboard({ step: s.id, pipeline: kind });
}
function setDashFilter(kind, id, column, value) {
  const k = `${kind}:${id}`;
  S.dashFilter[k] = { ...(S.dashFilter[k] ?? {}), [column]: value ?? "" };
  log("INFO", "dashboard", `${id}: filter ${column} = ${value || "all"}`);
}
// ------------------------------------------------------------ publication page (out.publish, A21)
function publishStep(step, pipeline = "model") {
  const steps = wfOf(pipeline).steps, s = step ? steps.find((x) => x.id === step) : steps.find((x) => x.module === "out.publish");
  if (!s || s.module !== "out.publish") throw new Error(step ? `'${step}' is not a publish step of the ${pipeline} pipeline` : `the ${pipeline} pipeline has no publish step; add one with add_step "Publish model page"`);
  if (!S.results[pipeline]?.tables) throw new Error("run the pipeline first: the page is built from its last run");
  return s;
}
async function buildPublication(kind, s) {
  const parts = (await reportParts(kind, s, S.results[kind])).map((p) => (p.table ? { ...p, fullTable: p.table } : p));
  const meta = { ...reportMeta(kind), description: S.model.description ?? "", tour: (tourOf()?.steps ?? []).map((x) => ({ title: x.title, text: x.text })) };
  const name = `${String(s.params?.title || S.model.id || "results").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "results"}.html`;
  return { name, html: toPublication(filledTexts(s.params), parts, meta), parts, meta };
}
// Which run the figures of a report come from: the last run is always the base run; the scenarios are only compared with it in the notebook.
function runText(kind) {
  const l = kind === "model" ? Object.entries(S.model.scenarios ?? {}).map(([n, s]) => s.title || n) : [];
  return l.length ? `The figures are from the base run, without a scenario. The model also has ${l.length === 1 ? "the scenario" : "the scenarios"} ${l.join(", ")}.` : "";
}
function reportMeta(kind) {
  const m = S.model, wf = wfOf(kind), res = S.results[kind];
  const used = new Set(wf.steps.map((x) => x.params?.data).filter(Boolean));
  return { model: m.title, version: m.version, at: new Date().toLocaleString(), fingerprint: res?.fingerprint ?? res?.report?.fingerprint ?? "", run: runText(kind),
    sources: Object.entries(m.data ?? {}).filter(([n]) => used.has(n)).map(([n, d]) => ({ name: n, title: d.title, source: d.source ?? d.url ?? (d.embedded ? "embedded in the model" : ""), licence: d.licence, attribution: d.attribution, terms: d.licence || adapterOf(d) ? termsText(termsOf(d)) : "" })),
    steps: wf.steps.filter((x) => !["out.report", "out.publish"].includes(x.module)).map((x) => ({ label: stepLabel(x), title: findDef(S.defs, x.module, x.version)?.title ?? x.module })) };
}
async function buildReport(kind, s) {
  const parts = await reportParts(kind, s, S.results[kind]), meta = reportMeta(kind), md = (s.params?.format ?? "html") === "markdown";
  const name = `${String(s.params?.title || S.model.id || "report").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "report"}.${md ? "md" : "html"}`;
  const spec = filledTexts(s.params);
  return { name, md, text: md ? toReportMarkdown(spec, parts, meta) : toReport(spec, parts, meta), markdown: toReportMarkdown(spec, parts, meta), parts };
}
// The texts of a report or a page with their figures filled in (story.js), as in the notebook.
const REPORT_TEXTS = ["title", "question", "conclusions", "caveats", "summary", "uncertainty"];
function filledTexts(params = {}) {
  return { ...params, ...Object.fromEntries(REPORT_TEXTS.filter((k) => typeof params[k] === "string").map((k) => [k, storyUI.fill(params[k])])) };
}
function reportPanel(kind, s, res) {
  const o = res?.tables?.[`${s.id}.outline`];
  if (!o) return `<div class="msg-empty">Run the pipeline to build the report.</div>`;
  return `<ol class="small">${o.rows.map((r) => `<li><b>${esc(r[0])}</b>${r[1] ? ` ${esc(r[1])}` : ""}: ${esc(storyUI.fill(r[2]))}</li>`).join("")}</ol>
    <button data-report="${esc(`${kind}:${s.id}`)}">⇩ Download the report (${(s.params?.format ?? "html") === "markdown" ? "Markdown" : "HTML; print it for a PDF"})</button>
    <div class="small muted">Made in your browser from the last run; nothing was sent anywhere.</div>`;
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest?.("[data-report]");
  if (!b) return;
  const [kind, id] = b.dataset.report.split(":"), s = wfOf(kind).steps.find((x) => x.id === id);
  if (!s) return;
  const r = await buildReport(kind, s);
  download(r.name, r.text, r.md ? "text/markdown" : "text/html");
  log("INFO", "export", `report '${r.name}' downloaded (${r.parts.length} item${r.parts.length === 1 ? "" : "s"})`);
});
// ------------------------------------------------------------ distribution step (viz.distribution, A17)
// One small chart per group, drawn from the step's tables: histogram, box
// plot, density curve or normal Q-Q plot. Each has a text line for screen readers.
function distPanelOf(s, tables, narrow, origins) {
  const col = s.params?.column, names = col ? originNames(origins, [col]) : {};
  return distPanel(s, tables, narrow, names[col]) + originalsLine(names, [col]);
}
function distPanel(s, tables, narrow = true, title = "") {
  const T = (o) => tables?.[`${s.id}.${o}`];
  const box = T("box");
  if (!box) return `<div class="msg-empty">Run the pipeline to see the distribution.</div>`;
  const rowsOf = (t) => { const c = t?.schema.map((f) => f.name) ?? []; return (t?.rows ?? []).map((r) => Object.fromEntries(c.map((n, i) => [n, r[i]]))); };
  const type = s.params?.type ?? "histogram", col = s.params?.column ?? "", W = chartDims(narrower(s.params?.chart_size, narrow), 104).W, H = { 240: 104, 480: 180, 960: 300 }[W], P = { l: 6, r: 6, t: 8, b: 16 };
  const boxes = rowsOf(box), v = (x) => compactVal(x);
  // One scale for all groups, so the charts compare.
  const lo = Math.min(...boxes.map((b) => b.min)), hi = Math.max(...boxes.map((b) => b.max)), dx = rowsOf(T("density")).map((d) => d.x);
  const describe = (b) => `${b.n} values from ${v(b.min)} to ${v(b.max)}; median ${v(b.median)}, middle half between ${v(b.q1)} and ${v(b.q3)}; mean ${v(b.mean)}, sd ${v(b.sd)}${b.outliers ? `; ${b.outliers} outlier${b.outliers > 1 ? "s" : ""}` : ""}.`;
  const axis = (x0, x1, x) => `<line class="base" x1="${P.l}" x2="${W - P.r}" y1="${H - P.b}" y2="${H - P.b}"/><text class="ax" x="${P.l}" y="${H - 3}">${esc(fmtX(x0))}</text><text class="ax" x="${W - P.r}" y="${H - 3}" text-anchor="end">${esc(fmtX(x1))}</text>${x ? "" : ""}`;
  const one = (b) => {
    const g = b.group, name = g ? `${col} · ${g}` : col, mine = (t) => rowsOf(T(t)).filter((r) => (r.group ?? "") === (g ?? ""));
    const self = `data-ckey="${esc(`distribution:${s.id}:${name}`)}" data-group="${esc(g ?? "")}"`, label = title ? (g ? `${title} · ${g}` : title) : name;
    let marks = "", lead = "";
    if (type === "box") {
      const x0 = lo, x1 = hi === lo ? lo + 1 : hi, x = (u) => P.l + ((u - x0) / (x1 - x0)) * (W - P.l - P.r), y = H === 104 ? 46 : H / 2 - 4;
      marks = `<line class="ln" x1="${x(b.lower_whisker)}" x2="${x(b.q1)}" y1="${y}" y2="${y}"/><line class="ln" x1="${x(b.q3)}" x2="${x(b.upper_whisker)}" y1="${y}" y2="${y}"/>
        <rect class="bm" x="${x(b.q1).toFixed(1)}" y="${y - 14}" width="${Math.max(1, x(b.q3) - x(b.q1)).toFixed(1)}" height="28" rx="2"/><line class="med" x1="${x(b.median)}" x2="${x(b.median)}" y1="${y - 14}" y2="${y + 14}"/>
        ${[b.lower_whisker, b.upper_whisker].map((w) => `<line class="ln" x1="${x(w)}" x2="${x(w)}" y1="${y - 7}" y2="${y + 7}"/>`).join("")}
        ${b.min < b.lower_whisker ? `<circle class="dotm" cx="${x(b.min)}" cy="${y}" r="2.5"/>` : ""}${b.max > b.upper_whisker ? `<circle class="dotm" cx="${x(b.max)}" cy="${y}" r="2.5"/>` : ""}` + axis(x0, x1);
      lead = "Box plot";
    } else if (type === "qq") {
      const pts = mine("qq");
      if (!pts.length) return `<div class="secchart" ${self}><div class="mt">${esc(label)}</div><div class="small muted">too few values for a Q-Q plot</div></div>`;
      const all = pts.flatMap((p) => [p.expected, p.observed]), lo = Math.min(...all), hi0 = Math.max(...all), hi = hi0 === lo ? lo + 1 : hi0;
      const x = (u) => P.l + ((u - lo) / (hi - lo)) * (W - P.l - P.r), y = (u) => H - P.b - ((u - lo) / (hi - lo)) * (H - P.t - P.b);
      marks = `<line class="ref" x1="${x(lo)}" y1="${y(lo)}" x2="${x(hi)}" y2="${y(hi)}"/>${pts.map((p) => `<circle class="dotm" cx="${x(p.expected).toFixed(1)}" cy="${y(p.observed).toFixed(1)}" r="2"/>`).join("")}` + axis(lo, hi);
      lead = "Normal Q-Q plot (points on the line: normal)";
    } else {
      const hist = mine("histogram"), dens = mine("density");
      const x0 = type === "density" ? Math.min(...dx) : hist[0]?.lower, x1 = type === "density" ? Math.max(...dx) : hist.at(-1)?.upper;
      const x = (u) => P.l + ((u - x0) / ((x1 - x0) || 1)) * (W - P.l - P.r);
      const top = Math.max(...(type === "density" ? dens.map((d) => d.density) : hist.map((h) => h.density)), 1e-12);
      const y = (u) => H - P.b - (u / top) * (H - P.t - P.b);
      marks = type === "density"
        ? `<path class="ln" d="${dens.map((d, i) => `${i ? "L" : "M"}${x(d.x).toFixed(1)},${y(d.density).toFixed(1)}`).join("")}"/>`
        : hist.map((h) => `<g class="bar"><title>${esc(`${fmtX(h.lower)} to ${fmtX(h.upper)}: ${h.count} (${h.percent.toFixed(1)}%)`)}</title><rect class="bm" x="${(x(h.lower) + 0.5).toFixed(1)}" y="${y(h.density).toFixed(1)}" width="${Math.max(0.5, x(h.upper) - x(h.lower) - 1).toFixed(1)}" height="${(H - P.b - y(h.density)).toFixed(1)}"/></g>`).join("");
      marks += axis(x0, x1);
      if (type === "histogram" && hist.length) { const m = hist.reduce((a, h) => (h.count > a.count ? h : a)); lead = `Histogram; the tallest bar is ${fmtX(m.lower)} to ${fmtX(m.upper)} with ${m.count} values`; }
      else lead = "Density curve";
    }
    const text = `${label}. ${lead}. ${describe(b)}`;
    const zk = `dist:${type}:${name}`;
    return `<div class="secchart" ${self}><div class="mt"><span>${esc(label)}</span>${ZOOM(zk, label)}</div><div class="chtxt"><p>${esc(text)}</p></div>
      <svg viewBox="0 0 ${W} ${H}" class="minisvg distsvg" data-zoomsrc="${esc(zk)}" role="img" aria-label="${esc(text)}">${marks}</svg>
      <div class="small muted">n ${b.n} · median ${esc(v(b.median))} · mean ${esc(v(b.mean))} · sd ${esc(v(b.sd))}</div></div>`;
  };
  return `<div class="${chartsClass(s.params?.chart_size)}">${boxes.map(one).join("")}</div><div class="small muted">The tables behind it (histogram, box, density, qq) are outputs of this step.</div>`;
}
// ------------------------------------------------------------ map step (viz.map, A17)
// A choropleth on the CBS boundaries in app/geo (CC BY 4.0), loaded once per
// level and year. Regions are matched by code, else by name. The text line
// names the classes, the highest and lowest regions and what is missing.
const GEO = new Map(), GEO_HERE = new Map(); // promises, and the boundaries that are here already: a map that follows the time bar draws at once
// countries and states: Natural Earth (public domain), app/geo/country_europe.json, country_world.json or state_<ISO code>.json
const geoOf = (s) => { const level = s.params?.level ?? "municipality"; return [level, level === "country" ? (s.params?.area ?? "europe") : level === "state" ? String(s.params?.country || "US").trim().toUpperCase() : (s.params?.year ?? "2025")]; };
const loadGeo = (level, year) => {
  const k = `${level}_${year}`;
  const get = () => fetch(new URL(`../geo/${k}.json`, import.meta.url)).then((r) => {
    if (!r.ok) throw Object.assign(new Error(level === "state" ? `There are no states or provinces for the country “${year}”. Use a two-letter ISO code, such as US, DE or BR.` : `no boundaries for ${level} ${year}`), { gone: r.status === 404 });
    return r.json();
  }).then((geo) => { GEO_HERE.set(k, geo); return geo; });
  // A connection that drops for a moment: two more tries, after 1 and 3 seconds. A file that does not exist is not asked again.
  const again = (waits) => (e) => { if (e.gone || !waits.length) throw e; return new Promise((ok) => setTimeout(ok, waits[0])).then(get).catch(again(waits.slice(1))); };
  if (!GEO.has(k)) GEO.set(k, get().catch(again([1000, 3000])).catch((e) => { GEO.delete(k); throw e; }));
  return GEO.get(k);
};
// Nine shades in ws.css (.mc0–.mc8; no inline styles under the CSP); n classes spread over them.
const mapColour = (i, n) => `mc${n < 2 ? 4 : Math.round((i * 8) / (n - 1))}`;
// A map of a run as facts for the assistant (read_cell).
function mapFacts(m) {
  const p = m.params ?? {}, rows = mapRows(m.map, p, m.at).filter((r) => Number.isFinite(r.value)).sort((x, y) => y.value - x.value), points = Moving.atPlaces(p), few = (l) => l.map((r) => ({ [points ? "place" : "region"]: r.region, value: r.value, ...(points ? { latitude: r.latitude, longitude: r.longitude } : {}), ...(p.group ? { kind: r.group } : {}), ...(r.label ? { text: Moving.labelLines(r.label).join(", ") } : {}), ...(r.hint ? { more: Moving.labelLines(r.hint).join("; ") } : {}) }));
  const kinds = p.group ? Moving.mapGroups(m.map, p).map((k) => { const l = rows.filter((r) => r.group === k && r.value > 0); return { kind: k, regions: l.length, total: l.reduce((a, r) => a + r.value, 0) }; }) : null;
  return { step: m.step, title: m.title, value: p.value ?? null, level: p.level ?? "municipality", area: p.level === "country" ? p.area ?? "europe" : p.level === "state" ? p.country ?? "US" : "netherlands", ...(p.show === "circles" || points ? { shown_as: points ? "circles at their latitude and longitude" : "circles" } : {}), ...(p.moment ? { moment: m.at ?? Moving.lastMoment(m.map, 4) } : {}),
    ...(points ? { places: rows.reduce((a, r) => a + r.places, 0) } : { regions: new Set(rows.map((r) => r.region)).size }), ...(kinds ? { kinds } : {}), classes: mapClasses(m.classes).map((k) => ({ from: k.lower, to: k.upper, [p.moment ? "values" : "regions"]: k.n })), highest: few(rows.slice(0, 5)), lowest: few(rows.slice(-5).reverse()) };
}
// A picture of a cell as it stands now: with its whole table when that is here (the run on show, or the
// one with the choices of the reader), at the moment of the time bar. A cell itself keeps only the last moment.
// atEnd: on the overview, which has no time bar, the last moment; the first one is often still empty (2026-12-30).
function pictureNow(c, m, atEnd = false) {
  const at = m.params?.moment && !atEnd ? storyUI.chosen(m.params.moment) : null, res = S.results[c.pipeline ?? "model"], mine = c.pipeline === "analysis" ? null : storyUI.choiceTables();
  const live = mine ?? (res?.tables && (res.fingerprint ?? res.report?.fingerprint ?? "") === c.fingerprint ? res.tables : null), t = (o) => live?.[`${m.step}.${o}`];
  if (m.board) return t("board") ? { ...m, board: t("board"), counts: t("counts"), at, mine: !!mine } : m;
  return t("map") ? { ...m, map: t("map").rows, classes: t("classes")?.rows ?? m.classes, at, mine: !!mine } : m;
}
const boardOf = (m) => Moving.boardAt(m.board, m.counts, m.params, m.at ?? null);
const boardHTML = (m) => Moving.boardHTML(boardOf(m), m.params, { esc, money: (v) => compactVal(v) });
const boardPicture = (s, tables, at = null) => ({ step: s.id, params: s.params ?? {}, board: tables[`${s.id}.board`], counts: tables[`${s.id}.counts`], at });
const boardPanel = (s, tables) => (tables?.[`${s.id}.board`] ? `${s.params?.heading ? `<div class="small"><b>${esc(s.params.heading)}</b></div>` : ""}${boardHTML(boardPicture(s, tables, s.params?.moment ? storyUI.chosen(s.params.moment) : null))}` : `<div class="msg-empty">Run the pipeline to see the board.</div>`);
const pictureFacts = (c) => { const now = (c.maps ?? []).map((m) => pictureNow(c, m)); return { maps: now.filter((m) => !m.board).map(mapFacts), boards: now.filter((m) => m.board).map((m) => ({ step: m.step, title: m.title, ...Moving.boardFacts(boardOf(m), m.params) })) }; };
// The rows of the map table that hold at a moment (null: the last one), with their kind when the map has circles per kind.
const mapRows = (rows, params = {}, at = null) => { const { group: g, label: l, hint: h, place: q } = Moving.mapPlaces(params); return Moving.mapAt(rows, params, at).map((r) => ({ region: r[0], value: r[1], cls: Number(r[2]), label: r[3], group: g < 0 ? "" : String(r[g] ?? ""), label: l < 0 ? "" : String(r[l] ?? ""), hint: h < 0 ? "" : String(r[h] ?? ""), ...(q < 0 ? {} : { latitude: r[q], longitude: r[q + 1], places: r[q + 2] }) })); };
const mapClasses = (rows) => (rows ?? []).map((r) => ({ cls: Number(r[0]), lower: r[1], upper: r[2], n: Number(r[3]) }));
const namedMap = (s, origins) => { const v = s.params?.value, name = v ? originNames(origins, [v])[v] : null; return name ? { ...s, valueName: name } : s; };
function mapPanel(s, tables, zoomKey = "", at = s.params?.moment ? storyUI.chosen(s.params.moment) : null) {
  const t = tables?.[`${s.id}.map`], c = tables?.[`${s.id}.classes`];
  if (!t) return `<div class="msg-empty">Run the pipeline to see the map.</div>`;
  const [level, year] = geoOf(s);
  const id = `map-${s.id}-${Math.random().toString(36).slice(2, 8)}`;
  const rows = mapRows(t.rows, s.params, at), classes = mapClasses(c?.rows), more = { at, groups: Moving.mapGroups(t.rows, s.params) };
  const here = GEO_HERE.get(`${level}_${year}`);
  if (here) return `<div class="mapbox">${mapSvg(s, here, rows, classes, { ...more, zoomKey })}</div>`;
  loadGeo(level, year).then((geo) => {
    const box = document.getElementById(id);
    if (!box) return;
    box.innerHTML = mapSvg(s, geo, rows, classes, { ...more, zoomKey });
  }, (e) => { const box = document.getElementById(id); if (box) box.innerHTML = `<div class="errs">${esc(e.message)}</div>`; });
  return `<div class="mapbox" id="${id}"><div class="small muted">Loading the ${level === "country" ? `countries of ${esc(year === "world" ? "the world" : "Europe")}` : level === "state" ? "states or provinces" : `${esc(level)} boundaries of ${esc(year)}`}…</div></div>`;
}
const mapZoom = createMapZoom({ esc, model: () => S.model?.title ?? "", say: announce });
// zoomKey: ⤢ finds the map by this key.
function mapSvg(s, geo, rows, classes, { at = null, groups = [], zoomKey = "", file = false } = {}) {
  if (Moving.atPlaces(s.params) && !Moving.canPlace(geo)) return `<div class="errs">A map of states or provinces has no places by latitude and longitude. Choose country, or an area of the Netherlands.</div>`;
  const points = Moving.atPlaces(s.params), round = points || s.params?.show === "circles", timed = !!s.params?.moment;
  // a country is found by its ISO code, its alpha-2 code, its Eurostat code (EL, UK) or a name
  const byCode = new Map(geo.regions.flatMap((g) => [[g.code, g], ...(g.alias ?? []).filter((a) => a.length <= 3).map((a) => [a.toUpperCase(), g])]));
  const byName = new Map(geo.regions.flatMap((g) => [[g.name.toLowerCase(), g], ...(g.alias ?? []).filter((a) => a.length > 3).map((a) => [a.toLowerCase(), g])]));
  const find = (x) => byCode.get(x) ?? byCode.get(String(x).toUpperCase()) ?? byName.get(String(x).toLowerCase());
  const n = Math.max(1, classes.length), val = new Map(), unknown = [];
  if (!points) for (const r of rows) { const g = find(r.region); if (g) val.set(g.code, [...(val.get(g.code) ?? []), r]); else if (!unknown.includes(r.region)) unknown.push(r.region); }
  const kind = (g) => (groups.length ? `mg${Math.max(0, groups.indexOf(g)) % 6}` : "mg1"), told = (r) => `${r.group ? `${r.group}: ` : ""}${compactVal(r.value)}`;
  const short = (v) => compactVal(v).replace(/(\.\d*?)0+(?=\D*$)/, "$1").replace(/\.(?=\D*$)/, ""); // 6.00 is 6
  const even = s.params?.sizes === "even", low = classes.length ? Math.min(...classes.map((k) => k.lower)) : 0, top = (classes.length ? Math.max(...classes.map((k) => k.upper), even ? low : 0) : 0) || (even ? 0 : 1), { radius, full: R } = Moving.radiusOf(s.params ?? {}, low, top, geo.width);
  const spots = points ? Moving.placed(rows, geo, radius) : null;
  const dots = spots ? spots.dots : round ? Moving.circles(geo.regions.filter((g) => val.has(g.code)).map((g) => ({ region: g, values: val.get(g.code) })), radius) : [], size = geo.width * 0.0155;
  // The hint: of the browser in a file, of the page (hint.js) here, where a film draws the map anew.
  const hint = (lines) => (file ? ["", `<title>${esc(lines.join("\n"))}</title>`] : [` data-hint="${esc(lines.join("\n"))}"`, ""]), when = timed && at !== null ? [`As it was on ${Moving.whenText(at)}`] : [];
  const paths = geo.regions.map((g) => { const r = val.get(g.code), [attr, inner] = hint([`${g.name}${r || points ? "" : ": no value"}`, ...(r ?? []).flatMap((x) => [told(x), ...Moving.labelLines(x.label), ...Moving.labelLines(x.hint)]), ...(r ? when : [])]);
    return `<path d="${g.d}" class="reg ${r && !round ? mapColour(r[0].cls - 1, n) : "none"}"${attr}>${inner}</path>`; }).join("")
    + (geo.frames ?? []).map(([x, y, w, h]) => `<rect class="mapframe" x="${x}" y="${y}" width="${w}" height="${h}"/>`).join("")
    + dots.map((o) => { const [attr, inner] = hint([o.region.name || "no name", points ? `${s.valueName ?? s.params?.value}: ${o.group ? `${o.group}, ` : ""}${short(o.value)}` : told(o), ...(o.places > 1 ? [`and ${compactVal(o.places - 1)} more on this spot, with the same or a lower value`] : []), ...Moving.labelLines(o.label), ...Moving.labelLines(o.hint), ...when]);
      return `<circle class="mapdot ${kind(o.group)}" cx="${o.x.toFixed(1)}" cy="${o.y.toFixed(1)}" r="${o.r.toFixed(1)}"${attr}>${inner}</circle>`; }).join("");
  const texts = !s.params?.label ? [] : round ? dots : geo.regions.filter((g) => val.get(g.code)?.[0].label).map((g) => { const [x, y] = Moving.centreOf(g); return { x, y, label: val.get(g.code)[0].label }; });
  const matched = (points ? dots.slice() : [...val.values()].flat()).sort((a, b) => b.value - a.value), nameOf = (r) => `${points ? r.region.name || "no name" : find(r.region).name}${r.group ? ` (${r.group})` : ""}`;
  const what = s.valueName ?? s.params?.value ?? "value", lvl = { municipality: "municipality", province: "province", corop: "COROP area", country: "country", state: "state or province" }[geo.level] ?? geo.level;
  const missing = geo.regions.length - val.size, many = dots.reduce((a, o) => a + (o.places ?? 1), 0);
  const text = `Map of ${what} by ${points ? "place" : lvl}, ${geo.level === "country" ? `${geo.area === "world" ? "the world" : "Europe"} (Natural Earth)` : geo.level === "state" ? `${geo.country} (Natural Earth)` : `boundaries of ${geo.year}`}${timed && at !== null ? `, ${Moving.whenText(at)}` : ""}: ${round ? (groups.length ? groups.map((g) => { const l = matched.filter((r) => r.group === g && r.value > 0); return `${g}: ${l.length} circle${l.length === 1 ? "" : "s"}, together ${compactVal(l.reduce((t, r) => t + r.value, 0))}`; }).join("; ") : `${points ? `${compactVal(many)} place${many === 1 ? "" : "s"} in ${dots.length}` : matched.filter((r) => radius(r.value) > 0).length} circles ${even ? `that are wider for a higher value, from ${short(low)} to ${short(top)}` : "whose area follows the value"}`) : `${n} classes, ${classes.map((k) => `${compactVal(k.lower)} to ${compactVal(k.upper)}${timed ? "" : ` (${k.n})`}`).join(", ")}`}. `
    + (matched.length ? `Highest: ${matched.slice(0, 3).map((r) => `${nameOf(r)} ${compactVal(r.value)}`).join(", ")}. ${round ? "" : `Lowest: ${matched.slice(-3).reverse().map((r) => `${nameOf(r)} ${compactVal(r.value)}`).join(", ")}. `}` : "")
    + (missing && !round ? `${missing} ${missing > 1 ? geo.level === "state" ? "states or provinces" : `${lvl.replace(/y$/, "ie")}s` : lvl} without a value. ` : "") + (unknown.length ? `${unknown.length} region${unknown.length > 1 ? "s" : ""} in the data not on this map: ${unknown.slice(0, 5).join(", ")}${unknown.length > 5 ? "…" : ""}.` : "") + (spots?.outside ? `${compactVal(spots.outside)} place${spots.outside > 1 ? "s lie" : " lies"} outside this map.` : "");
  const sized = (v) => `<span class="lg"><svg class="mapsizes" viewBox="0 0 ${(2 * radius(v) + 4).toFixed(1)} ${(2 * R + 4).toFixed(1)}" aria-hidden="true"><circle cx="${(radius(v) + 2).toFixed(1)}" cy="${(R + 2).toFixed(1)}" r="${radius(v).toFixed(1)}"/></svg>${esc(short(v))}</span>`;
  const legend = round ? (groups.length ? groups.map((g) => `<span class="lg"><i class="dot ${kind(g)}"></i>${esc(g)} <span class="muted">(${compactVal(matched.filter((r) => r.group === g).reduce((t, r) => t + r.value, 0))})</span></span>`).join("") : "")
    + (even ? [...new Set([low, ...Charts.ticks(low, top, 4).filter((v) => v > low && v < top), top])].map(sized).join("") : `<span class="lg"><svg class="mapsizes" viewBox="0 0 ${Math.ceil(4 * R)} ${Math.ceil(2 * R)}" aria-hidden="true"><circle cx="${(R / 2).toFixed(1)}" cy="${(1.5 * R).toFixed(1)}" r="${(R / 2 - 1).toFixed(1)}"/><circle cx="${(2.3 * R).toFixed(1)}" cy="${R.toFixed(1)}" r="${(R - 1).toFixed(1)}"/></svg>${esc(`${compactVal(top / 4)} and ${compactVal(top)}`)}</span>`)
    : classes.map((k, i) => `<span class="lg"><i class="${mapColour(i, n)}"></i>${esc(`${compactVal(k.lower)} – ${compactVal(k.upper)}`)} ${timed ? "" : `<span class="muted">(${k.n})</span>`}</span>`).join("");
  const base = [0, spots?.top ?? 0, geo.width, spots?.height ?? geo.height], attrs = `class="mapsvg${spots ? " places" : ""}"${zoomKey ? ` data-zoomsrc="${esc(zoomKey)}"` : ""} role="img" aria-label="${esc(text)}"`;
  return `${s.params?.title ? `<div class="small"><b>${esc(s.params.title)}</b></div>` : ""}<div class="chtxt"><p>${esc(text)}</p></div>
    ${file ? `<svg viewBox="${base.join(" ")}" ${attrs}>${paths}${labelsHTML(texts, { ...geo, size }, 1, esc)}</svg>` : mapZoom.picture(zoomKey || s.id, { geo, base, dots, texts, size, step: s.id, title: s.title || s.params?.title || "" }, attrs, paths)}
    <div class="maplegend small">${legend}${round ? "" : `<span class="lg"><i class="none"></i>no value</span>`}</div>
    ${unknown.length ? `<div class="small warn">Not on the ${esc(geo.level === "country" ? (geo.area === "world" ? "world" : "Europe") : geo.level === "state" ? geo.country : String(geo.year))} map: ${esc(unknown.slice(0, 8).join(", "))}${unknown.length > 8 ? "…" : ""}. ${geo.level === "country" ? "Use ISO codes (NL, NLD) or English names; EU, EA and other aggregates are not countries." : geo.level === "state" ? "Use codes (US-TX or TX) or names." : "Check the year of the boundaries."}</div>` : ""}
    ${s.valueName ? originalsLine({ [s.params.value]: s.valueName }, [s.params.value]) : ""}<div class="small muted">${esc(geo.attribution)}</div>`;
}
// ------------------------------------------------------------ chart step (viz.chart)
// Small multiples: one line per chart, so no legend; the title names it and the
// last value is written at the end. Hover shows the value at that x (crosshair).
const CHARTS = new Map(); // chart key -> {xs, ys, title}; with scenarios under "cmp:<key>"
const zoomDataOf = (svg) => (svg.classList.contains("cmp") ? CHARTS.get(`cmp:${svg.dataset.chart}`) : null) ?? CHARTS.get(svg.dataset.chart);
const ZOOM = (key, title) => `<button class="zoombtn" data-zoom="${esc(key)}" title="Show full size (Esc closes)" aria-label="Show ${esc(String(title).replace(/^★ /, ""))} full size">⤢</button>`;
function lineChart(key, title, xs, ys, { tools = "", type = "line", xName = "", size = "", look = {}, name = String(key).split(":").at(-1) } = {}) {
  if (S.model && String(key).split(":").at(-1) === mainVariable()?.name && !String(title).startsWith("★")) title = `★ ${title}`; // the main chart (assistant.main_variable)
  tools = `${tools}${ZOOM(key, title)}`;
  const own = Charts.colourMap(look.colours).get(name), kc = own === undefined ? "" : ` ks${own}`; // an own colour (owner, 2026-12-23)
  if (type === "bar") return barChart(key, title, xs, ys, { tools, size, kc });
  const { W, H, P, big } = chartDims(size, 84);
  const rawXs = xs, date = Charts.dateAxis(xs), fx = date?.fmt ?? fmtX; // dates stand on a time axis
  if (date) xs = date.nums;
  else if (xs.some((v) => typeof v === "string" && v !== "")) return `<div class="secchart" data-ckey="${esc(key)}"><div class="mt">${esc(title)}${tools}</div><div class="small muted">${esc(Charts.TEXT_ON_AXIS)}</div></div>`;
  const pts = xs.map((x, i) => [x, ys[i]]).filter((p) => p[1] !== null && Number.isFinite(p[1]));
  if (!pts.length) return `<div class="secchart" data-ckey="${esc(key)}"><div class="mt">${esc(title)}${tools}</div><div class="small muted">no values</div></div>`;
  const scatter = type === "scatter";
  const xv = pts.map((p) => p[0]).filter(Number.isFinite);
  const x0 = scatter ? Math.min(...xv) : xs[0], x1raw = scatter ? Math.max(...xv) : xs.at(-1), x1 = x1raw === x0 ? x0 + 1 : x1raw;
  const low = Math.min(...pts.map((p) => p[1])), fit = look.axis_start === "data";
  let lo = fit ? low : Math.min(0, low), hi = Math.max(...pts.map((p) => p[1]));
  if (hi === lo) hi = lo + 1;
  if (fit) lo -= (hi - lo) * 0.05;
  hi += (hi - lo) * 0.08;
  const x = (v) => P.l + ((v - x0) / (x1 - x0)) * (W - P.l - P.r), y = (v) => H - P.b - ((v - lo) / (hi - lo)) * (H - P.t - P.b);
  const stepped = type === "step", area = type === "area";
  const d = pts.map((p, i) => (!i ? `M${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}` : stepped ? `H${x(p[0]).toFixed(1)}V${y(p[1]).toFixed(1)}` : `L${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`)).join("");
  const last = pts.at(-1);
  CHARTS.set(key, { pts, x0, x1, lo, hi, W, H, P, title, scatter, xName, xs, stepped, area, date, kc });
  if (CHARTS.size > 600) CHARTS.delete(CHARTS.keys().next().value);
  const lastText = scatter ? `${pts.length} points` : `${compactVal(last[1])} ${Charts.onOrIn(fx(last[0]))}`;
  const marks = scatter ? pts.map((p) => `<circle class="dotm${kc}" cx="${x(p[0]).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="2.5"/>`).join("")
    : `${area ? `<path class="areafill${kc}" d="${d}V${y(Math.max(lo, 0)).toFixed(1)}H${x(pts[0][0]).toFixed(1)}Z"/>` : ""}<path class="ln${kc}" d="${d}"/><circle class="end${kc}" cx="${x(last[0]).toFixed(1)}" cy="${y(last[1]).toFixed(1)}" r="3"/>`;
  return `<div class="secchart"><div class="mt"><span>${esc(title)}</span>${tools}</div>${chartTextBlock(title, rawXs, [{ name: title, ys }])}
    <svg viewBox="0 0 ${W} ${H}" class="minisvg chartsvg" data-chart="${esc(key)}" role="img" aria-label="${esc(seriesText(title, date ? pts.map((p) => [fx(p[0]), p[1]]) : pts))}">
      ${big ? yGrid(lo, hi, y, W, P) : ""}${timeLine(x, x0, x1, P, H, date)}<line class="base" x1="${P.l}" x2="${W - P.r}" y1="${H - P.b}" y2="${H - P.b}"/>
      ${marks}
      <line class="cross hidden" x1="0" x2="0" y1="${P.t - 4}" y2="${H - P.b}"/><circle class="hov hidden" r="3.5"/>
      <text class="ax" x="${P.l}" y="${H - 2}">${esc(fx(x0))}</text><text class="ax" x="${W - P.r}" y="${H - 2}" text-anchor="end">${esc(fx(x1))}</text>
      <text class="val" x="${W - P.r}" y="12" text-anchor="end" data-last="${esc(lastText)}">${esc(lastText)}</text></svg></div>`;
}

// One chart of several columns (charts.js): lines, stacked bars and areas, band, bubble,
// combo, radar, pie, doughnut, polar, heatmap, pyramid, waterfall (owner, 2026-12-20).
// cd: chartData of the series table; names: the shown columns; params: the chart step's.
// The chosen moment of the time bar while the charts of the story are drawn (ADR-0041), else null.
let MARK = null;
function timeLine(x, x0, x1, P, H, date) {
  const v = MARK === null ? null : date ? Charts.dayOf(String(MARK)) : Number(MARK);
  return v !== null && v >= x0 && v <= x1 ? `<line class="tmark" x1="${x(v).toFixed(1)}" x2="${x(v).toFixed(1)}" y1="${P.t}" y2="${H - P.b}"/>` : "";
}
function comboChart(key, title, cd, names, type, params = {}, { tools = "" } = {}) {
  const shown = Charts.columnsFor(type, cd.names, names.filter((n) => cd.names.includes(n)));
  const series = shown.map((n) => ({ name: n, title: cd.title(n), ys: cd.col(n) }));
  const r = Charts.render(type, { x: cd.x, xs: cd.xs, series, params, readable: cd.readable, col: (n) => cd.col(n), has: (n) => cd.names.includes(n), at: params.moment ? storyUI.chosen(params.moment) : null, mark: MARK });
  if (r.moment) title = `${title}, ${r.moment}`;
  const head = `<div class="mt"><span>${esc(title)}</span>${tools}${r.svg ? ZOOM(key, title) : ""}</div>`;
  if (!r.svg) return `<div class="secchart wide" data-ckey="${esc(key)}">${head}<div class="small muted">${esc(r.text)}</div></div>`;
  const svg = r.svg.replace('<svg ', `<svg data-zoomsrc="${esc(key)}" aria-label="${esc(r.text)}" `);
  return `<div class="secchart wide" data-type="${esc(type)}" data-ckey="${esc(key)}">${head}${r.legend}<div class="chtxt"><p>${esc(r.text)}</p></div>${series.length ? chartTextBlock(title, r.xs ?? cd.xs, (r.series ?? series).map((s) => ({ name: s.title, ys: s.ys }))).replace('<div class="chtxt">', '<div class="chtxt tbl">') : ""}${svg}</div>`;
}
// The params of a chart step that a combined chart reads.
// What only the page reads: how a chart looks (owner, 2026-12-23).
const LOOK_KEYS = ["names", "colours", "legend", "axis_start"];
const comboParams = (p = {}) => Object.fromEntries(["moment", "outline", "y2", "bars", "low", "high", "size", "total", "per", "calc", ...LOOK_KEYS].filter((k) => p[k] !== undefined && p[k] !== "").map((k) => [k, p[k]]));
const isCombo = (type) => !!type && !Charts.SMALL.has(type);

// ------------------------------------------------------------ a chart full size (owner, 2026-12-19)
// ⤢ on a chart opens it large in a dialog: axes with values, gridlines, the axis names
// and a legend; hover shows the value as on the small chart. Esc or ✕ closes it and the
// focus goes back to the ⤢. A chart drawn otherwise (bars, scenarios) is shown enlarged.
const niceTicks = (lo, hi, n = 5) => {
  const raw = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(raw || 1)), step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw) ?? raw;
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Number(v.toPrecision(12)));
  return out;
};
function bigChartSVG(key, c) {
  const W = 960, H = 520, P = { l: 72, r: 28, t: 24, b: 56 };
  const numX = c.pts.every((p) => Number.isFinite(p[0]));
  const x = (v) => P.l + ((v - c.x0) / (c.x1 - c.x0)) * (W - P.l - P.r), y = (v) => H - P.b - ((v - c.lo) / (c.hi - c.lo)) * (H - P.t - P.b);
  const yt = niceTicks(c.lo, c.hi), fx = c.date?.fmt ?? fmtX,
    xt = c.date ? c.date.ticks(c.x0, c.x1, 8) : numX ? niceTicks(c.x0, c.x1, 8).filter((v) => v >= c.x0 && v <= c.x1).map((v) => ({ v, text: fmtX(v) })) : [];
  CHARTS.set(`zoom:${key}`, { ...c, W, H, P });
  const name = String(c.title).replace(/^★ /, "");
  const dOf = (pts) => pts.map((p, i) => (!i ? `M${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}` : c.stepped ? `H${x(p[0]).toFixed(1)}V${y(p[1]).toFixed(1)}` : `L${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`)).join("");
  const line = (pts, cls = "ln", dash = "") => `${c.area && cls === "ln" && pts.length ? `<path class="areafill${c.kc ?? ""}" d="${dOf(pts)}V${y(Math.max(c.lo, 0)).toFixed(1)}H${x(pts[0][0]).toFixed(1)}Z"/>` : ""}<path class="${cls}${cls === "ln" ? c.kc ?? "" : ""}" ${dash ? `stroke-dasharray="${dash}"` : ""} d="${dOf(pts)}"/>`;
  const marks = c.scatter ? c.pts.map((p) => `<circle class="dotm${c.kc ?? ""}" cx="${x(p[0]).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="4"/>`).join("")
    : c.series?.length > 1 ? c.series.map((s, k) => (s.pts.length ? line(s.pts, `ln sc${k}`, SC_DASH[k] ? SC_DASH[k].split(" ").map((v) => v * 2).join(" ") : "") : "")).join("")
    : line(c.pts);
  return `<svg viewBox="0 0 ${W} ${H}" class="minisvg bigsvg chartsvg${c.series?.length > 1 ? " cmp" : ""}" data-chart="${esc(`zoom:${key}`)}" role="img" aria-label="${esc(seriesText(name, c.date ? c.pts.map((p) => [fx(p[0]), p[1]]) : c.pts))}">
    ${yt.map((v) => `<line class="grid" x1="${P.l}" x2="${W - P.r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="axl" x="${P.l - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${esc(v === 0 ? "0" : compactVal(v))}</text>`).join("")}
    ${xt.map(({ v, text }) => `<line class="tick" x1="${x(v).toFixed(1)}" x2="${x(v).toFixed(1)}" y1="${H - P.b}" y2="${H - P.b + 5}"/><text class="axl" x="${x(v).toFixed(1)}" y="${H - P.b + 20}" text-anchor="middle">${esc(text)}</text>`).join("")}
    <line class="base" x1="${P.l}" x2="${W - P.r}" y1="${H - P.b}" y2="${H - P.b}"/><line class="base" x1="${P.l}" x2="${P.l}" y1="${P.t}" y2="${H - P.b}"/>
    ${marks}
    <line class="cross hidden" x1="0" x2="0" y1="${P.t}" y2="${H - P.b}"/><circle class="hov hidden" r="5"/>
    <text class="axn" x="${(P.l + W - P.r) / 2}" y="${H - 10}" text-anchor="middle">${esc(c.xName || "")}</text>
    <text class="axn" transform="translate(16 ${(P.t + H - P.b) / 2}) rotate(-90)" text-anchor="middle">${esc(name)}</text>
    <text class="val" x="${W - P.r}" y="16" text-anchor="end" data-last="${esc(c.scatter ? `${c.pts.length} points` : `${compactVal(c.pts.at(-1)[1])} ${c.date ? Charts.onOrIn(fx(c.pts.at(-1)[0])) : `at ${fmtX(c.pts.at(-1)[0])}`}`)}">${esc(c.scatter ? `${c.pts.length} points` : `${compactVal(c.pts.at(-1)[1])} ${c.date ? Charts.onOrIn(fx(c.pts.at(-1)[0])) : `at ${fmtX(c.pts.at(-1)[0])}`}`)}</text></svg>`;
}
let zoomFrom = null;
function openChartZoom(key, from = null) {
  // Every chart has a ⤢ (owner, 2026-12-19): charts without hover data (distributions) are zoomed as a copy.
  // The same chart can stand on two pages: the one of the ⤢, else the one you see, else the last.
  const own = `svg.chartsvg[data-chart="${CSS.escape(key)}"], svg[data-zoomsrc="${CSS.escape(key)}"]`, all = [...document.querySelectorAll(own)];
  const src = from?.closest(".secchart")?.querySelector(own) ?? all.findLast((x) => x.getClientRects().length) ?? all.at(-1);
  const box = src?.closest(".secchart"), c = src ? zoomDataOf(src) : CHARTS.get(key) ?? CHARTS.get(`cmp:${key}`);
  if (!box && !c) return null;
  let d = $("chartzoom");
  if (!d) {
    d = document.createElement("dialog");
    d.id = "chartzoom"; d.className = "chartzoom"; d.setAttribute("aria-labelledby", "cz-title");
    d.innerHTML = `<div class="czh"><h2 id="cz-title"></h2><button class="czx" aria-label="Close the full-size chart (Esc)" title="Close (Esc)">✕</button></div><div class="czb"></div>`;
    document.body.appendChild(d);
    d.querySelector(".czx").onclick = () => d.close();
    d.addEventListener("click", (e) => { if (e.target === d) d.close(); }); // a click beside the chart
    d.addEventListener("close", () => { CHARTS.delete(`zoom:${d.dataset.key}`); zoomFrom?.focus?.(); zoomFrom = null; });
  }
  const title = String(c?.title ?? box?.querySelector(".mt span")?.textContent ?? key).replace(/^★ /, "");
  d.dataset.key = key;
  d.querySelector("#cz-title").textContent = title;
  const legend = c?.series?.length > 1
    ? `<div class="czlegend small">${c.series.map((s, k) => `<span class="lg"><svg width="26" height="8" aria-hidden="true"><line class="sc${k}" x1="1" x2="25" y1="4" y2="4" stroke-width="2.5" ${SC_DASH[k] ? `stroke-dasharray="${SC_DASH[k]}"` : ""}/></svg>${esc(s.name)}</span>`).join("")}</div>`
    : `<div class="czlegend small"><span class="lg"><i class="${c?.scatter ? "dot" : "line"}"></i>${esc(title)}</span>${c?.xName ? `<span class="muted">against ${esc(c.xName)}</span>` : ""}</div>`;
  const big = c?.pts?.length ? bigChartSVG(key, c) : (() => { const k = src?.cloneNode(true); if (!k) return ""; k.classList.add("bigclone"); k.removeAttribute("data-chart"); k.classList.remove("chartsvg"); return mapZoom.wrap(k); })();
  const text = box?.querySelector(".chtxt")?.outerHTML ?? "";
  const source = (box?.closest(".chcell") ?? box?.parentElement?.parentElement)?.querySelector(".chartsrc")?.outerHTML ?? "";
  let orig = box?.closest(".chcell")?.querySelector(".chartorig") ?? null; // of the charts this one stands with
  for (let e = box?.parentElement?.nextElementSibling; e && !orig && !e.matches(".charts"); e = e.nextElementSibling) if (e.matches(".chartorig")) orig = e;
  d.querySelector(".czb").innerHTML = `${legend}${big}${text}${orig?.outerHTML ?? ""}${source}`;
  zoomFrom = from ?? document.activeElement;
  if (!d.open) d.showModal();
  d.querySelector(".czx").focus();
  log("INFO", "chart", `showing ${title} full size`);
  return { opened: true, chart: title, key };
}
document.addEventListener("click", (e) => {
  const b = e.target.closest?.("[data-zoom]");
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  openChartZoom(b.dataset.zoom, b);
});
const fmtX = (v) => (typeof v !== "number" ? (typeof v === "string" && v.includes("-") && Charts.dayOf(v) !== null ? Charts.dateText(v) : String(v ?? "")) : Number.isInteger(v) ? String(v) : Math.abs(v) >= 100 ? v.toFixed(0) : String(Math.round(v * 100) / 100));
document.addEventListener("mousemove", (e) => {
  const svg = e.target.closest?.("svg.chartsvg");
  document.querySelectorAll("svg.chartsvg.hovering").forEach((o) => { if (o !== svg) chartHover(o, null); });
  if (svg) chartHover(svg, e);
});
function chartHover(svg, e) {
  const c = zoomDataOf(svg), val = svg.querySelector("text.val"), cross = svg.querySelector(".cross"), dot = svg.querySelector(".hov");
  if (!c || !e) { svg.classList.remove("hovering"); cross?.classList.add("hidden"); dot?.classList.add("hidden"); if (val) val.textContent = val.dataset.last; return; }
  const r = svg.getBoundingClientRect(), vx = ((e.clientX - r.left) / r.width) * c.W;
  const xv = c.x0 + ((vx - c.P.l) / (c.W - c.P.l - c.P.r)) * (c.x1 - c.x0);
  let best = c.pts[0];
  for (const p of c.pts) if (Math.abs(p[0] - xv) < Math.abs(best[0] - xv)) best = p;
  const px = c.P.l + ((best[0] - c.x0) / (c.x1 - c.x0)) * (c.W - c.P.l - c.P.r), py = c.H - c.P.b - ((best[1] - c.lo) / (c.hi - c.lo)) * (c.H - c.P.t - c.P.b);
  svg.classList.add("hovering");
  cross.setAttribute("x1", px); cross.setAttribute("x2", px); cross.classList.remove("hidden");
  dot.setAttribute("cx", px); dot.setAttribute("cy", py); dot.classList.remove("hidden");
  const fx = c.date?.fmt ?? fmtX;
  val.textContent = c.scatter ? `${c.date ? "" : "x "}${fx(best[0])}: ${compactVal(best[1])}` : `${compactVal(best[1])} ${Charts.onOrIn(fx(best[0]))}`;
}
const barVal = (v) => (Math.abs(v) >= 1e4 ? compact(v) : String(Number(v.toPrecision(3))));
// One bar per row (A6): horizontal, so names stay readable; the bars start at
// zero, the value is written at the end of each bar, hover shows the row.
function barChart(key, title, xs, ys, { tools = "", size = "", kc = "" } = {}) {
  const MAX = 30;
  const all = xs.map((x, i) => [x, ys[i]]).filter((p) => p[1] !== null && Number.isFinite(p[1]));
  if (!all.length) return `<div class="secchart" data-ckey="${esc(key)}"><div class="mt">${esc(title)}${tools}</div><div class="small muted">no values</div></div>`;
  const pts = all.slice(0, MAX), row = 15, W = chartDims(size, 84).W, L = W === 240 ? 78 : 160, R = 44, T = 4, H = T + pts.length * row + 4;
  const lo = Math.min(0, ...pts.map((p) => p[1])), hi0 = Math.max(0, ...pts.map((p) => p[1])), hi = hi0 === lo ? lo + 1 : hi0;
  const x = (v) => L + ((v - lo) / (hi - lo)) * (W - L - R);
  const cut = (t) => { const s = fmtX(t); return s.length > (W === 240 ? 13 : 28) ? s.slice(0, W === 240 ? 12 : 27) + "…" : s; };
  const bars = pts.map((p, i) => {
    const y0 = T + i * row, a = x(Math.min(0, p[1])), b = x(Math.max(0, p[1])), w = Math.max(1, b - a);
    return `<g class="bar"><title>${esc(`${fmtX(p[0])}: ${barVal(p[1])}`)}</title><rect class="hit" x="0" y="${y0}" width="${W}" height="${row}"/>
      <text class="ax" x="${L - 4}" y="${y0 + 11}" text-anchor="end">${esc(cut(p[0]))}</text>
      <rect class="bm${kc}" x="${a.toFixed(1)}" y="${y0 + 2}" width="${w.toFixed(1)}" height="${row - 4}" rx="2"/>
      <text class="val" x="${(b + 3).toFixed(1)}" y="${y0 + 11}">${esc(barVal(p[1]))}</text></g>`;
  }).join("");
  const more = all.length > MAX ? `<div class="small muted">first ${MAX} of ${all.length} rows</div>` : "";
  return `<div class="secchart" data-ckey="${esc(key)}"><div class="mt"><span>${esc(title)}</span>${tools}</div>${chartTextBlock(title, xs, [{ name: title, ys }])}
    <svg viewBox="0 0 ${W} ${H}" class="minisvg barsvg" data-zoomsrc="${esc(key)}" role="img" aria-label="${esc(`${title}: ${pts.map((p) => `${fmtX(p[0])} ${barVal(p[1])}`).join(", ")}`)}">
      <line class="base" x1="${x(0).toFixed(1)}" x2="${x(0).toFixed(1)}" y1="${T}" y2="${H - 4}"/>${bars}</svg>${more}</div>`;
}
// Columns of a chart step's result: {x, xs, col(name) -> values, title(name), group(name), names}.
// names: own names of columns, [{column, name}] (the parameter names of the chart step).
// readable: readable names of columns (column-names.js), which count after the labels of the step
// and the own names; x too, so an axis can say it.
function chartData(series, labels, names = [], readable = {}) {
  const cols = series.columns ?? series.schema.map((f) => f.name);
  const x = cols[0], xs = series.rows.map((r) => r[0]);
  const lt = {}, lg = {};
  for (const r of labels?.rows ?? []) { if (r[1] !== r[0]) lt[r[0]] = r[1]; lg[r[0]] = r[2]; }
  for (const n of names ?? []) if (n?.column && n.name) lt[n.column] = n.name;
  return { x, xs, names: cols.slice(1), col: (n) => { const i = cols.indexOf(n); return series.rows.map((r) => r[i]); },
    title: (n) => lt[n] || readable[n] || n, group: (n) => lg[n] || "", readable: bare(Object.fromEntries(Object.entries(readable).filter(([n]) => !Object.hasOwn(lt, n)))) };
}
// ---- readable names of columns (A49, column-names.js)
// Where the columns of a result come from, {column: origins}; kept with a chart in the notebook, so
// that it follows the names of the model also after its pipeline has changed.
function chartOrigins(kind, ref, columns) {
  const ctx = colCtx(kind), memo = { at: new Map(), cols: new Map() }, out = {};
  if (ctx.wf) for (const c of columns) { const o = originsOf(ref, c, ctx, memo); if (o) out[c] = o; }
  return out;
}
// No prototype, so that a column named "constructor" has no name by accident.
const bare = (o) => Object.assign(Object.create(null), o);
const originNames = (origins, columns) => bare(tellApart(Object.fromEntries(columns.map((c) => [c, nameOfOrigins(S.model, origins && Object.hasOwn(origins, c) ? origins[c] : null)]).filter(([, n]) => n)), columns));
const seriesNames = (kind, id, columns) => originNames(chartOrigins(kind, `${id}.series`, columns), columns);
const chartNames = (ch) => originNames(ch.origins, [ch.x, ...ch.cols, ...(ch.aux ?? [])]);
// The one column that a distribution or a map draws, with its readable name; null without one.
const drawnOrigins = (kind, s, column) => (column ? chartOrigins(kind, s.inputs?.data, [column]) : {});
// Under a chart: the names of the columns themselves, for those that show with a readable name.
const originalsText = (readable, columns) => { const l = [...new Set(columns)].filter((c) => readable?.[c] && !readable[c].includes(`(${c})`)); return l.length ? `Original names: ${l.map((c) => `${readable[c]} is ${c}`).join("; ")}.` : ""; };
const originalsLine = (readable, columns) => { const t = originalsText(readable, columns); return t ? `<div class="small muted chartorig">${esc(t)}</div>` : ""; };
const usedColumns = (ch) => [ch.x, ...ch.cols, ...["low", "high", "size"].map((k) => ch.params?.[k]).filter(Boolean)];
// The charts of a chart step in the step pane: primary first, then those you
// asked for (on demand). ★ makes a chart primary (saved in the step), ✕ hides it.
// Data entries a step depends on (walking its inputs back to the source steps).
function sourcesOfStep(s, steps = S.model?.pipeline?.steps ?? []) {
  const byId = new Map(steps.map((x) => [x.id, x])), seen = new Set(), names = new Set();
  const walk = (st) => {
    if (!st || seen.has(st.id)) return;
    seen.add(st.id);
    if (st.params?.data && S.model.data?.[st.params.data]) names.add(st.params.data);
    for (const ref of Object.values(st.inputs ?? {})) walk(byId.get(String(ref).split(".")[0]));
  };
  walk(s);
  return [...names];
}
// A chart that compares sources of one concept shows how they relate (A10b, ADR-0036).
function relationNote(s) {
  if (!S.model?.data) return "";
  const pairs = comparablePairs(S.model, sourcesOfStep(s).filter((n) => conceptFor(S.model, n)));
  if (!pairs.length) return "";
  const title = sourceLabel;
  return `<div class="relnote small" role="note"><b>Compared sources:</b> ${pairs.map((r) => `<span class="rel rel-${r.relation.toLowerCase()}">${esc(relationLine(S.model, r, title))}</span>`).join(" · ")} <a href="#model" class="small">relations on the Model page</a></div>`;
}
// A chart step without a result: what is missing, or a button that draws it.
function noChartYet(kind, s) {
  const err = S.previewError?.key === `${kind}:${s.id}` ? S.previewError.text : "", probs = problemsOf(kind)[s.id] ?? [];
  return `<div class="msg-empty nochart">${err ? `<div class="errs">${esc(err)}</div>` : ""}<div>${s.params?.primary?.length || s.module !== "viz.chart" ? "The chart appears here." : "Pick what to show, then the chart appears here."}</div><button type="button" class="primary" data-drawchart${probs.length ? " disabled" : ""}>Draw the chart</button> <span class="small muted" data-preview role="status">${S.previewing === `${kind}:${s.id}` ? "Drawing the chart…" : ""}</span></div>`;
}
function chartPanel(kind, s, res) {
  const series = res?.tables?.[`${s.id}.series`], labels = res?.tables?.[`${s.id}.labels`];
  if (!series) return noChartYet(kind, s);
  const names = series.schema.map((f) => f.name), cd = chartData({ columns: names, rows: series.rows }, labels, s.params?.names, seriesNames(kind, s.id, names));
  const primary = (s.params?.primary ?? []).filter((n) => cd.names.includes(n));
  S.chartExtra ??= {};
  const extra = [...(S.chartExtra[s.id] ?? [])].filter((n) => cd.names.includes(n) && !primary.includes(n));
  const chart = (n, isPrimary) => lineChart(`${kind}:${s.id}:${n}`, cd.title(n), cd.xs, cd.col(n),
    { type: s.params?.type, look: s.params, xName: cd.readable[cd.x] ?? "", size: narrower(s.params?.chart_size, true), tools: isPrimary ? `<button class="mk" data-unstar="${esc(n)}" title="Remove from the charts shown right away">★</button>`
      : `<button class="mk" data-star="${esc(n)}" title="Show right away (saved in the step)">☆</button><button class="mk" data-hide="${esc(n)}" title="Hide">✕</button>` });
  const q = (S.chartQuery ?? "").toLowerCase();
  const rest = cd.names.filter((n) => !primary.includes(n) && (!q || n.includes(q) || cd.title(n).toLowerCase().includes(q)));
  let grp = null;
  const opts = rest.map((n) => { const g = cd.group(n); const h = g && g !== grp ? `<div class="grp">${esc(cap(g))}</div>` : ""; grp = g; return `${h}<label><input type="checkbox" data-pick="${esc(n)}"${extra.includes(n) ? " checked" : ""}> <span class="mono">${esc(n)}</span> ${esc(cd.title(n) === n ? "" : cd.title(n))}</label>`; }).join("");
  const one = isCombo(s.params?.type) ? comboChart(`${kind}:${s.id}:${s.params.type}`, s.params?.title || Charts.autoTitle(s.params, cd), cd, [...primary, ...extra], s.params.type, comboParams(s.params)) : null;
  return `${s.params?.title && !one ? `<div class="small"><b>${esc(s.params.title)}</b></div>` : ""}${kind === "model" ? relationNote(s) : ""}
    <div class="${chartsClass(s.params?.chart_size)}">${one ?? `${primary.map((n) => chart(n, true)).join("")}${extra.map((n) => chart(n, false)).join("")}`}</div>${one && primary.length ? `<div class="small muted">Shown: ${primary.map((n) => `<span class="mono">${esc(n)}</span> <button class="mk" data-unstar="${esc(n)}" title="Leave out of the chart (saved in the step)">✕</button>`).join(" ")}</div>` : ""}${originalsLine(cd.readable, usedColumns({ x: cd.x, cols: [...primary, ...extra], params: s.params }))}${sourceLine(sourcesFor(wfOf(kind), S.model, s.id))}
    <div class="small muted">${isCombo(s.params?.type) ? `One chart: ${esc(Charts.TYPE_NAMES[s.params.type])}. ` : ""}${primary.length} shown right away, ${extra.length} on demand, ${cd.names.length} available · ${fmt.format(series.num_rows)} points per line.</div>
    <details class="chartpick" data-open="#vars"${S.formOpen?.has(`${kind}:${s.id}:#vars`) ? " open" : ""}><summary class="small lk">Look at another column</summary><input id="chart-q" placeholder="search ${cd.names.length} variables" value="${esc(S.chartQuery ?? "")}"><div class="opts">${opts || `<span class="small muted">nothing found</span>`}</div></details>`;
}
function wireChartPanel(kind, s, box) {
  const set = () => (S.chartExtra[s.id] ??= new Set());
  box.querySelectorAll("[data-pick]").forEach((c) => (c.onchange = () => { if (c.checked) set().add(c.dataset.pick); else set().delete(c.dataset.pick); drawInspector(kind); }));
  box.querySelectorAll("[data-hide]").forEach((b) => (b.onclick = () => { set().delete(b.dataset.hide); drawInspector(kind); }));
  // Which charts show right away is saved in the step, but the result already
  // holds every column: keep it on screen instead of asking for a new run.
  const editPrimary = (fn) => { snapshot(kind); s.params = { ...(s.params ?? {}), primary: fn([...(s.params?.primary ?? [])]) }; if (kind === "model") S.dirty = true; remember(); drawGraph(kind); drawInspector(kind); };
  box.querySelectorAll("[data-star]").forEach((b) => (b.onclick = () => { set().delete(b.dataset.star); editPrimary((p) => [...p, b.dataset.star]); }));
  box.querySelectorAll("[data-unstar]").forEach((b) => (b.onclick = () => editPrimary((p) => p.filter((n) => n !== b.dataset.unstar))));
  const qi = box.querySelector("#chart-q");
  if (qi) qi.oninput = () => { S.chartQuery = qi.value; const pos = qi.selectionStart; drawInspector(kind); const n = $("chart-q"); n?.focus(); n?.setSelectionRange(pos, pos); };
}
// Source and licence under a chart (A28): CC BY asks that a chart names its source.
function sourceLine(src) {
  const named = (src ?? []).filter((x) => x.licence || x.attribution), origin = (x) => String(x.attribution ?? "").replace(/^source:\s*/i, "");
  // Data with the same terms share a block, and every block names its data.
  const blocks = new Map();
  for (const x of named) { const t = termsOf(x), k = JSON.stringify(t), b = blocks.get(k) ?? { t, about: [] }; blocks.set(k, b); if (!b.about.some((y) => y.title === x.title)) b.about.push({ title: x.title, attribution: origin(x) }); }
  return named.length ? `<div class="small muted chartsrc">Source: ${named.map((x) => esc([origin(x) || x.title, licenceName(x.licence)].filter(Boolean).join(", "))).join("; ")}.${[...blocks.values()].map((b) => termsBox(b.t, false, b.about, named.length > 1)).join("")}</div>` : "";
}
// The charts of a run in a notebook cell: the primary ones (stored with the cell), and its maps.
function cellCharts(c, compactView) {
  const rest = dominanceBar(c, compactView) + cellDists(c, compactView);
  if (c.scenarios?.length) return scenarioCharts(c, compactView) + rest + layCharts((c.maps ?? []).map((m) => mapItem(c, m, null, compactView)));
  return rest + layCharts(chartItems(c, compactView));
}
// Per chart step and map step, in the order of the pipeline: {step, title, size, cards, own, foot}.
// own: the card shows the title itself; foot: the source line under the charts of the step.
function chartItems(c, compactView) {
  const maps = c.maps ?? [], at = (i) => maps.filter((m) => m.after === i).map((m) => mapItem(c, m, null, compactView));
  return [...(c.charts ?? []).flatMap((ch, i) => [...at(i), chartItem(c, ch, compactView)]), ...maps.filter((m) => !(m.after < (c.charts?.length ?? 0))).map((m) => mapItem(c, m, null, compactView))];
}
function chartItem(c, ch, compactView) {
  const cd = chartData({ columns: [ch.x, ...ch.cols, ...(ch.aux ?? [])], rows: ch.rows }, { rows: ch.labels }, cellLook(c, ch).names, chartNames(ch));
  const list = compactView ? ch.cols.slice(0, 6) : ch.cols;
  const size = cellChartSize(c, ch.step, ch.size), foot = originalsLine(cd.readable, usedColumns({ ...ch, cols: isCombo(ch.type) ? ch.cols : list })) + sourceLine(ch.sources);
  if (isCombo(ch.type)) return { step: ch.step, title: ch.title || Charts.autoTitle({ ...ch.params, type: ch.type, x: ch.x, primary: ch.cols }, cd), size, own: true, foot, cards: [comboChart(`cell${c.n}:${ch.step}:${ch.type}`, ch.title || Charts.autoTitle({ ...ch.params, type: ch.type, x: ch.x, primary: ch.cols }, cd), cd, ch.cols, ch.type, cellLook(c, ch))] };
  return { step: ch.step, title: ch.title, size, cards: list.map((n) => lineChart(`cell${c.n}:${ch.step}:${n}`, cd.title(n), cd.xs, cd.col(n), { type: ch.type, look: cellLook(c, ch), xName: cd.readable[ch.x] ?? ch.x, size: narrower(size, compactView) })),
    foot: `${foot}${compactView && ch.cols.length > 6 ? `<div class="repline">${ch.cols.length - 6} more charts in the notebook</div>` : ""}` };
}
// inner: the drawn map, for the export; without it the map draws itself when its boundaries are there.
function mapItem(c, was, inner = null, compactView = false) {
  const m = pictureNow(c, was, compactView), mine = m.mine ? `<div class="small muted">With your choices.</div>` : "";
  if (m.board) return { step: m.step, title: m.title, size: cellChartSize(c, m.step, m.params?.chart_size) ?? "full", own: true, foot: mine + sourceLine(m.sources),
    cards: [`<div class="secchart wide boardcard" data-ckey="${esc(`cell${c.n}:${m.step}:board`)}"><div class="mt"><span>${esc(m.title)}</span></div>${boardHTML(m)}</div>`] };
  const key = `cell${c.n}:${m.step}:map`, s = namedMap({ id: m.step, params: { ...m.params, title: "" } }, m.origins);
  return { step: m.step, title: m.title, size: cellChartSize(c, m.step, m.params?.chart_size), own: true, foot: mine + sourceLine(m.sources),
    cards: [`<div class="secchart wide mapcard" data-ckey="${esc(key)}"><div class="mt"><span>${esc(m.title)}</span>${ZOOM(key, m.title)}</div>${inner ?? mapPanel(s, { [`${m.step}.map`]: { rows: m.map }, [`${m.step}.classes`]: { rows: m.classes } }, key, m.at ?? null)}</div>`] };
}
// Steps of size medium that follow each other share their rows, so two charts stand side by side
// also when each step draws one (owner, 2026-12-22). Every other step has its own rows, as before.
function layCharts(items) {
  const title = (x) => (x.title && !x.own ? `<div class="small"><b>${esc(x.title)}</b></div>` : "");
  const groups = [];
  for (const x of items) { const g = groups.at(-1); if (g && x.size === "medium" && g[0].size === "medium") g.push(x); else groups.push([x]); }
  return groups.map((g) => (g.length === 1 ? `${title(g[0])}<div class="${chartsClass(g[0].size)}">${g[0].cards.join("")}</div>${g[0].foot}`
    : `<div class="${chartsClass("medium")}">${g.flatMap((x) => x.cards.map((card, i) => `<div class="chcell">${title(x)}${card}${i === x.cards.length - 1 ? x.foot : ""}</div>`)).join("")}</div>`)).join("");
}
// The pictures of every cell for the HTML export, drawn as the notebook draws them:
// {cell number: [{title, size, legend, svg, note, source}]}.
async function notebookPictures(cells) {
  const out = {};
  for (const c of cells) {
    if (c.errors) continue;
    const maps = {};
    for (const was of (c.maps ?? []).filter((x) => !x.board)) {
      const m = pictureNow(c, was), s = namedMap({ id: m.step, params: { ...m.params, title: "" } }, m.origins);
      maps[m.step] = await loadGeo(...geoOf(s)).then((geo) => mapSvg(s, geo, mapRows(m.map, m.params, m.at), mapClasses(m.classes), { at: m.at ?? null, groups: Moving.mapGroups(m.map, m.params), file: true }), (e) => `<div class="small muted">The map could not be drawn: ${esc(e.message)}</div>`);
    }
    const sc = !!c.scenarios?.some((s) => s.charts?.length);
    const items = [
      ...(c.dists ?? []).map((d) => ({ title: "", size: cellChartSize(c, d.step, d.params?.chart_size), cards: [cellDists({ ...c, dists: [d] }, false)], foot: "" })),
      ...chartItems(c, false).map((x) => (maps[x.step] !== undefined ? mapItem(c, c.maps.find((m) => m.step === x.step), maps[x.step])
        : sc && scenarioView(c, c.charts.find((ch) => ch.step === x.step)) !== "own" ? { ...x, own: false, cards: scenarioCards(c, c.charts.find((ch) => ch.step === x.step), false) } : x)),
    ];
    // Which line is which scenario, on every picture that compares them.
    const key = sc ? `<div class="chlegend">${["Base", ...c.scenarios.filter((s) => s.charts.length).slice(0, SC_MAX).map((s) => s.title)].map((n, k) => `<span class="lg"><svg width="26" height="8" viewBox="0 0 26 8" class="cmp" aria-hidden="true"><line class="sc${k}" x1="1" x2="25" y1="4" y2="4" stroke-width="2.5" ${SC_DASH[k] ? `stroke-dasharray="${SC_DASH[k]}"` : ""}/></svg>${esc(n)}</span>`).join("")}</div>` : "";
    const pics = items.flatMap((x) => {
      const t = document.createElement("template");
      t.innerHTML = x.cards.join("");
      const f = document.createElement("template");
      f.innerHTML = x.foot;
      f.content.querySelectorAll("details").forEach((e) => e.remove());
      return [...t.content.querySelectorAll(".secchart")].map((el, i, all) => {
        const svg = el.querySelector("svg:not(.chlegend svg, .maplegend svg)"), name = (el.querySelector(".mt span") ?? el.querySelector(".mt"))?.textContent.trim().replace(/^★ /, "") ?? "";
        svg?.querySelectorAll(".cross, .hov, .hit").forEach((e) => e.remove()); // parts for the mouse
        for (const k of ["data-chart", "data-zoomsrc"]) svg?.removeAttribute(k);
        return { title: x.own || !x.title ? name : `${x.title} · ${name}`, size: x.size ?? (el.matches(".mapcard") ? "medium" : el.matches(".wide") ? "full" : "small"),
          legend: el.querySelector(".chlegend, .maplegend")?.outerHTML ?? (svg?.matches(".cmp") ? key : ""), svg: svg?.outerHTML ?? Moving.forFile(el.querySelector(".kanban")?.outerHTML ?? ""),
          note: [...el.querySelectorAll(".small.muted, .small.warn")].filter((e) => !e.closest(".chlegend, .maplegend, .chtxt")).map((e) => e.textContent.trim()).join(" "),
          source: i === all.length - 1 ? f.content.textContent.trim() : "" };
      });
    });
    if (pics.length) out[c.n] = pics;
  }
  return out;
}

// The distribution steps of a run cell, drawn as in the step panel.
const cellDists = (c, compactView = true) => (c.dists ?? []).map((d) => distPanelOf({ id: d.step, params: { ...d.params, chart_size: cellChartSize(c, d.step, d.params?.chart_size) } }, Object.fromEntries(Object.entries(d.tables).map(([o, t]) => [`${d.step}.${o}`, t])), compactView, d.origins)).join("");

// One small chart per sector: one series each, so no legend; the name is the title
// and the last value is written at the end of the line (dataviz: one hue, thin line).
function miniChart(sector, t, y0, y1, step = "") {
  const W = 240, H = 76, P = { l: 6, r: 6, t: 18, b: 14 };
  if (!t) return `<div class="secchart"><div class="mt">${esc(cap(sector))}</div><div class="small muted">not run yet</div></div>`;
  const cols = t.schema.map((f) => f.name), ti = cols.indexOf("time");
  const lines = SECTOR_LINES[sector].filter((v) => cols.includes(v)).slice(0, 1);
  return lines.map((v) => {
    const vi = cols.indexOf(v);
    const pts = t.rows.filter((r) => r[vi] !== null).map((r) => [r[ti], r[vi]]);
    const ymax = Math.max(...pts.map((p) => p[1])) * 1.1 || 1;
    const x = (yr) => P.l + ((yr - y0) / (y1 - y0)) * (W - P.l - P.r), y = (val) => H - P.b - (val / ymax) * (H - P.t - P.b);
    const d = pts.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");
    const last = pts.at(-1);
    return `<div class="secchart" data-sector="${esc(sector)}" data-ckey="${esc(`sector:${step}:${v}`)}"><div class="mt">${esc(cap(sector))} <span class="muted">· ${esc(LINE_NAMES[v] ?? v)}</span></div>
      <svg viewBox="0 0 ${W} ${H}" class="minisvg" role="img" aria-label="${esc(LINE_NAMES[v] ?? v)} from ${y0} to ${last[0]}, last value ${fmtNum(last[1])}">
        <line class="base" x1="${P.l}" x2="${W - P.r}" y1="${H - P.b}" y2="${H - P.b}"/>
        <path class="ln" d="${d}"/><circle class="end" cx="${x(last[0]).toFixed(1)}" cy="${y(last[1]).toFixed(1)}" r="3"/>
        <text class="ax" x="${P.l}" y="${H - 2}">${y0}</text><text class="ax" x="${W - P.r}" y="${H - 2}" text-anchor="end">${y1}</text>
        <text class="val" x="${W - P.r}" y="12" text-anchor="end">${esc(compactVal(last[1]))} in ${last[0]}</text></svg></div>`;
  }).join("");
}
const compactVal = (v) => (Math.abs(v) >= 1000 ? compact(v) : Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(2));

async function runPlay(single) {
  if (R.state === "running") return;
  const { wf } = runStopsFor();
  R.state = "running";
  R.lanes = {};
  drawRun();
  const pool = await ensurePool();
  R.off ??= pool.on?.((ev) => {
    if (ev.type === "task" && ev.worker) { (R.lanes[ev.worker] ??= []).push({ t: performance.now(), state: ev.state, label: ev.label }); }
    if (ev.type === "task" && ev.state === "cached") R.hits += 1;
    if (current() === "run" && R.nerd) drawNerd(R.stops[R.at]);
  }) ?? (() => {});
  let prep;
  try { prep = await prepareRun(wf, { quiet: R.at >= 0 }); }
  catch (e) { log("ERROR", "run", e.message); R.state = "ready"; renderRunPage(); return; }
  let first = true;
  while (R.at < R.stops.length - 1) {
    const next = R.stops[R.at + 1];
    if (!first && (R.state === "pausing" || R.bp.has(next.key))) break;
    if (first && R.bp.has(next.key) && R.at >= 0 && !single) { /* resume past the breakpoint we stopped at */ }
    first = false;
    const t0 = performance.now();
    let reply;
    try { reply = await pool.runWorkflow(JSON.stringify(stopWorkflow(wf, next)), { label: `run ${next.key}`, cache: R.cache, files: prep.files }); }
    catch (e) { reply = { errors: [e.message] }; }
    R.at += 1;
    R.reply = reply;
    R.done[next.key] = { seconds: (performance.now() - t0) / 1000, cached: !!reply.from_cache, err: !!reply.errors, fp: reply.fingerprint, rep: reply.report };
    log(reply.errors ? "ERROR" : "INFO", "run page", `${next.key}: ${reply.errors ? reply.errors.join("; ") : `${R.done[next.key].seconds.toFixed(2)} s${reply.from_cache ? " (cache)" : ""}`}`, next.step);
    drawRun();
    if (reply.errors || single) break;
  }
  R.state = R.at >= R.stops.length - 1 ? "done" : "paused";
  drawRun();
}

function drawNerd(st) {
  if (!R.nerd || current() !== "run" || !$("r-lanes")) return;
  const stats = S.pool?.stats?.() ?? null;
  const cores = navigator.hardwareConcurrency || 2;
  $("r-formula").textContent = stats ? `${stats.size} Worker(s) = min(cores − 1 = ${Math.max(1, cores - 1)}, memory budget at ${MB_PER_WORKER} MB per Worker)` : "Workers start with the first run.";
  const now = performance.now(), span = 20000;
  $("r-lanes").innerHTML = (stats?.workers ?? []).map((w) => {
    const ev = R.lanes[w.worker] ?? [];
    const bars = [];
    for (let i = 0; i < ev.length; i += 1) if (ev[i].state === "running") {
      const end = ev.slice(i + 1).find((e) => e.state !== "running" && e.state !== "progress")?.t ?? now;
      const a = Math.max(0, 1 - (now - ev[i].t) / span), b = Math.max(0, 1 - (now - end) / span);
      if (b > 0) bars.push(`<i class="busy" data-l="${(a * 100).toFixed(1)}" data-w="${Math.max(0.5, (b - a) * 100).toFixed(1)}" title="${esc(ev[i].label)}"></i>`);
    }
    return `<div class="lane"><span class="mono">W${w.worker}</span><div class="bar">${bars.join("")}</div><span class="small muted">${esc(w.state)}</span></div>`;
  }).join("") || `<div class="small muted">No Workers yet.</div>`;
  for (const i of $("r-lanes").querySelectorAll("i[data-l]")) { i.style.left = `${i.dataset.l}%`; i.style.width = `${i.dataset.w}%`; }
  if (stats) {
    $("k-tasks").textContent = `${stats.waiting ?? 0} / ${stats.running ?? 0} / ${(stats.done ?? 0) + (stats.cached ?? 0)}`;
    $("k-mem").textContent = `~${stats.workers.filter((w) => ["idle", "busy"].includes(w.state)).length * MB_PER_WORKER} MB`;
  }
  $("k-cache").textContent = String(R.hits);
  const d = st ? R.done[st.key] : null;
  const ws = d?.rep?.steps?.find((x) => x.id === st.step);
  $("r-internals").innerHTML = d ? `<dt>stop</dt><dd>${esc(st.key)}</dd><dt>fingerprint</dt><dd>${esc(d.fp ?? "—")}</dd><dt>step fingerprint</dt><dd>${esc(ws?.fingerprint ?? "—")}</dd><dt>from cache</dt><dd>${d.cached ? "yes" : "no"}</dd>${ws?.info ? Object.entries(ws.info).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(String(v))}</dd>`).join("") : ""}`
    : `<dt>fingerprint</dt><dd>—</dd>`;
}
function startFrameMeter() {
  if (R.meter) return;
  R.meter = true;
  const tick = (t) => {
    R.frames.push(t);
    while (R.frames.length > 2 && R.frames[0] < t - 3000) R.frames.shift();
    if (current() === "run" && R.nerd && $("k-fg")) {
      const g = maxGap(R.frames, t);
      R.gaps.push(g); if (R.gaps.length > 200) R.gaps.shift();
      $("k-fg").textContent = `${g.toFixed(0)} ms`;
      $("k-fg").className = `v ${g > 50 ? "status-bad" : ""}`;
      const c = $("fgplot"), x = c.getContext("2d");
      x.clearRect(0, 0, c.width, c.height);
      const css = getComputedStyle(document.body);
      x.strokeStyle = css.getPropertyValue("--done").trim() || "#2e9d5b"; x.beginPath(); x.moveTo(0, c.height - 50 / 4); x.lineTo(c.width, c.height - 50 / 4); x.stroke();
      x.strokeStyle = css.getPropertyValue("--ink").trim() || "#333"; x.beginPath();
      R.gaps.forEach((v, i) => { const px = (i / 200) * c.width, py = c.height - Math.min(c.height, v / 4); i ? x.lineTo(px, py) : x.moveTo(px, py); });
      x.stroke();
    }
    if (current() === "run") requestAnimationFrame(tick); else R.meter = false;
  };
  requestAnimationFrame(tick);
}

boot().finally(endStart); // also when the browser is not supported or the start fails: the page says that itself

// ------------------------------------------------------------ automation interface (A6b)
// The AI scenario tests (test/assistant/*.json, test/browser/assistant.mjs)
// drive the assistant through this, as a person would through the command bar:
// a command runs as a command, anything else is a question, optionally about an
// object (the same objects the ✦ buttons pass). Answers are what the notebook shows.
const cellPlain = (c) => (!c ? "" : [c.answer?.before, c.answer?.after, c.text, c.read, ...(c.sources ?? []).map((x) => `Source: ${x.title}, ${x.name}: ${x.url}`), ...(c.notes ?? []), ...(c.warnings ?? [])].filter(Boolean).join("\n"));
const QS_API = window.QuoptStudio = {
  ready: () => !!S.model && !S.booting && !!S.started && !!S.defs?.length,
  // The slash commands, as tools of the assistant (AI-first): their names and
  // what they do, and running one by its text ("/run", "/export csv").
  // ✦ by script: ask about an object as a click on its ✦ does (the default question when q is empty).
  askAbout: (o, q = "") => {
    if (o?.type === "dataset" && !o.id) { const d = datasetsOfModel().find((x) => x.name === o.name); if (!d) return null; o = { type: "dataset", id: d.id, name: d.name, label: shortTitle(d) }; }
    return ask(q, o);
  },
  commands: () => SLASH.map((c) => ({ name: `/${c.name}`, args: c.args ?? "", help: c.help })),
  command: (text) => runSlash(String(text).startsWith("/") ? text : `/${text}`),
  // Everything the assistant and the command bar can do (ADR-0035): the
  // intent registry with its examples per language, whether this app handles
  // it, and how a text would be understood.
  intents: () => toolList().map((x) => ({ ...x, handled: !!HANDLERS[x.name] || x.kind === "question" })),
  languages: () => LANGUAGES,
  understand: (text) => recognise(text),
  // origin "user" (default: a person's own command or click) runs at once; any
  // other origin (a language model, a file) gets back what would change and
  // runs only with confirmed: true, after the person said yes (ADR-0038).
  do: async (id, params = {}, { origin = "user", confirmed = false, size = null } = {}) => {
    if (size && lookupOnly(size)) mustLookUp(id); // size: as the language model of that size would call it
    if (!HANDLERS[id]) throw new Error(`no intent "${id}" with an action; QuoptStudio.intents() lists them`);
    if (S.pagesBusy) await pagesHere();
    if (needsConfirmation(id, origin) && !confirmed) {
      log("WARN", "assistant", `${id} proposed by ${origin} waits for your confirmation: ${JSON.stringify(params).slice(0, 160)}`);
      return { needs_confirmation: true, intent: id, params, description: byId[id].description };
    }
    // a change keeps the tool undo, so the undo tool takes it back (as for the assistant)
    const isChange = META[id]?.kind === "W" && !NO_UNDO.has(id);
    if (isChange && S.readOnly && !READ_ONLY_OK.has(id)) throw new Error(READ_ONLY_MSG);
    const out = await (isChange ? withUndo(id, () => HANDLERS[id](params)) : HANDLERS[id](params));
    return out === undefined ? true : out;
  },
  // The tools the language model's loop offers to a size (S and M), and what
  // the model reads back from a tool: the bounded text (llm/context-budget.js).
  loopTools: (size = S.size) => loopTools(size),
  toolText: (out, maxTokens = 300) => toolText(out, maxTokens),
  // Scripts and tests: answer yes to a change the assistant proposes (ADR-0038).
  setAutoAllow: (on = true) => { S.autoAllow = !!on; return S.autoAllow; },
  // Fault injection for the tests (A31): the failures the app must survive,
  // made real where a browser allows it. worker: the running Python Workers
  // are killed; memory: an allocation fails; gpu: the WebGPU device is lost.
  // (offline is tested with the browser's own offline mode.)
  injectFault: (kind) => {
    if (kind === "worker") return S.pool?.crashBusy("killed by a test") ?? 0;
    if (kind === "memory") { setTimeout(() => { throw new RangeError("Array buffer allocation failed"); }); return 1; }
    if (kind === "gpu") { Promise.reject(new Error("GPUDevice was lost: the device was lost (reason: unknown)")); return 1; }
    throw new Error(`no fault "${kind}": worker, memory or gpu`);
  },
  errors: () => S.errors.map(({ ms, ...e }) => e),
  // The log, newest first: {t, level, source, step, msg} (AI-first: what happened, ADR-0027).
  log: (n = 50) => S.log.slice(0, n),
  // For tests: a file as if the person dropped it on the Data page (A9b).
  useDownloadedFile: (name, text, fileName = "data.csv") => useDownloadedFile(name, new File([text], fileName, { type: "text/csv" })),
  // The model file format (SPEC-004), and what happened when the file was
  // opened: an upgrade from an older format is named (A29, AI-first).
  fileFormat: () => ({ format: FORMAT, key: "qs_model", openedAs: S.openNote || "format " + FORMAT + ", no migration needed" }),
  // What a screen reader user hears when the model opens (full: the long one).
  orientation: (full = true) => orientText(full),
  async ask(q, obj = null) {
    const before = S.log.length, was = S.lastAsk;
    const cmd = obj ? null : matchCommand(q);
    if (cmd) await runCommand(q);
    else await ask(q, obj);
    const fresh = S.lastAsk && S.lastAsk !== was ? S.lastAsk : null; // also when the assistant asks something back
    // llm: whether the language model wrote the answer, and the numbers in it
    // that the result does not hold (the app's own check), for the benchmark.
    const llm = fresh?.answer?.before ? { used: true, text: [fresh.answer.before, fresh.answer.after].filter(Boolean).join("\n"), bad: fresh.answer.bad ?? [], left_out: fresh.answer.left_out?.count ?? 0, model: assistant.modelId } : { used: false };
    return { command: !!cmd, text: fresh ? cellPlain(fresh) : "", log: S.log.slice(0, Math.max(0, S.log.length - before)).map((l) => `${l.level} ${l.source}: ${l.msg}`), llm };
  },
  // An object of objects() by a scenario's description: "model", {step}, {dataset: i}, {log}.
  object(want) {
    const o = this.objects();
    return !want ? null : typeof want === "string" ? o[want]
      : want.step ? o.steps.find((x) => x.id === want.step) : want.dataset !== undefined ? o.datasets[want.dataset]
      : want.log ? { type: "log", id: want.log, label: want.log, step: "" } : null;
  },
  // Open a model file as a person would (results and notebook start afresh);
  // a loaded language model stays loaded (the benchmark, ?bench=assistant).
  async open(path) { await openFromURL(path); },
  setSize(size) {
    if (!SIZES.includes(size)) throw new Error(`unknown size ${size}`);
    S.size = size; S.sizeChosen = true;
    try { localStorage.setItem("qs.size", size); } catch { /* private mode */ }
    renderOverview();
    return S.size;
  },
  // Load the language model of the current size now (as clicking the size does).
  async load() {
    preload(S.size);
    await S.preload;
    if (!assistant.modelId) throw new Error(`${S.size} did not load: ${$("llm-state")?.title ?? ""}`);
    return assistant.modelId;
  },
  async info() {
    const g = await assistant.gpu();
    return { size: S.size, hwMax: S.hwMax, gpu: g, model: assistant.modelId };
  },
  run: () => runPipeline("model"),
  model: () => JSON.parse(serializeModel(S.model)),
  ran: () => !!S.results.model && !S.results.model.errors,
  // A whole result table of the last run ("totals.data"); the tool read_step gives its first rows.
  table: (key) => S.results.model?.tables?.[key] ?? null,
  // Every ✦ on screen now, with the object it passes (null: a ✦ that would do nothing).
  sparks: () => [...document.querySelectorAll(SPARK_SEL)].filter((el) => el.getClientRects().length && !el.closest("#spark, .topbar, .askq"))
    .map((el) => ({ on: `${el.tagName.toLowerCase()}${el.getAttribute("class") ? `.${el.getAttribute("class").split(" ")[0]}` : ""}`, text: (el.textContent ?? "").trim().slice(0, 60), object: objectOf(el) })),
  // The objects a person can ask about, as the ✦ buttons pass them (coverage, A6b).
  objects: () => ({
    model: { type: "model", id: "model", label: S.model.title ?? "" },
    result: { type: "result", id: "result", label: "Main result" },
    run: { type: "run", id: "run", kind: "model", label: "Last model run" },
    pipeline: { type: "pipeline", id: "model", kind: "model", label: "Model pipeline" },
    steps: S.model.pipeline.steps.map((x) => ({ type: "step", id: x.id, kind: "model", label: stepLabel(x) })),
    datasets: datasetsOfModel().map((d) => ({ type: "dataset", id: d.id, name: d.name, label: shortTitle(d) })),
    chart: (() => { const mv = mainVariable(); return mv ? { type: "chart", id: `chart:${mv.name}`, variable: mv.name, label: mv.title } : null; })(),
  }),
};
// The assistant benchmark per size (ROADMAP A6b): only with ?bench=assistant.
if (new URLSearchParams(location.search).get("bench") === "assistant") import("./bench.js").then((m) => m.start());
