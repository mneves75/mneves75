// Browser gate: drives the built site in real Chrome with the CSP from dist/_headers enforced.
// The route test only reads static HTML; every JS bug fixed in 1.6.x slipped past it.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import worker from '../worker/index.js';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
/** @type {Record<string, string>} */
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json' };

// Snapshot dist/ once into memory so local browser checks pay zero per-request disk I/O.
/** @type {Map<string, Buffer>} */
const distFiles = new Map();
/** @param {string} dir */
const snapshotDist = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) snapshotDist(file);
    else distFiles.set(`/${relative(root, file).split(sep).join('/')}`, readFileSync(file));
  }
};
snapshotDist(root);

// Cloudflare _headers semantics: every matching rule applies in order, repeated names comma-join, `! Name` detaches.
/** @type {{ pattern: RegExp, lines: string[] }[]} */
const rules = [];
const headersBuf = distFiles.get('/_headers');
assert.ok(headersBuf, 'dist/_headers missing; run bun run build first');
for (const line of headersBuf.toString('utf8').split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue;
  if (line.startsWith('/')) rules.push({ pattern: new RegExp(`^${line.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`), lines: [] });
  else rules.at(-1)?.lines.push(line.trim());
}
/** @param {string} path */
const headersFor = (path) => {
  /** @type {Record<string, string>} */
  const out = {};
  for (const rule of rules.filter((r) => r.pattern.test(path))) {
    for (const line of rule.lines) {
      if (line.startsWith('! ')) { delete out[line.slice(2).toLowerCase()]; continue; }
      const [name, ...value] = line.split(':');
      const key = name.trim().toLowerCase();
      out[key] = out[key] ? `${out[key]}, ${value.join(':').trim()}` : value.join(':').trim();
    }
  }
  return out;
};
/** Cloudflare `not_found_handling: "404-page"`: the nearest 404.html up the directory tree. @param {string} path */
const notFoundPath = (path) => {
  for (let dir = dirname(path.endsWith('/') ? `${path}x` : path); ; dir = dirname(dir)) {
    const candidate = `${dir === '/' ? '' : dir}/404.html`;
    if (distFiles.has(candidate)) return candidate;
    if (dir === '/') throw new Error('dist has no 404.html');
  }
};

/** Workers Static Assets for one path: status, `_headers` and body. @param {string} path */
const asset = (path) => {
  const normalized = normalize(path).replace(/\\/g, '/');
  if (!normalized.startsWith('/') || normalized.includes('/../')) return { status: 400, headers: {}, body: Buffer.alloc(0) };
  let key = normalized.endsWith('/') ? `${normalized}index.html` : normalized;
  if (!distFiles.has(key) && distFiles.has(`${normalized}/index.html`)) key = `${normalized}/index.html`;
  const found = distFiles.has(key);
  if (!found) key = notFoundPath(normalized);
  const body = distFiles.get(key) ?? Buffer.alloc(0);
  // Rule headers win over the extension type, as Cloudflare's _headers does (the security.txt rule sets a charset).
  return { status: found ? 200 : 404, headers: { 'content-type': types[extname(key)] ?? 'application/octet-stream', ...headersFor(normalized) }, body };
};
// The paths in wrangler.jsonc's `run_worker_first` go through worker/index.js, whose ASSETS binding is the static
// server above; read from the config so the emulation cannot drift from production routing.
const wrangler = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
/** @type {Set<string>} */
const workerFirst = new Set(wrangler.assets.run_worker_first);
/** Edge-owned headers the Worker must not copy onto a response it builds, each with a sentinel value. Comparing
 * against the sentinel instead of absence keeps the same check valid against a deployed site, where the edge stamps
 * its own `cf-ray`, `server`, `alt-svc` and `nel` on Worker-generated responses too. @type {Record<string, string>} */
const EDGE_STUB = {
  'cf-cache-status': 'test-stub-status',
  'cf-ray': 'test-stub-ray',
  'cf-apo-via': 'test-stub-apo-via',
  'cf-edge-cache': 'test-stub-edge-cache',
  'cf-bgj': 'test-stub-bgj',
  server: 'test-stub-server',
  'alt-svc': 'test-stub-alt-svc',
  'report-to': 'test-stub-report-to',
  nel: 'test-stub-nel',
  'expect-ct': 'test-stub-expect-ct',
  via: 'test-stub-via',
  'x-cache': 'test-stub-x-cache',
  'x-served-by': 'test-stub-x-served-by',
};
const EDGE_STUB_COOKIE = 'mn-lang=stub; Path=/';
let headRootSubrequests = 0;
const ASSETS = {
  /** @param {Request} request */
  fetch: async (request) => {
    const pathname = decodeURIComponent(new URL(request.url).pathname);
    if (pathname === '/' && request.method === 'HEAD') headRootSubrequests += 1;
    const { status, headers, body } = asset(pathname);
    const edge = pathname === '/'
      ? { ...EDGE_STUB, ...(request.method === 'HEAD' ? { 'set-cookie': EDGE_STUB_COOKIE } : {}) }
      : {};
    return new Response(request.method === 'HEAD' ? null : new Uint8Array(body), { status, headers: { ...headers, ...edge } });
  },
};

const server = createServer(async (req, res) => {
  let path;
  try { path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (workerFirst.has(path)) {
    /** @type {[string, string][]} */
    const headers = Object.entries(req.headers).flatMap(([name, value]) => (value === undefined ? [] : [[name, Array.isArray(value) ? value.join(', ') : value]]));
    const response = await worker.fetch(new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers }), { ASSETS });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
    return;
  }
  const { status, headers, body } = asset(path);
  res.writeHead(status, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
const address = server.address();
if (!address || typeof address === 'string') throw new Error('test server has no TCP address');
// BASE_URL points the same checks at a deployed site (post-deploy smoke); by default they run on the local dist/.
const base = process.env.BASE_URL?.replace(/\/$/, '') ?? `http://127.0.0.1:${address.port}`;

/** @typedef {Window & { __csp: string[], __errors: string[], __layoutShift: number }} ProbedWindow */
// Records CSP violations and script errors from document start, before any page script runs.
const probe = () => {
  const w = /** @type {ProbedWindow} */ (/** @type {unknown} */ (window));
  w.__csp = []; w.__errors = [];
  document.addEventListener('securitypolicyviolation', (e) => w.__csp.push(`${e.violatedDirective} ${e.blockedURI || 'inline'}`));
  window.addEventListener('error', (e) => w.__errors.push(String(e.message)));
  window.addEventListener('unhandledrejection', (e) => w.__errors.push(`rejection: ${String(e.reason)}`));
};

// The system Chrome (preinstalled on GitHub's ubuntu runners) avoids a browser download; CHROME_PATH overrides.
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
/** @type {string[]} */
const failures = [];
/** @param {string} name @param {unknown} error */
const fail = (name, error) => {
  failures.push(name);
  console.error(`  FAIL ${name}\n       ${error instanceof Error ? error.message.split('\n').join('\n       ') : String(error)}`);
};
/** @type {(() => Promise<void>)[]} */
const tasks = [];
/** @param {() => Promise<void>} fn */
const enqueue = (fn) => { tasks.push(fn); };
/**
 * @param {string} name @param {(page: import('playwright-core').Page) => Promise<void>} fn
 * @param {import('playwright-core').BrowserContextOptions} [options]
 * @param {{ plantsViolations?: boolean, visitsMissingRoutes?: boolean }} [flags] opt out of the console-error assertion
 *   for violations the check plants itself, or tolerate the 404 document load of a deliberately missing route
 */
const check = (name, fn, options = {}, { plantsViolations = false, visitsMissingRoutes = false } = {}) => enqueue(async () => {
  // English by default: a Portuguese system locale would send the root to /pt-br/ and move every check that opens /.
  const context = await browser.newContext({ locale: 'en-US', ...options });
  await context.addInitScript(probe);
  const page = await context.newPage();
  /** @type {string[]} */
  const consoleErrors = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  try {
    await fn(page);
    assert.deepEqual(await page.evaluate(() => /** @type {ProbedWindow} */ (/** @type {unknown} */ (window)).__errors), [], 'script errors');
    const expected = (/** @type {string} */ text) => visitsMissingRoutes && /Failed to load resource: the server responded with a status of 404/.test(text);
    if (!plantsViolations) assert.deepEqual(consoleErrors.filter((text) => !expected(text)), [], 'console errors');
    console.log(`  ok  ${name}`);
  } catch (error) {
    fail(name, error);
  } finally {
    await context.close();
  }
});
/** @param {import('playwright-core').Page} page @returns {Promise<string[]>} */
const violations = (page) => page.evaluate(() => /** @type {ProbedWindow} */ (/** @type {unknown} */ (window)).__csp);
/** Waits until the probe has recorded at least `n` violations. @param {import('playwright-core').Page} page @param {number} n */
const violationsReach = (page, n) => page.waitForFunction((min) => /** @type {ProbedWindow} */ (/** @type {unknown} */ (window)).__csp.length >= min, n);
/** Wait through one paint so render-triggered events and performance entries can be delivered. */
const nextPaint = (/** @type {import('playwright-core').Page} */ page) => page.evaluate(() => new Promise((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined)));
}));
const finishTransitions = (/** @type {import('playwright-core').Locator} */ target) => target.evaluate(async (element) => {
  const transitions = element.getAnimations({ subtree: true }).filter((animation) => animation instanceof CSSTransition);
  await Promise.allSettled(transitions.map((transition) => transition.finished));
});
/** Compare positions within the row independently of scrolling. */
const textRect = (/** @type {import('playwright-core').Locator} */ row, /** @type {string} */ selector) => row.evaluate((element, target) => {
  const text = element.querySelector(target);
  if (!text) throw new Error(`row has no ${target}`);
  const rect = text.getBoundingClientRect();
  const rowRect = element.getBoundingClientRect();
  return { x: rect.x - rowRect.x, y: rect.y - rowRect.y, width: rect.width, height: rect.height };
}, selector);
/** @param {Awaited<ReturnType<typeof textRect>>} before @param {Awaited<ReturnType<typeof textRect>>} after @param {string} interaction */
const assertStableRect = (before, after, interaction) => {
  for (const dimension of /** @type {const} */ (['x', 'y', 'width', 'height'])) {
    assert.ok(Math.abs(before[dimension] - after[dimension]) < .25, `${interaction} changes text ${dimension}: ${before[dimension]} → ${after[dimension]}`);
  }
};
const assertInputFocus = async (/** @type {import('playwright-core').Locator} */ input) => {
  const visible = await input.evaluate((element) => {
    const style = getComputedStyle(element);
    return element.matches(':focus-visible') && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
  });
  assert.ok(visible, 'keyboard focus must have a visible outline');
};

