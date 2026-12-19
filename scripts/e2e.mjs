import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const catalog = JSON.parse(readFileSync(resolve(root, 'data/catalog-index.json'), 'utf8'));
const total = catalog.skills.length;
const fmt = (value) => value.toLocaleString('en-US');
const totalLabel = fmt(total);
const byId = new Map(catalog.skills.map((skill) => [skill.id, skill]));
let server = null;
let base = process.env.APP_URL || 'http://127.0.0.1:4173';
let browser = null;
const browserErrors = [];
const results = [];

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  return candidates.find((candidate) => candidate && existsSync(candidate));
}

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

async function waitUntil(check, label, timeoutMs = 6000) {
  const started = Date.now();
  let lastError = null;
  while (Date.now() - started < timeoutMs) {
    try {
      const result = await check();
      if (result !== false) return result;
    } catch (error) {
      lastError = error;
    }
    await sleep(80);
  }
  throw new Error(`Timed out waiting for: ${label}${lastError ? ` (${lastError.message})` : ''}`);
}

async function test(name, fn) {
  const started = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - started });
    console.log(`  ✓ ${name}`);
  } catch (error) {
    results.push({ name, ok: false, ms: Date.now() - started, error: error.message });
    console.error(`  ✗ ${name}\n    ${error.stack || error.message}`);
    throw error;
  }
}

