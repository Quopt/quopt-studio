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
// Help, legal pages and the experimental notice (ROADMAP A28, A35). One place
// for the texts, so the Help menu, the assistant (list_help, read_help) and
// the tests read the same words. Site facts that differ per installation
// (support address, company registration, where the source code is) come from
// SITE in config.js, which a hosted site overrides with site.json (A26).
import { MINIMUM, WEBGPU_FROM } from "./support.js";
import { CBS_BASE } from "./cbs.js";
import { PROFILES } from "./sdmx.js";
import { WB_BASE } from "./worldbank.js";
import { OWID_BASE } from "./owid.js";
import { JSONSTAT_OFFICES, canChoose } from "./jsonstat.js";
import { OPEN_SOURCES, hostsOf } from "./open-data.js";
import { WIKIDATA_HOST, CROSSREF_HOST, DATACITE_HOST, DOAJ_HOST, EXPLAINED_HOST, wikiHost, customUrl, hostOf } from "./web-search.js";

export const EXPERIMENTAL = "Quopt Studio is experimental software. Results can be wrong: check every number that matters against another source or method before you use it.";

const NAMES = { chrome: "Chrome", edge: "Edge", firefox: "Firefox", safari: "Safari" };
const missing = (v, what) => (v ? v : `(${what}: not filled in yet)`);

// Only on a site that takes them (ADR-0051).
const SHARED = (s) => `
**Questions you choose to share.** Off until you turn it on, in *Settings › Share questions* or when the app asks you once. It works only while an example of this site is open that you did not change. Questions about your own models, your own data or an example you changed are never sent.

- **What is sent:** your question, the answer in words, the name and version of the example, the size and name of the language model, the version of the app, and how long the answer took and how many tokens it had. We keep the date, but not the time, your name or your IP address. Do not type personal data in a question.
- **What we do with it:** ${missing(s.owner, "operator")} uses the questions to test and train the assistant. An AI service, Claude by Anthropic, reads them for us and picks the useful ones. We remove questions in which we find personal data.
- **How long:** our web server deletes a question after we have collected it, and after 30 days at the latest. Useful questions stay in a private archive at GitHub for as long as we test and train with them.
- **Your choice:** we use the questions only with your consent. You can stop at any time in *Settings › Share questions*; from then on nothing is sent. Each shared answer shows a code. Send that code to the address below and we remove the question.
`;

/** Every outside service the app itself can ask, for Help › Privacy: {name, host, sent}.
 *  The statistical offices come from their registries (sdmx.js, jsonstat.js), so an office
 *  added there is listed by itself. A service with a module of its own gets a line here;
 *  help.test.mjs fails when a host of data/trusted_hosts.json is not in this list. */
export function outsideServices(site = {}) {
  const data = "Table and selection", search = "Table and selection; search words", web = "Search words, only with web search and this source on";
  const engine = customUrl(site.webSearch, "x") ? hostOf(site.webSearch) : "";
  return [
    { name: "Statistics Netherlands (CBS)", host: hostOf(CBS_BASE), sent: search },
    ...Object.values(PROFILES).map((o) => ({ name: o.name, host: hostOf(o.base), sent: data })),
    { name: "World Bank", host: hostOf(WB_BASE), sent: "Indicator, countries and years" },
    { name: "Our World in Data", host: `${hostOf(OWID_BASE)}, api.ourworldindata.org`, sent: "Chart; search words" },
    ...Object.entries(JSONSTAT_OFFICES).map(([id, o]) => ({ name: o.name, host: hostOf(o.base), sent: canChoose(id) ? search : "Table" })),
    ...Object.entries(OPEN_SOURCES).map(([id, o]) => ({ name: o.name, host: hostsOf(id).join(", "), sent: o.search === "live" ? search : data })),
    { name: "OpenFreeMap (the background map in a story)", host: "tiles.openfreemap.org", sent: "The area of the map you look at" },
    { name: "RIVM (maps of the Netherlands)", host: "data.rivm.nl", sent: "Map layer and the area of the map you look at" },
    { name: "PDOK (maps and areas of the Netherlands)", host: "api.pdok.nl", sent: "Map layer and the area of the map you look at" },
    { name: "NOAA Space Weather Prediction Center (only an example)", host: "services.swpc.noaa.gov", sent: "Which table is asked" },
    { name: "GeyserTimes (only an example)", host: "www.geysertimes.org", sent: "Which geyser and period" },
    { name: "Wikipedia", host: `${wikiHost("en")}, ${wikiHost("nl")}`, sent: web },
    { name: "Eurostat Statistics Explained (definitions)", host: EXPLAINED_HOST, sent: web },
    { name: "Wikidata (facts)", host: WIKIDATA_HOST, sent: web },
    { name: "Crossref (publications)", host: CROSSREF_HOST, sent: `${web}; the DOI you check` },
    { name: "DataCite (datasets and software)", host: DATACITE_HOST, sent: "The DOI you check, only with web search and this source on" },
    { name: "DOAJ (open access articles)", host: DOAJ_HOST, sent: web },
    ...(engine ? [{ name: "The search engine of this website", host: engine, sent: web }] : []),
  ];
}

