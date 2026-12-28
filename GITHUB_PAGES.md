<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# How Quopt publishes the Community Edition

This page is for the maintainers of Quopt Studio. The Community Edition is at <https://community.quopt.com/>. GitHub Pages serves the app, and the language models come from Hugging Face.

## Publish

1. In *Settings › Pages*, the source is **GitHub Actions** and the custom domain is `community.quopt.com`. Fill in a domain there before you change the DNS: otherwise somebody else could claim it on GitHub.
2. The DNS has a `CNAME` record with the name `community` and the value `quopt.github.io`, without the name of the repository.
3. *Enforce HTTPS* is on. The app does not start without https. GitHub can need 24 hours for the certificate.

Help and the opening page show who runs the site, from *Settings › Secrets and variables › Actions › Variables*. They may stand under *Repository variables* or in the environment `github-pages`:

| Variable | Meaning |
|---|---|
| `OPERATOR` | The person or organisation that runs the site |
| `SUPPORT_EMAIL`, `COMPANY_ADDRESS`, `KVK`, `VAT` | Contact and company details |
| `EMBED_BLOCKED` | Websites that may not show models with `<q-studio>`, with a comma between them |

`tools/pages` holds the opening page. The workflow fills in the examples and who runs the site.

## Bring out a version

A push to main does not change the site, so you can work on the next version there. A tag brings it out:

1. Raise `APP_VERSION` in `config.js` and add the version to `CHANGELOG.md`. Put it also in the two lines of HTML in `README.md` and `tools/pages/embed-example.html`: `version="1.0.0"`, and the tag in the address of the model. The first release keeps 1.0.0.
2. In [quopt-studio-examples](https://github.com/Quopt/quopt-studio-examples), open *Releases › Draft a new release*, make the tag, such as `v1.0.0`, on `main`, and publish it.
3. Do the same with the same tag in [quopt-studio](https://github.com/Quopt/quopt-studio). This starts the workflow, and after a few minutes the new version is at <https://community.quopt.com/>.

- Do step 2 first. Without that tag, the site takes the examples from before the tagged commit of the app.
- Only tags such as `v1.0.0` count. A tag such as `v1.1.0-test` changes nothing on the site.
- Never move a tag: browsers keep its files. Bring out `v1.0.1` instead.
- To go back, delete the newest tag and its release, and start *Actions › Publish on GitHub Pages* by hand. That also applies a changed variable.

The ordinary address always shows the newest tag. Before the first tag it shows main, at the moment you start the workflow. The newest 20 versions stay available, each also as a site such as `https://community.quopt.com/1.0.0/`. A website can stay on one with `<q-studio version="1.0.0">`; without `version` it gets the newest.

## The language models

The assistant works on the site itself, not in `<q-studio>`. The first time, the browser downloads the model from Hugging Face: 2.4 GB for size XS, 3.4 GB for S, 6.4 GB for M. After that it is on the visitor's computer. The app asks for one fixed revision, so the file never changes by itself.

## Limits

- GitHub allows a site of 1 GB and about 100 GB of traffic a month ([limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)).
- GitHub Pages is not meant for running an online business or a commercial online service.
- GitHub Pages cannot send security headers. The app has its own Content-Security-Policy and refuses to run inside another page.
- Hugging Face limits how much one address may ask, and can be out of reach. The rest of the app then still works.