console.log(`browser gate on ${base} (${browser.version()})`);

check('CSP detector catches planted violations (positive control)', async (page) => {
  await page.goto(`${base}/`);
  await page.evaluate(() => {
    const style = document.createElement('style'); style.textContent = 'b{color:red}'; document.head.append(style);
    const script = document.createElement('script'); script.src = 'https://evil.example/x.js'; document.head.append(script);
  });
  await violationsReach(page, 2);
  const seen = await violations(page);
  assert.ok(seen.some((v) => v.startsWith('style-src')), `planted inline style not reported: ${seen}`);
  assert.ok(seen.some((v) => v.includes('evil.example')), `planted external script not reported: ${seen}`);
}, {}, { plantsViolations: true });

check('script-src allows the analytics beacon path and nothing else on its host', async (page) => {
  // Stand in for the edge-injected beacon without the network. Routing is scoped to this check: request
  // interception on every context disturbs cross-document view transitions (spurious InvalidStateError).
  await page.route('https://static.cloudflareinsights.com/**', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.goto(`${base}/`);
  await page.evaluate(() => {
    for (const src of ['https://static.cloudflareinsights.com/beacon.min.js/v31edd6df95cf4e85', 'https://static.cloudflareinsights.com/other.js']) {
      const s = document.createElement('script'); s.src = src; document.head.append(s);
    }
  });
  // Scripts are checked in insertion order, so once other.js is reported the beacon has been judged too.
  await violationsReach(page, 1);
  assert.deepEqual(await violations(page), ['script-src-elem https://static.cloudflareinsights.com/other.js']);
}, {}, { plantsViolations: true });

const pages = ['/', '/pt-br/', '/work/', '/pt-br/work/', '/work/skills/', '/pt-br/work/dnschat/', '/about/', '/pt-br/about/', '/recommendations/', '/pt-br/recommendations/', '/sponsor/', '/pt-br/sponsor/', '/contact/', '/pt-br/contact/'];
check(`no CSP violations on ${pages.length} pages and both 404s; both languages show collaboration evidence`, async (page) => {
  const evidence = [
    'openclaw/openclaw/pull/852',
    'libracoder/kiri/pull/52',
    'libracoder/kiri/pull/267',
    'steipete/CodexBar/pull/136',
    'LetsFG/LetsFG/pull/131',
    'pingdotgg/t3code/pull/16076',
    'mneves75/mncode',
  ];
  for (const path of [...pages, '/missing/', '/pt-br/missing/']) {
    await page.goto(`${base}${path}`);
    await nextPaint(page);
    assert.deepEqual(await violations(page), [], `CSP violation on ${path}`);
    if (path === '/' || path === '/pt-br/') {
      const stable = await page.locator('[data-scramble-cycle]').evaluate(async el => {
        await document.fonts.ready;
        const cta = document.querySelector('.cta-row');
        if (!(cta instanceof HTMLElement)) return false;
        const initial = el.textContent;
        const top = cta.offsetTop;
        const words = JSON.parse(el.getAttribute('data-scramble-cycle') ?? '[]');
        try {
          return [...words, '█'.repeat(30)].every(word => {
            el.textContent = word;
            return cta.offsetTop === top && (!words.includes(word) || el.scrollHeight <= el.clientHeight + 1);
          });
        } finally { el.textContent = initial; }
      });
      assert.ok(stable, `decoder shifts actions or clips a phrase on ${path}`);
    }
    if (['/', '/pt-br/', '/about/', '/pt-br/about/'].includes(path)) {
      const section = page.locator('main [data-collaborations]');
      assert.equal(await section.isVisible(), true, `collaborations missing on ${path}`);
      for (const target of evidence) {
        assert.equal(await section.locator(`a[href="https://github.com/${target}"]`).isVisible(), true, `missing link to ${target} on ${path}`);
      }
    }
  }
}, {}, { visitsMissingRoutes: true });

for (const path of ['/', '/pt-br/']) {
  check(`home computer links to the displayed project by keyboard and touch ${path}`, async page => {
    await page.goto(`${base}${path}`);
    const computer = page.locator('[data-computer]');
    assert.equal(await computer.isVisible(), true, 'missing project computer');
    const next = computer.getByRole('button', { name: path === '/' ? 'Next project' : 'Próximo projeto' });
    const previous = computer.getByRole('button', { name: path === '/' ? 'Previous project' : 'Projeto anterior' });
    const link = computer.getByRole('link');
    const screen = computer.locator('[data-screen]:visible');
    const checkProject = async (/** @type {string} */ slug) => {
      assert.equal(await screen.count(), 1);
      assert.equal(await screen.getAttribute('data-screen'), slug);
      assert.equal(await link.getAttribute('href'), `${path}work/${slug}/`);
    };
    await checkProject('msx-expert-xp800');
    await next.press('Enter');
    assert.equal(await next.evaluate(el => document.activeElement === el), true);
    await checkProject('dnschat');
    await previous.tap();
    await previous.tap();
    await checkProject('hay');
    await next.tap();
    await checkProject('msx-expert-xp800');
    await link.click();
    assert.equal(new URL(page.url()).pathname, `${path}work/msx-expert-xp800/`);
  }, { hasTouch: true, reducedMotion: 'reduce', viewport: { width: 360, height: 800 } });

  check(`home computer respects pause and changes projects with a mouse ${path}`, async page => {
    await page.goto(`${base}${path}`);
    const computer = page.locator('[data-computer]');
    const moving = () => computer.evaluate(el => el.getAnimations({ subtree: true }).length);
    assert.ok(await moving() > 0, 'expected the screen animation');
    await page.click('[data-motion-toggle]');
    assert.equal(await moving(), 0, 'screen still animating after pause');
    await computer.getByRole('button').last().click();
    assert.equal(await computer.getByRole('link').getAttribute('href'), `${path}work/dnschat/`);
    assert.equal(await moving(), 0, 'changing project ignored pause');
  }, { reducedMotion: 'no-preference', viewport: { width: 1440, height: 900 } });

  enqueue(async () => {
    const context = await browser.newContext({ javaScriptEnabled: false, locale: 'en-US' });
    try {
      const page = await context.newPage();
      await page.goto(`${base}${path}`);
      const computer = page.locator('[data-computer]');
      assert.equal(await computer.locator('button:visible').count(), 0, 'inactive controls without JS');
      assert.equal(await computer.locator(`a[href="${path}work/msx-expert-xp800/"]`).isVisible(), true);
      console.log(`  ok  home computer without JS ${path}`);
    } catch (error) { fail(`home computer without JS ${path}`, error); }
    finally { await context.close(); }
  });
}

check('missing /pt-br/ route serves the localized 404', async (page) => {
  const response = await page.goto(`${base}/pt-br/missing/`);
  assert.equal(response?.status(), 404);
  assert.equal(await page.locator('main h1').textContent(), 'Página não encontrada');
}, {}, { visitsMissingRoutes: true });

check('⌘K palette: filter, arrows, Enter, Esc; empty Enter does nothing', async (page) => {
  await page.goto(`${base}/`);
  const palette = page.locator('#command-palette');
  const paletteOpen = () => palette.evaluate((d) => /** @type {HTMLDialogElement} */ (d).open);
  await page.keyboard.press('Meta+k');
  assert.equal(await paletteOpen(), true, '⌘K did not open the palette');
  await assertInputFocus(palette.locator('[data-palette-search]'));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  assert.equal(await paletteOpen(), true, 'Ctrl+K did not open the palette');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('dialog[open]').count(), 1, 'empty-query Enter opened another dialog');
  assert.equal(await page.locator('#mn-terminal').evaluate((d) => /** @type {HTMLDialogElement} */ (d).open), false, 'empty-query Enter opened the terminal');
  const search = palette.locator('[data-palette-search]');
  const beforeFilter = await search.boundingBox();
  await page.keyboard.type('dnschat');
  assert.deepEqual(await search.boundingBox(), beforeFilter, 'filtering moved the search input');
  assert.equal(await page.locator('[data-palette-item]:visible').count(), 1, 'filter did not narrow to one item');
  await page.keyboard.press('ArrowDown');
  assert.match(await page.evaluate(() => document.activeElement?.textContent ?? ''), /DNSChat/, 'ArrowDown did not focus the match');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('dialog[open]').count(), 0, 'Esc did not close the palette in one press');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('skills');
  await Promise.all([page.waitForURL('**/work/skills/', { waitUntil: 'load' }), page.keyboard.press('Enter')]);
});

