# Security Policy

## Supported versions

Only the current `main` branch is supported. This repository holds a GitHub profile README and the
static site published at [mvneves.dev](https://mvneves.dev); there is no database or user data, and the only
server-side code is a small Worker that picks the language at the root and records the visitor's language choice in
their own cookie (`worker/`).

This policy also covers the static web demo [RiffAtlas](https://riffatlas.mvneves.dev) (and its
`riffatlas.mvneves.workers.dev` alias), whose source is maintained in a private repository under `@mneves75`
with no accounts, database, or server-side audio storage.

## Reporting a vulnerability

Report privately through
[GitHub Security Advisories](https://github.com/mneves75/mneves75/security/advisories/new).
Do not open a public issue for an unfixed vulnerability.

Expect an acknowledgement within 7 days. Fixes ship on `main` and are noted in
[`CHANGELOG.md`](./CHANGELOG.md).

## Scope

In scope: this repository's source, build configuration, GitHub Actions workflows, and the RiffAtlas web
application served at `riffatlas.mvneves.dev` and `riffatlas.mvneves.workers.dev`.

This policy also covers [Quadra 40](https://quadra-40.pages.dev), a browser futsal game maintained in a
private repository. Please include the game name and the version from `/version.json` in your report.

Out of scope: Cloudflare platform issues (report to Cloudflare), YouTube embeds and thumbnails, inaccurate
musical estimates (editable heuristic output), and other separate repositories linked from the profile README —
report those on their own trackers.
