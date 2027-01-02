# Finite models of site behavior

Run from the repository root with Everystate 0.4.9.

```sh
everystate models/Language.tla
everystate models/WorkPage.tla
```

| Model | Transitions | Properties |
| --- | --- | --- |
| `Language` | Start with a valid saved language or no choice. A root request passes through to static assets or redirects to Portuguese. A language request completes with 204, 400, 403 or 405. | Internal root navigation passes through. A saved choice takes priority over negotiation on external GET or HEAD. Negotiation never sets a preference. Only a valid same-origin POST changes the server-side preference. |
| `WorkPage` | Mount the ledger, book and motion preference independently. Select a filter, change focus, navigate a spread, finish its animation, toggle pause, or change the system preference. | Before enhancement, all project links remain available. The ledger selection, archive visibility, and announcement agree. Filters preserve book state. Each spread has the expected leaves and boundary controls. Focus moves off hidden leaves, and page turns do not start while motion is disabled. |

The language actions follow `worker/index.js` and `worker/language.js`. Origin and language negotiation are boolean inputs taken after parsing. The model covers individual requests and their resulting cookie values. Concurrent responses and the browser's optimistic cookie write are outside this model.

The work-page actions follow `src/components/WorkIndex.astro`, `src/components/ProjectBook.astro`, and the pause control in `src/layouts/BaseLayout.astro`. The book uses all eight positions. Four ledger rows exercise both release states, with archive and current entries, and a category with zero matches. An accepted gesture is modeled as a next or previous action. Raw input, timers, CSS rendering and real focus behavior still need browser coverage. `TurnDisplayed` represents the CSS visibility rule.

Both runs exhaust the reachable states of their finite abstractions. They complement the site's browser gate. They do not establish conformance between the JavaScript and these models.

## Negative controls

```sh
everystate -config models/Language.neg.cfg models/Language.tla
everystate -config models/WorkPage.neg.cfg models/WorkPage.tla
```

Both commands should exit 12 with an invariant violation. The first replaces the root decision with one that ignores the explicit cookie. The checker finds an external GET redirected to Portuguese despite a saved English choice. The second lets a ledger filter hide book leaves. The checker finds an empty spread after selecting a category.
