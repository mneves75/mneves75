# Changelog

All notable changes to this repository are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.18.1] - 2027-01-02

### Fixed

- `worker/index.js`: eliminated the runtime `env.ASSETS.fetch(HEAD /)` subrequest and 23-header `SUBREQUEST_ONLY` blocklist workaround by generating `worker/site-headers.js` directly from `dist/_headers` `/*` in `scripts/csp-headers.mjs` (with sorted, deterministic CSP script hashes across filesystems). Generated `302` redirects and `POST /lang` responses now issue `0` asset subrequests.
- `worker/language.js`: replaced multi-split/regex `Accept-Language` and `Cookie` parsing with strict `O(N)` zero-allocation ASCII scanners preserving exact RFC 9110 §12.4.2 and first-cookie semantics.
- `public/glass-boot.js`: enforced `credentials: "omit"` alongside `referrerPolicy: "no-referrer"` on same-origin `/_glass/*` `fetch` and `sendBeacon` requests so the first-party `mn-lang` cookie is never attached to cookieless analytics; replaced function-property expandos with a `Symbol.for` `WeakSet` guard (clearing `astro check` to 0 errors, 0 warnings, 0 hints).
- `src/layouts/BaseLayout.astro` & `src/components/terminal-runtime.ts`: fixed stale `theme-color` values (`#f6f7f8` / `#0e0e0d` → `#fafbf9` / `#101318`, matching `--paper`), unified terminal and header theme toggling, stopped `scrambleTo`/`countup` `requestAnimationFrame` loops immediately when paused, hidden, or scrolled off-screen, and invalidated cached `magnetic` rects on passive `scroll`/`resize`.
- `src/components/ProjectBook.astro`: replaced the hardcoded 600 ms fallback timer with `animationcancel` + next-frame `getAnimations()` cleanup and moved pagination mount into one atomic synchronous script (preserving `WorkPage.tla` `BeforeEnhancement` with zero intermediate hidden-controls state).

### Performance

- Lazy-loaded the hidden `MN://TERMINAL` runtime (`src/components/terminal-runtime.ts`) on first activation (`mn`, Konami, or `⌘K`), removing an eager module request from all 114 pages; moved comments out of inline `<head>` bootstrap scripts.
- `src/components/ProjectBook.astro`: mounted pagination atomically before Slow-4G lazy-image scheduling (keeping all 8 leaves visible without JS), eliminating 5 off-spread cover downloads on `/work/` and `/pt-br/work/` and adding `fetchpriority="high"` on the initial spread and `fetchpriority="low"` on below-fold lazy covers.
- `scripts/test-routes.mjs` & `scripts/test-browser.mjs`: single-read `dist/` HTML, `O(N)` `visibleMarkup`, 32-byte image header reads, in-memory `dist/` snapshot, bounded browser concurrency, and regression coverage for zero `HEAD /` subrequests, `glass-boot.js` cookie omission and origin gating, `theme-color` sync, and lazy terminal loading.

## [1.18.0] - 2027-01-01

### Added

- Dedicated bilingual `/work/mncode/` and `/pt-br/work/mncode/` project pages (50 projects total), dark-mode `1600×1000` cover with `1200×750` OG share copy and `400w`/`800w` srcset copies, pt-BR diagram labels, and updated route/browser count assertions.

### Security

- Pinned transitive `domutils` to `^4.1.2` in `package.json` overrides (`GHSA-42h4-gpjh-8xhf`, `GHSA-67qx-9g9r-35qr`).

## [1.17.0] - 2026-12-30

### Added

- First-party cookieless Dataflare analytics (`/_glass`, project `mvneves-dev`) via `/glass-boot.js`, gated to `https://mvneves.dev` so staging, preview, local dev and `www` send nothing. Uses `persistence: "cookieless"`, `replay: false`, `flags: false`, `referrerPolicy: "no-referrer"` transport guards, and scrubs query/hash, cross-origin referrer paths, and user/session identifiers before send. CSP remains strictly `'self'`.

## [1.16.0] - 2026-12-11

### Changed

- Lead both home pages with the name, an original interactive computer and six project covers. Keep the selected project link usable without JavaScript and the controls accessible by touch and keyboard.
- Carry the pixel character, typography and color system through the navigation, page introductions, project pages and social previews.
- Wait for the terminal’s opening animation before checking input geometry in Chrome.

## [1.15.0] - 2026-12-11

Staging `v1.15.0-beta1` at `b396cd7` ran Worker `f6029c8e-9b11-4947-9549-3f5c73f6c6bb`. Production at `26535f8` runs Worker `86862bee-eb86-4063-8126-a1f2657e0b6e` on the apex and www. The approved Git trees match.

### Changed

- Show bilingual open-source work on Home and About with links distinguishing accepted changes, coauthorship, proposals and forks.
- Keep project rows and the header stable during interaction, make keyboard focus visible and respect the motion switch across navigation.
- Refresh Astro and browser tooling, add repeatable page measurements and finite models for language and portfolio behavior.

### Added

- Agent enforcement in `.claude/settings.json`: agents may not edit the generated `src/data/sitemap-lastmod.json` and `src/data/og-covers.json`; a production Wrangler deploy, a version deploy and a rollback ask first; a Stop gate runs `bun run check && bun run build && bun run test` when the tree changed. No instruction lines needed correcting.

## [1.14.0] - 2026-10-23

### Added

- Sponsor page at `/sponsor/` and `/pt-br/sponsor/`, in the primary nav, the footer, the command palette and the sitemap. It links the three funding destinations GitHub exposes for the account — GitHub Sponsors, Patreon and PayPal — resolved from the account-wide funding file (`mneves75/.github/.github/FUNDING.yml`), and states the support goes to the open-source tools, the Portuguese teaching and this site. No ads, paywall or newsletter claim goes beyond what the site itself shows.
- The route test holds the sponsor page to those three links and to the sentence that says where they come from; the browser gate covers both locales for CSP violations and horizontal overflow (360 px, plus 320 px where the five-item nav is tightest).

### Security

- `worker/index.js` no longer copies the edge headers of its inner asset subrequest onto responses it builds itself. The `/lang` 204 and the `/pt-br/` 302 were advertising `cf-cache-status: HIT` while carrying `no-store`, and an unrelated `cf-ray` and reporting token reached every generated response. `cf-cache-status`, `cf-ray`, `cf-apo-via`, `cf-edge-cache`, `cf-bgj`, `server`, `alt-svc`, `report-to`, `nel`, `expect-ct`, `via`, `x-cache`, `x-served-by` and `set-cookie` now stay with the subrequest. The browser gate stamps all of them on the local root asset and fails if a Worker-built response inherits one; it compares sentinel values, so the same check also runs against a deployed site, where the edge stamps its own `cf-ray`, `server`, `alt-svc` and `nel` on every response.
- `Permissions-Policy` additionally denies `display-capture`, `hid`, `serial`, `bluetooth`, `midi`, `idle-detection`, `screen-wake-lock` and clipboard read/write, none of which this site uses. The route test names every directive, because a misspelled one is silently ignored by browsers.
- The root-language Worker (`worker/index.js`) has observability and Issues turned on in `wrangler.jsonc`: an exception is logged and grouped with an alert instead of becoming an unrecorded 1101. No page changes.
- `/.well-known/security.txt` (RFC 9116) names the private GitHub Security Advisories channel from `SECURITY.md`, lists both hosts that serve it (`mvneves.dev` and `www.mvneves.dev`) as Canonical, is served as UTF-8, and expires 2027-09-30; the route test fails the day it lapses.
- `.gitignore` covers `.dev.vars*`, so a local Wrangler secrets file cannot be committed.

