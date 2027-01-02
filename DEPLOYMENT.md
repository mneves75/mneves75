# Deployment — mvneves.dev

## Build locally

```bash
bun install
bun run check
bun run build
bun run preview
```

The production artifact is `dist/` plus the root-language Worker in `worker/`. No API key, database, or build-time
GitHub token is required.

## Cloudflare Workers Static Assets

1. Authenticate Wrangler in the intended Cloudflare account: `wrangler login`.
2. Confirm the target account and project name before deploying: `wrangler whoami`.
3. Build: `bun run build`.
4. `bun run build` also runs `scripts/csp-headers.mjs`, which replaces `script-src 'unsafe-inline'` in `dist/_headers` with sorted sha256 hashes of the inline scripts in the built HTML and mirrors the `/*` security headers into `worker/site-headers.js`, and `scripts/sitemap-lastmod.mjs`, which stamps `dist/sitemap.xml` with each page's last significant change from `src/data/sitemap-lastmod.json` (and updates that manifest when content changed; commit both: CI builds with `LASTMOD_CHECK=1`, which fails on a stale manifest or `worker/site-headers.js` instead of rewriting them). Never deploy a `dist/` built any other way; `bun run test` asserts the hashed policy, `worker/site-headers.js` parity, and the lastmod manifest.
5. Deploy the production static asset Worker explicitly: `wrangler deploy --env="" --config wrangler.jsonc`.
6. In Cloudflare dashboard, add `mvneves.dev` under **Workers & Pages → mvneves-dev → Settings → Domains & Routes → Custom Domains**.
7. Confirm the domain serves `/`, `/work/`, `/pt-br/`, and a newly added portfolio detail route such as `/work/bolao-2026/` before changing redirects.

`wrangler.jsonc` intentionally has no account ID or secret. Do not add tokens to the repository or client bundle.

Since 1.10.0 the Worker has one script, `worker/index.js`, and `assets.run_worker_first: ["/", "/lang"]` invokes it
only for the root and the language-choice endpoint; every other path is served straight from the assets. It sends an
arrival at `/` whose browser accepts Portuguese anywhere in its `Accept-Language` list to `/pt-br/` (302, `Cache-Control: no-store`) and otherwise
returns the English page from the `ASSETS` binding, where `_headers` still apply. Both carry
`Vary: Accept-Language, Cookie`. `POST /lang?set=en|pt`, sent by the language control, answers 204 with the `mn-lang`
cookie (403 unless the request comes from the site itself, 400 for another value, 405 for another method).
`_headers` applies only to asset responses, so `worker/index.js` builds its own responses from `worker/site-headers.js` (generated directly from `dist/_headers` `/*` by `scripts/csp-headers.mjs`) with zero runtime `HEAD /` asset subrequests; both the route test and the browser gate verify exact parity with the served root headers. `bun run test` imports
the module into its Node server, which cannot see workerd-only rules (the main module may export only its handler:
a named string export made workerd refuse to start) or prove that `_headers` reach the root. Whenever `worker/`
changes, and before a deploy, run the gate against real workerd:

```bash
wrangler dev --env staging --config wrangler.jsonc --ip 127.0.0.1 --port 8799
BASE_URL=http://127.0.0.1:8799 bun run smoke
```

## Staging publish

The repository defines a separate Workers Static Assets environment so staging cannot target the production Worker by accident:

```bash
bun run build
wrangler whoami
# Use a temporary config beside wrangler.jsonc so assets and main resolve identically.
sed '/"staging": {/,/^    }/s/"workers_dev": false/"workers_dev": true/' wrangler.jsonc > .tmp-staging.jsonc
wrangler deploy --env staging --config .tmp-staging.jsonc
# After smoke and promotion, restore the idle configuration.
wrangler deploy --env staging --config wrangler.jsonc
```

The staging Worker name is `mvneves-dev-staging`. This publishes the static artifact but does not attach a custom domain or change DNS. Verify the generated `workers.dev` URL returned by Wrangler before sharing it. Production remains a separate, explicit `wrangler deploy` action.

**Routes inheritance trap (fixed 2026-08-10):** named Wrangler environments inherit the top-level `routes` key. Before `env.staging` set `"routes": []`, a staging deploy silently claimed the `mvneves.dev`/`www` custom domains for the staging Worker. Keep the empty `routes` override in `env.staging`; if a staging deploy ever prints the custom domains under its triggers, redeploy production immediately to reclaim them.