check('pause control persists and stops marquee animation and page transitions', async (page) => {
  await page.addInitScript(() => {
    window.addEventListener('pagereveal', (event) => {
      const { viewTransition } = /** @type {Event & { viewTransition?: ViewTransition }} */ (event);
      const report = (/** @type {string} */ state) => { document.documentElement.dataset.testViewTransition = state; };
      if (!viewTransition) report('absent');
      else void viewTransition.ready.then(() => report('running'), () => report('skipped'));
    });
  });
  await page.goto(`${base}/`);
  const glyph = () => page.locator('.motion-glyph').evaluate((el) => getComputedStyle(el, '::before').content);
  const transitionState = () => page.locator('html[data-test-view-transition]').getAttribute('data-test-view-transition', { timeout: 5000 });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.motion), 'on');
  await page.click('[data-motion-toggle]');
  const marquee = await page.locator('.page-home .marquee').evaluate((m) => ({ overflowX: getComputedStyle(m).overflowX, scrollable: m.scrollWidth > m.clientWidth, animations: m.getAnimations({ subtree: true }).length }));
  assert.deepEqual(marquee, { overflowX: 'auto', scrollable: true, animations: 0 }, 'paused marquee is not a still, scrollable strip');
  await Promise.all([page.waitForURL('**/work/'), page.click('header nav a[href="/work/"]')]);
  assert.match(await transitionState() ?? '', /^(absent|skipped)$/, 'navigation still animated while paused');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.motion), undefined, 'pause did not persist');
  assert.equal(await glyph(), '"▶"');
  assert.equal(await page.getAttribute('[data-motion-toggle]', 'aria-pressed'), 'true');
  await page.click('[data-motion-toggle]');
  assert.equal(await glyph(), '"❚❚"');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.motion), 'on');
  await Promise.all([page.waitForURL(`${base}/`), page.click('header .brand')]);
  assert.equal(await transitionState(), 'running', 'navigation did not animate after resuming');
});

check('reduced motion: no animation, no pause control, scrollable marquee', async (page) => {
  await page.goto(`${base}/`);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.motion), undefined);
  assert.equal(await page.isVisible('[data-motion-toggle]'), false, 'pause control shown to reduced-motion users');
  assert.equal(await page.locator('.page-home .marquee').evaluate((m) => getComputedStyle(m).overflowX), 'auto');
}, { reducedMotion: 'reduce' });

check('work filter hides rows with [hidden] and announces the count', async (page) => {
  await page.goto(`${base}/work/`);
  const rows = page.locator('[data-project-row]');
  const total = await rows.count();
  assert.ok(total > 1, 'work index rendered no project rows');
  await page.locator('[data-filter]:not([data-filter="all"])').first().click();
  const visible = await page.locator('[data-project-row]:visible').count();
  assert.ok(visible > 0 && visible < total, `filter showed ${visible} of ${total}`);
  assert.equal(await page.locator('[data-project-row][hidden]').count(), total - visible, 'filtered rows not hidden via the hidden attribute');
  assert.match(await page.textContent('[data-filter-status]') ?? '', new RegExp(`^${visible} `));
  await page.click('[data-filter="all"]');
  assert.equal(await page.locator('[data-project-row]:visible').count(), total);
});

check('in-motion filter shows only unreleased work, each with a stage badge, and hides an empty archive', async (page) => {
  await page.goto(`${base}/work/`);
  const unreleased = await page.locator('[data-project-row]:not([data-stage="live"])').count();
  assert.ok(unreleased > 0, 'no unreleased project rendered; the check would pass vacuously');
  await page.click('[data-filter="in-motion"]');
  const visible = page.locator('[data-project-row]:visible');
  assert.equal(await visible.count(), unreleased, 'in-motion filter shows the wrong rows');
  assert.equal(await page.locator('[data-project-row]:visible[data-stage="live"]').count(), 0, 'a live project leaked into in-motion');
  assert.equal(await page.locator('[data-project-row]:visible .stage-badge').count(), unreleased, 'an unreleased row lacks its text badge');
  assert.equal(await page.locator('[data-archive-group]:visible').count(), 0, 'archive heading shown over an empty archive');
  await page.click('[data-filter="Promotional"]');
  assert.equal(await page.locator('[data-archive-group]:visible').count(), 1, 'archive group stayed hidden while it has matches');
});

for (const [path, width] of /** @type {const} */ ([['/work/', 1280], ['/pt-br/work/', 390]])) {
  check(`work row text keeps its geometry during hover and keyboard focus ${path} ${width}px`, async (page) => {
    await page.goto(`${base}${path}`);
    await page.evaluate(() => document.fonts.ready);
    await page.click('[data-filter="in-motion"]');
    const row = page.locator('[data-project-row]:visible').first();
    const link = row.locator('.row-title a');
    await link.scrollIntoViewIfNeeded();
    await page.mouse.move(0, 0);
    const readRect = () => textRect(row, '.project-copy');
    const initial = await readRect();
    await link.hover();
    assert.equal(await link.evaluate((element) => element.matches(':hover')), true);
    await finishTransitions(row);
    assertStableRect(initial, await readRect(), 'hover');
    await page.mouse.move(0, 0);
    await link.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    assert.equal(await link.evaluate((element) => element.matches(':focus-visible')), true);
    await finishTransitions(row);
    assertStableRect(initial, await readRect(), 'keyboard focus');
  }, { viewport: { width, height: 850 } });
}

