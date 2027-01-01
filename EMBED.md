<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# A model on your own website

You can show a Quopt Studio model on any website. Put the `.qs` file on your website and paste two lines in the page:

```html
<q-studio qs="models/my-model.qs"></q-studio>
<script async src="https://studio.quopt.com/app/q-studio.js"></script>
```

See it work: [an example page](https://open.quopt.com/embed-example.html).

The visitor sees the model in Quopt Studio, inside your page. It is calculated in the visitor's own browser: your website only serves the file, and the model and its data are not sent to Quopt.

In Quopt Studio you can also ask the assistant for these lines: *give me the HTML to show this model on my website, without the pipeline*.

## Several models on one page

Use one `<q-studio>` for each model. Each has its own options. The script line is needed once:

```html
<q-studio qs="models/work.qs" start="notebook" sidebar="off" topbar="off" run="auto"></q-studio>

<q-studio qs="models/bathtub.qs" start="pipeline" icon-log="off" icon-data="off" height="500"></q-studio>

<script async src="https://studio.quopt.com/app/q-studio.js"></script>
```

A model is loaded when the visitor scrolls near it, so a long page still opens quickly. Every model that runs has its own Python in memory. With many models on one page, prefer `run="on"` to `run="auto"`.

## The options

Everything is on unless you say otherwise, except `ai`.

| Attribute | Values | What it does |
|---|---|---|
| `qs` | address of a `.qs` file | The model. Required. An address without a domain is on your own website. |
| `version` | a release, such as `1.0.0`, or `latest` | A fixed version of Quopt Studio. Only with the script from open.quopt.com, for a release listed there. |
| `start` | `default`, `home`, `model`, `all`, `data`, `scenarios`, `pipeline`, `notebook`, `log`, `run` | The page it opens with. `default` is what the model itself says: its notebook, or else Home. |
| `sidebar` | `on`, `off` | The bar with icons at the left. With `off` a visitor can still follow a link to another page. |
| `topbar` | `on`, `off` | The bar at the top. With `off` a narrow strip stays when the visitor may use *Run model* or *Full view*. |
| `view` | `reader`, `full`, `both` | For a model with a story in its notebook. `reader`: the story as a reader sees it, without what the maker chose to leave out. `full`: everything, with the buttons to change the story. `both`: it opens as `reader`, and the visitor has a button *Full view*. |
| `run` | `on`, `off`, `auto` | `on`: the visitor may run the model, which also reads fresh data from its sources. `off`: nothing is calculated. `auto`: it runs when it opens. |
| `refresh` | `default`, `off`, or a number of minutes from 1 to 1440 | After so many minutes the model reads its sources again and calculates. The figures and charts stay in place until the new ones are ready. `default` is what the model itself says. |
| `dashboard` | `default`, `on`, `off` | `on`: only the charts and the figures of the story. A model without a story shows its charts. `default` is what the model itself says. |
| `ai` | `on`, `off` | `on`: the question field of the assistant, in the top bar or above the dashboard. Off unless you ask for it; see [About `ai`](#about-ai). |
| `theme` | `auto`, `light`, `dark` | `auto` follows the visitor's computer. |
| `height` | 200 to 5000 | The height in pixels; 700 when you leave it out. |
| `title` | text | The name that a screen reader says. Without it: the title of the model. |

One attribute for each icon of the side bar, `on` or `off`:

| Attribute | Icon |
|---|---|
| `icon-home` | Home |
| `icon-model` | Model |
| `icon-all` | All (the overview) |
| `icon-data` | Data |
| `icon-scenarios` | Scenarios |
| `icon-pipeline` | Pipeline |
| `icon-notebook` | Notebook |
| `icon-log` | Log |
| `icon-run` | Run |

An icon that is off also closes its page: a visitor cannot open it by another way in Quopt Studio. This is presentation, not protection. Anyone can download the `.qs` file from your website and read all that is in it.

The separate page of the assistant is never there. With `ai="on"` only its question field is.

### About `run`

- With `run="off"`, texts and charts that need a run stay empty: a `.qs` file does not hold the results of the last run.
- `run="auto"` works when every step is one of the standard types and all data are stored in the model file. A model with Python, SQL or a live source waits for the visitor, who clicks *Run model*. A model that refreshes itself may also use SQL and sources on a host that Quopt Studio trusts.
- Data from an address on the internet are read by the visitor's browser. The source must allow that, and its host must be one that Quopt Studio trusts.
- Nothing is kept on the visitor's computer: every run reads a live source again.
- A file from your computer or from Quopt Studio's own server is not found on your website. Use *Store in the model file* on the Data page first.

### About `ai`

- With `ai="on"` visitors can ask questions about the model. The answers appear under the field.
- The language model runs in the visitor's own browser. It is a download of gigabytes, so the first question asks the visitor: *Download and answer* or *Answer without it*. Nothing is downloaded before that.
- Without a language model, or on a computer that cannot run one, Quopt Studio answers what it knows itself, such as what the model does and the answers that the maker wrote.
- The browser keeps the downloaded language model for your website, so the next visit does not download it again. Questions and answers are not kept.
- What the assistant changes in the model is gone when the page closes, just like a change by the visitor.

### A dashboard that stays up to date

```html
<q-studio qs="models/earthquakes.qs" run="auto" refresh="5" dashboard="on" sidebar="off" topbar="off"></q-studio>
```

- The time counts from the end of the calculation, with its scenarios.
- While it reads and calculates, the old figures and charts stay. When a source does not answer, they stay too, and the line at the top says so.
- It refreshes only while the page is in view. Back in view, it refreshes at once when the time has passed.
- With `run="on"` the visitor starts the first calculation, and it refreshes from then on.
- Every visitor's browser asks the source itself. Choose a number of minutes that fits how often the source has new figures.

## What your website needs

- **https.** A page on plain http shows no model (`localhost` works, to try it).
- **The `.qs` file on the same website.** On another server it works only when that server allows your website (the header `Access-Control-Allow-Origin`).
- **A Content-Security-Policy, if you have one**, must allow Quopt Studio: `script-src https://studio.quopt.com; frame-src https://studio.quopt.com`.
- **Your own HTML.** Some website builders remove scripts and unknown tags. There it cannot be used.

It does not work everywhere. The model is in a frame that the tag makes for you, and a website or a company network with strict security can refuse that.

## When you see no model

The visitor sees *This model could not be shown.* The browser's console (F12) says why, after `q-studio:`. A wrong option is named there too; the model then opens with the default.

Your page can listen as well:

```js
const el = document.querySelector("q-studio");
el.addEventListener("q-studio-open", (e) => console.log("open:", e.detail.title));
el.addEventListener("q-studio-error", (e) => console.log("not shown:", e.detail.why));
```

When your page changes an attribute, the model starts again with the new value.

## Privacy and safety

- The model runs in a frame from Quopt Studio's own address. It cannot read your page, and your page cannot read the frame.
- Nothing of the visitor is kept on their computer: no cookies, no drafts, no results, no questions. Only a language model stays, when you set `ai="on"` and the visitor agreed to download it. What a visitor changes is gone when the page closes, unless they save the file. If the visitor also uses Quopt Studio, that work is not read or changed.
- A line under the model names your website as the origin of the model, and links to the source code of Quopt Studio.
- To load Quopt Studio, the visitor's browser does contact studio.quopt.com, which sees the visitor's IP address, as with any website. Mention this in your own privacy statement.

## For who runs Quopt Studio on a server

Replace `https://studio.quopt.com` by your own address. Every website may show models with your installation, except those you name in the setting `EMBED_BLOCKED`:

```
bad.example.org, other.example.com
```

A name also covers its parts: `example.com` blocks `www.example.com`. A blocked website sees a short message instead of the model.