### Latest staging evidence

- 1.15.0 (`v1.15.0-beta1`, `b396cd7`, 2026-12-11). Worker `f6029c8e-9b11-4947-9549-3f5c73f6c6bb` passed the remote smoke suite with only the staging workers.dev route enabled.

- 1.14.0 (tag `v1.14.0-beta1` @`86e3e6c`, 2026-10-23): Worker `c0b09482-a049-4d64-ab1d-a2823fe35dab`, only workers.dev, no custom domain. `BASE_URL=https://mvneves-dev-staging.mvneves.workers.dev bun run smoke`: all browser checks passed, plus targeted live checks — `/.well-known/security.txt` 200 with `text/plain; charset=utf-8`, `/` with `Accept-Language: pt-BR` 302 `no-store`/`Vary`, same-origin `POST /lang` 204 with the `mn-lang` cookie and cross-site 403, both sponsor pages 200 with production canonicals. Artifact: 315-file `dist/` fingerprint `6c12b5c221bbf2aa27fbba48a672e126e93868c97b8fd4853b5c5f3e07dc379e` + `worker/`; the same fingerprint was served in production. Security gate record: `.scratch/security-gate/86e3e6c…/` (private).

- 1.13.1 (`v1.13.1-beta1` @`a9993adb`, 2026-10-08): Worker `4e0c91cc-cf50-4736-aea9-7288f0d54ada`, only workers.dev, 100% active; all 34 smoke checks passed. Two work-index HTML responses and five CSS/JS assets equal the accepted frozen build. See `docs/project-book-v1.13.1.json`.

- 1.13.0 (tag `v1.13.0-beta1` @`ce325a6c`, 2026-10-08): Worker `632c9013-c330-452b-9605-a7a874e3788b`, only workers.dev, 100% active; all 34 smoke checks passed. Both work-index HTML responses and five CSS/JS assets equal the accepted frozen build. See `docs/project-book-v1.13.0.json`.

- 1.12.2 (tag `v1.12.2-beta2` @`3a06c32e`, 2026-10-05): Worker version `e9c82741-d547-4262-a3fa-16271e434d6c`, only the workers.dev trigger; all 24 smoke checks passed (`-beta1` @`4a6541f2`, Worker `990fa302`, passed 24 too before the copy correction).
- 1.12.1 (tag `v1.12.1-beta1` @`448200bc`, 2026-10-05): Worker version `745b76cf-452f-43d2-b2de-d0c04e3aa886`, only the workers.dev trigger; smoke 23/24 then 24/24 on rerun (one timeout waiting for the keepalive `POST /lang` response right after the deploy); `Accept-Language: en-US,en;q=0.9,pt;q=0.8,de;q=0.7,zh-CN;q=0.6` → 302 `/pt-br/`.
- 1.12.0 (tag `v1.12.0-beta1` @`21a44328`, 2026-10-05): Worker version `4a070148-dc5f-4222-99a7-d82c4b81ada4`, only the workers.dev trigger; all 24 smoke checks passed; `/pt-br/work/busca-remedios/` serves the new project with three related rows.
- 1.11.2 (tag `v1.11.2-beta1` @`5cdbb652`, 2026-10-03): Worker version `9793e8d7-932a-476b-8ad9-cd9d4d9d5bc7`, only the workers.dev trigger; all 24 smoke checks passed; project-page LCP 1.25–1.42 s over ten runs.
- 1.11.1 (tag `v1.11.1-beta1` @`763463af`, 2026-10-03): Worker version `647a1a3e-de13-4b5a-b891-b4d31daca5b8`, only the workers.dev trigger; all 23 smoke checks passed; `/pt-br/work/whatsimovel/` shows "cliques pseudonimizados".
- 1.11.0 (tag `v1.11.0-beta2` @`2bd99e1e`, 2026-10-03): Worker version `83ca69e8-a169-4a0b-8ae2-210abca110a2`, only the workers.dev trigger; all 23 smoke checks passed. `v1.11.0-beta1` (`e9e4e20e` @`2974a4c6`) passed the same 23 before review fixes changed only the tests. Simulated-mobile LCP 1.14–1.44 s.
- 1.10.1 (tag `v1.10.1-beta1` @`417fd21`, 2026-10-02): Worker version `84fe8e95-50f5-4d46-99da-59d78adea75d`, only the workers.dev trigger; all 20 `BASE_URL=https://mvneves-dev-staging.mvneves.workers.dev bun run smoke` checks passed, including served robots/sitemap, campaign canonicals and excluded-route controls. API annotations confirm the tag/commit message and 100% active deployment.
- 1.10.0 (tag `v1.10.0-beta1` @`d25c34fc`, 2026-09-26): Worker version `3098bcd6-9db0-4c4b-a7c1-c2df2c4d89e3` (first
  deploy with a Worker script: `env.ASSETS`), only the workers.dev trigger; `BASE_URL=… bun run smoke` all 18 checks,
  including the root-language, `/lang` and Worker security-header checks; pt-BR `GET /` → 302 `/pt-br/`.
