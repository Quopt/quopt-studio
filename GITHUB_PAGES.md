<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Quopt Studio on GitHub Pages

You can run Quopt Studio without a server of your own. GitHub Pages serves the app, and the language models come from Hugging Face. Your `.qs` files can be on GitHub too.

## Set it up

1. Fork [quopt-studio](https://github.com/Quopt/quopt-studio), or use the repository itself if it is yours.
2. In the repository, open *Settings › Pages* and choose **GitHub Actions** as the source.
3. Open *Actions › Publish on GitHub Pages* and click **Run workflow**. In a fork, first allow workflows on that page.

After a few minutes Quopt Studio is at `https://<account>.github.io/quopt-studio/`. A push does not change the site. To update it, run the workflow again.

Say who runs the site under *Settings › Secrets and variables › Actions › Variables*. Help and the opening page show it:

| Variable | Meaning |
|---|---|
| `OPERATOR` | The person or organisation that runs the site |
| `SUPPORT_EMAIL`, `COMPANY_ADDRESS`, `KVK`, `VAT` | Contact and company details |
| `EMBED_BLOCKED` | Websites that may not show models with `<q-studio>`, with a comma between them |

## Use a domain of your own

An address such as `community.example.org` can move to another server later without breaking a link. A visitor's browser also keeps unsaved work per address, so choose it before people start to use the site.

1. In the repository, open *Settings › Pages*, fill in the domain under **Custom domain** and click **Save**. Do this before you change the DNS: otherwise somebody else could claim the domain on GitHub.
2. At your DNS provider, add a `CNAME` record with the name `community` and the value `<account>.github.io`, without the name of the repository.
3. When GitHub has made the certificate, turn on **Enforce HTTPS**. That can take up to 24 hours.

The site is then at `https://community.example.org/`, without `/quopt-studio`, and `https://<account>.github.io/quopt-studio/` leads to it. Use the new address in the examples below.

The Community Edition of Quopt IT Services is made this way, for `https://community.quopt.com/`.

## The opening page

`tools/pages` holds the opening page. The workflow fills in the examples and who runs the site.

## Show a model on a website

```html
<q-studio qs="https://raw.githubusercontent.com/<account>/<repository>/main/my-model.qs"></q-studio>
<script async src="https://<account>.github.io/quopt-studio/app/q-studio.js"></script>
```

All options of [EMBED.md](EMBED.md) work. There is no assistant in a model on another website, so nothing is loaded from Hugging Face there.

## Choose a version

Every tag such as `v1.0.0` becomes a version of its own when the workflow runs. A website can stay on one, so an update does not change it:

```html
<q-studio qs="my-model.qs" version="1.0.0"></q-studio>
```

- Without `version`, or with `version="latest"`, a model opens in the newest version. Before the first tag that is the main branch.
- A tag must be made from a commit that has `tools/build_pages.py`.
- The newest 20 versions are kept. Each is also a site: `https://<account>.github.io/quopt-studio/1.0.0/`.
- `version` works only on a site made this way. On another server the visitor sees that the model could not be shown.

## The language models

The assistant works on the site itself, not in `<q-studio>`. The first time, the browser downloads the model from Hugging Face: 2.4 GB for size XS, 3.4 GB for S, 6.4 GB for M. After that it is on the visitor's computer. The app asks for one fixed revision, so the file never changes by itself.

## Limits

- GitHub allows a site of 1 GB and about 100 GB of traffic a month ([limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)).
- GitHub Pages is not meant for running an online business or a commercial online service. Use a server of your own for that, see [quopt-studio-deploy](https://github.com/Quopt/quopt-studio-deploy).
- GitHub Pages cannot send security headers. The app has its own Content-Security-Policy and refuses to run inside another page, but a server of your own protects it better.
- Hugging Face limits how much one address may ask, and can be out of reach. The rest of the app then still works.

## Privacy

The model is calculated in the visitor's own browser, and its data is not sent to Quopt, GitHub or Hugging Face. To load Quopt Studio, the visitor's browser contacts GitHub and, for a language model, Hugging Face. They see the visitor's IP address, and their own privacy statements apply. A model with a live data source also contacts that source. Mention this in your own privacy statement.
