import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const require = createRequire(import.meta.url);
const axePath = require.resolve('axe-core/axe.min.js');
const catalog = JSON.parse(readFileSync(new URL('../data/catalog-index.json', import.meta.url), 'utf8'));
let server = null;
let base = process.env.APP_URL || 'http://127.0.0.1:4173';
if (!process.env.APP_URL) {
  server = await preview({
    preview: { host: '127.0.0.1', port: 4174, strictPort: true },
    logLevel: 'error',
  });
  base = (server.resolvedUrls?.local?.[0] || 'http://127.0.0.1:4174/').replace(/\/$/, '');
}

const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];
const executablePath = candidates.find((candidate) => candidate && existsSync(candidate));
assert.ok(executablePath, 'No Chrome or Edge browser found.');
const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
const detail = catalog.skills.find((skill) => skill.id === 'anthropics/skills/frontend-design') ?? catalog.skills[0];
const cases = [
  { name: 'home-desktop-light', path: '/', width: 1440, height: 1000, theme: 'light' },
  { name: 'home-desktop-dark', path: '/', width: 1440, height: 1000, theme: 'dark' },
  { name: 'home-mobile-light', path: '/', width: 390, height: 844, theme: 'light', mobile: true },
  { name: 'home-mobile-dark', path: '/', width: 390, height: 844, theme: 'dark', mobile: true },
  { name: 'detail-desktop-light', path: `/skills/${detail.id}`, width: 1440, height: 1000, theme: 'light' },
  { name: 'detail-desktop-dark', path: `/skills/${detail.id}`, width: 1440, height: 1000, theme: 'dark' },
  { name: 'detail-mobile-light', path: `/skills/${detail.id}`, width: 390, height: 844, theme: 'light', mobile: true },
  { name: 'empty-state-light', path: '/?q=zzzznotaskill', width: 1440, height: 1000, theme: 'light' },
];

let problemCount = 0;
for (const item of cases) {
  const context = await browser.newContext({
    viewport: { width: item.width, height: item.height },
    colorScheme: item.theme,
    isMobile: Boolean(item.mobile),
    hasTouch: Boolean(item.mobile),
  });
  await context.addInitScript((theme) => {
    try {
      window.localStorage.setItem('skill-atlas.theme.v1', theme);
    } catch {}
  }, item.theme);
  const page = await context.newPage();
  await page.goto(`${base}${item.path}`, { waitUntil: 'networkidle' });
  if (item.path.startsWith('/skills/')) {
    await page.locator('.guide-content h2, .guide-content h3').first().waitFor();
  }
  await page.addScriptTag({ path: axePath });
  const result = await page.evaluate(async () => {
    return await window.axe.run(document, {
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
      },
    });
  });
  problemCount += result.violations.length;
  console.log(`\n${item.name}: ${result.violations.length} violations, ${result.passes.length} checks passed`);
  for (const violation of result.violations) {
    console.log(`  [${violation.impact}] ${violation.id}: ${violation.help} (${violation.nodes.length} nodes)`);
    for (const node of violation.nodes.slice(0, 4)) {
      console.log(`    ${node.target.join(' ')}`);
      console.log(`    ${String(node.failureSummary).replaceAll('\n', ' ').slice(0, 320)}`);
    }
  }
  await context.close();
}
await browser.close();
if (server) await server.close();
if (problemCount > 0) {
  console.error(`\n${problemCount} WCAG violations remain.`);
  process.exitCode = 1;
} else {
  console.log('\nNo WCAG A/AA axe violations in these states.');
}