check('terminal stops writing once closed', async (page) => {
  await page.clock.install();
  await page.goto(`${base}/`);
  await page.keyboard.press('Control+k');
  await page.click('[data-palette-terminal]');
  await page.waitForSelector('#mn-terminal[open]');
  await assertInputFocus(page.locator('#mn-input'));
  const lines = () => page.locator('#mn-screen > *').count();
  await page.clock.runFor(550);
  assert.match(await page.textContent('#mn-screen') ?? '', /to see available commands/);
  const input = page.locator('#mn-input');
  // Playwright's virtual clock drives boot timers, but the opening CSS transform runs on the compositor.
  await page.locator('.crt-panel').evaluate(panel => Promise.all(panel.getAnimations().map(animation => animation.finished.then(() => undefined))));
  const beforeHelp = await input.boundingBox();
  await page.keyboard.type('help');
  await page.keyboard.press('Enter');
  assert.deepEqual(await input.boundingBox(), beforeHelp, 'terminal output moved the input');
  const booted = await lines();
  await page.keyboard.type('matrix');
  await page.keyboard.press('Enter');
  // Prove matrix is running (echo + at least two frames) before closing, or a dead terminal would pass.
  await page.clock.runFor(300);
  assert.ok(await lines() >= booted + 3, 'matrix did not start writing');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('dialog[open]').count(), 0, 'Esc did not close the terminal');
  await page.locator('html.mn-terminal-open').waitFor({ state: 'detached' });
  const atClose = await lines();
  await page.clock.runFor(1500);
  assert.equal(await lines(), atClose, 'matrix kept writing after close');
});

// Root language (worker/index.js): an arrival at / whose browser accepts Portuguese anywhere in its list, or whose
// explicit choice is Portuguese, goes to /pt-br/; every other browser stays on the English x-default ("pt-br or other
// → us"). The owner's own Chrome lists English first and Portuguese third: reading only the top language served it English.
// Crawlers send no Accept-Language; internal navigation never bounces.
/** @param {string} name @param {() => Promise<void>} fn */
const httpCheck = (name, fn) => enqueue(async () => {
  try { await fn(); console.log(`  ok  ${name}`); } catch (error) { fail(name, error); }
});
/** @param {string} path @param {Record<string, string>} headers @param {string} [method] */
const rootFetch = (path, headers, method = 'GET') => fetch(`${base}${path}`, { method, headers, redirect: 'manual' });

