// Renders pages in headless Chromium for sites that build their text with
// JavaScript, and saves the result in the same cache harvest.py uses.
// Usage: node render.mjs <url> [<url> ...]
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const CACHE = join(dirname(fileURLToPath(import.meta.url)), '..', 'cache');
const browser = await chromium.launch();
const context = await browser.newContext({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36', locale: 'en-GB' });
for (const url of process.argv.slice(2)) {
  const key = createHash('sha1').update(url).digest('hex').slice(0, 20);
  const page = await context.newPage();
  const info = { url, rendered: true, fetched: new Date().toISOString().slice(0, 10) };
  let body = '';
  try {
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    info.status = response ? response.status() : 0;
    info.final = page.url();
    body = await page.content();
  } catch (error) {
    info.status = 0;
    info.error = String(error.message).slice(0, 200);
  }
  if (!info.status || info.status >= 500) { await page.close(); continue; }
  writeFileSync(join(CACHE, `${key}.html`), body);
  writeFileSync(join(CACHE, `${key}.html.json`), JSON.stringify(info));
  await page.close();
}
await browser.close();