- 1.9.1 (tag `v1.9.1-beta1` @`e674ddfd`, 2026-09-25): Worker version `46b30ce4-6a77-48c1-a5f6-be1fe29ea938`, only the
  workers.dev trigger; smoke all checks; `/pt-br/work/` ItemList of 48.
- 1.9.0 (tag `v1.9.0-beta1` @`083bf131`, 2026-09-25): Worker version `a29771fb-a419-4239-8a11-1ebb095b1c4f`, only the
  workers.dev trigger. `BASE_URL=https://mvneves-dev-staging.mvneves.workers.dev bun run smoke`: all checks passed; served
  headers confirm `/images/projects/og/*.jpg`, the covers and the site cards carry no CORP while pages keep `same-origin`.
- Published URL: `https://mvneves-dev-staging.mvneves.workers.dev`
- Worker version: `07e1cfca-6bab-459f-97e0-b8fbaacfd9f8` (1.8.0 at `d0367bd8`, 2026-09-23); only the workers.dev trigger.
  `BASE_URL=… bun run smoke`: 11/11 (new in-motion filter check included). Lighthouse mobile on `/`, two runs:
  performance 97–100, accessibility 100, best practices 100, SEO 100, LCP 1.6 s, CLS 0 (production 1.7.0 baseline the
  same hour: performance 97–100, LCP 1.6–2.2 s). Tag `v1.8.0-beta1` at `a1f8a146`. HTTPS git has no credentials on this
  Mac; push over SSH: `git push git@github.com:mneves75/mneves75.git HEAD:main`.
- Worker version: `b9851ddf-a240-4352-8f7e-16085f07be58` (1.7.0, tag `v1.7.0-beta1`, 2026-09-23); only the workers.dev
  trigger. `BASE_URL=https://mvneves-dev-staging.mvneves.workers.dev bun run smoke`: 10/10 (staging gets no beacon:
  Cloudflare injects it only on the proxied custom domains).
- Worker version: `ddbbb36a-7be6-432a-98f6-e7184037de59` (1.6.1, tag `v1.6.1-beta1`, 2026-09-23); only the workers.dev trigger. Remote smoke:
  headers and CORP exception on OG images/favicon, hashed CSP, ten skills in both locales, 13 pages with zero CSP
  violations or JS errors (detector proven by a planted inline style), palette/pause/terminal/filter behaviour.
- Worker version: `8e737e72-8f8a-4f71-bdb9-3ef8fec1f7a5` (1.5.0, tag `v1.5.0-beta1`, 2026-09-15); the deploy printed only the workers.dev trigger.
- Remote smoke verified: App Store links by locale on `/work/dnschat/` (us) and `/pt-br/work/weathersunscreen/` (br), no ffts-grep image on `/work/cf-toolkit/`, nine skills, devtrim v0.9.6, hay 0.458, "no license yet" status on unlicensed repos, CSP without `'unsafe-inline'`.

### Latest production evidence

- 1.15.0 (`26535f81127de4500375438a79538ab7565f5843`, 2026-12-11). Worker `86862bee-eb86-4063-8126-a1f2657e0b6e` on both custom domains. The release tree `2db806f6ac00e446261994d3e0ed77a38b3df4c5` matches staging. The first apex smoke sampled the terminal during the opening transform. Six independent checks with the animation finished showed no movement at 390 or 1440 px. The regression test now waits for the transform before making the same exact comparison.