httpCheck('served robots and sitemap preserve the intended policy and significant-change dates', async () => {
  const robots = await rootFetch('/robots.txt', {});
  assert.equal(robots.status, 200, 'robots.txt is not accessible');
  assert.match(robots.headers.get('content-type') ?? '', /text\/plain/);
  assert.equal((await robots.text()).replace(/\r\n/g, '\n'), readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8'), 'served crawler policy differs from the reviewed policy');
  // RFC 9116 wants UTF-8, and the _headers rule is the only thing that gives the asset a charset.
  const securityTxt = await rootFetch('/.well-known/security.txt', {});
  assert.equal(securityTxt.status, 200, 'security.txt is not accessible');
  assert.equal(securityTxt.headers.get('content-type'), 'text/plain; charset=utf-8', `security.txt content-type: ${securityTxt.headers.get('content-type')}`);
  assert.match(await securityTxt.text(), /^Contact: https:\/\//m, 'security.txt names no contact');
  const sitemap = await rootFetch('/sitemap.xml', {});
  assert.equal(sitemap.status, 200, 'sitemap is not accessible');
  assert.match(sitemap.headers.get('content-type') ?? '', /(?:application|text)\/xml/);
  const xml = await sitemap.text();
  const blocks = [...xml.matchAll(/<url>\s*([\s\S]*?)\s*<\/url>/g)];
  assert.equal(blocks.length, (xml.match(/<url(?:\s|>)/g) ?? []).length, 'malformed sitemap URL entry');
  assert.equal(blocks.length, (xml.match(/<loc(?:\s|>)/g) ?? []).length, 'sitemap locations outside URL entries');
  const entries = blocks.map(([, block]) => {
    const locations = [...block.matchAll(/<loc>([^<]+)<\/loc>/g)];
    const dates = [...block.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)];
    assert.equal(locations.length, 1, 'each sitemap entry must have exactly one location');
    assert.equal(dates.length, 1, `${locations[0][1]}: each sitemap entry must have its manifest date`);
    return [locations[0][1], dates[0][1]];
  });
  const manifest = JSON.parse(readFileSync(new URL('../src/data/sitemap-lastmod.json', import.meta.url), 'utf8'));
  assert.equal(entries.length, Object.keys(manifest).length, 'missing or duplicate sitemap entries');
  assert.deepEqual(Object.fromEntries(entries), Object.fromEntries(Object.entries(manifest).map(([url, entry]) => [url, entry.lastmod])), 'served sitemap differs from the significant-change manifest');
  assert.doesNotMatch(xml, /\/404(?:[/.<])|missing-search-control|utm_source=/, 'non-indexable or campaign URL in sitemap');
});

httpCheck('initial HTML is attributable in both languages; campaigns and 404s stay out of canonicals', async () => {
  for (const path of ['/', '/pt-br/', '/work/skills/', '/pt-br/work/skills/', '/about/', '/pt-br/about/']) {
    for (const source of ['chatgpt.com', 'chatgpt.com.evil.example']) {
      const response = await rootFetch(`${path}?utm_source=${source}`, { 'accept-language': 'en-US' });
      assert.equal(response.status, 200, path);
      assert.match(response.headers.get('content-type') ?? '', /text\/html/);
      assert.doesNotMatch(response.headers.get('x-robots-tag') ?? '', /noindex|none/i, path);
      const html = await response.text();
      assert.ok(html.includes(`<link rel="canonical" href="https://mvneves.dev${path}"`), `${path}: missing clean canonical`);
      assert.doesNotMatch(html, /<meta name="robots" content="[^"]*(?:noindex|none)/i, path);
      assert.match(html, /<main\b[^>]*>[\s\S]*?<h1\b[^>]*>[\s\S]+?<\/h1>/, `${path}: meaningful initial HTML missing`);
      assert.match(html, /<script\b[^>]*type="application\/ld\+json"/, `${path}: attribution markup missing`);
    }
  }
  for (const path of ['/missing-search-control/', '/pt-br/missing-search-control/']) {
    const response = await rootFetch(path, {});
    assert.equal(response.status, 404, path);
    const html = await response.text();
    assert.match(html, /<meta name="robots" content="noindex"/, `${path}: missing noindex`);
    assert.doesNotMatch(html, /<link rel="canonical"|application\/ld\+json/, `${path}: missing route advertises an entity`);
  }
});
/** @type {[string | null, Record<string, string>, 'pt' | 'en'][]} */
const languageCases = [
  ['pt-BR,pt;q=0.9,en;q=0.8', {}, 'pt'],
  ['pt-PT', {}, 'pt'],
  ['PT-br', {}, 'pt'],
  ['en;q=0.5,pt;q=0.6', {}, 'pt'],
  ['fr;q=0.5,pt-BR;q=0.9', {}, 'pt'],
  ['pt;q=1.000,en', {}, 'pt'],
  // Portuguese anywhere in the list counts, whatever comes first.
  ['en-US,en;q=0.9,pt;q=0.8,de;q=0.7,zh-CN;q=0.6', {}, 'pt'],
  ['es-ES,es;q=0.9,pt;q=0.8', {}, 'pt'],
  ['de,pt;q=0.1', {}, 'pt'],
  ['en-US,pt-BR;q=0.9', {}, 'pt'],
  ['en,pt', {}, 'pt'],
  ['*,pt;q=0.9', {}, 'pt'],
  ['en-US,en;q=0.9', {}, 'en'],
  ['es-ES,es;q=0.9', {}, 'en'],
  // q=0 says "not acceptable"; a tag that only starts with the letters pt is another language.
  ['pt;q=0,en;q=0.5', {}, 'en'],
  ['en-US,en;q=0.9,pt-BR;q=0.000', {}, 'en'],
  ['ptx,en', {}, 'en'],
  ['*', {}, 'en'],
  [null, {}, 'en'],
  [';;q=abc,,pt;q=2', {}, 'en'],
  ['pt;q=1e0,en;q=0.9', {}, 'en'],
  ['pt;q=0x1,en;q=0.9', {}, 'en'],
  ['pt;q=.9,en;q=0.8', {}, 'en'],
  ['pt;q=0.9999,en;q=0.8', {}, 'en'],
  ['pt;q=0.001,en;q=0.8', {}, 'pt'],
  ['pt;q=0.0001,en;q=0.8', {}, 'en'],
  ['pt;q=1.001,en;q=0.8', {}, 'en'],
  ['pt;foo=1;q=0.5,en;q=0.8', {}, 'pt'],
  ['pt foo,en', {}, 'en'],
  ['en-US', { cookie: 'xmn-lang=pt' }, 'en'],
  ['en-US', { cookie: 'mn-lang; mn-lang=pt' }, 'en'],
  ['pt-BR', { cookie: 'mn-lang=en' }, 'en'],
  ['en-US', { cookie: 'mn-theme=dark; mn-lang=pt' }, 'pt'],
  ['pt-BR', { cookie: 'mn-lang=fr' }, 'pt'],
  ['pt-BR', { 'sec-fetch-site': 'same-origin' }, 'en'],
  ['pt-BR', { 'sec-fetch-site': 'none' }, 'pt'],
  ['pt-BR', { 'sec-fetch-site': 'cross-site' }, 'pt'],
  ['pt-BR', { referer: `${base}/pt-br/` }, 'en'],
  ['pt-BR', { referer: 'https://www.google.com/' }, 'pt'],
];
httpCheck(`root language: ${languageCases.length} Accept-Language, cookie and navigation cases`, async () => {
  for (const [acceptLanguage, extra, expected] of languageCases) {
    const response = await rootFetch('/', { ...(acceptLanguage === null ? {} : { 'accept-language': acceptLanguage }), ...extra });
    const label = `${JSON.stringify(acceptLanguage)} ${JSON.stringify(extra)}`;
    if (expected === 'pt') {
      assert.equal(response.status, 302, `${label}: expected a redirect, got ${response.status}`);
      assert.equal(new URL(response.headers.get('location') ?? '', base).pathname, '/pt-br/', `${label}: wrong Location`);
    } else {
      assert.equal(response.status, 200, `${label}: expected the English root, got ${response.status} → ${response.headers.get('location')}`);
    }
  }
});
httpCheck('root language: headers, query, HEAD, POST and other paths', async () => {
  const redirect = await rootFetch('/?utm_source=test', { 'accept-language': 'pt-BR' });
  assert.equal(redirect.status, 302);
  const target = new URL(redirect.headers.get('location') ?? '', base);
  assert.equal(`${target.pathname}${target.search}`, '/pt-br/?utm_source=test', 'query string dropped');
  assert.match(redirect.headers.get('cache-control') ?? '', /no-store/, 'redirect may be cached');
  for (const response of [redirect, await rootFetch('/', { 'accept-language': 'en-US' })]) {
    const vary = (response.headers.get('vary') ?? '').toLowerCase();
    assert.ok(vary.includes('accept-language') && vary.includes('cookie'), `${response.status} lacks Vary: Accept-Language, Cookie (${vary})`);
  }
  const english = await rootFetch('/', { 'accept-language': 'en-US' });
  assert.match(english.headers.get('content-security-policy') ?? '', /default-src 'self'/, 'root lost the _headers security headers');
  assert.match(await english.text(), /<html[^>]*lang="en"/);
  assert.equal((await rootFetch('/', { 'accept-language': 'pt-BR' }, 'HEAD')).status, 302, 'HEAD not redirected like GET');
  assert.notEqual((await rootFetch('/', { 'accept-language': 'pt-BR' }, 'POST')).status, 302, 'POST redirected');
  for (const path of ['/pt-br/', '/work/', '/about/']) {
    assert.equal((await rootFetch(path, { 'accept-language': 'pt-BR' })).status, 200, `${path} redirected`);
  }
});
httpCheck('root language: an explicit choice is re-issued by the server (Safari caps script-set cookies at 7 days)', async () => {
  /** @type {[string, string, number][]} */
  const refreshCases = [['en', 'pt-BR', 200], ['pt', 'en-US', 302]];
  for (const [choice, acceptLanguage, status] of refreshCases) {
    const response = await rootFetch('/', { 'accept-language': acceptLanguage, cookie: `mn-lang=${choice}` });
    assert.equal(response.status, status);
    const setCookie = response.headers.get('set-cookie') ?? '';
    assert.match(setCookie, new RegExp(`^mn-lang=${choice};`), `choice ${choice} not re-issued: ${setCookie}`);
    for (const attribute of ['Path=/', 'Max-Age=31536000', 'SameSite=Lax', 'Secure']) assert.ok(setCookie.includes(attribute), `Set-Cookie lacks ${attribute}`);
  }
  for (const cookie of [null, 'mn-lang=fr', 'other=1']) {
    const response = await rootFetch('/', { 'accept-language': 'pt-BR', ...(cookie ? { cookie } : {}) });
    assert.equal(response.headers.get('set-cookie'), null, `a cookie was set without a valid choice (${cookie})`);
  }
});
httpCheck('POST /lang: only the site itself sets the choice, as an HTTP cookie', async () => {
  const origin = new URL(base).origin;
  const accepted = await rootFetch('/lang?set=pt', { origin, 'sec-fetch-site': 'same-origin' }, 'POST');
  assert.equal(accepted.status, 204, `same-origin choice not accepted: ${accepted.status}`);
  assert.match(accepted.headers.get('set-cookie') ?? '', /^mn-lang=pt;.*Max-Age=31536000/, 'no HTTP cookie for the choice');
  assert.match(accepted.headers.get('cache-control') ?? '', /no-store/);
  /** @type {[Record<string, string>, string, string, number][]} */
  const refused = [
    [{ origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' }, 'POST', '/lang?set=en', 403],
    [{ origin: 'https://evil.example' }, 'POST', '/lang?set=en', 403],
    [{}, 'POST', '/lang?set=en', 403],
    [{ origin, 'sec-fetch-site': 'same-origin' }, 'POST', '/lang?set=fr', 400],
    [{ origin, 'sec-fetch-site': 'same-origin' }, 'POST', '/lang', 400],
    [{ origin, 'sec-fetch-site': 'same-origin' }, 'GET', '/lang?set=en', 405],
  ];
  for (const [headers, method, path, status] of refused) {
    const response = await rootFetch(path, headers, method);
    assert.equal(response.status, status, `${method} ${path} ${JSON.stringify(headers)}: ${response.status}`);
    assert.equal(response.headers.get('set-cookie'), null, `${method} ${path} set a cookie`);
  }
});
httpCheck("the Worker's own responses carry the site's security headers (_headers /*), never the subrequest's edge headers", async () => {
  // _headers applies only to asset responses, so the redirect and /lang would otherwise go out bare.
  const names = Object.keys(headersFor('/'));
  assert.ok(names.includes('content-security-policy') && names.includes('strict-transport-security'), `no /* security rule: ${names}`);
  const origin = new URL(base).origin;
  const english = await rootFetch('/', { 'accept-language': 'en-US' });
  /** @type {Record<string, Response>} */
  const generated = {
    'GET / 302': await rootFetch('/', { 'accept-language': 'pt-BR' }),
    'HEAD / 302': await rootFetch('/', { 'accept-language': 'pt-BR' }, 'HEAD'),
    'POST /lang 204': await rootFetch('/lang?set=en', { origin, 'sec-fetch-site': 'same-origin' }, 'POST'),
    'POST /lang 403': await rootFetch('/lang?set=en', {}, 'POST'),
    'GET /lang 405': await rootFetch('/lang', {}),
  };
  for (const [label, response] of Object.entries(generated)) {
    for (const name of names) assert.equal(response.headers.get(name), english.headers.get(name), `${label}: ${name}`);
    // The local asset stub stamps these on the root asset; a response the Worker builds must not inherit them. Each
    // assertion is sentinel-based, so it stays true against a deployed site, where the edge re-adds its own values.
    for (const [name, sentinel] of Object.entries(EDGE_STUB)) assert.notEqual(response.headers.get(name), sentinel, `${label}: copied the subrequest's ${name}`);
    assert.notEqual(response.headers.get('set-cookie'), EDGE_STUB_COOKIE, `${label}: copied the subrequest's set-cookie`);
  }
  // Local workerd has no Cloudflare edge. The stub and public hosts each have a distinct positive control.
  if (!process.env.BASE_URL) {
    assert.equal(english.headers.get('cf-ray'), EDGE_STUB['cf-ray']);
    assert.equal(headRootSubrequests, 0, `Worker issued ${headRootSubrequests} HEAD / asset subrequest(s); expected 0`);
  } else if (new URL(base).hostname === '127.0.0.1') {
    assert.equal(english.headers.get('cf-ray'), null, 'unexpected edge header on local workerd');
  } else {
    assert.ok(english.headers.get('cf-ray'), 'missing Cloudflare edge request ID');
  }
});
check('root language: a Portuguese browser lands on /pt-br/, and choosing English sticks', async (page) => {
  await page.goto(`${base}/`);
  assert.equal(new URL(page.url()).pathname, '/pt-br/', 'pt-BR browser not sent to /pt-br/');
  await Promise.all([page.waitForURL(`${base}/`), page.click('.header-control[data-lang-switch="en"]')]);
  assert.equal(await page.getAttribute('html', 'lang'), 'en', 'switching to English bounced back to Portuguese');
  await page.goto(`${base}/`);
  assert.equal(new URL(page.url()).pathname, '/', 'the English choice was not remembered on the next visit');
}, { locale: 'pt-BR' });
check('root language: an English browser stays on /, and choosing Portuguese sticks', async (page) => {
  await page.goto(`${base}/`);
  assert.equal(new URL(page.url()).pathname, '/', 'en-US browser was redirected');
  // The choice must reach the server as an HTTP cookie before any later visit to / (Safari keeps a script-set one 7 days).
  // Wait on the response: the keepalive request outlives its page, so Playwright later reports it as failed.
  const choicePosted = page.context().waitForEvent('response', (response) => response.url().endsWith('/lang?set=pt') && response.request().method() === 'POST');
  await Promise.all([page.waitForURL(`${base}/pt-br/`), page.click('.header-control[data-lang-switch="pt"]')]);
  const posted = await choicePosted;
  assert.equal(posted.status(), 204, 'the choice was not stored by the server');
  assert.match(await posted.headerValue('set-cookie') ?? '', /^mn-lang=pt;/, 'the server did not set the choice cookie');
  await page.goto(`${base}/`);
  assert.equal(new URL(page.url()).pathname, '/pt-br/', 'the Portuguese choice was not remembered on the next visit');
}, { locale: 'en-US' });

check('no horizontal overflow at 360px', async (page) => {
  for (const path of ['/', '/pt-br/', '/work/', '/pt-br/work/skills/', '/about/', '/sponsor/', '/pt-br/sponsor/', '/contact/']) {
    await page.goto(`${base}${path}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `horizontal overflow on ${path}`);
  }
}, { viewport: { width: 360, height: 780 } });

// The design contract's minimum is 320px, where the five-item header nav and the sponsor rows are tightest in pt-BR.
check('no horizontal overflow at 320px, header nav included', async (page) => {
  for (const path of ['/', '/pt-br/', '/sponsor/', '/pt-br/sponsor/']) {
    await page.goto(`${base}${path}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `horizontal overflow on ${path}`);
    const nav = await page.locator('.nav').evaluate((node) => node.scrollWidth <= node.clientWidth);
    assert.equal(nav, true, `header nav overflow on ${path}`);
  }
}, { viewport: { width: 320, height: 780 } });

// An eager image below the first screen is fetched by the preload scanner alongside the render-blocking CSS and the
// fonts, which on a slow phone connection delays the first paint; an image on the first screen must not be lazy, or
// it waits for layout. The phone viewport is where eager covers cost the most.
check('images below the first screen load lazily; images on it do not', async (page) => {
  for (const path of ['/', '/pt-br/', '/work/', '/pt-br/work/', '/work/dnschat/', '/about/']) {
    await page.goto(`${base}${path}`);
    const wrong = await page.evaluate(() => [...document.images].flatMap((img) => {
      if (!img.getClientRects().length) return [];
      const belowFold = img.getBoundingClientRect().top >= window.innerHeight;
      return belowFold === (img.loading === 'lazy') ? [] : [`${img.getAttribute('src')} (${img.loading} at ${Math.round(img.getBoundingClientRect().top)}px)`];
    }));
    assert.deepEqual(wrong, [], `wrong loading attribute on ${path}`);
  }
}, { viewport: { width: 412, height: 823 } });

// The project cover is the page's largest paint: a phone must fetch the 800w copy, not the 1600px original.
check('a phone loads the 800w project cover; a wide desktop loads the original', async (page) => {
  // DPR 1.75 (Lighthouse's phone): 359px x 1.75 needs the 800w copy; 1052px x 1.75 needs the original.
  for (const [width, height, expected] of /** @type {const} */ ([[412, 823, '/images/projects/800/dnschat.webp'], [1920, 1080, '/images/projects/dnschat.webp']])) {
    await page.setViewportSize({ width, height });
    await page.goto(`${base}/work/dnschat/`);
    const cover = page.locator('.detail-media img');
    await cover.evaluate((img) => /** @type {HTMLImageElement} */ (img).decode());
    const current = new URL(await cover.evaluate((img) => /** @type {HTMLImageElement} */ (img).currentSrc)).pathname;
    assert.equal(current, expected, `at ${width}px the cover loaded ${current}`);
  }
}, { deviceScaleFactor: 1.75 });

// Lighthouse never scrolls or hovers, so it reports CLS 0 for shifts real visitors get. Scrolling is not "recent input"
// for the Layout Instability API, and neither is a hover, so both count in field CLS. Entries are buffered from load.
const trackLayoutShifts = () => {
  const w = /** @type {ProbedWindow} */ (/** @type {unknown} */ (window));
  w.__layoutShift = 0;
  const observer = new PerformanceObserver((list) => {
    for (const entry of /** @type {(PerformanceEntry & { value: number, hadRecentInput: boolean })[]} */ (list.getEntries())) {
      if (!entry.hadRecentInput) w.__layoutShift += entry.value;
    }
  });
  observer.observe({ type: 'layout-shift', buffered: true });
};
/** Total unexpected layout shift since load. @param {import('playwright-core').Page} page @returns {Promise<number>} */
const layoutShift = async (page) => {
  await nextPaint(page);
  return page.evaluate(() => /** @type {ProbedWindow} */ (/** @type {unknown} */ (window)).__layoutShift);
};
// Budget 0.001, a hundredth of Google's 0.1 "good" line: a font swap leaves ~0.000005 of sub-pixel noise.
const SHIFT_BUDGET = 0.001;
check('home keeps stable geometry on load, scroll, hover and keyboard focus', async (page) => {
  await page.addInitScript(trackLayoutShifts);
  await page.goto(`${base}/`);
  await page.evaluate(() => document.fonts.ready);
  const load = (await layoutShift(page));
  assert.ok(load < SHIFT_BUDGET, `layout shift during load: ${load}`);
  const headerHeight = () => page.locator('.header-row').evaluate((element) => element.getBoundingClientRect().height);
  const initialHeaderHeight = await headerHeight();
  const scrollY = await page.evaluate(() => {
    window.scrollTo({ top: 200, behavior: 'instant' });
    return window.scrollY;
  });
  assert.ok(scrollY > 24, 'scroll did not move the page');
  await nextPaint(page);
  await finishTransitions(page.locator('.site-header'));
  assert.ok(Math.abs(await headerHeight() - initialHeaderHeight) < .25, 'header height changes after scrolling');
  const scrolled = (await layoutShift(page));
  assert.ok(scrolled - load < SHIFT_BUDGET, `layout shift when the header reacts to scrolling: ${scrolled - load}`);
  const row = page.locator('a.featured-row').first();
  await row.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  // Measure hover after the scroll-triggered section reveal finishes.
  await page.waitForFunction(() => {
    const section = document.querySelector('a.featured-row')?.closest('.reveal');
    return !section || getComputedStyle(section).transform === 'none';
  });
  const before = (await layoutShift(page));
  const beforeRect = await textRect(row, '.featured-main');
  await row.hover();
  await finishTransitions(row);
  const afterRect = await textRect(row, '.featured-main');
  const hovered = (await layoutShift(page)) - before;
  assert.ok(hovered < SHIFT_BUDGET, `layout shift when hovering a project row: ${hovered}`);
  assertStableRect(beforeRect, afterRect, 'hover');
  await page.mouse.move(0, 0);
  await row.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  assert.equal(await row.evaluate((element) => element.matches(':focus-visible')), true);
  await finishTransitions(row);
  assertStableRect(beforeRect, await textRect(row, '.featured-main'), 'keyboard focus');
}, { viewport: { width: 1280, height: 800 } });

// Positive control for the check above: a planted shift must register, or a silent observer would pass it.
check('layout-shift probe registers a planted shift (positive control)', async (page) => {
  await page.addInitScript(trackLayoutShifts);
  await page.goto(`${base}/work/`);
  await page.evaluate(() => document.fonts.ready);
  // Measured from a baseline: the load's own sub-pixel font-swap shift must not satisfy the control.
  const baseline = await layoutShift(page);
  await page.evaluate(() => { document.querySelector('main')?.prepend(Object.assign(document.createElement('div'), { textContent: 'planted', className: 'eyebrow' })); });
  const planted = (await layoutShift(page)) - baseline;
  assert.ok(planted > SHIFT_BUDGET, `a planted 1-line insertion above the content scored ${planted}, not above the ${SHIFT_BUDGET} budget`);
}, { viewport: { width: 1280, height: 800 } });

const waitForBookTurn = (/** @type {import('playwright-core').Page} */ page) => page.waitForFunction(
  () => !document.querySelector('[data-book-turn]'), undefined, { timeout: 1000 },
);

for (const path of ['/work/', '/pt-br/work/']) {
  for (const width of [320, 360, 390, 1440]) {
    check(`project book: keyboard, links, stages, focus and motion ${path} ${width}px`, async (page) => {
      await page.goto(`${base}${path}`);
      const book = page.locator('[data-project-book]');
      await book.locator('[data-book-controls]').waitFor({ state: 'visible', timeout: 5000 });
      assert.equal(await book.locator('[data-book-leaf]').count(), 8);
      assert.equal(await book.locator('[data-book-leaf]:visible').count(), 2);
      assert.equal(await page.locator('[data-project-row]').count(), 50, 'the complete ledger must remain');
      const slugs = ['busca-remedios', 'diario-neutro', 'arremataradar', 'whatsimovel', 'bolao-2026', 'openclaw-club-brasil', 'lume', 'drawing-with-love'];
      assert.deepEqual(await book.locator('[data-book-leaf] a').evaluateAll((links) => links.map((a) => a.getAttribute('href'))), slugs.map((slug) => `${path}${slug}/`));
      await book.locator('[data-book-list]').focus();
      const focusColor = await book.locator('[data-book-list]').evaluate((node) => getComputedStyle(node).outlineColor);
      await page.keyboard.press('End');
      assert.equal(await book.locator('[data-book-next]').getAttribute('aria-disabled'), 'true');
      assert.equal(await book.locator('[data-book-leaf]:visible .book-stage').count(), 2);
      await book.locator('[data-book-leaf]:visible a').first().focus();
      assert.equal(await book.locator('[data-book-leaf]:visible a').first().evaluate((node) => getComputedStyle(node).outlineColor), focusColor, 'project links must keep the functional-blue focus ring');
      await page.keyboard.press('Home');
      assert.equal(await book.locator('[data-book-prev]').getAttribute('aria-disabled'), 'true');
      assert.equal(await page.evaluate(() => document.activeElement?.closest('[hidden]') === null), true);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await book.locator('[data-book-next]').click();
      assert.equal(await book.locator('[data-book-turn]').count(), 0);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.evaluate(() => { delete document.documentElement.dataset.motion; });
      await book.locator('[data-book-next]').click();
      assert.equal(await book.locator('[data-book-turn]').count(), 0, 'pause removes the motion attribute');
      await page.evaluate(() => { document.documentElement.dataset.motion = 'on'; });
      await book.locator('[data-book-prev]').click();
      assert.equal(await book.locator('[data-book-turn]').count(), 1);
      assert.equal(await book.locator('[data-book-turn]').evaluate((leaf) => /** @type {HTMLElement} */ (leaf).inert), true);
      await book.locator('[data-book-next]').click();
      await waitForBookTurn(page);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.equal(await book.locator('[data-book-list]').evaluate((list) => getComputedStyle(list).touchAction), 'pan-y pinch-zoom');
    }, { viewport: { width, height: 900 } });
  }
  enqueue(async () => {
    const context = await browser.newContext({ javaScriptEnabled: false, locale: 'en-US' });
    try {
      const page = await context.newPage();
      await page.goto(`${base}${path}`);
      assert.equal(await page.locator('[data-book-leaf]:visible').count(), 8, 'no-JS book must expose every project');
      assert.equal(await page.locator('[data-book-controls]:visible').count(), 0);
      assert.equal(await page.locator('[data-project-row]:visible').count(), 50, 'no-JS index must expose every project');
      assert.equal(await page.locator('[data-filter]:visible').count(), 0, 'no-JS filters must not expose inactive controls');
      console.log(`  ok  project book without JS ${path}`);
    } catch (error) { fail(`project book without JS ${path}`, error); }
    finally { await context.close(); }
  });

  check(`project book: native touch, pinch zoom and header pause ${path}`, async (page) => {
    /** @param {import('playwright-core').CDPSession} client @param {number} x @param {number} y */
    const pinch = async (client, x, y) => {
      /** @param {number} distance */
      const fingers = (distance) => [{ id: 1, x: x - distance, y }, { id: 2, x: x + distance, y }];
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(80) });
      for (let step = 1; step <= 20; step++) {
        await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(80 + 90 * step / 20) });
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const control = await page.context().newPage();
    const controlCdp = await page.context().newCDPSession(control);
    try {
      await control.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><main>Native pinch control</main>');
      const viewport = control.viewportSize();
      assert.ok(viewport);
      await pinch(controlCdp, viewport.width / 2, viewport.height / 2);
      await control.waitForFunction(() => (visualViewport?.scale ?? 1) > 1.1);
      assert.ok(await control.evaluate(() => (visualViewport?.scale ?? 1) > 1.1), 'the browser must zoom the plain-page pinch control');
    } finally {
      await controlCdp.detach();
      await control.close();
    }
    await page.bringToFront();
    await page.goto(`${base}${path}`);
    const book = page.locator('[data-project-book]');
    const list = book.locator('[data-book-list]');
    const status = book.locator('[data-book-status]');
    await list.scrollIntoViewIfNeeded();
    const box = await list.boundingBox();
    assert.ok(box);
    const cdp = await page.context().newCDPSession(page);
    try {
      /** @param {number} from @param {number} to */
      const swipe = async (from, to) => {
        const y = box.y + box.height / 2;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width * from, y }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x + box.width * to, y }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      };
      await swipe(.8, .2);
      assert.match(await status.textContent() ?? '', /3–4/);
      assert.equal(new URL(page.url()).pathname, path, 'a swipe must not open its project link');
      await swipe(.2, .8);
      assert.match(await status.textContent() ?? '', /1–2/);
      const before = await page.evaluate(() => visualViewport?.scale ?? 1);
      await pinch(cdp, box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForFunction((minimum) => (visualViewport?.scale ?? 1) > minimum, before + .1);
      const after = await page.evaluate(() => visualViewport?.scale ?? 1);
      assert.ok(after > before + .1, `native pinch scale ${before} → ${after}`);
      assert.match(await status.textContent() ?? '', /1–2/, 'pinch must not turn a page');
      // Same task: pause the real header handler while the outgoing leaf is still animated.
      const paused = await page.evaluate(() => {
        document.querySelector('[data-book-next]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        document.querySelector('[data-motion-toggle]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        const turn = document.querySelector('[data-book-turn]');
        return { motion: document.documentElement.dataset.motion, turnDisplay: turn ? getComputedStyle(turn).display : null };
      });
      assert.equal(paused.motion, undefined);
      assert.equal(paused.turnDisplay, 'none', 'pause must stop an active turn');
      await waitForBookTurn(page);
    } finally { await cdp.detach(); }
  }, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
}

check('terminal lazy-loads on "mn" trigger and keeps theme-color synced with --paper', async (page) => {
  /** @type {string[]} */
  const jsUrls = [];
  page.on('request', (req) => { if (req.url().includes('terminal-runtime')) jsUrls.push(req.url()); });
  await page.goto(`${base}/`);
  await nextPaint(page);
  assert.equal(jsUrls.length, 0, `terminal runtime loaded eagerly on normal visit: ${jsUrls.join(', ')}`);
  // Header theme toggle updates theme-color to exact --paper values (#101318 dark / #fafbf9 light).
  await page.click('[data-theme-toggle]');
  const afterHeader = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    metas: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute('content')),
  }));
  const expectedFirst = afterHeader.theme === 'dark' ? '#101318' : '#fafbf9';
  assert.ok(afterHeader.metas.length > 0 && afterHeader.metas.every((c) => c === expectedFirst), `header theme-color mismatch: ${JSON.stringify(afterHeader)}`);
  // Typing "mn" outside an input loads the lazy chunk and opens the terminal.
  await page.keyboard.type('mn');
  await page.waitForSelector('#mn-terminal[open]');
  assert.ok(jsUrls.length >= 1, 'terminal runtime chunk did not load on activation');
  await page.fill('#mn-input', 'theme');
  await page.keyboard.press('Enter');
  const afterTerminal = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    metas: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute('content')),
  }));
  assert.notEqual(afterTerminal.theme, afterHeader.theme, 'terminal theme command did not toggle theme');
  const expectedSecond = afterTerminal.theme === 'dark' ? '#101318' : '#fafbf9';
  assert.ok(afterTerminal.metas.every((c) => c === expectedSecond), `terminal theme-color mismatch: ${JSON.stringify(afterTerminal)}`);
  await page.keyboard.press('Escape');
});