function attachDiagnostics(page, label) {
  page.on('pageerror', (error) => browserErrors.push(`${label}: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') browserErrors.push(`${label}: console: ${message.text()}`);
  });
  page.on('response', (response) => {
    const url = response.url();
    if (url.startsWith(base) && response.status() >= 400) {
      browserErrors.push(`${label}: HTTP ${response.status()} ${url}`);
    }
  });
}

async function summaryText(page) {
  return page.locator('.page-subline').innerText();
}

async function visibleSkillIds(page) {
  return page.locator('.skill-name').evaluateAll((links) =>
    links.map((link) => link.getAttribute('href')?.replace('/skills/', '') ?? ''),
  );
}

function rowFor(page, id) {
  return page.locator('.skill-row').filter({ has: page.locator(`.skill-name[href="/skills/${id}"]`) });
}

function expectedIds({ category = '', tag = '', sort = 'installs' } = {}) {
  let rows = catalog.skills.filter(
    (skill) =>
      (!category || skill.category === category) && (!tag || skill.tags.includes(tag)),
  );
  const popularity = (a, b) => b.installs - a.installs || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  rows = [...rows].sort((a, b) => {
    if (sort === 'name') return a.name.localeCompare(b.name) || popularity(a, b);
    if (sort === 'stars') return (b.stars ?? -1) - (a.stars ?? -1) || popularity(a, b);
    if (sort === 'updated') {
      return (Date.parse(b.repoUpdatedAt ?? '') || -1) - (Date.parse(a.repoUpdatedAt ?? '') || -1) || popularity(a, b);
    }
    return popularity(a, b);
  });
  return rows.map((skill) => skill.id);
}

async function setSearch(page, value, inputIndex = 0) {
  const input = page.locator('.global-search__input:visible').nth(inputIndex);
  await input.fill(value);
}

async function main() {
  if (!process.env.APP_URL) {
    if (!existsSync(resolve(root, 'dist/index.html'))) {
      throw new Error('No production build found. Run `npm run build` before `npm run test:e2e`, or set APP_URL.');
    }
    server = await preview({
      root,
      preview: { host: '127.0.0.1', port: 4173, strictPort: true },
      logLevel: 'error',
    });
    base = server.resolvedUrls?.local?.[0] || 'http://127.0.0.1:4173/';
    base = base.replace(/\/$/, '');
  }
  const executablePath = findChrome();
  if (!executablePath) throw new Error('No Chrome or Edge browser found. Set CHROME_PATH.');
  browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  console.log(`Skill Atlas E2E · ${base} · ${catalog.meta.counts.skills} real skills`);

  const desktopContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    colorScheme: 'light',
  });
  await desktopContext.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  const page = await desktopContext.newPage();
  attachDiagnostics(page, 'desktop');

  await test('catalog loads real records, fonts and no horizontal overflow at 1440px', async () => {
    await page.goto(`${base}/`, { waitUntil: 'networkidle' });
    await page.locator('.skill-row').first().waitFor();
    assert.equal(await page.locator('h1').innerText(), 'All skills');
    assert.match(await summaryText(page), new RegExp(`Showing ${totalLabel} of ${totalLabel} skills`));
    assert.equal(await page.locator('.skill-row').count(), 50);
    assert.deepEqual((await visibleSkillIds(page)).slice(0, 5), expectedIds().slice(0, 5));
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
    const layout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      fontsReady: document.fonts.status,
      plex: document.fonts.check('16px "IBM Plex Sans"'),
      h1: getComputedStyle(document.querySelector('h1')).fontFamily,
      repoLinkLabel: document.querySelector('.sidebar-upstream')?.textContent ?? '',
    }));
    assert.ok(layout.overflow <= 1, `page overflows horizontally by ${layout.overflow}px`);
    assert.equal(layout.fontsReady, 'loaded');
    assert.equal(layout.plex, true);
    assert.match(layout.h1, /IBM Plex Sans/);
    assert.match(layout.repoLinkLabel, /vercel-labs\/skills/);
  });

  await test('slash focuses search, typos still match, and Escape clears the shared URL state', async () => {
    await page.keyboard.press('/');
    assert.equal(
      await page.evaluate(() => document.activeElement?.classList.contains('global-search__input')),
      true,
    );
    await page.keyboard.type('desgin');
    await waitUntil(async () => page.url().includes('q=desgin'), 'URL receives q=desgin');
    await waitUntil(async () => (await page.locator('.skill-row').count()) > 0, 'fuzzy results appear');
    const ids = await visibleSkillIds(page);
    assert.ok(ids.length > 0 && ids.length < total);
    assert.ok(ids.some((id) => {
      const skill = byId.get(id);
      return skill?.category === 'design-frontend' || skill?.tags.includes('design');
    }));
    const partial = await summaryText(page);
    assert.match(partial, new RegExp(`Showing [\\d,]+ of ${totalLabel} skills`));
    await page.keyboard.press('Escape');
    await waitUntil(async () => !page.url().includes('q='), 'Escape removes q from URL');
    await waitUntil(async () => (await summaryText(page)).includes(`Showing ${totalLabel} of ${totalLabel} skills`), 'full list returns');
    assert.match(await summaryText(page), new RegExp(`Showing ${totalLabel} of ${totalLabel} skills`));
  });

  await test('multi-term search finds the React performance skill by name, description and tags', async () => {
    await setSearch(page, 'react performance');
    await waitUntil(async () => page.url().includes('q=react+performance') || page.url().includes('q=react%20performance'), 'multi-term query enters URL');
    await waitUntil(async () => (await visibleSkillIds(page)).includes('vercel-labs/agent-skills/vercel-react-best-practices'), 'React performance skill is in results');
    assert.ok((await page.locator('.filter-chip').filter({ hasText: 'react performance' }).count()) === 1);
    await page.getByRole('button', { name: 'Clear all' }).click();
    await waitUntil(async () => (await summaryText(page)).includes(`Showing ${totalLabel} of ${totalLabel} skills`), 'Clear all restores rows');
  });

  await test('category browsing filters the catalog and keeps the URL shareable', async () => {
    const category = catalog.categories.find((entry) => entry.id === 'design-frontend');
    assert.ok(category && category.count > 0);
    await page.locator('.sidebar .nav-item--category').filter({ hasText: category.name }).click();
    await waitUntil(async () =>
      page.url().includes('category=design-frontend') &&
      (await page.locator('h1').innerText()) === category.name &&
      (await summaryText(page)).includes(`Showing ${fmt(category.count)} of ${totalLabel} skills`),
      'category enters URL and category view renders',
    );
    assert.equal(await page.locator('h1').innerText(), category.name);
    assert.match(await summaryText(page), new RegExp(`Showing ${fmt(category.count)} of ${totalLabel} skills`));
    const labels = await page.locator('.cell-category .category-label').allInnerTexts();
    assert.ok(labels.length > 0 && labels.every((label) => label === category.name));
    assert.deepEqual((await visibleSkillIds(page)).slice(0, 5), expectedIds({ category: 'design-frontend' }).slice(0, 5));
    await page.reload({ waitUntil: 'networkidle' });
    assert.equal(await page.locator('h1').innerText(), category.name);
    assert.match(await summaryText(page), new RegExp(`Showing ${fmt(category.count)} of ${totalLabel} skills`));
  });

  await test('sorting by recently updated reorders real records and is encoded in the URL', async () => {
    await page.locator('#catalog-sort').selectOption('updated');
    await waitUntil(async () => page.url().includes('sort=updated'), 'sort enters URL');
    const expected = expectedIds({ category: 'design-frontend', sort: 'updated' });
    await waitUntil(async () => (await visibleSkillIds(page))[0] === expected[0], 'first recently-updated skill matches expected order');
    assert.deepEqual((await visibleSkillIds(page)).slice(0, 6), expected.slice(0, 6));
    await page.locator('#catalog-sort').selectOption('installs');
    await waitUntil(async () => (await visibleSkillIds(page))[0] === expectedIds({ category: 'design-frontend' })[0], 'popularity order returns');
    await page.goto(`${base}/?sort=relevance`, { waitUntil: 'networkidle' });
    await page.locator('.skill-row').first().waitFor();
    assert.equal(await page.locator('#catalog-sort').inputValue(), 'installs');
    assert.equal(await page.locator('#catalog-sort option:checked').innerText(), 'Most installed');
  });

  await test('tag filter, combined query state, reload persistence and empty state all work', async () => {
    const reactCount = catalog.skills.filter((skill) => skill.category === 'design-frontend' && skill.tags.includes('react')).length;
    assert.ok(reactCount > 0);
    await page.goto(`${base}/?q=react&category=design-frontend&tag=react&sort=stars`, { waitUntil: 'networkidle' });
    await waitUntil(async () =>
      (await summaryText(page)).includes(`Showing ${fmt(reactCount)} of ${totalLabel} skills`) &&
      (await page.locator('.skill-row').count()) === Math.min(50, reactCount),
      'combined filters show expected count',
    );
    assert.equal(await page.locator('.global-search--topbar input').inputValue(), 'react');
    assert.equal(await page.locator('.global-search--inline input').inputValue(), 'react');
    assert.equal(await page.locator('.sidebar .nav-item--category.is-active').innerText().then((text) => text.replace(/[\s,]*[\d,]+\s*$/, '')), 'Design & frontend');
    assert.ok((await page.locator('.filter-chip').filter({ hasText: '#react' }).count()) === 1);
    assert.deepEqual((await visibleSkillIds(page)).slice(0, 5), expectedIds({ category: 'design-frontend', tag: 'react', sort: 'stars' }).slice(0, 5));
    await page.reload({ waitUntil: 'networkidle' });
    assert.equal(await page.locator('h1').innerText(), 'Design & frontend');
    assert.equal(await page.locator('.global-search__input:visible').inputValue(), 'react');

    await page.goto(`${base}/?q=zzzznotarealskill`, { waitUntil: 'networkidle' });
    await page.locator('.empty-state').waitFor();
    assert.equal(await page.locator('.empty-state h2').innerText(), 'No skills match these filters');
    await page.getByRole('button', { name: 'Clear all filters' }).click();
    await waitUntil(async () => (await summaryText(page)).includes(`Showing ${totalLabel} of ${totalLabel} skills`), 'clearing the empty state restores the library');
  });

  await test('page navigation covers the full result set and accepts a shareable page URL', async () => {
    await page.goto(`${base}/`, { waitUntil: 'networkidle' });
    const expected = expectedIds();
    await page.getByRole('button', { name: 'Next' }).click();
    await waitUntil(async () =>
      new URL(page.url()).searchParams.get('page') === '2' &&
      (await visibleSkillIds(page))[0] === expected[50],
      'page 2 renders the next 50 skills',
    );
    assert.equal(await page.locator('.skill-row').count(), 50);
    assert.match(await page.locator('.pagination p').innerText(), new RegExp(`Showing 51–100 of ${totalLabel} skills`));
    assert.match(await page.locator('.pagination-status').innerText(), new RegExp(`Page 2 of ${fmt(Math.ceil(total / 50))}`));
    await page.getByRole('button', { name: 'Previous' }).click();
    await waitUntil(async () =>
      !new URL(page.url()).searchParams.has('page') &&
      (await visibleSkillIds(page))[0] === expected[0],
      'Previous returns to page 1',
    );
    assert.equal(await page.getByRole('button', { name: 'Previous' }).isDisabled(), true);
    await page.goto(`${base}/?page=2`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Last' }).click();
    await waitUntil(async () =>
      new URL(page.url()).searchParams.get('page') === String(Math.ceil(total / 50)),
      'Last jumps to the final page',
    );
    assert.ok((await page.locator('.skill-row').count()) >= 1);
    await page.locator('.global-search--topbar input').fill('react');
    await waitUntil(async () =>
      page.url().includes('q=react') && !new URL(page.url()).searchParams.has('page'),
      'a new search clears the page number',
    );
  });

  await test('favorites persist across reload, drive Saved skills, and have a real empty state', async () => {
    const findSkillsId = 'vercel-labs/skills/find-skills';
    await page.goto(`${base}/`, { waitUntil: 'networkidle' });
    await page.locator('.global-search--topbar input').fill('find-skills');
    const findRow = rowFor(page, findSkillsId);
    await findRow.getByRole('button', { name: 'Save find-skills' }).waitFor();
    await findRow.getByRole('button', { name: 'Save find-skills' }).click();
    assert.equal(await findRow.getByRole('button', { name: 'Remove find-skills from saved skills' }).getAttribute('aria-pressed'), 'true');
    assert.match(await page.locator('.nav-count--saved').innerText(), /^1$/);
    await page.reload({ waitUntil: 'networkidle' });
    assert.equal(await rowFor(page, findSkillsId).getByRole('button', { name: 'Remove find-skills from saved skills' }).getAttribute('aria-pressed'), 'true');
    await page.locator('.sidebar').getByRole('link', { name: /Saved skills/ }).click();
    await waitUntil(async () => page.url().includes('view=saved') && (await page.locator('h1').innerText()) === 'Saved skills', 'saved view enters URL and renders');
    await waitUntil(async () => (await page.locator('.skill-row').count()) === 1, 'saved view shows one skill');
    assert.equal(await page.locator('.skill-name').innerText(), 'find-skills');
    await rowFor(page, findSkillsId).getByRole('button', { name: 'Remove find-skills from saved skills' }).click();
    await page.locator('.empty-state').waitFor();
    assert.equal(await page.locator('.empty-state h2').innerText(), 'Nothing saved yet');
    await page.getByRole('button', { name: 'Browse all skills' }).click();
    await waitUntil(async () => (await summaryText(page)).includes(`Showing ${totalLabel} of ${totalLabel} skills`), 'browsing returns from saved empty state');
  });

  await test('quick copy copies the exact real install command from a result row', async () => {
    await page.goto(`${base}/`, { waitUntil: 'networkidle' });
    const skill = byId.get('vercel-labs/agent-skills/vercel-react-best-practices');
    await page.locator('.global-search--topbar input').fill(skill.name);
    const copyButton = rowFor(page, skill.id).getByRole('button', { name: `Copy install command for ${skill.name}` });
    await copyButton.click();
    await waitUntil(async () => (await copyButton.getAttribute('class'))?.includes('is-copied') ?? false, 'copy button shows confirmation');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), skill.installCommand);
    assert.match(skill.installCommand, /^npx skills add https:\/\/github\.com\/vercel-labs\/agent-skills --skill vercel-react-best-practices$/);
  });

  await test('skill detail shows real metadata, full SKILL.md guide, source links, copy and related skills', async () => {
    const skill = byId.get('anthropics/skills/frontend-design');
    assert.ok(skill);
    await page.goto(`${base}/skills/${skill.id}`, { waitUntil: 'networkidle' });
    await page.locator('.guide-content h2, .guide-content h3').first().waitFor();
    assert.equal(await page.locator('h1').innerText(), 'frontend-design');
    assert.match(await page.title(), /^frontend-design · Skill Atlas$/);
    assert.equal(await page.locator('.detail-description').innerText(), skill.description);
    assert.equal(await page.locator('.stat-strip > div').count(), 4);
    assert.ok((await page.locator('.guide-content').innerText()).length > 300);
    assert.ok((await page.locator('.guide-content h2, .guide-content h3').count()) > 0);
    assert.equal(await page.locator('.guide-file code').innerText(), skill.path);
    assert.equal(await page.locator('.install-command').innerText(), skill.installCommand);
    assert.equal(await page.getByRole('link', { name: /Open the repository/ }).getAttribute('href'), skill.repoUrl);
    assert.equal(await page.locator('.detail-facts').getByRole('link', { name: /View on skills\.sh/ }).getAttribute('href'), skill.skillUrl);
    assert.equal(await page.getByRole('link', { name: /Open the repository/ }).getAttribute('target'), '_blank');

    await page.getByRole('button', { name: 'Copy install command' }).click();
    await waitUntil(async () => (await page.locator('.copy-status').innerText()) === 'Install command copied.', 'detail copy confirms');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), skill.installCommand);
    assert.match(await page.getByRole('button', { name: 'Copied to clipboard' }).count() > 0 ? 'copied' : '', /copied/);

    await page.getByRole('button', { name: 'Save skill: frontend-design' }).click();
    assert.equal(await page.getByRole('button', { name: 'Saved: remove frontend-design from saved skills' }).innerText(), 'Saved');
    await page.reload({ waitUntil: 'networkidle' });
    assert.equal(await page.getByRole('button', { name: 'Saved: remove frontend-design from saved skills' }).innerText(), 'Saved');
    assert.equal(await page.locator('h1').innerText(), 'frontend-design');

    const tagHref = await page.locator('.detail-tags a').first().getAttribute('href');
    assert.match(tagHref ?? '', /^\/\?tag=/);
    await page.locator('.detail-tags a').first().click();
    await waitUntil(async () =>
      page.url().includes('tag=') && new URL(page.url()).pathname === '/' && (await page.locator('h1').innerText()) === 'All skills',
      'tag link enters URL and renders the catalog',
    );
    assert.ok((await page.locator('.filter-chip').count()) >= 1);
  });

  await test('similar-skill suggestions link to other real detail pages', async () => {
    const skill = byId.get('supabase/agent-skills/supabase-postgres-best-practices');
    assert.ok(skill);
    await page.goto(`${base}/skills/${skill.id}`, { waitUntil: 'networkidle' });
    await page.locator('.guide-content h2, .guide-content h3').first().waitFor();
    const related = page.locator('.related-row');
    const count = await related.count();
    assert.ok(count >= 1 && count <= 3, `expected 1-3 related skills, got ${count}`);
    const href = await related.first().getAttribute('href');
    assert.ok(href?.startsWith('/skills/') && href !== `/skills/${skill.id}`);
    await related.first().click();
    await waitUntil(async () =>
      page.url().endsWith(href) && (await page.locator('h1').innerText()) !== skill.name && (await page.locator('.guide-content').innerText()).length > 50,
      'related detail URL opens and renders the new skill',
    );
    assert.notEqual(await page.locator('h1').innerText(), skill.name);
    assert.ok((await page.locator('.guide-content').innerText()).length > 50);
  });

  await test('switching to a related skill shows loading, never the previous guide under the new title', async () => {
    const skill = byId.get('supabase/agent-skills/supabase-postgres-best-practices');
    const related = byId.get('supabase/agent-skills/supabase');
    assert.ok(skill && related);
    await page.goto(`${base}/skills/${skill.id}`, { waitUntil: 'networkidle' });
    await page.locator('.guide-content h2, .guide-content h3').first().waitFor();
    const oldGuide = await page.locator('.guide-content').innerText();
    const guideRoute = /\/guides\/.+\.json/;
    await page.route(guideRoute, async (route) => {
      await sleep(600);
      await route.continue();
    });
    await page.locator('.related-row').filter({ hasText: 'supabase' }).first().click();
    await waitUntil(async () => (await page.locator('h1').innerText()) === 'supabase', 'related title renders');
    const duringLoad = await page.evaluate(() => ({
      loading: Boolean(document.querySelector('.guide-loading')),
      guideText: document.querySelector('.guide-content')?.textContent ?? '',
    }));
    assert.equal(duringLoad.loading, true);
    assert.notEqual(duringLoad.guideText.trim(), oldGuide.trim());
    assert.ok(!duringLoad.guideText.includes(oldGuide.trim().slice(0, 80)));
    await page.locator('.guide-content h2, .guide-content h3').first().waitFor();
    await page.unroute(guideRoute);
    assert.ok((await page.locator('.guide-content').innerText()).length > 50);
  });

  await test('theme toggle is accessible and persists across reload', async () => {
    await page.goto(`${base}/`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Switch to dark mode' }).click();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    await page.reload({ waitUntil: 'networkidle' });
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    assert.equal(await page.getByRole('button', { name: 'Switch to light mode' }).count(), 1);
    const colors = await page.evaluate(() => ({
      bg: getComputedStyle(document.querySelector('.sheet')).backgroundColor,
      text: getComputedStyle(document.body).color,
    }));
    assert.notEqual(colors.bg, 'rgb(255, 255, 255)');
    await page.getByRole('button', { name: 'Switch to light mode' }).click();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
  });

  await test('guide loading and error states are real, and retry recovers', async () => {
    const skill = byId.get('anthropics/skills/frontend-design');
    let stage = 'invalid';
    const guideRoute = /\/guides\/.+\.json/;
    await page.route(guideRoute, async (route) => {
      if (stage === 'invalid') {
        stage = 'slow';
        await route.fulfill({ status: 200, contentType: 'application/json', body: '{"guides":null}' });
      } else if (stage === 'slow') {
        await sleep(450);
        await route.continue();
      } else {
        await route.continue();
      }
    });
    await page.goto(`${base}/skills/${skill.id}`, { waitUntil: 'domcontentloaded' });
    await page.locator('.guide-error').waitFor();
    assert.match(await page.locator('.guide-error').innerText(), /could not be loaded/i);
    await page.getByRole('button', { name: 'Retry loading guide' }).click();
    await page.locator('.guide-loading').waitFor({ state: 'visible' });
    await page.locator('.guide-content h2, .guide-content h3').first().waitFor();
    await page.unroute(guideRoute);
    assert.ok((await page.locator('.guide-content').innerText()).length > 300);
  });

  await test('unknown routes and unknown skills explain themselves and link back', async () => {
    await page.goto(`${base}/nonsense`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('h1').innerText(), 'This page is not in the atlas.');
    await page.goto(`${base}/skills/not/a-real-skill`, { waitUntil: 'networkidle' });
    assert.equal(await page.locator('h1').innerText(), 'That skill is not in this edition of the atlas.');
    await page.getByRole('link', { name: 'Back to all skills' }).click();
    await waitUntil(async () => new URL(page.url()).pathname === '/' && (await page.locator('h1').innerText()) === 'All skills', 'back-to-catalog link returns home and renders the catalog');
  });

  await desktopContext.close();

  const mobileContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: 'light',
    isMobile: true,
    hasTouch: true,
  });
  await mobileContext.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  const mobile = await mobileContext.newPage();
  attachDiagnostics(mobile, 'mobile');

  await test('phone catalog has a folded navigation sheet, touch targets and no page overflow', async () => {
    await mobile.goto(`${base}/`, { waitUntil: 'networkidle' });
    await mobile.locator('.skill-row').first().waitFor();
    const state = await mobile.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      menuDisplay: getComputedStyle(document.querySelector('.mobile-menu-button')).display,
      sidebarDisplay: getComputedStyle(document.querySelector('.sidebar')).display,
      topSearchDisplay: getComputedStyle(document.querySelector('.global-search--topbar')).display,
    }));
    assert.ok(state.scrollWidth <= state.clientWidth + 1, `mobile overflow: ${state.scrollWidth} > ${state.clientWidth}`);
    assert.notEqual(state.menuDisplay, 'none');
    assert.equal(state.sidebarDisplay, 'none');
    assert.equal(state.topSearchDisplay, 'none');
    assert.equal(await mobile.locator('.global-search--inline').isVisible(), true);
    const minTouch = await mobile.evaluate(() =>
      Math.min(
        ...[...document.querySelectorAll('.row-icon-button, .mobile-menu-button, .category-chip')]
          .filter((element) => element.getBoundingClientRect().width > 0)
          .map((element) => Math.min(element.getBoundingClientRect().width, element.getBoundingClientRect().height)),
      ),
    );
    assert.ok(minTouch >= 39.5, `small touch target found: ${minTouch}px`);
    const firstRowTop = await mobile.locator('.skill-row').first().evaluate((el) => el.getBoundingClientRect().top);
    assert.ok(firstRowTop < 844 * 0.6, `first row starts too low: ${firstRowTop}px`);
  });

  await test('phone search, drawer navigation, category filter and Escape close work', async () => {
    const inlineInput = mobile.locator('.global-search--inline input');
    await inlineInput.fill('testing');
    await waitUntil(async () => mobile.url().includes('q=testing'), 'mobile search updates URL');
    await waitUntil(async () => (await mobile.locator('.skill-row').count()) > 0, 'mobile search returns results');
    await inlineInput.fill('');
    await waitUntil(async () => !mobile.url().includes('q='), 'mobile clear removes query');
    await mobile.getByLabel('Filter by territory').selectOption('cloud-devops');
    await waitUntil(async () =>
      mobile.url().includes('category=cloud-devops') &&
      (await mobile.locator('h1').innerText()) === 'Cloud & DevOps',
      'phone territory selector filters the catalog',
    );
    await mobile.getByLabel('Filter by territory').selectOption('');
    await waitUntil(async () =>
      !mobile.url().includes('category=') &&
      (await mobile.locator('h1').innerText()) === 'All skills',
      'phone territory selector resets the catalog',
    );
    await mobile.getByRole('button', { name: 'Open navigation' }).click();
    const dialog = mobile.getByRole('dialog', { name: 'Browse Skill Atlas' });
    await dialog.waitFor();
    assert.equal(await dialog.locator('.nav-item--category').count(), 9);
    await mobile.keyboard.press('Escape');
    await mobile.waitForFunction(() => !document.querySelector('[role="dialog"]'));
    await mobile.getByRole('button', { name: 'Open navigation' }).click();
    await mobile.getByRole('dialog').locator('.nav-item--category').filter({ hasText: 'Cloud & DevOps' }).click();
    await waitUntil(async () =>
      mobile.url().includes('category=cloud-devops') &&
      (await mobile.locator('h1').innerText()) === 'Cloud & DevOps',
      'drawer category updates URL and renders category',
    );
    await waitUntil(async () => await mobile.locator('[role="dialog"]').count() === 0, 'drawer closes after navigation');
    assert.equal(await mobile.locator('h1').innerText(), 'Cloud & DevOps');
  });

  await test('phone detail has no overflow, puts the install slip before the guide, and copies', async () => {
    const skill = byId.get('anthropics/skills/frontend-design');
    await mobile.goto(`${base}/skills/${skill.id}`, { waitUntil: 'networkidle' });
    await mobile.locator('.guide-content h2, .guide-content h3').first().waitFor();
    const layout = await mobile.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      slipTop: document.querySelector('.install-slip').getBoundingClientRect().top + window.scrollY,
      guideTop: document.querySelector('.guide-panel').getBoundingClientRect().top + window.scrollY,
    }));
    assert.ok(layout.scrollWidth <= layout.clientWidth + 1, `mobile detail overflow: ${layout.scrollWidth} > ${layout.clientWidth}`);
    assert.ok(layout.slipTop < layout.guideTop, 'install slip should come before the long guide on a phone');
    assert.ok((await mobile.locator('.guide-content').innerText()).length > 300);
    await mobile.getByRole('button', { name: 'Copy install command' }).click();
    await waitUntil(async () => (await mobile.locator('.copy-status').innerText()) === 'Install command copied.', 'mobile copy confirms');
    assert.equal(await mobile.evaluate(() => navigator.clipboard.readText()), skill.installCommand);
    await mobile.reload({ waitUntil: 'networkidle' });
    assert.equal(await mobile.locator('h1').innerText(), 'frontend-design');
    await mobile.getByRole('button', { name: 'Save skill: frontend-design' }).click();
    assert.equal(await mobile.getByRole('button', { name: 'Saved: remove frontend-design from saved skills' }).innerText(), 'Saved');
  });

  await test('a detail URL can be refreshed directly at 390px and a long guide table scrolls inside its frame', async () => {
    await mobile.goto(`${base}/skills/vercel-labs/agent-skills/vercel-react-best-practices`, { waitUntil: 'networkidle' });
    await mobile.locator('.guide-content table').waitFor();
    const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 1, `long-guide mobile page overflows horizontally by ${overflow}px`);
    assert.equal(await mobile.locator('h1').innerText(), 'vercel-react-best-practices');
    assert.ok((await mobile.locator('.guide-content table').count()) >= 1);
  });

  await mobileContext.close();
  assert.deepEqual(browserErrors, [], `Browser errors:\n${browserErrors.join('\n')}`);

  const passed = results.filter((result) => result.ok).length;
  console.log(`\n${passed}/${results.length} browser checks passed.`);
}

try {
  await main();
} catch (error) {
  console.error(`\nE2E failed: ${error.message}`);
  if (browserErrors.length > 0) console.error(`Browser diagnostics:\n${browserErrors.join('\n')}`);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server) await server.close().catch(() => {});
}