- 1.14.0 (tag `v1.14.0` @`5772b27`, 2026-10-23): Worker `3212ed7e-bc4b-41fc-bf7e-4e5c9b450d6d`, only `mvneves.dev` and `www.mvneves.dev`, 100% active. All browser checks passed separately on each origin (`BASE_URL=https://mvneves.dev bun run smoke`, `BASE_URL=https://www.mvneves.dev bun run smoke`). Live: `/sponsor/` and `/pt-br/sponsor/` 200; `/.well-known/security.txt` 200 with `text/plain; charset=utf-8` on both hosts; `/` pt-BR 302 `no-store`/`Vary`/Permissions-Policy with no copied `cf-cache-status`; `/lang` same-origin 204 cookie, cross-site 403. PR #10 squash-merged as `5772b27` (tree differs from the audited tree only by the README last-seen timestamp; rebuilt artifact fingerprint unchanged: 315 files, `6c12b5c2…379e`). Security gate: WAIVED for SEC-02, SEC-12, SEC-17, SEC-21, CMP-06, `gate:readiness`, `gate:release-contract` (owner decision 2026-10-23, expiry 2026-11-30); independent acceptance passed. [Source CI passed](https://github.com/mneves75/mneves75/actions/runs/40008430751). Rollback: `wrangler rollback 922789b4-863f-48d3-a4f1-5244079a4350 --env="" --config wrangler.jsonc` restores 1.13.1; rollback was not executed.

