# Design direction — Working Instrument v3: Terminal on Paper

<!-- impeccable:design-contract 3 -->

**THESIS:** A developer's working instrument on paper. Editorial hairlines, mono labels, and one copper accent connect the portfolio. Dark terminal panels mark the home session and the case-study route diagrams. Work uses a book and a filterable index. About includes upstream contributions. Recommendations give people and quotations room to read. Contact, funding, and error pages show the next action in plain language.

**REFERENCES:** herdr.dev for the paper and ink palette, terminal panels, and small panel radii. conhecendotudo.com.br for the masthead, decoder, and hidden terminal.

**STORY:** Visitors can go directly from the opening statement to selected work or upstream contributions. Contribution entries link to the project's own records and identify the outcome. The work index lists current projects first and older work in the archive. Pre-release projects carry explicit stage labels.

**FIRST VIEWPORT:** Faint 72px grid, prominent statement with a cycling decoder word, two direct links, a dark `mn@dev` panel for the stack and projects in progress, and a separate count-up stat rail.

## Durable system rules

- Work index (1.13.0): a curated eight-project book precedes the complete ledger. Two pages per spread, manual controls, keyboard and touch; no autoplay. The existing ledger and filters remain separate. Links open localized case studies; release badges remain text. All pages remain visible without JavaScript. Native zoom and vertical scroll remain available. Page turns run only with `data-motion=on` and stop visually when paused.

- Palette (naming is semantic: ink = foreground, paper = background):
  - Light: `--paper #f6f7f8`, `--ink #1a1a18`, `--line #d8d6d0`, `--signal #c8481f` (fills/graphics), `--signal-text #a83a16` (AA small text).
  - Dark: `--paper #0e0e0d`, `--ink #f0ece0`, `--line #262624`, `--signal = --signal-text #ff6b35`.
  - Terminal panels are theme-invariant (`--term-bg #1a1d22` family) — dark in both themes, bordered, radius 6px. Everything else is hard-edged.
  - Fill-text tokens: `--on-signal` (text on a `--signal` fill: white light, `#0e0e0d` dark) and `--on-ink-accent` (the accent glyph on an `--ink` fill: `#ff6b35` light, `#a83a16` dark). White on `#ff6b35` is 2.8:1, so never hard-code `#ffffff` on the signal.
- One accent. Avoid gradients, glow, and multiple category colors. The sticky header blurs the content behind it and keeps the same size while scrolling. Focus rings use functional blue on paper and a high-contrast inset ring on dialog inputs.
- **Type:** Archivo variable, trimmed to wght 400–900 at normal width (the scroll-driven width animation was removed in 1.2.1; nothing uses another weight or width, and the trim keeps the preloaded file at 33 KB) + Space Mono. Vendored in `public/fonts/` with latin + latin-ext subsets and `unicode-range` (latin carries pt-BR accents). A new weight below 400 or a width other than 100% needs the font re-cut from the full Archivo source with `fonttools varLib.instancer`. `.label-mono` (mono .72rem uppercase tracked) is the identity-defining utility.
- **Dosage rule (anti-pastiche):** each signature device appears exactly once, in its strongest position — decoder only in the hero h1, kinetic masthead + marquee only once between hero and work, count-ups only on the stat rail, magnetic only on the primary hero CTA, terminal panels only as hero session + project-detail route slab (+ the ⌘K palette and the hidden MN://TERMINAL, which are chrome). Everywhere else the system stays quiet: hairlines, mono labels, paper.
- `MN://` is the namespace device (route labels, palette, footer, 404, easter egg). On project pages the route label is the breadcrumb: `MN://` and `WORK` are underlined links, the slug is the current page. Brand chip: copper square, mono `MN`.
- Terminal panels are real HTML text — selectable, screen-reader-sane, never images or ASCII-art screenshots. Panels are flat (1px border, no drop shadow) and the bar carries one copper status square, not faux window dots.
- v3.1 (2026-09): project imagery is full colour at 16:10 (1600×1000 WebP, real product screens or the live page — no grayscale filter, no abstract art). Release stage is a bordered mono text badge (`.stage-badge`), never colour alone. Removed as dated: cursor spotlight on the hero, nav hover scramble. The hero terminal lists work in motion (`ls work/ --in-motion`), so the selected-work ledger is the only featured list.
- Ledger hover and focus highlight the background and arrow while preserving text geometry. Button hit areas remain in place during hover and focus. Image sizes reserve their aspect ratio before they load.
- Motion is enabled by `html[data-motion='on']` when the system allows motion and the user has not paused it. The pause control persists as `mn-motion` and controls the decoder, marquee, signal trace, cursor blink, book, smooth scrolling, and cross-document transitions. Supported browsers check the motion state on navigation. Scroll reveals use IntersectionObserver. Static pages keep their content visible without JavaScript, and the still marquee scrolls when it overflows.
- Work-index covers below the first viewport are lazy. The initial visible book covers and the project-detail cover load eagerly.
- Hidden terminal (type `mn` or Konami, or "Open terminal" in the ⌘K palette): factual content only, a native modal `<dialog>` (inert page, Esc closes, focus returns). Only one of palette/terminal is open at a time.
- ⌘K palette lists actions, pages and every project; typing filters, ↑↓ moves focus, Enter opens the first match.
- Decorative generated glyphs (`↗`, `>`, quotes, `·`) use `content: 'x'; content: 'x' / '';` so they stay out of accessible names.
- Responsive breakpoints at 920px and 700px. At narrow widths all five navigation links sit on their own row. Ledger rows adapt to the list width, with smaller thumbnails beside text on mobile.
- Verify metrics, client names, and contact details before publishing. Derive project counts from `src/data/site.ts`. Keep missing case-study material as an explicit visible TODO.
