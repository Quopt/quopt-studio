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
// The intent registry (ADR-0035, ROADMAP A6c): everything the assistant and
// the command bar can do, with an id, a description, a parameter schema, the
// slash command if there is one, and how it is recognised. The words come
// from the phrase packs (app/locales), so this file is language-neutral.
// The same list is the assistant's tool list (AI-first, ADR-0027): its
// handlers are in ws.js (HANDLERS) and a test checks every id has one.
// Pure, no DOM; tested in Node: tests/intents.test.mjs.
//
// kind "command": recognised by `match` (anchored patterns) or `test`;
//                 the app does it at once, no language model.
// kind "question": recognised inside the question route (WHY, EXPLAIN, the
//                 data questions); the app answers, the model words it.
// kind "tool":     for the assistant and scripts only (QuoptStudio.do), no phrases.
import { rx, examples, PACKS } from "../locales/index.js";
import { parseCopyRequest } from "./branch.js";
import { AGENT_INTENTS } from "./tool-meta.js";

// The chart types the command bar knows, most specific first ("stacked bars" before "bars").
const CT = ["stacked_bar", "stacked_area", "floating_bar", "combo", "column", "lines", "step", "band", "bubble", "radar", "doughnut", "pie", "polar", "heatmap", "pyramid", "waterfall", "pictogram", "area"];
const chartType = (w) => CT.find((t) => rx(`^{ct_${t}}$`).test(w)) ?? (rx("^{bar}$").test(w) ? "bar" : rx("^{scatter}$").test(w) ? "scatter" : "line");

// The sizes of set_chart_size as a person says them, and which one a sentence asks for.
const SIZE_WORD = "({size_bigger}|{size_smaller}|{size_small}|{size_medium}|{size_full}|{size_auto})";
const SIZE_FORMS = [`{draw}\\s+{size_target}\\s+${SIZE_WORD}`, `{size_target}\\s+${SIZE_WORD}(?:\\s+{draw_end})?`, `({enlarge}|{shrink})\\s+{size_target}`, `{size_target}\\s+({enlarge}|{shrink})`].join("|");
const chartSize = (w) => [["larger", "size_bigger"], ["larger", "enlarge"], ["smaller", "size_smaller"], ["smaller", "shrink"], ["small", "size_small"], ["medium", "size_medium"], ["full", "size_full"]].find(([, k]) => rx(`^{${k}}$`).test(w))?.[0] ?? "auto";

