# Design direction — The project computer

<!-- impeccable:design-contract 3 -->

**THESIS** — A personal portfolio led by a name and an original desktop computer illustration. The orange pixel character in the monitor ties the site icon, wordmark and page symbols together. Keep the surrounding page quiet, with cool paper, graphite ink and one copper accent. The computer is an illustration inspired by Marcus’s emulation work. The actual project covers show the products.

**FIRST VIEWPORT** — Marcus Neves is the only heading. A short first-person introduction and rotating line describe the work. Visitors can go straight to the index or open-source contributions. The computer switches between Gradiente Expert XP-800, DNSChat and hay. Use native buttons and a localized project link. Keep the first link useful without JavaScript. Never advance the selection automatically.

## Layout and type

- The opaque, sticky header and content share a 1280px outer measure. The five navigation links take a second row at 850px. The home columns stack at 760px. Check English and Brazilian Portuguese down to 320px.
- Archivo carries the name, headings, copy and actions. Use the vendored normal width, 400–900. Keep Space Mono for code, technical metadata and counts. The name uses weight 820, compact line spacing and a copper period. The headline and project link remain steady during motion.
- Light uses `#fafbf9` and `#14171c`, dark uses `#101318` and `#f7f8f6`. Use `--signal-text` for small copper type, `--on-signal` on filled controls, and a visible blue focus ring. Keep the graphite terminal readable in both themes.
- The home selection shows six real covers above linked titles and summaries, in three, two or one column. Keep the covers at 16:10, full color and uncropped. The engineering section pairs areas of practice with a live project inventory drawn from canonical data. Keep the work in progress distinct from public releases.
- The interior pages pair a large heading with one pixel symbol. On small screens, give long headings the full width. Keep the project breadcrumbs, full cover, readable diagram, three related projects and visible release stages.
- The social cards use a 1200×630 crop of the name, discipline line, wordmark and illustration. After a build, run `node scripts/og-site.mjs` and rebuild to ship the generated site cards. Case studies keep their own cover images.

## Interaction

- The computer controls change the drawing, live caption and link together. The only idle movement in the drawing is a blink. The focus stays on the control. Keep decorative artwork out of accessible names.
- Work retains the owner-selected eight-project book, before the full index. Turn by keyboard, touch or buttons. Without scripts all leaves and ledger entries are readable. Allow native zoom and vertical scroll. Keep the filters independent of the book.
- Ledger hover and focus highlight the background and arrow while preserving text geometry. Button hit areas remain in place during hover and focus. Image sizes reserve their aspect ratio before they load.
- Motion is enabled by `html[data-motion='on']` when the system allows motion and the user has not paused it. The pause control persists as `mn-motion` and controls the blink, decoder, marquee, signal trace, cursor blink, book, smooth scrolling, and cross-document transitions. Supported browsers check the motion state on navigation. Scroll reveals use IntersectionObserver. Static pages keep their content visible without JavaScript, and the still marquee scrolls when it overflows.
- Work-index covers below the first viewport are lazy. The initial visible book covers and the project-detail cover load eagerly.
- Hidden terminal (type `mn` or Konami, or "Open terminal" in the ⌘K palette): factual content only, a native modal `<dialog>` (inert page, Esc closes, focus returns). Only one of palette/terminal is open at a time.
- ⌘K palette lists actions, pages and every project; typing filters, ↑↓ moves focus, Enter opens the first match.
- Decorative generated glyphs (`↗`, `>`, quotes, `·`) use `content: 'x'; content: 'x' / '';` so they stay out of accessible names.
- Verify metrics, client names, and contact details before publishing. Derive project counts from `src/data/site.ts`. Keep missing case-study material as an explicit visible TODO.