/** MODEL_FOR_AI.md as a Help topic: without its title (Help shows one), and a link to a part of the page as plain words. */
const guideText = (md) => (md ? String(md).replace(/<!--[\s\S]*?-->\n?/g, "").replace(/^# .*\n+/, "").replace(/\[([^\]]+)\]\(#[^)]*\)/g, "$1").trim()
  : "The guide could not be loaded. It is also on [GitHub](https://github.com/Quopt/quopt-studio/blob/main/MODEL_FOR_AI.md).");

/** The topics: id, title, words a question may use, and a function that writes the Markdown. */
// The maker of the software; the operator of a website (SITE.owner, site.json) may be someone else.
const MAKER = "Quopt IT Services B.V.";
export const TOPICS = [
  { id: "about", title: "About Quopt Studio", words: ["about quopt", "what is quopt", "experimental", "who makes"],
    md: (s) => `**${EXPERIMENTAL}**

Quopt Studio runs statistics, simulation models and data analysis in your browser: Python (Pyodide) in Web Workers, an optional language model on your own GPU, and data that you load yourself or that is fetched straight from public statistical offices.

- Version ${s.version}.
- Made by ${MAKER} and licensed under the GNU Affero General Public License 3.0, or a commercial licence from ${MAKER}${s.owner && s.owner !== MAKER ? `\n- This website is run by ${missing(s.owner, "operator")}, not by ${MAKER}` : ""}
- The statistical steps are tested against reference software (SciPy, statsmodels, R examples), but tests cannot cover every data set. Read each step's explanation page (ⓘ) for its assumptions and pitfalls.` },
  { id: "start", title: "Getting started", words: ["getting started", "get started", "how do i start", "how do i use", "first steps", "tutorial"],
    md: () => `1. **Open a model.** Home lists example models; *Model › Open model…* opens a \`.qs\` file from your computer, or a link.
2. **Run it.** *▶ Run model* (or type \`/run\` in the command bar). The first run loads Python, which takes a few seconds; later runs are quicker.
3. **Look at the results.** Every run lands in the notebook with its charts and tables. *Pipeline* shows each step; select a step to see its result and settings, and ⓘ for what it does.
4. **Ask.** Type a question in the command bar ("Why does the queue grow?", "What does this model do?"). The ✦ next to a chart, table or step asks about that thing. The app's own explanation shows at once, also without a language model. The ▾ at the end of the command bar opens the list of your questions and their answers; what the assistant asks back stands there too, and the notebook gets only the real answer. The list holds the last 200 questions per model.
5. **Change and compare.** *Scenarios* holds variants of the model; *Data* adds data; the pipeline takes new steps.
6. **Keep your work.** *Model › Save model as* writes a \`.qs\` file. Unsaved changes are kept in this browser and offered again when you come back.

Many models have a guided tour: type \`/tour\`.` },
  { id: "edit", title: "Changing the texts of a model", words: ["edit", "change the title", "rename", "description", "references", "theory", "other name", "alias", "main chart", "make tour", "review concepts", "tour step", "edit tour", "read-only", "edit here", "second tab", "use it here"],
    md: () => `Every text of a model can be changed where you see it: the title, field, description, theory, references and exercises on the *Model* page, the title of a data source, a run in the notebook and the steps of the tour.

- **Click the text**, type, and press **Enter** (in a longer text **Ctrl+Enter**) or click elsewhere. **Esc** cancels. A toast offers **Undo**.
- Changes are kept in this browser as unsaved work; *Save model as .qs* writes them into the file.
- One tab edits a model. Open the same model in a second tab and that tab shows it **read-only**, with **Edit here** to move editing there; when the editing tab closes, the other one edits again with its latest changes. The assistant also runs in one tab at a time: another tab offers **Use it here**.
- **Locked**: the model's id, the format version, and the licence and source of external data (🔒). They say what the model is and on which terms its data may be used.
- **Other names.** When the assistant asks *which variable do you mean?* and you then name it or click ✦ on its chart, the word you used first is remembered as another name for that variable (“Remembered: …”, with Undo). The variable shows it as *Also called*.
- **Main chart.** The variable you ask about most becomes the main chart, marked ★.
- *Save notebook into the model as base* (Notebook, above the runs and answers), and then *Save model* on the Model page, put your last 20 cells in the .qs file. Who opens that file sees your questions and answers, and a story with the figures and charts of the saved run, until the model runs again.
- **/maketour** (*Make tour from notebook*) turns the questions and runs in the notebook into the model's tour; it replaces the old tour, and Undo brings it back.
- **Edit this tour**, at the bottom of the tour panel: what the step you see does (only explains, shows a page, asks a question about the model, a step or a chart, or runs the model), a new step after it, ↑ ↓ to move it, and 🗑 to remove it. *Model › Guided tour* starts a tour for a model without one.
- **Main chart** on the *Model* page: the variable of the main chart (★), or *Chosen by the app*.
- **/review** (*Review concepts and relations*) lists the other names, loop names, the main chart and the relations between sources: confirm, change or delete each, or add another name.` },
  { id: "charts", title: "Charts and their size", words: ["chart size", "size of a chart", "size of the chart", "full-size chart"],
    md: () => `**See one chart large.** Click **⤢** on the chart, or type "full size". Esc closes it. This changes nothing in the model.

**Zoom in on a map.** Press **+**, **−** or **⟲** (the whole map) on a map of the step *Map by region*. Or click the map and turn the mouse wheel, drag it, or use two fingers. The figures stay the same.

**Make a chart.** Add the step *Draw charts* in *Pipeline*. Choose what you want to show (how something changes, compare groups, parts of a whole, two numbers together, how values are spread), then the chart type, and pick the columns from the list. A date can go straight along the bottom, with one point per day, week, month, quarter or year. Every other setting is still there, under *Look and layout* and the parts below it.

**Change the size on the page.** The size is a setting of the chart step: open *Pipeline*, select the step and choose **chart size**. It is saved with the model, and the charts change at once, without a new run.

| Chart size | What you see |
|---|---|
| automatic | The chart type decides (see below) |
| small | Charts side by side, several on a row |
| medium | Two on a row |
| full | One chart per row, over the full width |

You can also type it: "make it bigger", "make this chart smaller", "make the charts full width". It works on the chart you asked about last, the selected chart step, or else the chart in view; "make all charts bigger" changes every chart step. A message says which charts changed, with **Undo**.

**Why some charts are big and others small.** Without a chosen size, the types line, step, area, bar and scatter draw one small chart per column, side by side. The types that put all columns in one chart (lines, column, stacked bar, pie, heatmap, combo and so on) use the full width.

**On a dashboard** the *Make dashboard* step sets the number of columns, and how many columns an item spans.` },
  // The text is MODEL_FOR_AI.md, the page on GitHub, so there is one guide (owner, 2027-01-01).
  // short: the start of it, for an answer in the notebook; Help and read_help have all of it.
  { id: "ai", title: "Make your model easy for the AI", words: ["model easy for the assistant", "model easy for ai", "model easy for the ai", "model suitable for ai", "model suitable for the ai", "model suitable for the assistant", "model ready for ai", "model ai-friendly", "model ai friendly", "model for the ai", "model for the assistant", "ai-friendly model", "ai friendly model", "help the assistant understand", "help the ai understand", "assistant understand my model", "ai understand my model", "names for the assistant", "chart only mean$"],
    md: (s, extra) => guideText(extra?.modelForAi),
    short: (s, extra) => guideText(extra?.modelForAi).split(/^## /m)[0].trim() },
  { id: "dashboard", title: "A dashboard that refreshes itself", words: ["refresh itself", "refreshes itself", "refresh by itself", "automatic refresh", "auto refresh", "self-refreshing", "a dashboard work"],
    md: () => `**Refresh after some minutes.** On the *Model* page, under *For the reader*, fill in *Refresh every … minutes* (1 to 1440). The model then reads its sources again and calculates. The time counts from the end of the calculation, with its scenarios.

**There is always a picture.** The old figures and charts stay until the new ones are ready. When a source does not answer they stay too, and the model tries again after the same number of minutes. The line at the top says from when they are. That line also has *Refresh now* and *Pause*.

**Dashboard.** Tick *Open as a dashboard* there, or choose *Dashboard* above a story. You see the charts, and the texts with a figure in them. A short text with a figure becomes a tile. *Story* shows everything again, and *Open another model* goes to the examples and your own files. When you start Quopt Studio later without a link to a model, it opens on the *Model* page and not in the dashboard. For a screen that must show the dashboard at once, use the address with \`?model=\` or \`#output\`. A model without a story gets one with its charts.

**Questions on the dashboard.** Tick *Show the question field of the assistant on the dashboard* on the *Model* page. The answer appears under the field; a table or chart in it stands in the notebook.

**When it waits:** while the page is not in view, while you work in the model, and after a change of the pipeline until you run it again.

**What it does not renew:** tables that are stored in the model file, and files from your computer.

**On a website:** \`refresh="5"\` \`dashboard="on"\` and \`ai="on"\` (the question field) in the \`<q-studio>\` tag; see *A model on your own website*.

**Or ask the assistant:** "refresh this model every 10 minutes", "show the dashboard", "how fresh are the figures?".

The example *Earthquakes right now* works like this.` },
  { id: "website", title: "A model on your own website", words: ["on my website", "on a website", "on my own website", "another website", "embed", "q-studio tag", "iframe"],
    md: () => `Put the \`.qs\` file on your website and paste two lines in the page:

\`\`\`html
<q-studio qs="models/my-model.qs"></q-studio>
<script async src="https://studio.quopt.com/app/q-studio.js"></script>
\`\`\`

**Several models on one page:** one \`<q-studio>\` for each, with its own options. The script line is needed once.

**Choose what a visitor sees** with attributes: \`start="notebook"\`, \`sidebar="off"\`, \`topbar="off"\`, \`view="full"\` (or \`reader\`, or \`both\` with a button), \`icon-log="off"\` (one for every icon), \`run="off"\` or \`run="auto"\`, \`refresh="5"\` (minutes), \`dashboard="on"\`, \`ai="on"\`, \`theme="dark"\`, \`height="500"\`. Everything is on unless you say otherwise, except \`ai\`.

**Or ask the assistant** for the lines, such as "give me the HTML to show this model on my website, without the pipeline".

**Questions of visitors:** with \`ai="on"\` they can ask the assistant about your model. The first question asks them before a language model is downloaded (gigabytes, once). It runs in their own browser.

Nothing else is kept on the visitor's computer. The website needs https, and it must allow the script and the frame. Hiding a page is not protection: anyone can download the file. [Everything about it](EMBED.md) is in EMBED.md.` },
  { id: "keys", title: "Keyboard shortcuts", words: ["keyboard", "shortcut", "hotkey", "screen reader"],
    md: () => `| Keys | What it does |
|---|---|
| Ctrl+K (⌘K on a Mac) | Go to the command bar from anywhere |
| / in the command bar | Commands: /run, /explain, /formula, /chart, /scenario, /export, /tour, /maketour, /review, /where, /table, /help |
| ↑ ↓, Tab, Enter | Choose and take a command from the list |
| Esc | Close a menu or popup; on a work page, back to the overview |
| Alt+A | Ask the assistant about the chart, table or step that has the focus |
| ↑ ↓ ← → Home End | Move through the pipeline tree; Enter selects a step |
| Enter or Space | Open what has the focus |

*Settings › Text mode* turns every chart into text and tables for screen readers.` },
  { id: "faq", title: "Questions and answers", words: ["faq", "is my data", "my data sent", "offline", "does it cost$", "does it cost to use", "is it free$", "is it free to use"],
    md: (s) => `**Is my data sent anywhere?** No. Data you load stays in your browser and is computed there. Public statistics are fetched straight from the statistical office. Services your browser contacts see your IP address, and a search sends them your search words.${s.shareQuestions ? " Questions about the examples of this site are sent to us only if you turn on *Settings › Share questions*." : ""} See *Privacy*.

**Does it work offline?** After the first start, models and data that are already loaded keep working; fetching new public data needs a connection.

**Why is the first run slow?** Python is loaded into your browser the first time (about 10–30 MB). Later runs reuse it.

**The assistant does not answer free questions.** The language model needs a recent browser (Chrome, Edge, Firefox or Safari with WebGPU) and a graphics card with enough memory. The size menu says which of the two is missing: update the browser when it is too old; a graphics card that is too old cannot run a language model. Without one the assistant still answers fixed questions and commands. *Settings › Assistant size* shows what this computer can run.

**Which size is best for this computer?** S is the default: on a graphics card with 4 GB or more, on a Mac with Apple silicon, and on a modern built-in GPU (Intel Iris Xe or Arc, AMD Radeon 680M or newer) when the browser reports 16 GB of memory or more. The app starts with XS where S may not fit: on a small or older built-in GPU, a graphics card with 2 GB or one the app does not know. With 1 GB it loads no language model by itself; the fixed questions and commands still work. When XS runs smoothly the app offers S, and M after S on a graphics card with more than 8 GB; it never goes up by itself. You can try any size. M answered slightly more questions right than S in our test, but takes longer per answer. The size menu names the language model behind each size: XS is Gemma 4 E2B (a download of 2.4 GB), S is Gemma 4 E4B (3.4 GB) and M is Gemma 4 12B (6.4 GB). The size menu also says what each size can do and how many questions it answered right in our own test. XS only answers questions and searches the internet; ask S or M to change your model. From S on the assistant looks things up in your results by itself and chooses build recipes.

**How long did an answer take?** An answer of the language model says so in grey, for example *12 s · 240 tokens · 18 tokens/s*: the time from your question to the answer, how many tokens the language model wrote (a token is a short word or a part of one) and how fast it wrote them. When the language model had to load first, that time stands behind it. Point at the line for more.

**What does "Preparing assistant" mean?** The first time, the app downloads the language model for this computer in the background, after the page has opened: the size you chose, or else the recommended one. The model does not start yet, so your graphics card stays free; it starts when you click in the command bar or type there. It starts without a progress bar; the size beside the command bar says that it loads. Ask a question and the bar appears. When you close the tab, the next visit goes on where the download stopped. Click × beside it to stop; *Settings › Start* turns it on again. Nothing is downloaded when a language model is on this computer already, when this computer cannot run one, when your browser saves data, or when the browser gives this site too little storage.

**The assistant does not answer any more, or keeps loading.** When nothing moves for a minute (five minutes during a download), the language model loads again by itself and your question runs once more. You need not wait for that: click ↻ next to the assistant size in the command bar, or type *reload the language model*. The language model then loads again without refreshing the page; your model and notebook stay as they are. The app first gives the GPU back and waits five seconds, also when you choose another size. A question that was at work stops and can be asked again.

**The page says that the browser blocks the GPU.** When the GPU stops twice, or its driver crashes, Chrome and Edge give it no more to this website, or only an imitation in software that is too slow. Refresh the page yourself with F5 (⌘R on a Mac); a button in the page cannot do this. If that does not help, close the browser and open it again. Then use a smaller size.

**The assistant went to a smaller size by itself.** The larger size did not fit in the GPU's memory, was too slow, or made the GPU stop (the screen may go black for a moment). A size that makes the GPU stop is not tried again by itself; a size you chose that only does not fit is tried three times. The size menu shows the reason.

**Does a question change my model?** No. With data and no pipeline yet, a question about what stands in your data is answered and nothing is built. Ask for something to be made ("Make a report of the revenue per month") and the assistant proposes a build recipe; it asks you before it adds anything.

**Can I have something calculated without adding a step?** Yes: "Calculate the mean and the standard deviation of the price", also "per region". The app calculates it once, without the language model, and your model stays as it is. *+ Add as a step* under the answer puts the calculation in the pipeline.

**Do I have to use the names of the columns?** No. Ask "What do these cars cost on average?" or "Which car is the cheapest?": the language model works out which column and which calculation you mean, and the app calculates. Under the answer you see the table and the rows that were counted; check them. When two columns fit, or when a word such as "furnished" is not in the table, the assistant asks which one you mean and gives no number yet. Answer with a number, a name or "the first".

**Can I trust the numbers?** ${EXPERIMENTAL}

**Something went wrong.** Open *Settings › Diagnostics* (or ask "read diagnostics"), copy the report and send it to support. Nothing is sent automatically.` },
  { id: "requirements", title: "System requirements", words: ["system requirement", "requirements", "which browser", "supported browser", "browser support", "safari", "webgpu", "run on my", "work on my"],
    md: () => `| Browser | Runs from | Language model (WebGPU) from |
|---|---|---|
${Object.keys(MINIMUM).map((b) => `| ${NAMES[b]} | ${MINIMUM[b]} | ${WEBGPU_FROM[b]} |`).join("\n")}

- **Memory:** 8 GB or more; large data sets and larger assistant sizes need more.
- **Screen:** a laptop or desktop screen. On a phone or tablet everything opens and runs, also with *desktop site* on; building a pipeline is easier on a large screen, and very large data or a language model may not fit in its memory.
- **Assistant:** a GPU with WebGPU; XS needs about 2 GB of GPU memory, M about 7.4 GB.
- Safari is tested with WebKit, Safari's engine, on Windows, not yet on a real Mac or iPhone.

When the app starts, it checks this browser and says what is missing; ask "read support" for the details.` },
  { id: "privacy", title: "Privacy", words: ["privacy", "gdpr", "personal data", "cookie", "tracking", "ip address", "server log", "share my questions", "questions shared", "sharing questions", "sharing of questions"],
    md: (s) => `**Your data stays in your browser.** Files you open, the data you load and everything computed from it stay on your computer. Quopt Studio has no account, no analytics and no tracking cookies.

**What is stored on your computer.** Settings, unsaved work, the last results, your questions to the assistant with their answers and downloaded public data are kept in your browser's storage (localStorage and the origin private file system) so you can continue later. You can remove them with your browser's *Clear site data*. If you add a data host in Settings, its name is also kept in a cookie (\`qs_hosts\`) that goes to this website with each request${s.host === "github" ? ". GitHub receives it, and nothing on this site uses it there." : ", so that the server can allow your browser to contact that host."}

**What leaves your computer.** Requests for the app itself go to this website. ${s.weights === "huggingface" ? "The language model's files come from Hugging Face (huggingface.co), which sees your IP address; its own privacy statement applies. They" : "The language model's files come from this website too (they are not fetched from Hugging Face or anyone else),"} are kept in your browser and then run on your GPU, so the model reads your questions on your own computer. Search words can leave it, and they can be words from your question:

- **Web search** is off until you turn it on in Settings. When it is on, the assistant may send search words to the web search services in the list below. In Settings you can switch each of them off.
- **Searching for a table** at some statistical offices sends the search words to that office, also when web search is off.
${s.shareQuestions ? SHARED(s) : ""}
**The services the app can ask.** Your browser asks them directly, so each one sees your IP address, as with any website. A statistical office is asked when you look for or add its data, or run a model that uses it.

| Service | Address | What is sent |
|---|---|---|
${outsideServices(s).map((x) => `| ${x.name} | ${x.host} | ${x.sent} |`).join("\n")}

A model, or you, can also name a data source at another web address. Your browser fetches it only if you added that host under *Settings › Data hosts*; that host then sees the address asked for and your IP address.

**Server logs.** ${s.host === "github" ? "This site is on GitHub Pages. GitHub serves the app, sees your IP address and keeps its own logs; its privacy statement applies." : `The web server that serves the app logs the IP address without its last part, the time and the requested file. A proxy in front of it can log the full IP address. All these logs are kept for at most ${s.logDays} days, for security and to keep the site running. They are not shared or used for profiles.`}

**Controller.** ${missing(s.owner, "operator")}${s.address ? `, ${s.address}` : ""}. Questions or a request to see or remove data: ${missing(s.support, "support address")}. You may complain to the Dutch Data Protection Authority (Autoriteit Persoonsgegevens).` },
  { id: "terms", title: "Terms of use", words: ["terms of use", "conditions of use", "warranty", "liability", "disclaimer", "data processing", "processor", "controller", "dpa"],
    md: (s) => `1. **Who and what.** These terms apply to the use of Quopt Studio on this website, offered by ${missing(s.owner, "operator")} ("we"). By using it you accept them. If you use it for an organisation, you accept them for that organisation.
2. **Licence of the software.** The software is licensed under the GNU Affero General Public License 3.0 or, if you have one, a commercial licence; see *Source code*. Those licences govern the software itself. These terms govern the use of this website and do not limit the rights the AGPL gives you.
3. **Lawful use.** You may use Quopt Studio for any lawful purpose. You are responsible for the files, data and models you open, and for having the right to use them.
4. **Your data and personal data (GDPR).** Quopt Studio runs in your own browser. Files you open, data you enter and everything computed from them are processed on your computer and are not sent to us. We have no access to them and do not use them for any purpose of our own. For that data we are therefore neither controller nor processor under the General Data Protection Regulation (GDPR, in Dutch AVG), and no data processing agreement with us is needed. You, or the organisation you work for, decide which data you use and why, and are responsible for using personal data lawfully. That includes what you send to others: a data source you add, search words, a model file you share, or an AI service you use next to Quopt Studio. This does not cover two things. For visits to this website we are the controller of the limited data described in *Privacy*${s.shareQuestions ? ", and of the questions about our examples that you choose to share" : ""}. And if you send us personal data, for example with a support question, we do process it. Please do not send personal data; if it cannot be avoided, contact us first so that we can make a data processing agreement.
5. **Experimental, no warranty.** ${EXPERIMENTAL} Quopt Studio, its example models, its language model and every result are provided "as is" and "as available", without any warranty, express or implied, including fitness for a particular purpose, correctness, completeness, availability and freedom from errors. Answers of the assistant are made by a language model and can be wrong. You are responsible for checking every result before you rely on it or share it.
6. **Liability.** To the fullest extent the law allows, ${missing(s.owner, "operator")} is not liable for any damage that follows from using or not being able to use Quopt Studio or its results, including direct, indirect and consequential damage, lost profit, lost data and fines. Where liability cannot be excluded, it is limited to the amount you paid us for the use in question, or to zero if you paid nothing. This does not limit liability for intent or gross negligence where the law forbids that.
7. **Data from others.** Public data keep their own licence (often CC BY 4.0). Charts, exports, reports and notebooks name the source and licence; keep that attribution when you share them.
8. **Availability and changes.** We may change, suspend or end the website at any time. These terms may change; the version on this website when you use it applies.
9. **Law and court.** Dutch law applies. Disputes go to the competent court in the Netherlands, unless the law gives you, as a consumer, another court.
10. **Support contract.** If your organisation has a support or licence contract with us, that contract wins where it differs from these terms.` },
  { id: "imprint", title: "Imprint", words: ["imprint", "colophon", "kvk", "chamber of commerce", "company address", "vat number"],
    md: (s) => `**${missing(s.owner, "operator")}**

- Address: ${missing(s.address, "address")}
- Chamber of Commerce (KvK): ${missing(s.kvk, "KvK number")}${s.vat ? `\n- VAT: ${s.vat}` : ""}
- Contact: ${missing(s.support, "support address")}` },
  { id: "source", title: "Source code", words: ["source code", "github", "agpl", "open source"],
    md: (s) => `Quopt Studio is free software under the GNU Affero General Public License 3.0. You may get, study, change and share its source code: [${s.source}](${s.source}). This is the code of version ${s.version} that runs here (AGPL section 13).

A commercial licence, without the AGPL's obligations, is available from ${MAKER}.` },
  { id: "licences", title: "Licences of included parts", words: ["third party", "third-party", "licences of", "licenses of", "notices", "which licence", "which license"],
    md: (s, extra) => `Quopt Studio itself: GNU AGPL-3.0 or a commercial licence. It includes these parts, each under its own licence:

| Part | Version | Licence |
|---|---|---|
${(extra?.notices ?? []).map((n) => `| ${n.source ? `[${n.name}](${n.source})` : n.name} | ${n.version} | ${n.license} |`).join("\n")}
${extra?.sources?.length ? `\n**Data in the open model:**\n\n${extra.sources.map((d) => `- ${d.title}: ${d.licence || "licence not stated"}${d.attribution ? `, ${d.attribution}` : ""}${d.terms ? `. ${d.terms}` : ""}`).join("\n")}` : ""}` },
  { id: "changes", title: "What's new", words: ["what's new", "whats new", "what is new", "changelog", "change log", "release notes", "what changed", "which version"],
    md: (s, extra) => `You are using version ${s.version}.${extra?.updatedFrom ? ` This browser had version ${extra.updatedFrom} before: Quopt Studio was updated.` : ""}

${extra?.changelog ? String(extra.changelog).replace(/<!--[\s\S]*?-->\n?/g, "").replace(/^# .*\n+/, "").replace(/^Each release:.*\n+/m, "").replace(/^## /gm, "### ") : "The change log could not be loaded."}` },
  { id: "support", title: "Support", words: ["support address", "contact support", "get support", "contact", "report a bug", "report a problem"],
    md: (s) => `**Community support.** Quopt Studio is supported by its community: ask questions and report problems where the source code is kept ([${s.source}](${s.source})). There is no guaranteed answer or response time.

**With a support contract.** If your organisation has a support contract with ${MAKER}, contact your own contact person named in that contract; they help you on the terms of that contract.

Support address: ${missing(s.support, "support address")}

With a problem, send the diagnostics: *Settings › Diagnostics › Copy* (or ask "read diagnostics"). It holds the browser, the title of the open model, the errors of this session and the last log lines. These can hold names of your files and data, so check the report before you send it. Say what you did just before.

Do not send files with personal data. If it cannot be avoided, contact us first.` },
];

const norm = (x) => String(x ?? "").toLowerCase();
export const topicOf = (id) => TOPICS.find((t) => t.id === norm(id) || norm(t.title) === norm(id)) ?? null;

/** The topic a question is about, or null: the longest matching word wins. */
export function helpTopicFor(q) {
  const clean = (x) => norm(x).replace(/[^\p{L}\p{N} -]+/gu, " ").replace(/\s+/g, " ").trim();
  const s = ` ${clean(q)} `, fits = (w) => (w.endsWith("$") ? s.endsWith(` ${clean(w)} `) : s.includes(` ${clean(w)}`)); // "$": only at the end ("what does it cost to hire a boat" is about the data)
  let best = null, len = 0;
  for (const t of TOPICS) for (const w of t.words) if (fits(w) && w.length > len) { best = t; len = w.length; } // a word may take an ending: requirement(s)
  return best;
}

/** A topic's Markdown, with the site facts filled in. short: of a long topic only its start (an answer in the notebook). */
export function helpText(id, site, extra, { short = false } = {}) {
  const t = topicOf(id);
  return t ? `# ${t.title}\n\n${(short && t.short ? t.short : t.md)(site, extra)}` : null;
}

/** Help Markdown as plain text for a notebook answer: tables become lines, links show their address. */
export function helpPlain(md) {
  const out = [];
  let head = null;
  for (const line of String(md).split("\n")) {
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const cells = line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
      if (!head) { head = cells; continue; }
      out.push(`- ${cells[0]}: ${cells.slice(1).map((c, i) => `${head[i + 1] ?? ""} ${c}`.trim()).join("; ")}`);
      continue;
    }
    head = null;
    out.push(line);
  }
  return out.join("\n").replace(/^# .*\n+/, "").replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, (m, a, u) => (a === u ? u : `${a} (${u})`))
    .replace(/\*\*([^*]+)\*\*/g, "$1").replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, "$1$2").replace(/`([^`]+)`/g, "$1").replace(/\n{3,}/g, "\n\n").trim();
}

/** A licence as people know it: a Creative Commons address becomes "CC BY 4.0". */
export function licenceName(x) {
  const m = /creativecommons\.org\/(licenses|publicdomain)\/([a-z-]+)\/(\d\.\d)/i.exec(String(x ?? ""));
  if (m) return m[1] === "publicdomain" ? `CC0 ${m[3]}` : `CC ${m[2].toUpperCase().replace(/-/g, "-")} ${m[3]}`;
  return String(x ?? "").replace(/^CC-BY-(\d)/i, "CC BY $1").replace(/^CC-BY-SA-(\d)/i, "CC BY-SA $1");
}
