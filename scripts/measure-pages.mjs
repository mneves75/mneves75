// Run after bun run build. JSON goes to stdout, progress goes to stderr.
// Set MEASURE_PATHS to comma-separated route paths to repeat a subset.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
import { chromium } from 'playwright-core';

/** @typedef {import('playwright-core').Page} Page */
/** @typedef {{ ms: number, element: string | null, url: string | null }} Lcp */
/** @typedef {{ ms: number, score: number, hadRecentInput: boolean, sources: { element: string | null, id: string | null, className: string | null, previousRect: DOMRectReadOnly, currentRect: DOMRectReadOnly }[] }} Shift */
/** @typedef {{ lcp: Lcp | null, shifts: Shift[] }} Records */

const dist = new URL('../dist/', import.meta.url);
/** @type {Record<string, string>} */
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.avif': 'image/avif',
  '.webmanifest': 'application/manifest+json',
};
/** @type {Map<string, { body: Buffer, compressed?: Buffer, type: string }>} */
const assets = new Map();
const checksum = createHash('sha256');
function snapshot(directory = '') {
  const entries = readdirSync(new URL(directory, dist), { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  for (const entry of entries) {
    const file = directory + entry.name;
    if (entry.isDirectory()) {
      snapshot(file + '/');
      continue;
    }
    const body = readFileSync(new URL(file, dist));
    checksum.update(file).update('\0').update(createHash('sha256').update(body).digest());
    const ext = extname(file);
    const compressed = ['.html', '.js', '.css', '.svg', '.webmanifest'].includes(ext)
      ? brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })
      : undefined;
    assets.set('/' + file, { body, compressed, type: types[ext] ?? 'application/octet-stream' });
  }
}
snapshot();
const fingerprint = checksum.digest('hex');
console.error(`Snapshotted ${assets.size} assets in memory (${fingerprint})`);

/** @type {{ pattern: RegExp, lines: string[] }[]} */
const rules = [];
const headerAsset = assets.get('/_headers');
assert.ok(headerAsset, 'run bun run build to generate dist/_headers');
for (const line of headerAsset.body.toString().split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue;
  if (line.startsWith('/')) {
    const escaped = line.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    rules.push({ pattern: new RegExp(`^${escaped}$`), lines: [] });
  } else {
    rules.at(-1)?.lines.push(line.trim());
  }
}
/** @param {string} path */
function headersFor(path) {
  /** @type {Record<string, string>} */
  const headers = {};
  for (const rule of rules) {
    if (!rule.pattern.test(path)) continue;
    for (const line of rule.lines) {
      if (line.startsWith('! ')) {
        delete headers[line.slice(2).toLowerCase()];
        continue;
      }
      const separator = line.indexOf(':');
      const name = line.slice(0, separator).toLowerCase();
      const value = line.slice(separator + 1).trim();
      headers[name] = headers[name] ? `${headers[name]}, ${value}` : value;
    }
  }
  return headers;
}

const allRoutes = [...assets.keys()]
  .filter((file) => file.endsWith('.html'))
  .map((file) => file.replace(/index\.html$/, '').replace(/404\.html$/, '__missing__/'))
  .sort();
const routes = process.env.MEASURE_PATHS?.split(',') ?? allRoutes;
for (const path of routes) assert.ok(allRoutes.includes(path), `unknown HTML route ${path}`);