- 1.13.1 (`v1.13.1` @`a9993adb`, 2026-10-08): Worker `922789b4-863f-48d3-a4f1-5244079a4350`, only `mvneves.dev` and `www.mvneves.dev`, 100% active. All 34 smoke checks passed separately on each origin. Staging and production used the unchanged 313-file `dist/` + `worker/` fingerprint `ee214634f5984fc31bd89b569e7c583a58319f673f96b8a97267ffe1ef281066`; Wrangler configuration remained unchanged. [Source CI passed](https://github.com/mneves75/mneves75/actions/runs/37875574327), and fresh source-blind acceptance passed all 15 criteria. This corrects the 1.13.0 hover shift and hides filters until functional. Rollback: `wrangler rollback e17f9ab0-2a50-416a-9260-418c114f4b20 --env="" --config wrangler.jsonc` restores 1.13.0 with its known hover issue; pre-book version `74bb75ad-e12e-4b6e-80a3-8e9d5623915b` is also recorded. Rollback was not executed. Receipts and publication proof: `docs/project-book-v1.13.1.json`.

- 1.13.0 (tag `v1.13.0` @`ce325a6c`, 2026-10-08): Worker `e17f9ab0-2a50-416a-9260-418c114f4b20`, apex/www, 100% active. Public book acceptance passed; full smoke 33/34 on both hosts due to the existing home hover geometry/CLS issue. Follow-up 1.13.1 removes it; do not describe this full smoke as PASS.

- 1.12.2 (tag `v1.12.2` @`3a06c32e`, 2026-10-05): Worker version `74bb75ad-e12e-4b6e-80a3-8e9d5623915b`, only `mvneves.dev` and `www.mvneves.dev`; smoke 24/24 on apex, www 23/24 then 24/24 on rerun (the keepalive `POST /lang` timeout again); `/work/busca-remedios/` links `https://buscaremediosbrasil.com/`. Rollback: `wrangler rollback 3bc55462-8f5b-4ab4-b95c-e0525bc31d71 --env="" --config wrangler.jsonc`.
- 1.12.1 (tag `v1.12.1` @`448200bc`, 2026-10-05): Worker version `3bc55462-8f5b-4ab4-b95c-e0525bc31d71`, only `mvneves.dev` and `www.mvneves.dev`; smoke 24/24 on www, apex 23/24 then 24/24 on rerun (same timeout as staging); the owner's Chrome header gets 302 to `/pt-br/` on both hosts. Rollback: `wrangler rollback 540dff98-7eba-43b6-844e-9e3cc4fadea6 --env="" --config wrangler.jsonc`.
- 1.12.0 (tag `v1.12.0` @`21a44328`, 2026-10-05): Worker version `540dff98-7eba-43b6-844e-9e3cc4fadea6`, only `mvneves.dev` and `www.mvneves.dev`; all 24 smoke checks passed on both; the live sitemap lists 108 URLs and `/work/busca-remedios/` serves its cover, share copy and related projects. Rollback: `wrangler rollback 8f1cdb5a-3a7e-49da-8ede-758436be9b6c --env="" --config wrangler.jsonc`.
- 1.11.2 (tag `v1.11.2` @`5cdbb652`, 2026-10-03): Worker version `8f1cdb5a-3a7e-49da-8ede-758436be9b6c`, only `mvneves.dev` and `www.mvneves.dev`; all 24 smoke checks passed on both; live HTML serves the cover `srcset` (one apex request in the first minute still got the previous edge copy). Rollback: `wrangler rollback 6e472c29-bece-448a-ad3a-197717c989be --env="" --config wrangler.jsonc`. [CI passed](https://github.com/mneves75/mneves75/actions/runs/37161415199).
- 1.11.1 (tag `v1.11.1` @`763463af`, 2026-10-03): Worker version `6e472c29-bece-448a-ad3a-197717c989be`, only `mvneves.dev` and `www.mvneves.dev`; all 23 smoke checks passed on both, both serve the corrected WhatsImovel copy. Rollback: `wrangler rollback 90cd72c6-8c6c-4b99-831a-5428275b3c71 --env="" --config wrangler.jsonc`. [CI passed](https://github.com/mneves75/mneves75/actions/runs/37159948582).
- 1.11.0 (tag `v1.11.0` @`2bd99e1e`, 2026-10-03): Worker version `90cd72c6-8c6c-4b99-831a-5428275b3c71`, only `mvneves.dev` and `www.mvneves.dev`; all 23 smoke checks passed on both; deployments list shows the tag/message at 100%; live HTML on both hosts references `archivo-400-900-latin.woff2` (no stale edge copy). Rollback: `wrangler rollback 3f8d7819-5549-4d8a-b09d-79cd7bc25648 --env="" --config wrangler.jsonc`. [CI passed](https://github.com/mneves75/mneves75/actions/runs/37158857706).
- 1.10.1 (tag `v1.10.1` @`417fd21`, 2026-10-02): Worker version `3f8d7819-5549-4d8a-b09d-79cd7bc25648`, only `mvneves.dev` and `www.mvneves.dev`; all 20 smoke checks passed separately on both origins. API annotations confirm `v1.10.1` / `417fd21` and the active deployment uses this version at 100%. [CI passed](https://github.com/mneves75/mneves75/actions/runs/36965570304). Staging and production used the unchanged artifact fingerprint `988ef5579dd2a9b98abcb0a3e45347adbdcd5ff79e3fde5e93c40f5979665e1b` (dist and Worker source). Rollback: `wrangler rollback 11bf8f2e-e9cf-494f-a8fe-c3e6208c3101 --env="" --config wrangler.jsonc`. Evidence: ignored `.tmp/chatgpt-search/` deploy, smoke, control and promotion-proof files.
- 1.10.0 (tag `v1.10.0` @`d25c34fc`, 2026-09-26): Worker version `11bf8f2e-e9cf-494f-a8fe-c3e6208c3101`, triggers only
  `mvneves.dev` and `www.mvneves.dev`; `BASE_URL=https://mvneves.dev bun run smoke` all 18 checks. Live: pt-BR → 302
  `/pt-br/` on apex and www, en-US → 200, `POST /lang` → 204 with the `mn-lang` cookie. The Web Analytics beacon is
  injected on the Worker-served `/` as on asset pages, but only for a browser `Accept` (curl's `*/*` gets none,
  on any page).
- 1.9.1 (tag `v1.9.1` @`e674ddfd`, 2026-09-25): Worker version `7e44581b-2b37-4c0f-a321-eddd1781b61a`, triggers only
  `mvneves.dev` and `www.mvneves.dev`; smoke all checks; live sitemap crawl 106 URLs, 0 failures.
- 1.9.0 (tag `v1.9.0` @`083bf131`, 2026-09-25): Worker version `e711703f-9b2a-4544-a603-4713b0aff425`, triggers only
  `mvneves.dev` and `www.mvneves.dev`. `BASE_URL=https://mvneves.dev bun run smoke`: all checks passed. Live sitemap crawl:
  106 URLs, each 200 with one self canonical, `<lastmod>`, OG image 200, `max-image-preview:large`, BreadcrumbList below the
  home page; 0 failures (212 before this release).
- 1.8.0 (tag `v1.8.0` @`52fbcaf4`, 2026-09-24): Worker version `70ea7855-c753-4b35-8009-7ad607fa46b6`, triggers only
  `mvneves.dev` and `www.mvneves.dev`. `BASE_URL=https://mvneves.dev bun run smoke`: 11/11. Staging before it:
  `948acfc8-643d-45ce-8a3c-64c2a3ca8f00` (`v1.8.0-beta2`).

- 1.7.0 (tag `v1.7.0`, 2026-09-23): Worker version `96a586e2-a9e8-4bae-958e-dccdd19d706c`, triggers only `mvneves.dev`
  and `www.mvneves.dev`. Web Analytics live: on `/`, `/pt-br/work/` and `www…/about/` Chrome loads
  `static.cloudflareinsights.com/beacon.min.js/v31…` (200) and posts to same-origin `/cdn-cgi/rum` (204), zero CSP
  violations. `BASE_URL=https://mvneves.dev bun run smoke`: 10/10.
- 1.6.1 (tag `v1.6.1`, 2026-09-23): Worker version `79dfd2d2-723b-4928-bfd3-75e8d1d684d5`, triggers only `mvneves.dev` and
  `www.mvneves.dev`. Verified live on both hostnames: 200/404, `style-src 'self'`, new script hash, CORP detached only on
  OG images/favicon, ten skills. Only CSP violation: the zone-injected Cloudflare Web Analytics beacon
  (`static.cloudflareinsights.com`), blocked since before 1.6 — analytics collects nothing until that is decided.
- 1.5.0 (tag `v1.5.0`, 2026-09-15): Worker version `2becbaf6-b9d3-4c37-84f7-34a5e67d5111`, custom domains `mvneves.dev` and `www.mvneves.dev` still attached. Verified live: store links, cf-toolkit plate, nine skills.
- Published URLs: `https://mvneves.dev` (custom domain) and `https://mvneves-dev.mvneves.workers.dev`
- Worker version: `940113fd-34c2-468e-8624-023bd62e517b` (1.4.0, tag `v1.4.0`, 2026-08-27) — STOA added; custom domains `mvneves.dev` and `www.mvneves.dev` still attached. Verified live: `/work/stoa/` and `/pt-br/work/stoa/` 200 on apex and www, 34 project rows in both locales, 78 sitemap URLs, no link to the private source repo. A stale edge-cache HIT can lag a minute after deploy.
- Both `mvneves.dev` and `www.mvneves.dev` custom domains are attached declaratively via `routes` (`custom_domain: true`) in `wrangler.jsonc` — Wrangler provisions DNS records and certificates on deploy. Neither hostname had a DNS record before 2026-08-10.
- Remote smoke verified on both hostnames: `/`, `/pt-br/`, `/work/` 200, unknown route 404 (apex), pt-BR copy and `og-image-pt.png` served over valid TLS. `www` serves the same assets; every page's canonical URL points at the apex, so search engines consolidate on `mvneves.dev`.
- Optional dashboard follow-ups (Redirect Rules): replace the `www` custom domain with a strict `www → apex` 301, and add `mvneves.app → mvneves.dev` (that zone is not managed by this Worker config).

## Permanent redirects

Use Cloudflare **Redirect Rules**, not a legacy Pages `_redirects` file and not a Worker-side redirect. Create two single-redirect rules in the account that owns the source host:

### mvneves.app → mvneves.dev

- Rule expression: `http.host eq "mvneves.app"`
- Target URL: `https://mvneves.dev${http.request.uri.path}`
- Status code: `301`
- Preserve query string: enabled

Create the same rule for `www.mvneves.app` if that hostname is enabled.

### www.mvneves.dev → mvneves.dev

- Rule expression: `http.host eq "www.mvneves.dev"`
- Target URL: `https://mvneves.dev${http.request.uri.path}`
- Status code: `301`
- Preserve query string: enabled

Put the redirect rules above any broader rewrite or cache rule. Verify with:

```bash
curl -I https://mvneves.app/
curl -I https://www.mvneves.dev/work/
```

Expected result: one `301` with the canonical `Location` header. Do not mutate DNS or Cloudflare configuration from this repository without explicit authorization.

## Headers and cache behavior

`public/_headers` is copied to the static output. It sets security headers, a same-origin CSP, and immutable caching for images/assets. HTML remains revalidatable at the edge; purge only if a deployment has stale HTML or an operational incident requires it.

## Security posture

Reviewed 2026-08-10 against the deployed site and the repository configuration.

Reviewed again 2026-09-15 for 1.6.0 (independent source-grounded audit: no Critical/High findings; the Medium
items — vulnerable build toolchain and `style-src 'unsafe-inline'` — are fixed).

Error monitoring (1.14.0): `wrangler.jsonc` turns on Workers observability (logs) and Issues, so an exception in
`worker/index.js` is logged and grouped instead of being an unrecorded 1101. Issues routes alerts through the
account's notification settings. A deploy without the key turns Issues off, so it stays in the config.

Response headers (`public/_headers`, verified served from production before the review): HSTS
(`max-age=31536000; includeSubDomains`, added in 1.1.0 — production was serving no HSTS header),
`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`,
`Permissions-Policy` denying camera/microphone/geolocation/payment/usb/browsing-topics,
`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin` (detached since 1.6.1 on `/og-image.png`,
`/og-image-pt.png` and `/favicon.svg`, which web-view link previews such as Apple Mail load cross-site; 1.9.0 adds
`/images/projects/*`, the project pages' `og:image`, which is not yet verified served because 1.9.0 is not deployed),
`X-Frame-Options: DENY`
(legacy browsers; `frame-ancestors 'none'` covers the rest), and a same-origin CSP with `frame-ancestors 'none'`,
`base-uri 'self'`, `form-action 'self'`, and `object-src 'none'`.
HSTS is deliberately not `preload`: preload is effectively irreversible for the apex domain.

CSP has no `'unsafe-inline'`. `script-src` lists sha256 hashes of the inline scripts in the built HTML
(`scripts/csp-headers.mjs`, since 1.3.0; JSON-LD data blocks are not executed and need none). Since 1.6.0
`style-src` is `'self'`: `build.inlineStylesheets: 'never'` emits every component stylesheet as a file, and
runtime style changes go through the CSSOM (`el.style`, `setProperty`), which CSP does not govern. The route
test fails on any inline `<style>` block, `style=` attribute, or `'unsafe-inline'` in either directive. The
site takes no user input and has no auth; the hidden terminal escapes the visitor's own typed input before echoing
it. Since 1.10.0 it sets one first-party preference cookie, `mn-lang` (`en` or `pt`, `Max-Age` a year, `Path=/`,
`SameSite=Lax`, `Secure`), and only when the visitor follows the language control (click or middle-click). The
control writes it in the page and posts it to `/lang` (`keepalive`), where the Worker sets it as an HTTP cookie:
Safari keeps a script-set cookie only 7 days. `/lang` refuses a request that does not come from the site itself
(`Sec-Fetch-Site`, else `Origin`, else Referer), so another site cannot set a visitor's language. The root re-issues
a valid choice on each visit; responses that set the cookie are `private` or `no-store`. Nothing else reads it. The
root redirect goes to a fixed path plus the request's own query (no open redirect). Its only third-party script (since 1.7.0) is the Cloudflare Web Analytics beacon the
zone injects at the edge: `script-src` allows `https://static.cloudflareinsights.com/beacon.min.js/` (a
trailing-slash path source prefix-matches the versioned beacon URL and nothing else on the host; the file-exact
source from Cloudflare's FAQ would block it, and `'strict-dynamic'` cannot cover an edge-inserted tag). Cloudflare
adds a sha512 `integrity` attribute to the tag. It reports to
same-origin `/cdn-cgi/rum`, so `connect-src` stays `'self'`. The route test fails on any other external script
host. `bun run test` also runs `scripts/test-browser.mjs`, which serves `dist/` with `_headers` applied and
drives system Chrome: CSP violations (with a planted-violation control), palette, pause, filter, terminal, 404s
and 360px overflow.

Production serves only the custom domains: `workers_dev` and `preview_urls` are `false` at the top level of
`wrangler.jsonc` (the workers.dev URL already answered `error code: 1042`; now explicit). Accepted: the staging
workers.dev URL is indexable (one `_headers` file serves both environments, and staging receives the same
bytes as production); `www` duplicates the apex with an apex canonical until a 301 Redirect Rule exists.

Supply chain: both workflows pin `actions/checkout` to a commit SHA and declare least-privilege
`permissions`; CI runs with a read-only token and `persist-credentials: false`; Dependabot watches
GitHub Actions and the `bun` ecosystem. Dependabot alerts do not see bun's transitive tree, so CI runs
`bun audit --audit-level=high` (1.6.0: astro 7.3.2 and in-range fast-uri/js-yaml/svgo updates took it from
10 advisories to 0; none of that code reaches `dist/`). CI runs without advisory exceptions. The frozen lockfile resolves the patched HTTP cache package and Undici. Keep deployment credentials outside the repository.

## Analytics

First-party cookieless Dataflare (`/_glass`, project `mvneves-dev`, since 1.17.0) is loaded via `/glass-boot.js` and
strictly gated to `https://mvneves.dev` (staging, preview, local dev and `www` do not load `/_glass/s.js` or send
events). It runs with `persistence: "cookieless"`, `replay: false`, `flags: false`, `credentials: "omit"` and
`referrerPolicy: "no-referrer"` transport guards (so first-party cookies such as `mn-lang` are never attached), and
`beforeSend` scrubbing query strings, hashes, cross-origin referrer paths, and user/session identifiers. CSP keeps
`connect-src 'self'` and `script-src 'self'` plus only the build-hashed inline scripts and the Cloudflare Web Analytics
beacon path.

Cloudflare Web Analytics, enabled at the zone (automatic setup: Cloudflare injects the beacon into HTML responses
of the proxied custom domains, not into staging on workers.dev). Allowed by CSP since 1.7.0; it was blocked
before, so there is no earlier data. Cloudflare states it keeps no client-side state (no cookies or
localStorage) and does not fingerprint visitors by IP or User-Agent
([Cloudflare blog](https://blog.cloudflare.com/free-privacy-first-analytics-for-a-better-web/)). On the Free
plan the automatic setup excludes EU/EEA visitors' data by default
([Cloudflare docs](https://developers.cloudflare.com/speed/observatory/rum-beacon/#rum-excluding-eeaeu)); the
choice lives in the dashboard (Web Analytics → site settings).
Do not add Google Analytics or any other third-party script without a separate product decision and
consent/privacy review.

ChatGPT Search audit and the fixed citation/referral protocol:
[docs/chatgpt-search.md](docs/chatgpt-search.md). The current vendor reports Referer
hosts, not a verified UTM campaign category; do not claim UTM-only attribution or
actual visits from beacon injection alone.

## Launch checklist

- [ ] Verify project image provenance against the current inventory in `src/data/site.ts`.
- [ ] Confirm LinkedIn and GitHub URLs.
- [ ] Confirm custom domains and redirect rules return the expected 301/200 behavior.
- [ ] Check `/robots.txt`, `/sitemap.xml`, canonical, hreflang, and OG metadata on both locales.
- [ ] Run `bun run check && bun run build && bun run test` from a clean checkout, then the real workerd smoke gate above.
- [ ] Confirm sitemap membership and dates against `src/data/sitemap-lastmod.json`; `bun run smoke` now checks the served discovery files and representative initial HTML, including non-indexable controls.
- [ ] Inspect desktop and mobile screenshots after deployment.

## Release readiness and incident response

For a release, record the candidate tree, prior active version, completed CI run, independent review, operator approval, and smoke results on each target. The release operator confirms MFA and recovery for both providers and a scoped deployment credential. Never include credential values in evidence. Stop promotion on missing approval, failed tests, or a mismatch between the approved tree and release tree.

If a device is lost or a credential disclosed, the owner uses a trusted device to end affected sessions and revoke affected keys at their issuers. Review provider access and deployment history from the last known good time. Record timestamps and version IDs privately, preserve evidence without credentials, and restrict further changes until the owner verifies access. Compare the serving version with the last accepted release. If necessary, restore the known good Worker with its assets, verify both domains with the browser smoke suite and record the outcome. Reissue only the needed access after recovery. Keep production devices encrypted and locked when unattended.

The site stores theme and motion preferences locally and language in the one-year mn-lang cookie. Clearing site data removes these choices. There is no site account database. For a correction or removal, identify the relevant published content, remove it from both locales and generated metadata, rebuild, and verify both public hosts and affected cached assets. Track any remaining Git history, third-party links, provider logs, backups and search caches separately. The owner records the applicable provider retention period and confirms removal or expiry before closing the request. Do not promise erasure from third-party copies or rewrite repository history without owner approval.
