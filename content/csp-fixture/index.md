---
title: "CSP check fixture"
draft: true
noindex: true
build:
  list: never
---

Never published: `draft: true`, built only by `make csp-check` (`--buildDrafts`, into `public-csp/`).
It holds one YouTube video and two carousels so scripts/finder-csp-check.mjs can prove each shortcode
emits one script tag, the carousel ids are stable, and nothing trips the site CSP (Kerrigan tracker 274, P3).

{{< video youtube="aqz-KE-bpKQ" title="CSP fixture video" poster="/img/og-kerrigan.png" >}}

{{< productcarousel title="Fixture carousel one" >}}

{{< productcarousel title="Fixture carousel two" >}}