/** @type {Record<string, import('playwright-core').BrowserContextOptions>} */
const profiles = {
  mobile: { viewport: { width: 412, height: 823 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};
const network = { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 93_750 };
const server = createServer((request, response) => {
  const path = new URL(request.url ?? '/', 'http://localhost').pathname;
  const asset = assets.get(path.endsWith('/') ? path + 'index.html' : path);
  const found = asset ?? assets.get(path.startsWith('/pt-br/') ? '/pt-br/404.html' : '/404.html');
  assert.ok(found, 'dist must include both 404 pages');
  const { body, compressed, type } = found;
  const useCompression = compressed && /\bbr\b/.test(request.headers['accept-encoding'] ?? '');
  /** @type {Record<string, string>} */
  const headers = { 'content-type': type, ...headersFor(path) };
  if (useCompression) headers['content-encoding'] = 'br';
  response.writeHead(asset ? 200 : 404, headers);
  response.end(useCompression ? compressed : body);
});

/** @param {Page} page @param {string} path */
async function measureFlows(page, path) {
  /** @type {{ action: string, shifts: Shift[], error?: string }[]} */
  const results = [];
  /** @param {string} action @param {() => Promise<unknown>} trigger */
  async function record(action, trigger) {
    const start = await page.evaluate(() => performance.now());
    let failure;
    try {
      await trigger();
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    const shifts = await page.evaluate(async (since) => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return /** @type {Window & { pageMetrics?: Records }} */ (window).pageMetrics?.shifts.filter((entry) => entry.ms >= since) ?? [];
    }, start);
    results.push({ action, shifts, ...(failure ? { error: failure } : {}) });
  }

  if (path === '/' || path === '/pt-br/') {
    await record('palette-open', () => page.keyboard.press('Control+k'));
    await record('palette-filter', () => page.locator('[data-palette-search]').fill('dnschat'));
    await record('palette-close', () => page.keyboard.press('Escape'));
    await record('terminal-open', async () => {
      await page.keyboard.press('Control+k');
      await page.locator('[data-palette-terminal]').click();
      await page.locator('#mn-terminal[open] #mn-screen > div:nth-child(5)').waitFor();
    });
    await record('terminal-help', async () => {
      await page.locator('#mn-input').fill('help');
      await page.keyboard.press('Enter');
    });
    await record('terminal-close', () => page.keyboard.press('Escape'));
    await record('theme', () => page.locator('[data-theme-toggle]').click());
    await record('motion-pause', () => page.locator('[data-motion-toggle]').click());
    await record('scroll', async () => {
      await page.evaluate(() => window.scrollTo({ top: 400, behavior: 'instant' }));
    });
  }

  if (path === '/work/' || path === '/pt-br/work/') {
    await record('book-next', async () => {
      await page.locator('[data-book-next]').click();
      await page.locator('[data-book-turn]').waitFor({ state: 'detached' });
    });
    await record('ledger-filter', () => page.locator('[data-filter="in-motion"]').click());
    const row = page.locator('[data-project-row]:visible .row-title a').first();
    const transitions = () => row.evaluate(async (link) => {
      const animations = link.closest('[data-project-row]')?.getAnimations({ subtree: true }) ?? [];
      await Promise.allSettled(animations.filter((animation) => animation instanceof CSSTransition).map((animation) => animation.finished));
    });
    await record('ledger-hover', async () => {
      await row.evaluate((link) => link.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await row.hover();
      await transitions();
    });
    await record('ledger-focus', async () => {
      await page.mouse.move(0, 0);
      await row.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await transitions();
    });
  }
  return results;
}

/** @type {import('playwright-core').Browser | undefined} */
let browser;
try {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  const chrome = await chromium.launch(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: 'chrome' });
  browser = chrome;
  const jobs = Object.entries(profiles).flatMap(([profile, options]) => routes.map((path) => ({ profile, options, path })));
  /** @type {(Awaited<ReturnType<typeof run>> | { profile: string, path: string, error: string })[]} */
  const measurements = [];
  /** @param {{profile: string, options: import('playwright-core').BrowserContextOptions, path: string}} job */
  async function run({ profile, options, path }) {
    const context = await chrome.newContext({ ...options, locale: 'en-US', serviceWorkers: 'block' });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(12_000);
      page.setDefaultNavigationTimeout(30_000);
      // Cloudflare injects the production beacon outside the static artifact.
      await page.route((url) => url.origin !== base, (route) => route.abort());
      const session = await context.newCDPSession(page);
      await session.send('Network.enable');
      await session.send('Network.setCacheDisabled', { cacheDisabled: true });
      await session.send('Network.emulateNetworkConditions', network);
      await page.addInitScript(() => {
        /** @type {Records} */
        const records = { lcp: null, shifts: [] };
        Object.assign(window, { pageMetrics: records });
        new PerformanceObserver((list) => {
          for (const entry of /** @type {(PerformanceEntry & { element?: Element, url?: string })[]} */ (list.getEntries())) {
            records.lcp = { ms: entry.startTime, element: entry.element?.tagName ?? null, url: entry.url || null };
          }
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver((list) => {
          for (const entry of /** @type {(PerformanceEntry & { value: number, hadRecentInput: boolean, sources: {node: Element | null, previousRect: DOMRectReadOnly, currentRect: DOMRectReadOnly}[] })[]} */ (list.getEntries())) {
            records.shifts.push({
              ms: entry.startTime, score: entry.value, hadRecentInput: entry.hadRecentInput,
              sources: entry.sources.map(({ node, previousRect, currentRect }) => ({
                element: node?.nodeName ?? null, id: node?.id || null,
                className: node?.getAttribute?.('class') ?? null,
                previousRect: previousRect.toJSON(), currentRect: currentRect.toJSON(),
              })),
            });
          }
        }).observe({ type: 'layout-shift', buffered: true });
      });
      const response = await page.goto(base + path, { waitUntil: 'load' });
      assert.ok(response);
      const status = response.status();
      assert.equal(status, path.endsWith('/__missing__/') ? 404 : 200, path);
      const result = await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const entries = /** @type {PerformanceResourceTiming[]} */ ([...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]);
        const metrics = /** @type {Window & { pageMetrics?: Records }} */ (window).pageMetrics;
        if (!metrics) throw new Error('missing performance observers');
        return {
          ...metrics,
          resources: entries.filter((entry) => new URL(entry.name).origin === location.origin).map((entry) => ({
            path: new URL(entry.name).pathname, bodyBytes: entry.encodedBodySize, transferBytes: entry.transferSize,
          })),
          width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
        };
      });
      let cls = 0;
      let score = 0;
      let first = -Infinity;
      let last = -Infinity;
      for (const entry of result.shifts.filter((entry) => !entry.hadRecentInput)) {
        if (entry.ms - last >= 1000 || entry.ms - first >= 5000) {
          first = entry.ms;
          score = 0;
        }
        last = entry.ms;
        score += entry.score;
        cls = Math.max(cls, score);
      }
      const bodyBytes = result.resources.reduce((total, entry) => total + entry.bodyBytes, 0);
      const transferBytes = result.resources.reduce((total, entry) => total + entry.transferBytes, 0);
      if (result.lcp?.url) result.lcp.url = new URL(result.lcp.url).pathname;
      const flows = await measureFlows(page, path);
      return { profile, path, status, cls, bodyBytes, transferBytes, ...result, flows };
    } finally {
      await context.close();
    }
  }
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      try {
        measurements.push(await run(job));
      } catch (error) {
        measurements.push({ profile: job.profile, path: job.path, error: error instanceof Error ? error.message : String(error) });
      }
      if (measurements.length % 16 === 0 || measurements.length === jobs.length) {
        console.error(`Measured ${measurements.length}/${jobs.length}`);
      }
    }
  }));
  measurements.sort((a, b) => a.profile.localeCompare(b.profile) || a.path.localeCompare(b.path));
  console.log(JSON.stringify({ fingerprint, chrome: chrome.version(), network, profiles, measurements }, null, 2));
  if (measurements.some((result) => 'error' in result || result.flows.some((flow) => flow.error))) process.exitCode = 1;
} finally {
  await browser?.close();
  server.close();
}