Verification and deployment receipts: staging `v1.14.0-beta1` @`86e3e6c` (Worker `c0b09482`, workers.dev only) and production `v1.14.0` @`5772b27` (Worker `3212ed7e`, apex and www), 2026-10-23. The full browser smoke passed on staging, apex and www separately; live proof covered both sponsor pages, the UTF-8 `security.txt` on both hosts, the `no-store`/`Vary` language redirect and the same-origin `/lang` cookie endpoint. Staging and production served the unchanged 315-file `dist/` fingerprint `6c12b5c2…379e` (PR #10 squash-merged; the merged tree differs from the audited tree only by the README last-seen timestamp). Security gate: WAIVED (SEC-02, SEC-12, SEC-17, SEC-21, CMP-06, `gate:readiness`, `gate:release-contract`; owner decision 2026-10-23, expiry 2026-11-30); independent acceptance passed. Rollback: `wrangler rollback 922789b4-863f-48d3-a4f1-5244079a4350 --env="" --config wrangler.jsonc` restores 1.13.1; rollback was not executed.

## [1.13.1] - 2026-10-08

### Fixed

- Featured home rows keep their text geometry when hovered or focused. Removing the changing horizontal padding retains the background highlight and arrow response, without moving or rewrapping content. A geometry regression guard complements the unchanged CLS budget of 0.001.
- The work filters appear only after their handlers are installed. With JavaScript disabled, all eight selections and 49 ledger entries remain available, without inactive filter controls or initialization layout shifts.

Verification and deployment receipts: `docs/project-book-v1.13.1.md` and `.json`. Source CI passed; fresh independent acceptance passed 15/15 and final public acceptance passed 3/3 across both sites. Staging, production apex and www each passed all 34 browser smoke checks.

## [1.13.0] - 2026-10-08

### Added

- A manually flipped project book before the complete work index, in English and Brazilian Portuguese. The eight owner-selected projects keep their localized case studies and explicit Beta badges. Two covers per spread, buttons, keyboard and touch; no autoplay. Native pinch zoom, vertical scroll, focus safety, motion pause and the complete no-JavaScript list are preserved.
- Browser regression coverage for the book at 320, 360, 390 and 1440 CSS pixels, including native swipe, actual pinch zoom, blue focus and the header pause handler during a turn. Hidden book covers are excluded only from the existing rendered-image loading check; the complete ledger and its ItemList remain checked separately.

### Security

- Updated Astro (resolved 7.3.8) and compatible transitive dependencies: sharp 0.35.5, source-map-js 1.2.2, http-cache-semantics 4.3.0, smol-toml 1.9.0 and fast-uri 3.1.8. Removed the CI advisory ignore now that a patched cache dependency exists. The five advisories are recorded in the release evidence.

Validation and deployment evidence: `docs/project-book-v1.13.0.md`. Release verification and Worker version receipts are recorded there as they complete.

## [1.12.2] - 2026-10-05

**Deployed 2026-10-05**: staging Worker `e9c82741-d547-4262-a3fa-16271e434d6c` (tag `v1.12.2-beta2`; `-beta1` was the
build before the one-sentence correction), production Worker `74bb75ad-e12e-4b6e-80a3-8e9d5623915b` (tag `v1.12.2`),
both @`3a06c32e`. Smoke 24/24 on staging and apex at the first run; www timed out once on the keepalive `POST /lang`
check and passed 24/24 on the rerun. Live, the project page links `https://buscaremediosbrasil.com/` and carries the
corrected sentence.

### Fixed

- **Busca Remédios Brasil links its new address.** The product moved to `https://buscaremediosbrasil.com/` (v0.14.0)
  on the day it was added here, and `buscaremedios.app` now answers 301 to it. The project page linked the old
  address and said "Live at buscaremedios.app"; both now name the new one. A recapture from the new address produced
  the same cover byte for byte, so the image stays.
- **One sentence of that page was wrong.** It said the three chains that block direct access get "one reading" of
  their search page. The product's README documents a second, AI-assisted reading when the page shows prices in an
  unknown format (the price still comes from the page text). An independent verifier (another model, live pages plus
  the product's README, `package.json` and `wrangler.jsonc`) found it; it confirmed every other statement of the page
  and passed the other seven criteria, including the root language on both hosts with the owner's Chrome header.

## [1.12.1] - 2026-10-05

**Deployed 2026-10-05**: staging Worker `745b76cf-452f-43d2-b2de-d0c04e3aa886` (tag `v1.12.1-beta1`), production Worker
`3bc55462-8f5b-4ab4-b95c-e0525bc31d71` (tag `v1.12.1`), both @`448200bc`. Smoke: 24/24 on real workerd and www at the
first run; staging and apex each timed out once on the keepalive `POST /lang` response in the first run after the
deploy and passed 24/24 on the rerun. Live, the owner's Chrome header gets 302 to `/pt-br/` on apex and www, an
English-only list gets 200, and a saved `mn-lang=en` choice still wins.

### Fixed

- **`/` opens in Portuguese for a browser that accepts Portuguese anywhere in its list.** The 1.10.0 rule read only the
  top language of `Accept-Language`. The owner's Mac is pt-BR, but their Chrome profile sends
  `en-US,en;q=0.9,pt;q=0.8,de;q=0.7,zh-CN;q=0.6`, so `/` kept opening in English. `negotiate` (`worker/language.js`) now
  answers Portuguese for any `pt` or `pt-*` range with q above 0; a browser with no Portuguese gets English, `q=0`
  still excludes, and the language control's choice still wins. The gate's case table carries that exact header
  (it failed before the fix) and six cases changed side.
- Verification note for 1.12.0: an independent verifier (another model, live surfaces only) passed seven of eight
  criteria. It could not support six statements of the Busca Remédios page from the product's public pages alone (the
  stack, the Workers KV cache, "an automatic page reading can be wrong"); each is stated in the product's private
  repository (`package.json`, `wrangler.jsonc`, README), which this site's content rule accepts as a primary source.

## [1.12.0] - 2026-10-05

**Deployed 2026-10-05**: staging Worker `4a070148-dc5f-4222-99a7-d82c4b81ada4` (tag `v1.12.0-beta1`), production Worker
`540dff98-7eba-43b6-844e-9e3cc4fadea6` (tag `v1.12.0`), both @`21a44328`; all 24 smoke checks passed on real workerd,
staging, apex and www, and the live site serves `/work/busca-remedios/` with its cover and three related projects.
Autoreview P3 of the release commit was scoped-clean. [CI passed](https://github.com/mneves75/mneves75/actions/runs/37338699924).

### Added

- **Busca Remédios Brasil** (`/work/busca-remedios/`, 49 projects): the medicine price comparison live at
  buscaremedios.app (v0.13.0), with a cover captured from the live page. Every claim comes from the live page, its
  README and PRODUCT.md: 19 chains, sixteen read from the chain's own public catalogue and three from a reading of its
  search page, answers cached in Workers KV with source and age, no account and no cookies, a public price history
  that keeps medicine names and prices and nothing about who searched. The repository is private with no licence, so
  the page links no source.
- **Related projects on every project page.** "More work" was one button to the index, so 30 of 48 project pages had
  a single topical inbound link. Each page now lists three projects (same category first, then shared stack; archived
  work only from an archived page) as the index's own rows.

### Changed

- **Cover alt text is written, not generated.** 33 covers carried "<Title>: product screen." and six curated ones
  "project visual" or "app interface" (132 of 172 `<img>` on the live site). All 39 now say what the image shows;
  `portfolioProject` fails the build on a cover without alt text.
- **Descriptions end at a sentence.** A project description is the summary's leading sentences, or the summary plus the
  problem's, as many as fit 165 characters once 100 are reached; a sentence is never cut. `/work/devtrim/` went from
  277 to 220 characters. 39 descriptions stay over 165 because their first sentences alone exceed it (Skills is one
  371-character sentence); shortening those is copy work.
- **Section titles describe the page**: "Work: apps, tools and data projects — Marcus Neves" instead of
  "Work — Marcus Neves", and the same for About, Recommendations and Contact in both languages (19–30 characters before).
- Link previews carry `twitter:site` and `twitter:creator` (`@mneves75`, the account every page links).
- Gates, each proved on a planted violation: three related projects per project page in its own language, no
  generated alt text, no description past 165 characters when an earlier sentence end would do, section titles of at
  least 40 characters, the X tags.

### Audit

- A read-only audit of the live site against the `seo-audit` list (106 URLs) found no high-impact problem: hreflang,
  canonicals, structured data and social tags were clean. Left as they are, with the reason: the four Cruzadas pages
  are near-duplicates (merging them is a content decision), the 307 on a missing trailing slash is the platform's
  default, `content-language` is a non-conforming pragma that `<html lang>` already covers, and share images stay
  1200×750. Owner steps (Search Console, Bing Webmaster Tools) are in `docs/google-search.md`.

## [1.11.2] - 2026-10-03

**Deployed 2026-10-03**: staging Worker `9793e8d7-932a-476b-8ad9-cd9d4d9d5bc7` (tag `v1.11.2-beta1`), production Worker
`8f1cdb5a-3a7e-49da-8ede-758436be9b6c` (tag `v1.11.2`), both @`5cdbb652`; all 24 smoke checks passed on staging, apex
and www. Live simulated-mobile LCP (Lighthouse 13.5, `en-US`, five runs): `/work/dnschat/` 1.28–1.30 s with one 1.88 s
run, `/` 1.61–1.65 s with one 1.92 s run (both outliers had first paint 1.6–1.7 s, i.e. network), `/work/` 1.40–1.44 s
(four valid runs). Autoreview P3 of the text diff was scoped-clean. [CI passed](https://github.com/mneves75/mneves75/actions/runs/37161415199).

### Fixed

- **Project pages under 2 s on a phone.** The fresh reverify of 1.11.1 measured `/work/dnschat/` at LCP 2.04, 2.05
  and 1.42 s (median over the 2 s line): the cover is the largest paint, and every screen downloaded the 1600px
  original (51 KB for DNSChat) for a cover 300–360px wide on a phone. Covers now ship 400w and 800w WebP copies
  (`public/images/projects/400/`, `800/`, written by `scripts/og-covers.sh` with `cwebp`) through `srcset` and
  `sizes`; the work-index rows, 120–190px wide, take the 400w copy. DNSChat's phone cover is 17 KB.
- Gates: every cover `<img>` must list 400w/800w/1600w candidates whose files exist at those real widths (read from
  the WebP header), the link check follows `srcset`, and the browser gate asserts that a 412px phone loads the 800w
  copy and a 1920px desktop the original. Each failed before the change.

## [1.11.1] - 2026-10-03

**Deployed 2026-10-03**: staging Worker `647a1a3e-de13-4b5a-b891-b4d31daca5b8` (tag `v1.11.1-beta1`), production Worker
`6e472c29-bece-448a-ad3a-197717c989be` (tag `v1.11.1`), both @`763463af`; all 23 smoke checks passed on staging, apex
and www, which serve the corrected copy. Autoreview P3 of the correction commit was scoped-clean. [CI passed](https://github.com/mneves75/mneves75/actions/runs/37159948582).

### Fixed

- WhatsImovel's case study said the product keeps personal data "anonymised under the LGPD". Its
  [privacy policy](https://whatsimovel.com.br/privacidade) says each IP becomes a pseudonymised HMAC identifier and
  that, with the WhatsApp integration, lead names, numbers and messages are stored. The constraint now says what the
  policy says (no readable IP; each click under a pseudonymised identifier), and the diagram step "anonymised report"
  is "pseudonymised clicks" (pt-BR "cliques pseudonimizados"). Found by the independent verification of 1.11.0 (19 of
  20 criteria passed; this was the failing one).

## [1.11.0] - 2026-10-03

**Deployed 2026-10-03**: staging Worker `83ca69e8-a169-4a0b-8ae2-210abca110a2` (tag `v1.11.0-beta2`; `v1.11.0-beta1` was
`e9e4e20e` @`2974a4c6`, before the review-driven test fixes), production Worker `90cd72c6-8c6c-4b99-831a-5428275b3c71`
(tag `v1.11.0`), both @`2bd99e1e`; all 23 smoke checks passed on staging, apex and www; live HTML on both hosts
references the new font. Live simulated-mobile LCP (Lighthouse 13.5, `en-US`, three runs): `/` 1.62–1.64 s, `/work/`
1.44–1.48 s, `/work/dnschat/` 1.41–1.44 s (1.10.1 live: 2.0–2.9 s). [CI passed](https://github.com/mneves75/mneves75/actions/runs/37158857706).
Review: code review in two axes, then autoreview P3 found four false passes in the new gates (relative URLs, `*.html`
links, head `hreflang` counted as navigation, a control satisfiable by the load's own shift), fixed in `2bd99e1e`;
the rerun was scoped-clean.

A Google Search pass against the common "Google isn't showing my site" checklist: each line was measured on the
build and the live site before anything changed. Most already held (static HTML, sitemap, open `robots.txt`,
`noindex` only on 404s, one-hop redirects, no broken or orphan pages, canonicals, breadcrumbs, one `<h1>`, alt text,
WebP). This release fixes what was measured as missing and gates the rest. Item-by-item evidence and the Search
Console steps that need the owner's login: `docs/google-search.md`.

### Changed

- **Faster first load.** Archivo is trimmed to the weights and width the site uses (wght 400–900, normal width); the
  scroll-driven width animation that needed the rest was removed in 1.2.1. The preloaded file drops from 88 KB to
  33 KB, both Archivo files from 172 KB to 64 KB, with the same glyphs and pt-BR accents; files are renamed
  `archivo-400-900-*` because `/fonts/*` is cached `immutable`. Screenshots before and after differ only in edge
  anti-aliasing (same line breaks and page heights). Work-index covers, all below the first screen, now load lazily
  instead of the first three competing with the stylesheets. Local A/B on simulated mobile (Lighthouse 13.5, three
  runs each): `/` LCP 2.1–2.3 s → 1.8 s, `/work/` 3.7–3.8 s → 2.1–2.3 s.
- **Meta descriptions.** 40 indexable pages had a description under 100 characters (35 project pages and 5 static
  pages; 38 at the shortest). A short
  summary is now followed by the page's own problem statement, so the description says what the project is for and
  still claims only what the page shows. About, contact and the pt-BR recommendations page got descriptions built
  from facts on those pages.
- WhatsImovel's summary said "intelligent lead tracking and conversion analytics", which its live page never claims;
  it now says what the product page says: WhatsApp links and QR codes that show which sign, ad or post brought each
  conversation.
- **Visible breadcrumb.** The `MN://WORK/<slug>` label above each project title is now a breadcrumb `<nav>`: `MN://`
  links home, `WORK` links the work index, the slug is the current page. Same visible text; inline padding gives each
  link a target of at least 24px (WCAG 2.5.8) without moving the line. The JSON-LD `BreadcrumbList` already matched
  the brand link and the header nav; it now also matches a trail beside the content. Every project page gained two
  internal links, so their sitemap `lastmod` moves.
- `DESIGN.md` no longer describes the removed width animation.

### Added

- Route-test checks, each proved by a planted violation: exactly one `<h1>` per page; every `<img>` has alt text,
  width/height and a WebP/AVIF/SVG source; every internal link and asset resolves without a redirect hop; no orphan
  pages; descriptions of at least 100 characters, built only from visible text on project pages; preloaded fonts at
  most 40 KiB (failed on the 88 KB file); a project breadcrumb nav whose links equal the `BreadcrumbList` (failed
  before the nav existed).
- Browser-gate checks: images below the first screen are lazy and none on it are (failed on the three eager covers);
  layout shift stays under 0.001 on load, on scrolling past the header threshold and on hovering a project row, with
  a planted-shift control. Measured: load ≈ 0.000005, scroll 0, hover ≈ 0.0004.

### Security

- CI's `bun audit --audit-level=high` began failing on GHSA-ch52-4w7c-c8xp (http-cache-semantics ≤ 4.2.0, a
  transitive Astro dependency, no patched release). Astro uses it only for its build-time remote-image cache; this
  site is static with no remote images, so the vulnerable path never runs where users can reach it. CI now ignores
  exactly that advisory, with the reason inline; any other high advisory still fails (checked by ignoring an
  unrelated ID: exit 1).

### Not changed, on purpose

- No FAQ schema: Google stopped showing FAQ rich results for every site on 2026-05-07, and the site has no visible
  FAQ to mark up.
- No `www` → apex 301: `www` serves one 200 with the apex canonical (no chain). A strict 301 stays an optional
  dashboard change.

## [1.10.1] - 2026-10-02

**Deployed 2026-10-02**: staging Worker `84fe8e95-50f5-4d46-99da-59d78adea75d` (tag `v1.10.1-beta1`), production Worker `3f8d7819-5549-4d8a-b09d-79cd7bc25648` (tag `v1.10.1`), both @`417fd21`; all 20 smoke checks passed on staging, apex and www. Local check/build/test, high-severity dependency audit and real workerd smoke exited 0; independent Codex review rerun was scoped-clean through P3. [CI passed](https://github.com/mneves75/mneves75/actions/runs/36965570304). No sitemap dates changed.

### Fixed

- Updated only the transitive build-time `fast-uri` dependency from 3.1.6 to 3.1.7 after the mandatory audit failed on two high-severity advisories; no new runtime dependency.
- Post-deploy smoke now verifies served robots policy, sitemap membership and significant-change dates, initial HTML attribution in both languages, clean campaign canonicals and non-indexable 404 controls.
- Independent review caught an extra sitemap URL without `lastmod` escaping the new gate; a real-entry regression reproduced the false pass before the parser was corrected to inspect every URL entry.
- Deployment checklist uses the current project inventory and includes all three mandatory gates; the previous image/project counts and two-command gate were stale.

### Added

- ChatGPT Search audit and a fixed six-question, three-run citation protocol; separates eligibility, genuine crawler access, citations and referrals, preserving existing training permissions and cookieless analytics. Current analytics API access is blocked by HTTP 403; UTM-only attribution is not available in the documented Web Analytics dimensions.

## [1.10.0] - 2026-09-26

**Deployed 2026-09-26**: staging Worker `3098bcd6-9db0-4c4b-a7c1-c2df2c4d89e3` (tag `v1.10.0-beta1`, workers.dev trigger
only), production Worker `11bf8f2e-e9cf-494f-a8fe-c3e6208c3101` (tag `v1.10.0` @`d25c34fc`, `mvneves.dev` + `www`);
`BASE_URL=… bun run smoke` all 18 checks on both; live pt-BR → 302 `/pt-br/` (apex and www), en-US → 200, `POST /lang`
→ 204 with the cookie, Web Analytics beacon still injected on `/`.

### Added

- `mvneves.dev/` opens in the visitor's language: an arrival whose browser's top language is Portuguese (any
  `pt-*`) goes to `/pt-br/` (302, `no-store`); every other language stays on the English root ("pt-br or other →
  us"). A small Worker (`worker/index.js`) runs only for `/` and `/lang` (`assets.run_worker_first`); every other URL
  is still served straight from the static assets. Guardrails, after Google's multilingual guidance and W3C's on
  language negotiation:
  - The language control's choice wins and is remembered: following it (click or middle-click) writes the `mn-lang`
    cookie (`en`/`pt`) and POSTs it to `/lang` (`keepalive`), where the Worker sets it as an HTTP cookie with a year's
    `Max-Age`, because Safari keeps a script-set cookie only 7 days. `/lang` answers only the site itself (403 for a
    cross-site request), and `/` re-issues a valid choice on each visit. Responses that set it are `private` or
    `no-store`.
  - Internal navigation never redirects (`Sec-Fetch-Site: same-origin`, else a same-origin Referer), so switching
    to English from `/pt-br/` never bounces back.
  - The top language follows RFC 9110 q-values: `en;q=0.5,pt;q=0.6` → Portuguese; `es,pt;q=0.8`, `de,pt;q=0.1`,
    `*` and `pt;q=0` → English; a range with an invalid q (`1e0`, `0x1`, `.9`, four decimals) is ignored.
  - Crawlers send no `Accept-Language` and keep the English x-default; hreflang is unchanged.
  - Both responses carry `Vary: Accept-Language, Cookie`, and the Worker's own responses (the redirect, `/lang`)
    carry the site's `_headers` `/*` security headers, copied from the root page rather than kept twice.
- Browser gate: the local server routes the `run_worker_first` paths, read from `wrangler.jsonc`, through the Worker
  module. 29 HTTP cases cover negotiation, cookie and navigation; one check covers the re-issued cookie and one
  `POST /lang` (accepted same-origin, 6 refusals); 2 real-Chrome flows (pt-BR and en-US browsers switching and coming
  back) check that the choice sticks, the en-US one asserting the server stored it before any return to `/`. Each new
  check failed before its code existed. The whole gate also passed against `wrangler dev` (real workerd), which
  caught a bug the Node server could not: workerd refuses a main module with a non-handler named export.
- Review: code review in two axes (standards: no hard violation; spec: Portuguese only as the top language, the
  Safari cookie cap and two stale "no server" lines, all fixed), security review (no finding), and autoreview P3 on
  GPT-6 Astra in two rounds (q-value grammar; then the choice made away from `/` never reached the server, fixed
  with `POST /lang`), each fixed with red cases first. Independent verification (GPT-6 Astra, fresh context,
  7 frozen criteria) round 1: FAIL because the 302 went out without the security headers and `MEMORY.md` kept stale
  route counts; both fixed (the headers check was red first). Reverify, also in a fresh context: PASS on arrivals,
  fallback, internal navigation, routing and security headers, and gates; BLOCKED on the persistent choice only
  because browser clicks and Safari retention are outside what the sandboxed verifier can run (it executed `POST
  /lang` and the cookie overrides over HTTP); FAIL on one more stale `MEMORY.md` open item (recommendation slot 08),
  fixed after it.

### Changed

- `PRODUCT.md`: the 1.0.0 rule "No browser-language auto-redirect" is replaced by the root-only rule above (owner
  decision). `DEPLOYMENT.md`'s security posture no longer says the site sets no cookies, and `SECURITY.md` no longer
  says there is no server.

## [1.9.1] - 2026-09-25

**Deployed 2026-09-25**: staging Worker `46b30ce4-6a77-48c1-a5f6-be1fe29ea938` (tag `v1.9.1-beta1`), production Worker
`7e44581b-2b37-4c0f-a321-eddd1781b61a` (tag `v1.9.1` @`e674ddfd`); `BASE_URL=… bun run smoke` all checks on both; live sitemap crawl
106 URLs, 0 failures; `/work/` serves the 48-item ItemList.

### Added

- The work index (`/work/`, `/pt-br/work/`) names its list: the WebPage `mainEntity` is an `ItemList` of the 48
  project rows it shows, in row order (`workIndexOrder()` in `src/data/site.ts` now feeds both the component and the
  JSON-LD). An independent verification of 1.9.0 found the hubs had a BreadcrumbList but no `mainEntity`. The route
  test compares the list with the rows' links (red on 1.9.0); only the two hub URLs were re-dated in the manifest.

## [1.9.0] - 2026-09-25

Search pass: honest sitemap dates and structured data that states only what each page shows. **Deployed 2026-09-25**:
staging Worker `a29771fb-a419-4239-8a11-1ebb095b1c4f` (tag `v1.9.0-beta1`, workers.dev trigger only; `BASE_URL=… bun run
smoke` all checks; `/images/projects/og/*.jpg` served without CORP), then production Worker
`e711703f-9b2a-4544-a603-4713b0aff425` (tag `v1.9.0` @`083bf131`, `mvneves.dev` + `www.mvneves.dev`; `BASE_URL=https://mvneves.dev
bun run smoke` all checks; live crawl of the sitemap: 106 URLs, all 200, all with `<lastmod>`, 0 failures).

### Added

- `<lastmod>` on all 106 sitemap URLs from a committed content-hash manifest (`src/data/sitemap-lastmod.json`, written
  by `scripts/sitemap-lastmod.mjs` inside `bun run build`). A date moves only when a page's title, description,
  canonical, `<main>` text and links, or JSON-LD change; asset names and scripts do not count. Seeded 2026-09-25,
  because this release changes the structured data of every page. A rebuild without content changes leaves the
  manifest byte-identical. CI builds with `LASTMOD_CHECK=1`, which fails on a stale or missing manifest instead of
  rewriting it, so a content change cannot land without its manifest. `LASTMOD_DATE` must be a real calendar day
  (`2026-02-30` is refused rather than rolled over to March 2).
- BreadcrumbList JSON-LD on every page below the home page (Home › Work › Project on project pages).
- Project pages describe the project as their `mainEntity`, from data the page shows: `SoftwareSourceCode` for an
  open-source repository linked from the page, otherwise `CreativeWork` — apps included. Never offers, prices or ratings.
  Apps are not `SoftwareApplication` on purpose: Google's Software app rich result requires `offers.price` plus
  `aggregateRating` or `review`, which the site cannot state truthfully, so those nodes would only show up as invalid
  items in Search Console.
- Home: a `WebSite` node (`Marcus Neves`, alternate name `mvneves.dev`) for Google's site name.
- `max-image-preview:large` robots meta on indexable pages; both 404 pages keep `noindex` alone.
- Search contract in the route test (9 checks; 7 failed on the 1.8.0 build, the other 2 and the sub-checks were proven
  with planted violations): sitemap = indexable self-canonical pages, lastmod = manifest and manifest hash = built
  page (the hash ignores asset names, scoped-style ids and query strings inside `<main>` and sees text and link edits),
  JSON-LD parses with no raw `<`, breadcrumbs (names and links checked against what is visible, not the closed command
  palette), project `mainEntity`, WebSite and Person facts, `og:image` is a built file at its declared size and
  fetchable cross-site, unique titles and descriptions with titles of at most 60 characters, robots meta.

### Changed

- Project pages preview their own cover (`og:image`, `twitter:image`, alt text from the cover) instead of the site
  card, as a 1200×750 JPEG share copy in `public/images/projects/og/` (`scripts/og-covers.sh`, macOS `sips`): the page
  keeps the WebP cover, but LinkedIn documents no WebP support. The route test rejects a WebP/AVIF `og:image`. The
  five projects without a cover keep the card.
- Project titles name the category the page shows ("hay · Developer tools — Marcus Neves"), so English and
  Portuguese titles no longer collide. Three that would pass 60 characters keep "Project — Marcus Neves": Gradiente
  Expert XP-800 (en), Open Profile Manager and swift-fast-markdown (pt).
- JSON-LD is one `@graph` per page. The Person drops `jobTitle`, which no page states; `sameAs` keeps GitHub,
  LinkedIn and X, all linked on every page.
- `Cross-Origin-Resource-Policy` is detached on `/images/projects/*`, now link-preview images (the same exception the
  OG images have had since 1.6.1).

## [1.8.0] - 2026-09-23

### Added

- 14 projects (48 total), each checked on 2026-09-23 against its README, its live URL (anonymous request) and the public
  iTunes lookup (br + us): ArremataRadar, SINAL, CaptureVault, LUME, Lente IA, Drawing with Love, Live Run,
  MinutaDraft, Levante a Taça, Vestou, Paquera AI, Recursos de Multas, GP Race Stats and IA Palavras Cruzadas.
- Release stage per project (`stage`: live, App Store review, beta, in construction). The stat rail and hero terminal
  count only live projects with a public destination (37); unreleased work shows a text badge, an "In motion" filter
  and the terminal's `ls work/ --in-motion`. No staging URL and no store link before the public lookup.
- Archive group on `/work/` for promotional and early work (URLs unchanged); current work is ordered flagships first.
- Real 1600×1000 covers for the new projects and for devtrim, hay and STOA (live pages or committed app screens).
- `BASE_URL=<url> bun run smoke` runs the browser gate against a deployed site; used as the post-deploy smoke.

### Changed

- Terroir Atelier (the wine school) links production instead of staging; DNSChat and devtrim statuses no longer pin
  a version; AIPedometer is marked as awaiting its App Store release.
- Featured set: ArremataRadar, DNSChat, hay, devtrim, llmdeepdive and Terroir Atelier.
- Copy: hero intro, decoder words, selected-work note, contact body, About paragraph and pt-BR calques rewritten;
  "constraint" no longer repeats across the home page; generic "Engineering note" and "Next route" removed from
  project pages; alt texts no longer mention a "supplied portfolio asset".
- Design: project images in full colour at 16:10 (were grayscale, cropped to 16:9), flat terminal panels with one
  status square, container queries on project rows. Removed the hero cursor spotlight and the nav hover scramble.
- Stat rail numbers are server-rendered and hidden from assistive tech while they count up; the label carries the value.
- Route test takes project routes from the sitemap (STOA's pages were never checked before); a new browser check
  proves the in-motion filter and the archive group (fails against the previous filter code).

### Removed

- The public "Slot 08" recommendation TODO; the seven sourced quotes remain.

### Fixed

- WCAG 2.5.3 (label in name): header controls and the brand link now expose their visible text; this predates 1.8.0.
- WCAG 2.5.8: terminal slug links are at least 24px tall.
- CigarInfo AI was marked "Live", but neither of its App Store ids is in the public lookup and its own status page calls
  1.9.1 a release candidate; it is now "In construction · release candidate" (found by the independent GPT-6 verify).

Deployed 2026-09-24: production `70ea7855` (tag `v1.8.0` @`52fbcaf4`), staging `948acfc8` (tag `v1.8.0-beta2`);
earlier staging `07e1cfca` (`v1.8.0-beta1`). Before production: autoreview (P2, clean), a security review of both
sites (no critical or high findings) and an independent GPT-6 verify that failed once (CigarInfo stage) and then
passed all 7 criteria. Production smoke 11/11; Lighthouse mobile performance 99–100, accessibility 100, best
practices 100, SEO 100, LCP 1.4–2.0 s, CLS 0. Smoke 11/11; Lighthouse mobile
performance 97–100, accessibility 100, best practices 100, SEO 100, LCP 1.6 s, CLS 0.

## [1.7.0] - 2026-09-23

### Added

- Cloudflare Web Analytics works: the zone injects its beacon at the edge, and the CSP blocked it on every page.
  `script-src` now allows `https://static.cloudflareinsights.com/beacon.min.js/`, a trailing-slash path source that
  matches the versioned beacon URL and nothing else on that host; reports go to same-origin `/cdn-cgi/rum`, so `connect-src` stays `'self'`. Cloudflare's analytics keeps
  no cookies or localStorage and does not fingerprint visitors. The route test fails on any other script source, and the browser gate proves another file on the same host stays blocked.
- Browser gate in `bun run test` (`scripts/test-browser.mjs`, `playwright-core` 1.63.0 driving the system Google
  Chrome, no browser download): serves `dist/` with `_headers` applied and checks CSP violations on 12 pages and
  both 404s (with a planted-violation control), the beacon allowlist, the localized 404, ⌘K palette keys, the pause
  control and scrollable marquee, reduced motion, the work filter, terminal timers and 360px overflow. Against the
  pre-1.6.1 build it fails exactly the five checks for bugs fixed since. CI runs it on every push.

Deployed 2026-09-23: staging `b9851ddf` (`v1.7.0-beta1`), production `96a586e2` (`v1.7.0`). Live: the edge-injected
beacon loads (200) and reports to same-origin `/cdn-cgi/rum` (204) on apex and www with zero CSP violations; the
browser gate passes 10/10 against staging and production; CI ran it on the runner's Chrome 152.

## [1.6.1] - 2026-09-23

Pre-release review of 1.6.0, which was never deployed on its own: 1.6.1 is the first deploy of both.
Deployed 2026-09-23: staging `ddbbb36a` (`v1.6.1-beta1`), production `79dfd2d2` (`v1.6.1`); evidence in `DEPLOYMENT.md`.

### Fixed

- Pausing motion from the header left the home marquee clipped (`overflow: hidden`): its scrollable fallback
  applied only to reduced-motion users. It now applies whenever the marquee is not animating, no-JS included.
- Closing the hidden terminal during `matrix` kept writing lines into it, and closing right after `cd` still
  navigated. Every pending timer is cancelled on close.
- Enter in an empty ⌘K palette ran the first item, which is "Open terminal". Enter now runs the first match
  only for a typed query.
- A page loaded while motion was paused briefly showed the pause glyph (❚❚) before switching to play (▶); the
  glyph now follows `data-motion`, which is set before first paint.
- Work filter hides rows with the `hidden` attribute, as `AGENTS.md` requires, instead of a `data-hidden` rule.
- Skills now ships ten skills (adds a handoff prompt for a second agent's independent review), and three
  adapted skills keep MIT, not two (checked against `mneves75/skills`). Profile README row updated.

### Security

- devalue 5.9.0 → 5.9.4 (GHSA-9rgm-9g3h-6x36, DoS on malformed input; build-time only): a one-entry
  lockfile change, `bun audit` clean at every level. Built HTML is byte-identical apart from the fixes above.
- `Cross-Origin-Resource-Policy: same-origin` (new in 1.6.0) is detached on `/og-image.png`,
  `/og-image-pt.png` and `/favicon.svg`: web-view link previews (Apple Mail, Fediverse web clients) load them
  cross-site and would show a blank image. The route test asserts the exception.

## [1.6.0] - 2026-09-15

Full-site review: security, accessibility, SEO and content truth. Shipped in 1.6.1.

### Added

- Pause control for animations in the header and the ⌘K palette (WCAG 2.2.2): stops the hero decoder,
  marquee, signal trace and cursor blink, persists across pages, and is restored before first paint. Hidden
  for reduced-motion users, who already get a still page.
- ⌘K palette now lists actions, every page and all 34 projects, with an empty state; "Open terminal" reaches
  the hidden terminal without the key sequence.
- Brazilian Portuguese 404 page (`/pt-br/404.html`, served for any missing `/pt-br/` route).
- `og:locale`, `og:image` dimensions and alt text, `twitter:image:alt`.
- `AGENTS.md` (gates, invariants, release rules) and a `CLAUDE.md` pointer to it.

### Fixed

- ⌘K palette filtering never hid anything (`display: flex` beat the `hidden` attribute), and the advertised
  ↑↓ navigation was not implemented. Arrow keys, Enter on the first match, a single Esc and backdrop click
  now work.
- Dark theme contrast: the `MN` chip, hovered buttons and text selection (white on `#ff6b35`, 2.8:1), and the
  active filter count (2.4:1) now pass AA through `--on-signal` / `--on-ink-accent`.
- Hero heading's accessible name no longer changes with the decoder animation.
- Hidden terminal is a native modal `<dialog>`: the page behind is inert and focus returns on close.
- `aria-label` on the stat rail and filter bar had no role (`role="group"` added); filter results are
  announced; decorative arrows, quotes and the footer trace are out of the accessibility tree.
- Mobile nav text grew from 9.3px to 10.6px, and the header keeps one row of controls at 320px.
- Project detail hero media was hidden by the scroll reveal, delaying LCP.
- Home terminal values wrap under their own column, not under the key.
- 404 pages no longer advertise a canonical URL, hreflang alternates or JSON-LD for a route that does not
  exist; JSON-LD is `ProfilePage` only on home and about (`WebPage` elsewhere), with X in `sameAs`.
- Content checked against primary sources: hay designed seven ranking signals and deleted four (was six and
  three); Skills ships three scripts and two adapted skills keep MIT; OU Benchmark promises a checksum
  readback, not identical checksums; pt-BR orthography (multiconta, independentemente, antes de o Wrangler,
  umidor). Profile README: ffts-grep ~10 ms, Swift Fast Markdown measured figure, OpenClaw listed as a fork,
  licenses are Apache-2.0 or MIT.
- Work index count no longer counts up (the dosage rule keeps count-ups on the home stat rail).

### Security

- `Content-Security-Policy` `style-src` no longer allows `'unsafe-inline'`: stylesheets are always external
  (`build.inlineStylesheets: 'never'`), and the route test fails on any inline style.
- astro 7.2.0 → 7.3.2 (critical AVIF build-time advisory) plus in-range fast-uri, js-yaml and svgo updates:
  `bun audit` 10 advisories → 0. CI now runs `bun audit --audit-level=high`.
- Added `Cross-Origin-Resource-Policy: same-origin`, `X-Frame-Options: DENY`, and payment/usb/browsing-topics to
  `Permissions-Policy`; fonts get immutable caching.
- `wrangler.jsonc` sets `workers_dev: false` and `preview_urls: false` for production explicitly.
- `scripts/csp-headers.mjs` no longer mistakes `data-src=` for an external script; `lint:design` pins
  `impeccable@3.6.1` instead of running whatever npm serves.

## [1.5.0] - 2026-09-15

Deployed to staging (`8e737e72`, tag `v1.5.0-beta1`) and production (`2becbaf6`, tag `v1.5.0`) on 2026-09-15.

### Added

- App Store links on [DNS Chat](https://mvneves.dev/work/dnschat/) and
  [WeatherSunscreen](https://mvneves.dev/work/weathersunscreen/): the US storefront on English
  pages, the Brazilian one on pt-BR. Both are the only portfolio apps on this site that are live in
  the public App Store lookup (`itunes.apple.com/lookup`, br and us). Optional `appStore` field on
  projects; the detail page renders it next to the source and live links.

### Fixed

- "Open source" label removed from WeatherSunscreen, Polymarket Analyzer and AI Calories Tracker:
  their repositories are public but have no license (GitHub `licenseInfo` null, no `LICENSE`).
  Status now reads "Public code · no license yet". Flip back when a license lands.
- devtrim status showed `v0.3.1` (hay's tag); the latest devtrim release is `v0.9.6`.
- cf-toolkit used the ffts-grep screenshot; it now renders the terminal plate like other entries
  without a verified capture.
- hay outcome carried the 0.1.4 figures. Updated to the README's paired 0.2.0 run: MRR 0.258 →
  0.458, answer in top ten 44.9% → 77.1%, still worse on 115 of 951 queries (12%).
- Skills described six skills; the repository README lists nine. Summary, outcome and README row
  updated.
- OU Benchmark stack omitted V and TypeScript, which the summary and README include.

## [1.4.0] - 2026-08-27

### Added

- [STOA](https://stoa.mvneves.dev/) — a 12-week Stoicism course in Brazilian Portuguese: 36
  self-contained lessons, 14 exercises with explicit misuse limits, and a reflective journal that
  never leaves the reader's device. Filed under Privacy / local-first because that is the defining
  constraint, not a feature: no account, no backend, no analytics, no cookie, and the whole course
  works offline from a versioned service worker. 34 projects; sitemap 76 → 78 URLs.
- Portuguese diagram labels for the new route steps (`lesson`, `practice`, `journal`,
  `browser-only progress`) — `ProjectDetail.astro` fails the build rather than leak an English step
  onto a pt-BR page.

### Changed

- [Skills](https://mneves75.github.io/skills/) entry and README row rewritten for its 1.11.0 state: six skills, `npx skills` install, landing page as the live link.

### Notes

- STOA is listed with a live link and **no source link**: the repository is private, and a 404 in
  the portfolio is worse than no link at all (verified anonymously — the repo and its advisory URL
  both return 404 without a session). `openSource: false`, status reads "source private". When the
  repository is made public, add `source` and flip the flag.
- No image asset: like `hay` and `devtrim`, the entry renders the terminal plate rather than
  inventing a capture that does not exist.

## [1.3.0] - 2026-08-24

### Added

- [`hay`](https://github.com/mneves75/hay) — a ranked grep for coding agents, with the paired
  evaluation numbers (MRR 0.266 → 0.404 over 951 queries) and the 25% per-query regression rate
  taken from the README, negative result included. Featured on the home page.
- [`devtrim`](https://github.com/mneves75/devtrim) — fail-closed disk hygiene for macOS developer
  machines, written from the README's safety model. 33 projects, 17 public repositories.

### Security

- `Content-Security-Policy` no longer allows `script-src 'unsafe-inline'`. A post-build step
  (`scripts/csp-headers.mjs`) hashes the three inline scripts Astro emits and writes them into
  `dist/_headers`; the route test fails if `'unsafe-inline'` ever returns to `script-src`.
  Each hash was proven live: corrupting it stops exactly the script it covers.
- Added `object-src 'none'` and `upgrade-insecure-requests`.
- The hidden terminal's only inline `style=` attribute became a `.sr-only` class, so the page has
  no inline style attributes to justify relaxing `style-src-attr` later.
- The terminal echo now escapes `&` as well as `<`.

### Verification

- `bun run check` — 0 errors, 0 warnings, 0 hints.
- `bun run test` — 77 route outputs; 33 projects in both locales; 76 sitemap URLs.
- `wrangler dev` with the built `_headers`: theme toggle, `mn` terminal, work filters and the
  hay/devtrim pages work under the hashed policy; positive control per hash.
- Staging `e0c15609-0381-49dc-9d65-3be4069904a7` (tag `v1.3.0-beta2`) then production
  `e29dd7d5-c220-43a7-ab8d-da719ea1a7e9` (tag `v1.3.0`), both from `e890e460`. Apex and www: `/`,
  `/work/hay/`, `/pt-br/work/devtrim/` 200, unknown route 404, hashed `script-src` served, 76 sitemap
  URLs, 33 work rows. CI green on the same commit.

## [1.2.2] - 2026-08-13

### Fixed

- Home hero decoder reserved `18ch` (`software AI-native`) as `inline-block` plus a scripted
  `minWidth`, so the copper phrase overflowed the copy column and sat under the terminal.
  The phrase now wraps in the column; the JS width reservation is gone.

### Verification

- `bun run check` — 0 errors, 0 warnings, 0 hints.
- `bun run test` — 73 route outputs.
- autoreview `--mode local` — clean.
- Staging `e925b458-4e17-45f1-b66f-a9b9dd1855f8` then production `4e0cfdbb-23b0-4fca-ada6-840feea0ae7c`.
  Apex and www `/pt-br/` 200; published CSS has `.hero-copy { min-width: 0 }` and `.decoder { display: block }`.

## [1.2.1] - 2026-08-13

### Fixed

- Home masthead `MARCUS NEVES` was sized with `vw` while sitting in the 1160px page
  column, so the last `S` clipped on desktop. It now sizes from the column (`cqi`).
  The scroll-driven `font-stretch` animation is gone; it widened the name past the box.

### Verification

- `bun run check` — 0 errors, 0 warnings, 0 hints.
- `bun run test` — 73 route outputs.
- Live measure at 1440px on staging and production: text 1025px in 1064px available.
- Screenshots at 1440 / 1100 / 1920 / 700 / 390.

## [1.2.0] - 2026-08-11

### Added

- Case studies for all 22 projects that previously showed a "case study pending" TODO, each written
  from a primary source: the repository README for the open-source work, the live site for the rest.
  The work index no longer renders a single TODO block.
- [`ai-calories-tracker`](https://github.com/mneves75/ai-calories-tracker) — a Bun monorepo pairing an
  Expo client with a Cloudflare Workers API. 31 projects, 15 public repositories.
- `ProjectDetail.astro` throws at build time when a diagram step has no pt-BR label, and the route
  test fails if a case-study TODO block reappears.

### Fixed

- `maturity-toolbox` was described as a "business maturity assessment tool". The live site is Carlos
  Magno's 52-week maturity method with an AI companion; the title, summary, stack, and status now
  match the source.
- The pt-BR page for `llmdeepdive` rendered the English diagram step "teach-back" because the label
  map had no entry for it. The new build-time guard is what surfaced it.
- 18 projects showed their category twice in the detail meta row, because the kicker repeated the
  category label. Each now carries a kicker that says something the category does not.

### Verification

- `bun run check` — 0 errors, 0 warnings, 0 hints.
- `bun run build` — 73 static pages.
- `bun run test` — 73 route outputs, 31 project rows per locale, 72 sitemap URLs, no TODO blocks.
- autoreview (codex `gpt-5.6-sol`, high) clean, 0.98.
- Real-UI pass at 1440px (pt-BR case study and diagram) and 390px (new project page).

## [1.1.1] - 2026-08-10

### Fixed

- The terminal plate on an image-less project page centred the `$` prompt against the whole block, so
  at 390px the prompt floated between the two wrapped lines of the command. It now aligns to the
  first line.

## [1.1.0] - 2026-08-10

### Added

- Three public repositories that the work index had never cited: [`skills`](https://github.com/mneves75/skills)
  (agent tooling), [`language-benchmarks`](https://github.com/mneves75/language-benchmarks) (OU Benchmark
  across C, Zig, Rust, Swift, V and TypeScript), and
  [`polymarket-analyzer`](https://github.com/mneves75/polymarket-analyzer) (realtime TUI over Polymarket
  public APIs). The index now lists 30 projects and 14 public repositories.
- `src/pages/sitemap.xml.ts` generates the sitemap from `src/data/site.ts`.

### Changed

- `WeatherSunscreen` now links its public repository and counts as open source; its stack reflects the
  React Native / Expo source rather than a generic mobile listing.
- `Project.image` is optional. Entries without a verified capture render a terminal plate
  (`$ <slug>` in the index, `$ gh repo view <owner>/<repo>` on the detail page) instead of borrowing an
  unrelated image.

### Security

- Added `Strict-Transport-Security: max-age=31536000; includeSubDomains`. Production was serving no
  HSTS header, so a first plain-HTTP request to the apex was downgradeable. `preload` is deliberately
  omitted. The rest of the review, including the accepted `'unsafe-inline'` CSP risk and its upgrade
  path, is documented under "Security posture" in `DEPLOYMENT.md`.

### Fixed

- The sitemap was a hand-maintained `public/sitemap.xml`, so any new project was silently absent from it.
  It is generated now, and the route smoke test asserts 70 URLs.

### Verification

- `bun run check` — 0 errors, 0 warnings, 0 hints.
- `bun run build` — 71 static pages.
- `bun run test` — 71 route outputs, 30 project rows per locale, 70 sitemap URLs.
- Real-UI pass with agent-browser: work index at 1440px, project detail at 1440px (pt-BR) and 390px (en).

## [1.0.0] - 2026-08-10

First tagged release. The repository holds two things: the GitHub profile README rendered at
[github.com/mneves75](https://github.com/mneves75) and the source of
[mvneves.dev](https://mvneves.dev). Git history was squashed to a single commit — the pre-tag log
below records the work that landed before any tag existed.

### Added

- Apache-2.0 `LICENSE`, matching the license already claimed in the profile README. Project
  screenshots, names, and linked source stay subject to their own repositories.
- `SECURITY.md` with a private GitHub Security Advisories reporting path.
- `.github/workflows/ci.yml`: `bun install --frozen-lockfile` → `check` → `build` → `test` on push,
  pull request, and manual dispatch. Read-only token, `persist-credentials: false`, 10-minute
  timeout, cancel-in-progress concurrency.
- `.github/dependabot.yml`: weekly grouped updates for GitHub Actions and the `bun` ecosystem.
- `docs/SITE.md` — the site documentation that previously occupied the root `README.md`.

### Changed

- The root `README.md` is the GitHub profile README again. The site build had replaced it, which
  blanked the profile page at github.com/mneves75.
- Last-seen cron cadence reduced from every 30 minutes to every 6 hours. The old cadence generated
  48 commits per day and accounted for nearly all 6101 commits in the squashed history.
- Both workflows pin `actions/checkout` to a full commit SHA and declare least-privilege
  `permissions`; the last-seen job gained a concurrency group and a timeout.
- `package.json` version reset to `1.0.0` for the first tagged release; `packageManager` pinned to
  the stable `bun@1.3.14` and `bun.lock` regenerated with it. The committed lockfile had been
  written by a canary Bun in a format stable Bun rejects, so `bun install --frozen-lockfile` would
  have failed on every CI run.

---

## Pre-tag development log

Entries below are preserved verbatim from before the squash. Their version numbers were never
tagged and no commits remain for them.

## [1.4.1] - 2026-08-10

### Fixed

- Translated the four "Como penso" principles to pt-BR (they duplicated the English strings in the `pt` field of `principles`).
- Staging env in `wrangler.jsonc` now overrides `routes` to `[]` — named envs inherit top-level routes, so a staging deploy was claiming the production custom domains.

## [1.4.0] - 2026-08-10

### Added

- Redesigned all six page families as "Working Instrument v3: Terminal on Paper" — herdr.dev-inspired warm paper + graphite base with theme-invariant dark terminal panels as the signature device.
- Added the hero terminal session (`mn@dev --status`) with numbers computed from `site.ts`, a cycling decoder word, and a count-up stat rail (30 years / 27 projects / 10 open source).
- Added the kinetic `MARCUS NEVES` masthead (variable-font width rides the scroll via `animation-timeline: view()`) and a discipline marquee.
- Added the `MN://` namespace: numbered nav (01–04) with scramble-on-hover, MN brand chip, terminal-styled ⌘K palette, route eyebrows, and MN://404.
- Added the hidden `MN://TERMINAL` easter egg (type `mn` or Konami): bilingual factual commands, focus trap, Esc close, `aria-modal`.
- Added cross-document view transitions, magnetic hero CTA, and cursor spotlight over the hero grid — all gated behind reduced-motion checks.
- Added a branded OG image and MN chip favicon; updated manifest colors.

### Changed

- Rebuilt the token system: semantic ink/paper naming, AA-checked `--signal-text` copper variant, terminal `--term-*` tokens, 1160px measure, small radii on terminal panels only.
- Work index became an evidence ledger with a contiguous filter lattice and per-category counts; project detail became a case-study sheet with the diagram inside a dark terminal slab.
- About/Recommendations/Contact restyled as calibration sheet, signal ledger (with a visible slot-08 TODO), and open-channel protocol rows.
- Scroll reveals are now no-JS-safe: content is only hidden after the runtime marks it pending, so JS failure never blanks the page.

### Fixed

- Portuguese accents (`ã ç é ·`) rendered in fallback fonts: the vendored "latin-ext" subsets lack those glyphs. Vendored the proper latin subsets with correct `unicode-range` pairs.
- Three token pairs below WCAG AA (terminal muted 4.07:1, white-on-copper 4.11:1) raised to 4.77–5.09:1.
- Nav hover and current-page underlines were identical, so two items could look active at once; current page is now a 2px copper rule with bold label, hover a 1px neutral rule gated to `hover: hover` pointers (no sticky tap state on touch).
- pt-BR copy review: "Confiado para liderar" → "Confiam em mim para liderar", "imposto de idioma" → "pedágio de idioma", "banking" → "bancos", "que vale trabalhar" → "que vale a pena trabalhar", "email" → "e-mail", work-index intro rephrased, diagram keeps the course's own "teach-back" term.
- `theme-color` meta now follows the manual theme toggle (header and hidden terminal), not only the OS preference.
- pt-BR pages now reference a dedicated pt-BR OG image (`/og-image-pt.png`).
- Attached the `mvneves.dev` custom domain to the production Worker via `routes` in `wrangler.jsonc` — the apex previously had no DNS record and did not resolve.

### Verification

- `bun run check` 0 errors; `bun run build` 65 pages; `bun run test` 65 routes, 27 rows and 7 recommendations per locale, pt-BR leak checks green.
- Real-browser pass (agent-browser): all six page families × light/dark × 1280px/390px, EN + pt-BR; zero horizontal overflow at 390px on all sampled routes.
- Interactions verified live: category filter (3 visible rows on Developer tools, `aria-pressed`), decoder cycling, terminal easter egg boot/`help`/`theme`/Esc in pt-BR, palette open.
- Reduced-motion verified live: no `data-motion`, every section fully visible, marquee static.
- Contrast ratios computed for 16 token pairs; all shipped pairs ≥ 4.5:1 (small text) in both themes.

### Known limitations

- Portfolio-only case studies remain explicit content TODOs; recommendation slot 08 remains a visible TODO.
- Remote/staging smoke not run this round (no deploy was requested).

## [1.3.0] - 2026-08-09

### Added

- Added a purposeful motion layer: sequenced homepage entrance, one-time scroll reveals across page families, and a progressive native `animation-timeline: view()` enhancement for short hero blocks.
- Added a shared `IntersectionObserver` fallback with `prefers-reduced-motion` protection and no scroll event listener.

### Changed

- Changed the signal trace to a visible 6-second dashed flow using a 6/10 dash rhythm.
- Added tactile active feedback to primary buttons and work-index filters.
- Kept long sections on one-time observer reveals so large content blocks do not remain partially transparent while entering the viewport.

## [1.2.0] - 2026-08-09

### Added

- Added all 26 projects listed on the official `conhecendotudo.IA` portfolio page, preserving the existing `cf-toolkit` entry for a total of 27 projects.
- Added 19 verified public portfolio preview assets, bilingual summaries, source/live links, source categories, and generated English/Portuguese project routes.
- Re-imagined the page-family presentation from the six Codex/OpenAI design references: paper-first editorial surfaces, ink technical mastheads, copper signal panels, ruled ledgers, and dark case-study hero bands.
- Made the work index expose eight useful category filters, including web apps, mobile apps, and promotional work.
- Added explicit content TODOs to portfolio-only detail pages instead of inventing case-study claims.
- Vendored the reference site's `Archivo` and `Space Mono` font files locally.

### Changed

- Updated the sitemap and route smoke tests for 65 static routes.
- Made the default presentation paper-first while preserving the dark theme toggle.
- Kept English and Brazilian Portuguese project copy aligned for the expanded portfolio.

### Verification

- `bun run check` succeeded with 0 errors, warnings, or hints.
- `bun run build` succeeded with 65 static pages.
- `bun run test` succeeded with 65 route outputs and 27 project rows per locale.
- `bun run lint:design` succeeded with Impeccable output `[]`.
- Desktop and 390px mobile browser smoke checks completed against the local build.

### Known limitations

- Portfolio-only projects have verified listing summaries and links, but their longer case-study fields remain explicit content TODOs.
- LinkedIn/live source extraction remains unavailable in the build environment.
- Cloudflare staging deployment succeeded for Worker version `a0530a7c-2115-4002-95ee-c5740fd80fe1`; read-only remote HTTP smoke was blocked by the terminal approval guard and remains unverified.

## [1.1.0] - 2026-08-09

- Initial re-imagined Astro site, bilingual route system, authored signal design, seven verified recommendation texts, Cloudflare configuration, and release documentation.

## 0.1.0 — 2026-01-08

- Created GitHub profile README for @mneves75.