export const INTENTS = [
  { id: "run_model", kind: "command", slash: "run", description: "Run the model", match: "^{run}$" },
  { id: "stop_run", kind: "command", slash: "stop", description: "Stop the run that is going", match: "^{stop_run}$" },
  { id: "run_analysis", kind: "command", description: "Run the pipeline of the last answer (or the try-out pipeline) again", match: "^{run_analysis}$" },
  { id: "go_notebook", kind: "command", description: "Show the notebook", match: "^{go_notebook}$" },
  { id: "go_log", kind: "command", description: "Show the log", match: "^{go_log}$" },
  { id: "go_data", kind: "command", description: "Show the data", match: "^{go_data}$" },
  { id: "go_scenarios", kind: "command", description: "Show the scenarios and their variants", match: "^{go_scenarios}$" },
  { id: "go_pipeline", kind: "command", description: "Show the model pipeline", match: "^{go_pipeline}$" },
  { id: "go_analysis", kind: "command", description: "Show the pipeline of the last answer (or the try-out pipeline)", match: "^{go_analysis}$" },
  { id: "go_model", kind: "command", description: "Show the model file", match: "^{go_model}$" },
  { id: "go_overview", kind: "command", description: "Show the overview", match: "^{go_overview}$" },
  { id: "delete_cell", changes: true, kind: "command", description: "Delete one notebook cell by its number", params: { n: { type: "integer" } },
    match: "^{delete}\\s+(?:{the}\\s+)?{cell}?\\s*\\[?(\\d+)\\]?$", args: (m) => ({ n: Number(m[1]) }) },
  { id: "delete_answers", changes: true, kind: "command", description: "Delete every answer in the notebook", match: "^{delete}\\s+{all}\\s+{cells_pl}$" },
  { id: "restore_run_pipeline", changes: true, kind: "tool", description: "Put back the pipeline that the run in notebook cell n used (Undo reverts it); returns what changed", params: { n: { type: "integer" } } },
  { id: "restore_cells", changes: true, kind: "command", description: "Restore the cells deleted last", match: "^{restore}(?:\\s+{cells_any})?$" },
  { id: "export_result", changes: true, kind: "command", slash: "export", slashArgs: "excel or csv", description: "Run the model and download its main result",
    params: { format: { enum: ["xlsx", "csv"] } },
    match: "^{export}(?:\\s+(?:{the}\\s+)?{result})?(?:\\s+{to})?(?:\\s+(?:{a}\\s+)?(excel|xlsx|csv)(?:\\s+{file})?)?$",
    args: (m) => ({ format: /csv/i.test(m[1] ?? "") ? "csv" : "xlsx" }), slashParams: (arg) => ({ format: /csv/i.test(arg) ? "csv" : "xlsx" }) },
  { id: "chart_type", changes: true, kind: "command", description: "Draw a chart step as another chart type. Small multiples: line, step, area, bar, scatter. One chart of the shown columns: lines (y2: columns on a right axis), column (grouped vertical bars), stacked_bar, stacked_area, floating_bar (low, high), band (uncertainty band or fan: low, high, or Monte Carlo columns _p5/_p95), bubble (size), combo (bars: columns as bars, the rest lines), radar, pie, doughnut, polar, heatmap, pyramid (two columns), waterfall (total), pictogram (little figures, a colour per column). moment: a column such as year, one picture per moment, chosen with the time bar of the notebook; outline first: a pyramid with the outline of the first moment. step: which chart step (default the first); x: the column on the x axis (a date works); per, calc: one point per day, week, month, quarter or year and how; names: [{column, name}]; colours: [{name, colour}]; primary: the columns to show",
    params: { type: { enum: ["line", "step", "area", "bar", "scatter", "lines", "column", "stacked_bar", "stacked_area", "floating_bar", "band", "bubble", "combo", "radar", "pie", "doughnut", "polar", "heatmap", "pyramid", "waterfall", "pictogram"] }, moment: { type: "string" }, outline: { enum: ["first"] }, step: { type: "string" }, primary: { type: "array", items: { type: "string" } }, y2: { type: "array", items: { type: "string" } }, bars: { type: "array", items: { type: "string" } }, low: { type: "string" }, high: { type: "string" }, size: { type: "string" }, total: { type: "boolean" }, x: { type: "string" }, per: { enum: ["value", "day", "week", "month", "quarter", "year"] }, calc: { enum: ["mean", "sum", "min", "max", "median", "count"] }, names: { type: "array", items: { type: "object" } }, colours: { type: "array", items: { type: "object" } }, legend: { enum: ["show", "hide"] }, axis_start: { enum: ["zero", "data"] } },
    match: "^{draw}?\\s*(?:{it_chart}\\s+)?(?:{as}\\s+)?(?:{a}\\s+)?({ct_stacked_bar}|{ct_stacked_area}|{ct_floating_bar}|{ct_combo}|{ct_column}|{ct_lines}|{ct_step}|{ct_band}|{ct_bubble}|{ct_radar}|{ct_doughnut}|{ct_pie}|{ct_polar}|{ct_heatmap}|{ct_pyramid}|{ct_waterfall}|{ct_pictogram}|{ct_area}|{bar}|{line}|{scatter})[\\s-]*{chart_noun}?$", args: (m) => ({ type: chartType(m[1]) }) },
  { id: "set_chart_size", changes: true, kind: "command", description: "Make the charts of a chart step bigger or smaller on the page: small (side by side), medium (two on a row), full (one per row, full width), auto (as the chart type does), or larger / smaller by one size. Saved in the step (parameter chart_size); no new run needed. step: a chart step or all; left out: the chart in view",
    params: { size: { enum: ["small", "medium", "full", "auto", "larger", "smaller"] }, step: { type: "string" }, pipeline: { enum: ["model", "analysis"] } }, required: ["size"],
    match: `^{polite}?\\s*(?:${SIZE_FORMS})(?:\\s+{polite_end})?\\s*[.!?]*$`, args: (m, q) => ({ size: chartSize(m.slice(1).find(Boolean) ?? ""), ...(rx("\\b{size_all}\\b").test(q) ? { step: "all" } : {}) }) },
  { id: "show_chart_full_size", kind: "command", description: "Show a chart on screen full size, with axes, gridlines and a legend (the ⤢ on the chart): a variable, a chart's title or a step; \"this\": the chart in view; empty: close it", params: { variable: { type: "string" } },
    match: "^{polite}?\\s*(?:{draw}\\s+)?(?:{size_target}\\s+)?{full_size}(?:\\s+{full_size_tail})?(?:\\s+{polite_end})?\\s*[.!?]*$", args: () => ({ variable: "this" }) },
  { id: "copy_branch", changes: true, kind: "command", description: "Copy a branch of the pipeline for another country (\"add Germany graphs the same way as the Netherlands\")",
    params: { request: { type: "string" } }, test: (q) => !!parseCopyRequest(q), args: (_, q) => ({ request: q }) },
  { id: "add_step", changes: true, kind: "command", description: "Add a step at the end of the pipeline on screen, by its title or module id (\"add remove duplicates\"); it reads the last step that passes data on, or the step named in after",
    params: { module: { type: "string" }, params: { type: "object" }, after: { type: "string" } }, required: ["module"], match: "^{add_step}\\s+(.+?)(?:\\s+{add_tail})?$", args: (m) => ({ module: m[1] }) },
  { id: "make_tour", changes: true, kind: "command", slash: "maketour", description: "Make tour from notebook: the notebook's questions and runs become the model's tour (it replaces the tour; Undo brings it back)", match: "^{make_tour}$" },
  { id: "review_concepts", kind: "command", slash: "review", description: "Review concepts and relations: the other names of variables, loop names, the main chart and the relations between sources; confirm, edit or delete each", match: "^{review_concepts}$" },
  { id: "reload_language_model", kind: "command", description: "Load the language model of the assistant again at its present size, without refreshing the page (the ↻ next to the size): when it does not answer, its load hangs or the GPU stopped; a question at work ends", match: "^{reload_llm}$" },
  { id: "start_tour", kind: "command", slash: "tour", description: "Start the model's guided tour", match: "^{tour}$" },
  { id: "help", kind: "command", slash: "help", description: "List the commands", match: "^{help}$" },
  { id: "where_am_i", kind: "command", slash: "where", description: "Where am I: the model, its parts and the last run", match: "^{where}$" },
  { id: "theme_dark", kind: "command", description: "Dark theme", match: "^{dark}$" },
  { id: "theme_light", kind: "command", description: "Light theme", match: "^{light}$" },
  { id: "text_mode", kind: "command", slash: "table", description: "Text mode: every chart becomes a table", match: "^{text_mode}$" },
  // Questions: the app routes them (assistant.route, ws.js ask) and answers.
  // Order matters for recognise(): a topic (runbook, notebook) before the
  // general question words (show, what is).
  { id: "explain_model", kind: "question", slash: "explain", description: "Explain what this model does", question: "What does this model do?", match: "^\\s*(?:{model_q})" },
  { id: "describe_chart", kind: "question", slash: "chart", description: "Describe the main chart in words", question: "Describe the chart" },
  { id: "scenarios", kind: "question", slash: "scenario", description: "Compare the scenarios with the base", question: "Compare the scenarios with the base", match: "\\b{scenarios_q}\\b" },
  { id: "chart_size_help", kind: "question", description: "How big charts are drawn and how to change that (the Help page Charts and their size)", match: "{chart_size_q}" },
  { id: "catalogue", kind: "question", description: "Which steps the app has for a kind of analysis (the step catalogue, by category)", match: "{catalogue_q}" },
  { id: "discover", kind: "question", description: "Find tables of statistical offices for a research question (ADR-0037)", match: "{discover_q}" },
  { id: "data_terms", kind: "question", description: "What you may do with the data of this model: use, publish, sell, what to name", match: "{data_terms_q}" },
  { id: "sources", kind: "question", description: "How the definitions of the external sources differ", match: "\\b{sources_q}\\b" },
  { id: "dominance", kind: "question", description: "Which feedback loops dominate in which period", match: "\\b{dominance_q}\\b" },
  { id: "runbook", kind: "question", description: "About the runbook", match: "\\b{runbook_q}\\b" },
  { id: "notebook", kind: "question", description: "About the notebook and the answers so far", match: "\\b{notebook_q}\\b" },
  { id: "pipeline", kind: "question", description: "About the pipeline and its last run: steps, time, cache, workers", match: "\\b{pipeline_q}\\b" },
  { id: "why", kind: "question", description: "Why does a quantity change: causes and feedback loops of the model", match: "{why}" },
  { id: "explain_term", kind: "question", description: "Explain a term from the help pages (\"what is a standard deviation?\")", params: { term: { type: "string" } },
    match: "^{term_lead}\\s+(?:{article}\\s+)?(.+?)\\??$", args: (m) => ({ term: m[1] }) },
  { id: "explain_result", kind: "question", description: "Explain the result on screen", match: "{explain}" },
  { id: "show_rows", kind: "question", description: "Show the first rows of a dataset", params: { n: { type: "integer" } }, match: "\\b{rows_q}\\b" },
  { id: "summarise", kind: "question", description: "Summarise a dataset: every numeric column", match: "{summary}" },
  { id: "columns", kind: "question", description: "List the columns of a dataset", match: "\\b{columns_q}\\b" },
  // Tools for the assistant and scripts only (no phrases): the steps of a pipeline.
  // Data hosts and sources straight from the browser (A9b, ADR-0038 T6).
  { id: "list_data_hosts", kind: "tool", description: "The hosts the browser may read data from: trusted ones and ones the person added" },
  { id: "add_data_host", changes: true, kind: "tool", description: "Add a public https host the browser may read data from (the person confirms; used after a reload)", params: { host: { type: "string" } } },
  { id: "remove_data_host", changes: true, kind: "tool", description: "Remove a data host the person added", params: { host: { type: "string" } } },
  // The Add data wizard (A9c, ADR-0037): find, choose, preview and add, as tools.
  { id: "find_public_sources", kind: "tool", description: "Search the catalogue of public data sources (licence-checked): words, and optional theme, provider_type, licence_class (A, B, C) and access (direct, key, relay, account)", params: { query: { type: "string" }, theme: { type: "string" }, provider_type: { type: "string" }, licence_class: { type: "string" }, access: { type: "string" } } },
  { id: "read_public_source", kind: "tool", description: "One public data source of the catalogue: maintainer, licence and its class, flag, coverage, access, and how to add it", params: { id: { type: "string" } } },
  { id: "cbs_search", kind: "tool", description: "Search CBS StatLine tables by words in the title (Dutch) or a table id. Without words: all of them, A to Z, 50 at a time (from = the number to start at)", params: { words: { type: "string" }, from: { type: "integer" } } },
  { id: "cbs_table", kind: "tool", description: "The dimensions of a CBS table with their codes and titles (and the measures with units)", params: { table: { type: "string" } } },
  { id: "cbs_preview", kind: "tool", description: "The first figures of a CBS selection: table, filter {dimension: [codes]}, measures", params: { table: { type: "string" }, filter: { type: "object" }, measures: { type: "array" } } },
  { id: "read_tour", kind: "tool", description: "The model's guided tour: its steps, and which one is open", params: {} },
  { id: "add_tour_step", changes: true, kind: "tool", description: "Add a step to the model's guided tour (a model without a tour gets one): action text (only explains), goto (shows a page such as #pipeline), ask (asks a question, about: model, step:<id>, chart:<variable>, scenarios or dominance) or run (runs the model); after: the step it follows (0 at the start, left out at the end)", params: { title: { type: "string" }, text: { type: "string" }, action: { enum: ["text", "goto", "ask", "run"] }, goto: { enum: ["#home", "#model", "#data", "#pipeline", "#analysis", "#scenarios", "#output", "#log"] }, ask: { type: "string" }, about: { type: "string" }, after: { type: "number" } } },
  { id: "edit_tour_step", changes: true, kind: "tool", description: "Change step n of the guided tour: its title, text, action (text, goto, ask, run), page (goto), question (ask) or what the question is about (about); move it to position to", params: { n: { type: "number" }, title: { type: "string" }, text: { type: "string" }, action: { enum: ["text", "goto", "ask", "run"] }, goto: { enum: ["#home", "#model", "#data", "#pipeline", "#analysis", "#scenarios", "#output", "#log"] }, ask: { type: "string" }, about: { type: "string" }, to: { type: "number" } } },
  // The notebook as a story (ADR-0039): texts with figures of the run, charts between them, and what a reader sees.
  { id: "read_story", kind: "tool", description: "The story of the notebook: its texts with the figures filled in, its charts, which figures are missing and why, and what a reader sees; n gives one block in full with the text as written", params: { n: { type: "number" }, offset: { type: "number" }, limit: { type: "number" } }, required: [] },
  { id: "add_story_block", changes: true, kind: "tool", description: "Add a block to the story of the notebook (a model without one gets one): a text in Markdown, the sliders (type sliders; text: the result below them, with figures), the questions (type questions), the button How is this calculated? (type calculation), a map (type map; layers: names of map data, markers: kinds of places, outline: map data with areas), or the chart, map or distribution of a step (step; scenarios: next to the scenarios); after: the block it follows (0 at the start). A figure in a text: {{step.column | year = 2050 | decimals 1 | unit %}}, also year = chosen (the time bar), scenario name, percent, thousands, sign", params: { after: { type: "number" }, type: { enum: ["text", "chart", "sliders", "questions", "calculation", "map"] }, text: { type: "string" }, step: { type: "string" }, scenarios: { type: "boolean" }, hide_when_empty: { type: "boolean" }, layers: { type: "string" }, markers: { type: "string" }, outline: { type: "string" } }, required: [] },
  { id: "edit_story_block", changes: true, kind: "tool", description: "Edit block n of the notebook story: its text (of the sliders: the result below them), the step whose chart it shows, scenarios next to it, hide_when_empty, the layers, markers and outline of the map, or its place (to)", params: { n: { type: "number" }, text: { type: "string" }, step: { type: "string" }, scenarios: { type: "boolean" }, hide_when_empty: { type: "boolean" }, layers: { type: "string" }, markers: { type: "string" }, outline: { type: "string" }, to: { type: "number" } }, required: ["n"] },
  { id: "delete_story_block", changes: true, kind: "tool", description: "Remove block n from the story of the notebook (the last block gone: no story)", params: { n: { type: "number" } } },
  { id: "set_notebook_view", changes: true, kind: "tool", description: "How the model opens for a reader: open (true: in the notebook instead of Home), calculate (true: the story calculates when it opens; only when every step is a standard type and all data are stored in the model; with a map or with refresh also SQL and data from hosts the reader allowed), refresh (every so many minutes the sources are read again and the model calculates, 1 to 1440; 0: never), dashboard (true: it opens as a dashboard, only the charts and the figures of the story; a model without a story gets one with its charts), ask (true: the question field of the assistant shows on the dashboard) and hide, a list of pipeline, assistant and run; presentation, not protection", params: { open: { type: "boolean" }, calculate: { type: "boolean" }, refresh: { type: "number" }, dashboard: { type: "boolean" }, ask: { type: "boolean" }, hide: { type: "array" } }, required: [] },
  { id: "read_refresh", kind: "tool", description: "How fresh the figures of this model are: when they were updated, every how many minutes it refreshes by itself and when next, whether that is paused or failed, and which sources gave nothing new", params: {}, required: [] },
  { id: "refresh_now", kind: "tool", description: "Read the sources of the model again now and calculate, without waiting for the next refresh", params: {}, required: [] },
  { id: "pause_refresh", kind: "tool", description: "Pause the automatic refreshing on this screen (paused true) or resume it (paused false)", params: { paused: { type: "boolean" } }, required: [] },
  { id: "read_questions", kind: "tool", description: "The prewritten questions for a reader, with their answers and the figures of the last run; n gives one with its answer as written", params: { n: { type: "number" } }, required: [] },
  { id: "add_question", changes: true, kind: "tool", description: "Add a prewritten question with its answer to the notebook, for a reader; it works without the assistant. The answer is Markdown and may hold figures as {{step.column | year = 2050 | decimals 1}}", params: { question: { type: "string" }, answer: { type: "string" } } },
  { id: "edit_question", changes: true, kind: "tool", description: "Edit prewritten question n: its question, its answer, or its place (to)", params: { n: { type: "number" }, question: { type: "string" }, answer: { type: "string" }, to: { type: "number" } }, required: ["n"] },
  { id: "delete_question", changes: true, kind: "tool", description: "Remove prewritten question n of the notebook", params: { n: { type: "number" } } },
  { id: "read_calculation", kind: "tool", description: "How the outcome is calculated: the steps in order with the explanation of the maker and what they do; step gives one step with its settings and the figures of the last run", params: { step: { type: "string" }, offset: { type: "number" }, limit: { type: "number" } }, required: [] },
  { id: "show_calculation", kind: "tool", description: "Open the pop-up How is this calculated?, at a step when one is named", params: { step: { type: "string" } }, required: [] },
  { id: "read_calculation_log", kind: "tool", description: "The formulas of a step with the figures of the last run filled in, checked against its result: how a mean, correlation, t-test, regression or simulation was worked out. No step: which steps have formulas. part: the pair, column or term; variable and time: of a simulation; rows: the first rows worked out; table: the rows of a table the step made (data, or the name of its output), also in between; from: go on where more_from says",
    params: { step: { type: "string" }, part: { type: "string" }, variable: { type: "string" }, time: { type: "number" }, rows: { type: "boolean" }, table: { type: "string" }, from: { type: "number" } }, required: [] },
  { id: "show_formula", kind: "command", slash: "formula", slashArgs: "a step, or nothing for all", description: "Show how the model is calculated: every step in plain words, with its formulas and the figures filled in",
    params: { step: { type: "string" }, part: { type: "string" }, variable: { type: "string" }, time: { type: "number" } }, required: [], match: "^{show_formula}$", slashParams: (arg) => (arg.trim() ? { step: arg.trim() } : {}) },
  { id: "download_formula", changes: true, kind: "tool", description: "Download how the model is calculated, with the formulas and the figures, as a web page (html) or text (md)", params: { format: { enum: ["html", "md"] } }, required: [] },
  { id: "set_calculation_note", changes: true, kind: "tool", description: "Explain a step in plain words for the reader of How is this calculated?; an empty text removes it", params: { step: { type: "string" }, text: { type: "string" } } },
  { id: "read_map", kind: "tool", description: "The map of the notebook as it is now: the area in view, its layers, the legend with the part of the view per class, and the schools, hospitals and other places in view with their names", params: {}, required: [] },
  { id: "set_map_area", kind: "tool", description: "Move the map and calculate the figures for that area: lat, lon and width_km, or west, south, east and north. Temporary: the model stays as it is", params: { lat: { type: "number" }, lon: { type: "number" }, width_km: { type: "number" }, west: { type: "number" }, south: { type: "number" }, east: { type: "number" }, north: { type: "number" } }, required: [] },
  { id: "set_map_layer", kind: "tool", description: "Show another layer on the map (its name from read_map); empty: none", params: { layer: { type: "string" } }, required: [] },
  { id: "show_map_places", kind: "tool", description: "Show or hide the markers of one kind on the map, such as school or hospital", params: { kind: { type: "string" }, show: { type: "boolean" } }, required: ["kind"] },
  { id: "keep_map_area", changes: true, kind: "tool", description: "Let the map of this model open at the area that is in view now", params: {}, required: [] },
  { id: "read_water", kind: "tool", description: "The water film of the notebook (a flood, a dike breach, a high sea): the settings, the moment on show, the worst moment, and the course in hours with the level, the flow, the land under water and the residents there", params: {}, required: [] },
  { id: "show_water", kind: "tool", description: "Steer the water film: hour jumps to a moment, playing starts or stops it, speed 0.25 to 8, colours is depth, deepest or arrival, close_up zooms in on the town, preset chooses ready-made settings by name, place moves the map to a named place (read_water lists both)", params: { hour: { type: "number" }, playing: { type: "boolean" }, speed: { type: "number" }, colours: { type: "string" }, close_up: { type: "boolean" }, preset: { type: "string" }, place: { type: "string" } }, required: [] },
  { id: "read_sliders", kind: "tool", description: "The sliders of the notebook: their values now, their start and ends, and the outcome with these choices", params: {}, required: [] },
  { id: "set_slider", kind: "tool", description: "Move a slider of the notebook and calculate with that choice at once; without value it goes back to the start, without slider all do. Temporary: the model stays as it is", params: { slider: { type: "string" }, value: { type: "number" } }, required: [] },
  { id: "keep_choices", changes: true, kind: "tool", description: "Keep the choices of the sliders in the model as a variant and a scenario with this title", params: { title: { type: "string" } } },
  { id: "add_slider", changes: true, kind: "tool", description: "Add a slider to the notebook for one number: a cell of a stored table (cell: data, row, column) or a numeric setting of a step (param: step, name), with min, max, step, unit, and a note with figures such as {{step.column}} → {{step.column | choices}}; note_moved is added once it is moved, and min_text, start_text and max_text are words at the ends and the start", params: { label: { type: "string" }, cell: { type: "object" }, param: { type: "object" }, min: { type: "number" }, max: { type: "number" }, step: { type: "number" }, unit: { type: "string" }, note: { type: "string" }, note_moved: { type: "string" }, min_text: { type: "string" }, start_text: { type: "string" }, max_text: { type: "string" } }, required: ["label", "min", "max", "step"] },
  { id: "edit_slider", changes: true, kind: "tool", description: "Edit a slider of the notebook: its label, ends, step, unit, texts (note, note_moved, min_text, start_text, max_text), the number it is for, or its place (to)", params: { slider: { type: "string" }, label: { type: "string" }, cell: { type: "object" }, param: { type: "object" }, min: { type: "number" }, max: { type: "number" }, step: { type: "number" }, unit: { type: "string" }, note: { type: "string" }, note_moved: { type: "string" }, min_text: { type: "string" }, start_text: { type: "string" }, max_text: { type: "string" }, to: { type: "number" } }, required: ["slider"] },
  { id: "read_time", kind: "tool", description: "The time bar of the notebook: the moment it shows now, its first and last, and which texts and charts follow it", params: {}, required: [] },
  { id: "show_time", kind: "command", description: "Put the time bar of the notebook on a moment, such as the year 2040, or play or pause it: the texts and charts that follow it show that moment. No run, the model stays as it is", params: { at: { type: "string" }, play: { type: "boolean" } }, required: [],
    match: "^{polite}?\\s*(?:{time_put})(?:\\s+{polite_end})?\\s*[.!?]*$", args: (m, q) => ({ at: /\d[\d-]*/.exec(q)[0] }) }, // "show the year 2040 on the time bar"
  { id: "set_time_bar", changes: true, kind: "tool", description: "Give the notebook a time bar, or change it: step and column whose values are the moments (a year or a date), label, start. Texts follow it with {{step.column | year = chosen}}, a chart over that column gets a line, a chart with moment shows that moment", params: { step: { type: "string" }, column: { type: "string" }, label: { type: "string" }, start: { type: "string" } }, required: [] },
  { id: "delete_time_bar", changes: true, kind: "tool", description: "Remove the time bar from the notebook", params: {}, required: [] },
  { id: "delete_slider", changes: true, kind: "tool", description: "Remove a slider from the notebook; the number in the model stays", params: { slider: { type: "string" } } },
  { id: "make_embed_code", kind: "tool", description: "The HTML to show this model on another website (<q-studio>): address of the .qs file there, a fixed version (only on a site on GitHub Pages), start page, which icons of the side bar to hide, side bar, top bar, theme and height, the reader view, the full view or both with a button, and whether a visitor may run it (on), it runs when it opens (auto) or not at all (off), refresh (minutes: it reads its sources again and calculates, off, or default: what the model says) dashboard (on: only the charts and figures) and ai (on: visitors can ask the assistant questions; off without a choice)", params: { address: { type: "string" }, version: { type: "string" }, start: { enum: ["default", "home", "model", "all", "data", "scenarios", "pipeline", "notebook", "log", "run"] }, hide: { type: "array" }, sidebar: { enum: ["on", "off"] }, topbar: { enum: ["on", "off"] }, view: { enum: ["reader", "full", "both"] }, run: { enum: ["on", "off", "auto"] }, refresh: { type: "string" }, dashboard: { enum: ["default", "on", "off"] }, ai: { enum: ["on", "off"] }, theme: { enum: ["auto", "light", "dark"] }, height: { type: "number" } }, required: [] },
  { id: "show_view", kind: "tool", description: "Switch this screen between the reader view, the full view and the dashboard (only the charts and figures of the story) of the model", params: { view: { enum: ["reader", "full", "dashboard"] } } },
  { id: "delete_tour_step", changes: true, kind: "tool", description: "Remove step n from the guided tour (the last step gone: no tour)", params: { n: { type: "number" } } },
  { id: "tour_step", kind: "tool", description: "Go to step n of the tour; with act the step's action runs too (ask its question, run the model or show its page)", params: { n: { type: "number" }, act: { type: "boolean" } } },
  { id: "read_report", kind: "tool", description: "The report a Build report step makes from the last run: its items and its text as Markdown", params: { step: { type: "string" }, pipeline: { enum: ["model", "analysis"] } } },
  { id: "write_code_step", changes: true, kind: "tool", description: "Write a Python step for a need no form covers: give a one-sentence description and the code (data is a dict of columns, set result). The step is added unapproved; the person reads and approves the code before it runs", params: { description: { type: "string" }, code: { type: "string" }, after: { type: "string" }, pipeline: { enum: ["model", "analysis"] } } },
  { id: "export_xmile_model", changes: true, kind: "tool", description: "Export a system dynamics model as XMILE for Stella, iThink or Vensim: adds an Export SD model step fed by the System dynamics step's equations, constants and tables, with its start, stop and dt; the run offers the .xmile file", params: { step: { type: "string" }, pipeline: { enum: ["model", "analysis"] }, title: { type: "string" }, filename: { type: "string" }, time_units: { type: "string" } } },
  { id: "import_xmile_model", changes: true, kind: "tool", description: "Import a system dynamics model in XMILE (Stella, iThink, Vensim export): adds an Import SD model step and a System dynamics step that runs it, with start, stop and dt from the file", params: { content: { type: "string" }, path: { type: "string" }, pipeline: { enum: ["model", "analysis"] } } },
  { id: "read_publication", kind: "tool", description: "The page a Publish model page step makes from the last run: its items, audience, tour, sources with licences and its text", params: { step: { type: "string" }, pipeline: { enum: ["model", "analysis"] } } },
  { id: "download_publication", changes: true, kind: "tool", description: "Download the page of a Publish model page step as one HTML file, to put on a website; says which included data has no named licence", params: { step: { type: "string" }, pipeline: { enum: ["model", "analysis"] } } },
  { id: "read_dashboard", kind: "tool", description: "The dashboard a Make dashboard step shows from the last run: its items (charts with their text, tables with rows), the filters and their values", params: { step: { type: "string" }, pipeline: { enum: ["model", "analysis"] } } },
  { id: "zoom_map", kind: "tool", description: "Zoom the picture of a map (Map by region) in or out, or to a place: place is a region, or a word in the name or the hint of circles; or lat and lon. times: how many times larger, 1 to 64. whole shows all. Without arguments: what is on view. The figures stay the same", params: { zoom: { enum: ["in", "out", "whole"] }, place: { type: "string" }, lat: { type: "number" }, lon: { type: "number" }, times: { type: "number" }, step: { type: "string" } }, required: [] },
  { id: "set_dashboard_filter", changes: true, kind: "tool", description: "Set a filter of a dashboard to one value (empty: all values); tables with that column show only matching rows", params: { step: { type: "string" }, column: { type: "string" }, value: { type: "string" }, pipeline: { enum: ["model", "analysis"] } } },
  { id: "download_dashboard", changes: true, kind: "tool", description: "Download a dashboard as one HTML file, with the filters as they are set", params: { step: { type: "string" }, pipeline: { enum: ["model", "analysis"] } } },
  { id: "download_report", changes: true, kind: "tool", description: "Download the report of a Build report step (HTML or Markdown, as the step says)", params: { step: { type: "string" }, pipeline: { enum: ["model", "analysis"] } } },
  { id: "end_tour", kind: "tool", description: "Close the tour", params: {} },
  // In-place editing (owner, 2026-12-19): every text of the model file, by path.
  { id: "list_examples", kind: "tool", description: "The example models by field (physics, biology, economics, …): file, title, field and kind (live data, simulation or analysis); with words, a field or a kind only those that match, each with a sentence about it; show: also open the window with them for the person. open_model opens one", params: { words: { type: "string" }, field: { type: "string" }, kind: { enum: ["live", "simulation", "analysis"] }, show: { type: "boolean" } }, required: [] },
  { id: "read_model_texts", kind: "tool", description: "Every text of the model file by path (title, field, description, theory, references, exercises, data titles, step names, tour steps, other names, loop names, main chart), with which ones are locked (id, format, licence and source of external data)", params: {} },
  { id: "edit_model_text", changes: true, kind: "tool", description: "Change one text of the model file by its path (read_model_texts lists them; lists one item per line; empty removes); kept as a draft in this browser until the model is saved", params: { path: { type: "string" }, value: { type: "string" } } },
  { id: "remember_alias", changes: true, kind: "tool", description: "Remember another word for a variable (\"bevolking\" = pop), so questions with that word find it; empty variable forgets the word", params: { word: { type: "string" }, variable: { type: "string" } } },
  { id: "read_assistant_size", kind: "tool", description: "The assistant size of this computer (XS, S or M; S is the default): the recommended size (or no language model, on a graphics card with 1 GB) and why, the next size to try when the present one runs smoothly, which sizes were renamed, removed or are another language model since when (changed), whether no language model can run here, with the cause (no_language_model: the browser is too old, or the graphics card cannot do it), per size the language model behind it (such as Gemma 4 E4B), how many GB it downloads, whether it may be chosen or why not, a warning and the measured speed, the failed attempts, whether the language model is loaded, the graphics card and its memory when known, and the last time a size made the GPU stop (which size, when; how: gpu = reported by the browser, page = the page went down), and the last time the language model loaded again by itself and why, and whether the browser blocks the GPU now (then the person must refresh the page)", params: {} },
  { id: "set_background_download", kind: "tool", description: "Prepare the assistant in the background (⚙ Settings): on, the language model for this computer is downloaded once after the page has opened, without starting it; off, a download at work stops, what is in stays, and the first question downloads the rest", params: { on: { type: "boolean" } } },
  { id: "set_load_at_start", kind: "tool", description: "Load the assistant at start (⚙ Settings): on, the chosen size loads in the background when its weights are in this browser and no other tab uses the GPU; off, it loads at the first question", params: { on: { type: "boolean" } } },
  { id: "set_assistant_size", kind: "tool", description: "Choose the assistant size for this computer (kept for every model) and load it; any size may be tried; a size that makes the GPU stop once, or does not fit three times, goes back to the recommended size; the GPU is reset first", params: { size: { type: "string", enum: ["XS", "S", "M"] } } },
  { id: "set_main_variable", changes: true, kind: "tool", description: "Set the variable of the model's main chart (shown with a star); empty: the first variable of the first chart", params: { variable: { type: "string" } } },
  { id: "read_review", kind: "tool", description: "What Review concepts and relations lists: other names of variables, loop names, the main chart and the relations between sources, proposed or confirmed", params: {} },
  { id: "delete_relation", changes: true, kind: "tool", description: "Delete the relation (proposal and confirmation) between two data entries", params: { a: { type: "string" }, b: { type: "string" } } },
  { id: "list_terms", kind: "tool", description: "The terms that are clickable in answers, with the explanation page each opens", params: {} },
  { id: "read_term", kind: "tool", description: "The explanation of a term (by id or word, such as 'balancing loop') from the step pages: page, section and text", params: { term: { type: "string" } } },
  { id: "open_term", kind: "tool", description: "Open a term's explanation in a popup for the person, without a new notebook cell", params: { term: { type: "string" } } },
  { id: "list_concepts", kind: "tool", description: "The core concepts sources can be mapped to (unemployment_rate, gdp, inflation, population) and the five relations", params: {} },
  { id: "read_relations", kind: "tool", description: "How the model's sources of one concept relate: confirmed relations, and proposals that count as Unknown until a person confirms them", params: {} },
  { id: "map_series", changes: true, kind: "tool", description: "Link a data entry to a core concept (or null to unlink)", params: { data: { type: "string" }, concept: { type: "string" } } },
  { id: "propose_relation", changes: true, kind: "tool", description: "Propose the relation of two data entries from their stated definitions; it stays Unknown until a person confirms it", params: { a: { type: "string" }, b: { type: "string" } } },
  { id: "confirm_relation", changes: true, kind: "tool", description: "A person confirms (or overrules) the relation of two data entries: Exact, Convertible, Approximate, Incompatible or Unknown, with a note why", params: { a: { type: "string" }, b: { type: "string" }, relation: { type: "string" }, note: { type: "string" } } },
  { id: "office_search", kind: "tool", description: "Search the tables of an office or portal by words: SSB (Norway), SCB (Sweden), CSO (Ireland), PSA (Philippines), GEOSTAT (Georgia), STATCAN (Canada), BOC (Bank of Canada), MALAYSIA, SINGAPORE, ILCBS (Israel), UNHCR (refugees), NASA (weather anywhere), NOAA (weather stations; words: latitude, longitude), USGS (earthquakes), TREASURY, NYFED, BLS (US jobs, prices), CDC (US health), and the portals QATAR, DATAGOVIL, CHILE, TUNISIA. Without words: all of them, A to Z, 50 at a time (from = the number to start at)", params: { office: { type: "string" }, words: { type: "string" }, from: { type: "integer" } } },
  { id: "office_table", kind: "tool", description: "The variables of a table of an office or portal of office_search, with their codes and titles, its licence and last update; a free variable takes text (a year, a place, values of a column)", params: { office: { type: "string" }, table: { type: "string" } } },
  { id: "add_office_data", changes: true, kind: "tool", description: "Add a table of an office or portal of office_search to the model as named data; filter {variable: [codes or text]}, a variable left out is read whole", params: { name: { type: "string" }, office: { type: "string" }, table: { type: "string" }, filter: { type: "object" }, title: { type: "string" } } },
  { id: "add_cbs_data", changes: true, kind: "tool", description: "Add a CBS table selection to the model as named data (licence CC BY 4.0)", params: { name: { type: "string" }, table: { type: "string" }, filter: { type: "object" }, measures: { type: "array" }, title: { type: "string" } } },
  { id: "add_sdmx_data", changes: true, kind: "tool", description: "Add series of an SDMX dataflow of the ECB, Eurostat (ESTAT) or OECD to the model as named data; choose them with key (codes in key order, joined by .) or filter {dimension: [codes]}", params: { name: { type: "string" }, provider: { type: "string" }, flow: { type: "string" }, key: { type: "string" }, filter: { type: "object" }, start: { type: "string" }, title: { type: "string" } } },
  { id: "sdmx_search", kind: "tool", description: "Search by words (English) the dataflows of provider ESTAT (Eurostat), OECD, UNICEF, UAE or ECB (exchange and interest rates, money supply). Without words: all of them, A to Z, 50 at a time (from = the number to start at)", params: { provider: { type: "string" }, words: { type: "string" }, from: { type: "integer" } } },
  { id: "sdmx_table", kind: "tool", description: "One dataflow of ESTAT, OECD or ECB: its dimensions with codes, and main series; with dim and words the codes of one dimension; with key or filter {dimension: [codes]} the series it holds and their last value", params: { provider: { type: "string" }, flow: { type: "string" }, dim: { type: "string" }, words: { type: "string" }, key: { type: "string" }, filter: { type: "object" } } },
  { id: "sdmx_preview", kind: "tool", description: "The series a key or filter {dimension: [codes]} of a dataflow (ESTAT, OECD, ECB) holds, each with its title, last period and last value, before it is added", params: { provider: { type: "string" }, flow: { type: "string" }, key: { type: "string" }, filter: { type: "object" } } },
  { id: "wb_search", kind: "tool", description: "Search the indicators of the World Bank by words (English): population, GDP, poverty, health, education, climate, governance, bank accounts, wealth, logistics, for every country. Without words: all of them, A to Z, 50 at a time (from = the number to start at)", params: { words: { type: "string" }, from: { type: "integer" } } },
  { id: "wb_table", kind: "tool", description: "A World Bank indicator: definition, origin, licence, last update and its latest figures for countries (ISO codes or names, joined by ;) and years", params: { indicator: { type: "string" }, countries: { type: "string" }, start: { type: "string" }, end: { type: "string" } } },
  { id: "add_wb_data", changes: true, kind: "tool", description: "Add a World Bank indicator to the model as named data; countries joined by ; (left out: every country and region)", params: { name: { type: "string" }, indicator: { type: "string" }, countries: { type: "string" }, start: { type: "string" }, end: { type: "string" }, title: { type: "string" } } },
  { id: "owid_search", kind: "tool", description: "Search the charts of Our World in Data by words (English): long series for every country on health, population, energy, climate, food, poverty, education, technology, war. Without words: all of them, A to Z, 50 at a time (from = the number to start at)", params: { words: { type: "string" }, from: { type: "integer" } } },
  { id: "owid_table", kind: "tool", description: "A chart of Our World in Data: what it shows, units, the licences of its figures, last update and its latest figures for countries (names or ISO codes, joined by ;) and years; chart is its id (life-expectancy) or its web address", params: { chart: { type: "string" }, countries: { type: "string" }, start: { type: "string" }, end: { type: "string" } } },
  { id: "add_owid_data", changes: true, kind: "tool", description: "Add the figures of a chart of Our World in Data to the model as named data; countries joined by ; (left out: every country and region)", params: { name: { type: "string" }, chart: { type: "string" }, countries: { type: "string" }, start: { type: "string" }, end: { type: "string" }, title: { type: "string" } } },
  { id: "list_map_layers", kind: "tool", description: "The layers of a map service at an https address (WCS: squares with a value, OGC API Features or WFS: areas with figures, WMS: only a picture); words filters them", params: { address: { type: "string" }, words: { type: "string" } }, required: ["address"] },
  { id: "add_map_data", changes: true, kind: "tool", description: "Add a layer of a map service (list_map_layers) as named data, read for the area of the map. min and max: values for the classes of a layer without its own; datetime: the moment, for areas with more than one; missing_below: lower values are no figure and do not count", params: { name: { type: "string" }, address: { type: "string" }, layer: { type: "string" }, title: { type: "string" }, unit: { type: "string" }, min: { type: "number" }, max: { type: "number" }, datetime: { type: "string" }, missing_below: { type: "number" }, licence: { type: "string" } }, required: ["name", "address", "layer"] },
  { id: "prepare_map_overview", changes: true, kind: "tool", description: "Count a map service layer of the model beforehand for large areas, and keep the counts in the model, so a map of a whole country gives its figures at once. Runs on in the background; read_dataset tells how far. remove: true takes the counts away; west, south, east, north: only this area", params: { name: { type: "string" }, remove: { type: "boolean" }, west: { type: "number" }, south: { type: "number" }, east: { type: "number" }, north: { type: "number" } }, required: ["name"] },
  { id: "add_table_data", changes: true, kind: "tool", description: "Add a table typed or pasted by the person (or written by you) as named data stored in the model file: text with the column names in the first row, cells split by tabs, commas or semicolons; up to 5000 rows", params: { name: { type: "string" }, text: { type: "string" }, title: { type: "string" } } },
  { id: "read_stored_data", kind: "tool", description: "The tables stored in the model file: where they come from, when they were retrieved, and whether they can be refreshed or why not. name: one of them", params: { name: { type: "string" } }, required: [] },
  { id: "check_new_data", kind: "tool", description: "Get the figures of a stored table from its source again and compare: rows added, removed and changed, the largest differences, the date. Replaces nothing", params: { name: { type: "string" } } },
  { id: "replace_data", changes: true, kind: "tool", description: "Replace a stored table by the new figures that check_new_data just showed. A person confirms this", params: { name: { type: "string" } } },
  { id: "embed_data", changes: true, kind: "tool", description: "Store named data that comes from a file (from the computer, the workspace or the web) in the model file, so it travels with the model and can get variants; up to 5000 rows", params: { name: { type: "string" } } },
  { id: "read_column_names", kind: "tool", description: "The readable names of columns (ALLSKY_SFC_SW_DWN shows as its description): the column, its readable name, where the name comes from, and open proposals. data: one source", params: { data: { type: "string" } }, required: [] },
  { id: "set_column_name", changes: true, kind: "tool", description: "Give a column of named data a readable name, shown in lists and on charts; the data and steps keep the column. Without name: accept the proposed one", params: { data: { type: "string" }, column: { type: "string" }, name: { type: "string" } }, required: ["data", "column"] },
  { id: "remove_column_name", changes: true, kind: "tool", description: "Take the readable name of a column, or a proposal for it, away", params: { data: { type: "string" }, column: { type: "string" } }, required: ["data", "column"] },
  { id: "propose_column_names", kind: "tool", description: "Propose readable names for difficult columns, simpler ones for technical source names; the person accepts each. names: {column: name}, only what data or source tell", params: { data: { type: "string" }, columns: { type: "array" }, names: { type: "object" } }, required: ["data"] },
  { id: "refresh_column_names", kind: "tool", changes: true, description: "Read the readable names of columns again from the source's own description", params: { data: { type: "string" } }, required: ["data"] },
  { id: "add_data", changes: true, kind: "tool", description: "Add a workspace file (relative path) or an https:// address to the model as named data", params: { name: { type: "string" }, source: { type: "string" } } },
  { id: "list_model_file_data", kind: "tool", description: "The data of another model file of the workspace (a path such as models/other.qs)", params: { path: { type: "string" } } },
  { id: "copy_model_file_data", changes: true, kind: "tool", description: "Copy named data from another model file of the workspace into this model", params: { path: { type: "string" }, name: { type: "string" } } },
  { id: "find_sources_for_question", kind: "tool", description: "Candidate tables of Eurostat, OECD, CBS, ECB, the World Bank, Our World in Data, UNICEF and offices outside Europe for a research question, with years, licence and how to add each. extra_words: synonyms or other languages that widen the search", params: { question: { type: "string" }, extra_words: { type: "array" }, providers: { type: "array" } } },
  { id: "read_data_rows", kind: "tool", description: "Rows of named data of the model: the first n (at most 200), or n rows from a row number", params: { name: { type: "string" }, n: { type: "number" }, from: { type: "number" } } },
  { id: "find_data_rows", kind: "tool", description: "Search a text or number in every column of all rows of named data; gives how many rows hold it and the first of them with their row numbers", params: { name: { type: "string" }, text: { type: "string" }, n: { type: "number" } }, required: ["name", "text"] },
  { id: "open_data_rows", kind: "tool", description: "Open the rows of named data on the Data page, at a row number, at the first hit of a search text, or filtered on a text", params: { name: { type: "string" }, row: { type: "number" }, find: { type: "string" }, filter: { type: "string" } }, required: ["name"] },
  { id: "open_add_data", kind: "tool", description: "Open the Add data wizard on the Data page, optionally at a step: public, file, type (type or paste a table), url or workspace", params: { from: { type: "string" } } },
  { id: "open_model", changes: true, kind: "tool", description: "Open a model file of this workspace by its path, such as models/bathtub_sd.qs", params: { path: { type: "string" } } },
  // Errors and diagnostics (A31).
  { id: "read_diagnostics", kind: "tool", description: "The errors of this session explained (what happened, what to do) and the diagnostics report: browser, storage, workers, last log lines. Nothing is sent anywhere" },
  // No work lost (A30): unsaved work kept per model in this browser.
  { id: "list_drafts", kind: "tool", description: "Unsaved work kept in this browser, per model: source, title, when, size" },
  { id: "open_draft", changes: true, kind: "tool", description: "Open the unsaved work kept for a model source", params: { source: { type: "string" } } },
  { id: "discard_draft", changes: true, kind: "tool", description: "Throw away the unsaved work kept for a model source", params: { source: { type: "string" } } },
  // One tab edits a model, one tab holds the assistant (owner, 2026-12-21).
  { id: "reload_step_types", kind: "tool", description: "Try again to load the step types whose definition did not load when the app started (read_workspace and read_diagnostics name them), and say which are loaded now" },
  { id: "read_tabs", kind: "tool", description: "Whether this tab edits the open model or shows it read-only because another Quopt Studio tab edits it, and whether the assistant is loaded here, in another tab or nowhere" },
  { id: "take_over_editing", changes: true, kind: "tool", description: "Move editing of the open model to this tab, with the other tab's latest changes; the other tab becomes read-only" },
  { id: "use_assistant_here", changes: true, kind: "tool", description: "Ask the tab that holds the assistant to let go of its language model, so the next question loads it in this tab" },
  // Help and the legal pages (A28, A35): the same texts as the Help menu.
  { id: "read_version", kind: "tool", description: "The version of Quopt Studio, whether this browser was just updated (and from which version), how many old language model files were removed, and the change log" },
  { id: "list_help", kind: "tool", description: "The Help topics: getting started, how to make a model easy for the AI assistant, keyboard shortcuts, questions and answers, system requirements, privacy, terms of use, imprint, source code, licences of included parts, support; and that Quopt Studio is experimental" },
  { id: "read_help", kind: "tool", description: "The text of one Help topic (Markdown), with this site's facts such as the support address and where the source code is", params: { topic: { type: "string", description: "about, start, edit, charts, ai, website, keys, faq, requirements, privacy, terms, imprint, source, licences, changes or support" } }, required: ["topic"] },
  { id: "open_help", kind: "tool", description: "Open the Help window at a topic for the person", params: { topic: { type: "string", description: "A topic id from list_help" } } },
  { id: "read_support", kind: "tool", description: "Whether this browser runs Quopt Studio fully, with limits or not at all: the browser and version, what is missing (WebGPU, OPFS, memory, screen) and what that means, and what still works; also how long this start of the app took, per stage" },
  { id: "read_question_sharing", kind: "tool", description: "Whether the person shares questions with the operator of this website to improve the assistant: offered here or not, on or off, and whether it holds for the open model (only an unchanged example)" },
  { id: "set_question_sharing", kind: "tool", description: "Turn sharing of questions with the operator of this website on or off (Settings); only when the person says so", params: { on: { type: "boolean" } }, required: ["on"] },
  { id: "storage_status", kind: "tool", description: "The browser storage: where drafts go, whether it is persistent, how much is used, the last storage error, unsaved changes" },
  { id: "find_steps", kind: "tool", description: "Search the step catalogue by words or a question, optionally within a category: id, title, category, a short sentence, description, and whether the step reads large files in blocks or needs its whole table in memory" },
  { id: "list_modules", kind: "tool", description: "The step modules this app has: id, title, description and parameter schema" },
  { id: "explain_step_result", kind: "tool", description: "How a step result came about: the module and inputs it was made from, back to the data, the settings and what the last run did; output: the result's name (default the first)", params: { step: { type: "string" }, output: { type: "string" }, pipeline: { enum: ["model", "analysis"] } }, required: ["step"] },
  { id: "debug_code", kind: "tool", description: "Run the approved code of a Python step line by line: what every line made or changed, the line and the error where it goes wrong, what goes in and what comes out", params: { step: { type: "string" }, pipeline: { enum: ["model", "analysis"] } }, required: ["step"] },
  { id: "read_step", kind: "tool", description: "A step: its module, parameters, problems and the first rows of its result. options: every setting it has, with its name on the page, what is still to choose, the choices, and the columns to choose from (also before a run); words: only the settings with these words. Also how the step handles large files, or why it cannot", params: { step: { type: "string" }, options: { type: "boolean" }, words: { type: "string" }, pipeline: { enum: ["model", "analysis"] } }, required: ["step"] },
  { id: "set_params", changes: true, kind: "tool", description: "Set parameters of a step (null removes one); returns the problems the step has then", params: { step: { type: "string" }, params: { type: "object" }, pipeline: { enum: ["model", "analysis"] } }, required: ["step", "params"] },
  // Repair a mistake (A48, owner, 2026-12-25): repair-ui.js.
  { id: "find_repairs", kind: "tool", description: "The mistakes in the pipeline that have one clear repair (did you mean): a wrong name of a column, dataset, value, choice or input, also after a failed run; and the Python code that stopped. The mistakes without a clear repair are named too", params: { step: { type: "string" }, pipeline: { enum: ["model", "analysis"] } }, required: [] },
  { id: "apply_repair", changes: true, kind: "tool", description: "Do one repair of find_repairs: put the right name in the step. repair: its id, when the step has more than one", params: { step: { type: "string" }, repair: { type: "string" }, pipeline: { enum: ["model", "analysis"] } }, required: ["step"] },
  { id: "propose_code_repair", kind: "tool", description: "Propose better code for a Python step that went wrong; the person sees the difference and decides. Without code: the app's own repair, or the code, its error and the columns to write it from", params: { step: { type: "string" }, code: { type: "string" }, why: { type: "string" }, pipeline: { enum: ["model", "analysis"] } }, required: ["step"] },
  // The tools of the assistant's tool loop (owner, 2026-12-20): tool-meta.js.
  ...AGENT_INTENTS,
];
export const byId = Object.fromEntries(INTENTS.map((x) => [x.id, x]));
// The pattern of an intent, built from the phrase packs.
export const pattern = (id) => rx(byId[id].match);

