// After bun run build, render the two link previews from the actual home markup and fonts.
import { chromium } from 'playwright-core';

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce', colorScheme: 'light' });
  await page.route('https://mvneves.dev/**', route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ path: `dist${path.endsWith('/') ? path + 'index.html' : path}` });
  });
  for (const pt of [false, true]) {
    await page.goto(pt ? 'https://mvneves.dev/pt-br/' : 'https://mvneves.dev/');
    await page.locator('.hero-lede').evaluate((line, copy) => { line.textContent = copy; }, pt ? 'Software, dados e IA' : 'Software, data and AI');
    await page.locator('.site-header, .building, .cta-row, figcaption, .hero ~ *, footer').evaluateAll(nodes => nodes.forEach(node => node.remove()));
    await page.addStyleTag({ content: `
      .page-home .hero { height: 630px; padding: 0 1.5rem; gap: 0 }
      .hero h1 { font-size: 128px }
      .hero .hero-lede { font-size: 34px }
      .hero-copy::after { content: 'mvneves.dev'; display: block; margin-top: 2rem; color: var(--signal-text); font: bold 24px var(--mono) }
    ` });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: pt ? 'public/og-image-pt.png' : 'public/og-image.png' });
  }
} finally {
  await browser.close();
}
