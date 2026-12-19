import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const base = process.env.APP_URL || 'http://127.0.0.1:5173';
const outDir = resolve(process.env.SCREENSHOT_DIR || 'artifacts/screenshots');
mkdirSync(outDir, { recursive: true });

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ];
  return candidates.find((candidate) => candidate && existsSync(candidate));
}

const executablePath = findChrome();
if (!executablePath) throw new Error('No Chrome or Edge browser was found.');
const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
const errors = [];
const detailPath = '/skills/anthropics/skills/frontend-design';

async function capture(name, path, width, height, options = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    colorScheme: options.dark ? 'dark' : 'light',
    isMobile: Boolean(options.mobile),
    hasTouch: Boolean(options.mobile),
  });
  await context.addInitScript((theme) => {
    try {
      window.localStorage.setItem('skill-atlas.theme.v1', theme);
    } catch {}
  }, options.dark ? 'dark' : 'light');
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${name}: console: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`${name}: pageerror: ${error.message}`));
  await page.goto(`${base}${path}`, { waitUntil: 'networkidle' });
  await page.locator('h1').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  if (!options.waitFor && !options.openMenu) await page.locator('.skill-row').first().waitFor();
  if (options.waitFor) await page.locator(options.waitFor).first().waitFor();
  if (options.openMenu) await page.getByRole('button', { name: 'Open navigation' }).click();
  if (options.scrollTo) {
    await page.locator(options.scrollTo).first().scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -64));
  }
  const metrics = await page.evaluate(() => ({
    title: document.title,
    h1: document.querySelector('h1')?.textContent,
    renderedRows: document.querySelectorAll('.skill-row').length,
    viewport: window.innerWidth,
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    pageHeight: document.documentElement.scrollHeight,
    headingFont: getComputedStyle(document.querySelector('h1')).fontFamily,
    theme: document.documentElement.dataset.theme,
  }));
  if (metrics.scrollWidth > metrics.clientWidth + 1) {
    errors.push(`${name}: page overflows horizontally (${metrics.scrollWidth} > ${metrics.clientWidth})`);
  }
  console.log(name, JSON.stringify(metrics));
  await page.screenshot({
    path: resolve(outDir, `${name}.png`),
    fullPage: Boolean(options.fullPage),
  });
  await context.close();
}

await capture('desktop-home', '/', 1440, 1000);
await capture('desktop-home-dark', '/', 1440, 1000, { dark: true });
await capture('tablet-home', '/', 768, 1024);
await capture('mobile-home', '/', 390, 844, { mobile: true });
await capture('mobile-navigation', '/', 390, 844, { mobile: true, openMenu: true });
await capture('desktop-search', '/?q=accessibility&sort=stars', 1440, 1000);
await capture('desktop-detail', detailPath, 1440, 1000, {
  waitFor: '.guide-content h2, .guide-content h3',
});
await capture('desktop-detail-dark', detailPath, 1440, 1000, {
  dark: true,
  waitFor: '.guide-content h2, .guide-content h3',
});
await capture('mobile-detail', detailPath, 390, 844, {
  mobile: true,
  waitFor: '.guide-content h2, .guide-content h3',
});
await capture('mobile-detail-install', detailPath, 390, 844, {
  mobile: true,
  waitFor: '.guide-content h2, .guide-content h3',
  scrollTo: '.install-slip',
});
await capture('mobile-detail-guide', detailPath, 390, 844, {
  mobile: true,
  waitFor: '.guide-content h2, .guide-content h3',
  scrollTo: '.guide-panel',
});

await browser.close();
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log('No browser console errors, uncaught page errors, or page-level horizontal overflow.');
}