check('glass-boot enforces credentials:omit and no-referrer on /_glass/*, is idempotent, and stays inactive off production origin', async (page) => {
  const glassBootSource = process.env.BASE_URL
    ? await (await fetch(`${base}/glass-boot.js`)).text()
    : (distFiles.get('/glass-boot.js')?.toString('utf8') ?? '');
  assert.ok(glassBootSource.length > 0, 'glass-boot.js missing');
  const htmlWithBoot = '<!doctype html><html><head><script defer src="/glass-boot.js" data-project="mvneves-dev" data-persistence="cookieless" data-host="/_glass" data-origin="https://mvneves.dev"></script></head><body>ok</body></html>';
  /** @type {{ url: string, cookie: string | undefined, referer: string | undefined }[]} */
  const glassRequests = [];
  await page.route('https://mvneves.dev/**', async (route) => {
    const req = route.request();
    const pathname = new URL(req.url()).pathname;
    if (pathname === '/') {
      return route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        headers: { 'set-cookie': 'mn-lang=en; Path=/; SameSite=Lax; Secure' },
        body: htmlWithBoot,
      });
    }
    if (pathname === '/glass-boot.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: glassBootSource });
    if (pathname === '/_glass/s.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: 'window.glass={init(cfg){window.__glassCfg=cfg;}};' });
    if (pathname.startsWith('/_glass/')) {
      const h = await req.allHeaders();
      glassRequests.push({ url: pathname, cookie: h.cookie, referer: h.referer });
      return route.fulfill({ status: 204, body: '' });
    }
    if (pathname === '/other') {
      const h = await req.allHeaders();
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ hasCookie: Boolean(h.cookie) }) });
    }
    return route.abort();
  });
  await page.goto('https://mvneves.dev/');
  await page.waitForFunction(() => Boolean(/** @type {Window & { __glassCfg?: unknown }} */ (window).__glassCfg));
  const beaconReqPromise = page.waitForRequest((req) => new URL(req.url()).pathname === '/_glass/f', { timeout: 5000 });
  const control = await page.evaluate(async () => {
    const fetchBefore = window.fetch;
    const beaconBefore = navigator.sendBeacon;
    // Second execution must not stack wrappers around fetch or sendBeacon.
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/glass-boot.js';
      s.dataset.project = 'mvneves-dev';
      s.dataset.persistence = 'cookieless';
      s.dataset.host = '/_glass';
      s.dataset.origin = 'https://mvneves.dev';
      s.onload = () => resolve(undefined);
      s.onerror = () => reject(new Error('second glass-boot load failed'));
      document.head.append(s);
    });
    const idempotent = window.fetch === fetchBefore && navigator.sendBeacon === beaconBefore;
    await fetch('/_glass/e', { method: 'POST', body: '{}' });
    const beaconReturned = navigator.sendBeacon('/_glass/f', '{}');
    const res = await fetch('/other');
    const { hasCookie } = await res.json();
    return { hasCookie, beaconReturned, idempotent };
  });
  await beaconReqPromise;
  // Positive controls: cookie exists on https://mvneves.dev, sendBeacon succeeded, and double load stayed idempotent.
  assert.equal(control.hasCookie, true, 'positive control: mn-lang cookie was not sent to /other');
  assert.equal(control.beaconReturned, true, 'guarded sendBeacon returned false');
  assert.equal(control.idempotent, true, 'second glass-boot execution re-wrapped fetch or sendBeacon');
  assert.equal(glassRequests.length, 2, `expected 2 /_glass/* requests, saw ${glassRequests.length}`);
  for (const r of glassRequests) {
    assert.equal(r.cookie, undefined, `${r.url} leaked first-party cookie: ${r.cookie}`);
    assert.equal(r.referer, undefined, `${r.url} leaked Referer header: ${r.referer}`);
  }
  // Negative control: off-production origin must not load /_glass/s.js or wrap transport.
  /** @type {string[]} */
  const stagingGlassPaths = [];
  await page.route('https://mvneves-dev-staging.mvneves.workers.dev/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/') return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: htmlWithBoot });
    if (pathname === '/glass-boot.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: glassBootSource });
    if (pathname.startsWith('/_glass/')) {
      stagingGlassPaths.push(pathname);
      return route.fulfill({ status: 204, body: '' });
    }
    return route.abort();
  });
  await page.addInitScript(() => {
    Object.assign(window, { __origFetch: window.fetch, __origBeacon: navigator.sendBeacon });
  });
  await page.goto('https://mvneves-dev-staging.mvneves.workers.dev/');
  await nextPaint(page);
  const stagingUntouched = await page.evaluate(() => {
    const w = /** @type {Window & { __origFetch?: unknown, __origBeacon?: unknown }} */ (/** @type {unknown} */ (window));
    return window.fetch === w.__origFetch && navigator.sendBeacon === w.__origBeacon;
  });
  assert.equal(stagingUntouched, true, 'glass-boot wrapped fetch or sendBeacon on non-production origin');
  assert.deepEqual(stagingGlassPaths, [], `glass-boot loaded on non-production origin: ${stagingGlassPaths.join(', ')}`);
});

// Drain independent checks with bounded concurrency (4 locally, 2 against remote hosts).
const isRemoteBase = Boolean(process.env.BASE_URL && !/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::|\/|$)/.test(base));
const concurrency = isRemoteBase ? 2 : 4;
let nextTask = 0;
await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, async () => {
  while (nextTask < tasks.length) {
    const task = tasks[nextTask++];
    await task();
  }
}));

await browser.close();
server.close();
assert.equal(failures.length, 0, `${failures.length} browser check(s) failed: ${failures.join('; ')}`);
console.log('browser gate: all checks passed');