// A command typed in the bar: {id, params} or null. Questions are not commands.
export function matchCommand(text) {
  const q = String(text ?? "").trim();
  for (const it of INTENTS) {
    if (it.kind !== "command") continue;
    if (it.test ? it.test(q) : pattern(it.id).test(q)) {
      const m = it.match ? q.match(pattern(it.id)) : null;
      return { id: it.id, params: it.args ? it.args(m, q) : {} };
    }
  }
  return null;
}
// Which intent a text is, commands first: for the registry test and the
// assistant's "what would this do" tool. {id, params} or null.
export function recognise(text) {
  const c = matchCommand(text);
  if (c) return c;
  const q = String(text ?? "").trim();
  for (const it of INTENTS) {
    if (it.kind !== "question" || !it.match) continue;
    const m = q.match(pattern(it.id));
    if (m) return { id: it.id, params: it.args ? it.args(m, q) : {} };
  }
  return null;
}
// The module a person means: its id ("data.distinct"), the last part of it
// ("distinct") or its title ("Remove duplicates"), case and spaces ignored;
// else the one whose title holds every word. defs: module definitions.
export function findModule(defs, text, { inside: within = true } = {}) {
  const n = (s) => String(s ?? "").toLowerCase().replace(/[\s_.-]+/g, " ").trim();
  const q = n(text);
  if (!q) return null;
  const hit = defs.find((d) => n(d.id) === q || n(d.id.split(".").pop()) === q || n(d.title) === q);
  if (hit) return hit;
  // A step's other names (aliases in its JSON, A17): "t-test", "anova", "logistic regression".
  const al = defs.filter((d) => (d.aliases ?? []).some((a) => n(a) === q));
  if (al.length === 1) return al[0];
  // Inside a longer text: the step with the longest alias found wins ("logistic regression" over "regression").
  const len = (d) => !within ? 0 : Math.max(0, ...(d.aliases ?? []).map(n).filter((a) => a.length > 3 && ` ${q} `.includes(` ${a} `)).map((a) => a.length));
  const best = Math.max(0, ...defs.map(len));
  const inside = best ? defs.filter((d) => len(d) === best) : [];
  if (inside.length === 1) return inside[0];
  const words = q.split(" ").filter((w) => w.length > 2);
  const some = defs.filter((d) => words.length && words.every((w) => n(`${d.title} ${d.id}`).includes(w)));
  return some.length === 1 ? some[0] : null;
}
// The step a typed "add …" means. The whole text is its name ("add remove duplicates"): the app adds it by itself.
// A longer request says more than that ("add a sort step after src with the largest first") and once added the
// wrong step, because a word further on is a name too (owner, 2026-12-27): that is for the assistant, null here.
// alone: no assistant can carry it out; then the step named first, unless the rest names a step of the pipeline.
export function commandModule(defs, text, { alone = false, steps = [] } = {}) {
  const t = String(text ?? "").trim().replace(/[\s.!?]+$/, "").replace(rx("^{article}\\s+"), ""), name = t.replace(rx("\\s+{step_word}$"), "");
  const hit = findModule(defs, t, { inside: false }) ?? findModule(defs, name, { inside: false });
  if (hit || !alone) return hit;
  const words = t.split(/\s+/), low = ` ${t.toLowerCase().replace(/[\s,.;:!?“”"']+/g, " ")} `;
  if (steps.some((s) => [s.id, s.title].filter(Boolean).some((n) => low.includes(` ${String(n).toLowerCase()} `)))) return null;
  for (let k = words.length - 1; k > 0; k--) { const d = findModule(defs, words.slice(0, k).join(" "), { inside: false }); if (d) return d; }
  return null;
}
// The slash commands, in the order the list shows them.
const SLASH_ORDER = ["run", "stop", "explain", "formula", "chart", "table", "scenario", "export", "tour", "maketour", "review", "where", "help"];
export const SLASH_INTENTS = SLASH_ORDER.map((s) => INTENTS.find((x) => x.slash === s));

// The tool list for a language model (JSON schema per intent) and for the
// app's own API: what Quopt Studio can do, in one list.
// Intents that change the model, the notebook or what is stored (ADR-0038).
// Typed by the person, they run. Proposed by a language model, by text in a
// model file or by a data source, they run only after the person confirms.
export const CHANGING = INTENTS.filter((x) => x.changes).map((x) => x.id);
export function needsConfirmation(id, origin = "user") {
  return origin !== "user" && !!byId[id]?.changes;
}
export function toolList() {
  const ex = examples();
  return INTENTS.map((x) => ({
    name: x.id, kind: x.kind, description: x.description, ...(x.slash ? { slash: `/${x.slash}` } : {}), ...(x.changes ? { confirm: true } : {}),
    parameters: { type: "object", properties: x.params ?? {}, required: x.required ?? Object.keys(x.params ?? {}) },
    examples: (ex[x.id] ?? []).map((e) => e.text),
  }));
}
export const LANGUAGES = PACKS.map((p) => ({ id: p.id, name: p.name }));
