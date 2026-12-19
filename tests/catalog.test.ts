import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import {
  createCatalogSearch,
  filterCatalog,
  formatCompact,
  formatUpdated,
  guideBucket,
  getSimilarSkills,
  validateCatalogQuery,
} from '../src/lib/catalog.ts';
import type { Catalog, CatalogQuery, SkillSummary } from '../src/types.ts';

const catalog = JSON.parse(
  readFileSync(new URL('../data/catalog-index.json', import.meta.url), 'utf8'),
) as Catalog;
const skills = catalog.skills;
const search = createCatalogSearch(skills);
const baseQuery: CatalogQuery = {
  query: '',
  category: '',
  tag: '',
  savedOnly: false,
  sort: 'installs',
};

function fixture(overrides: Partial<SkillSummary> & Pick<SkillSummary, 'id' | 'name'>): SkillSummary {
  return {
    description: '',
    source: 'acme/demo',
    owner: 'acme',
    repo: 'demo',
    skillId: overrides.name,
    path: 'skills/demo/SKILL.md',
    metadata: {},
    author: 'acme',
    category: 'engineering',
    categoryName: 'Engineering',
    categorySource: 'inferred',
    tags: [],
    tagOrigin: 'inferred',
    installCommand: 'npx skills add https://github.com/acme/demo --skill demo',
    installs: 0,
    installsDisplay: '0',
    stars: null,
    starsDisplay: '–',
    starsSource: 'unavailable',
    repoUpdatedAt: null,
    firstSeenAt: null,
    license: null,
    skillUrl: 'https://skills.sh/acme/demo/demo',
    repoUrl: 'https://github.com/acme/demo',
    signals: [],
    featuredRank: null,
    detailStatus: 'complete',
    ...overrides,
  };
}

test('real catalog covers the complete skills.sh listing', () => {
  assert.ok(skills.length >= 19000, `expected the full catalog, received ${skills.length}`);
  assert.equal(catalog.meta.selection.mode, 'full-sitemap');
  assert.equal(skills.length, catalog.meta.selection.listedSkills);
  assert.ok(new Set(skills.map((skill) => skill.source)).size >= 2000);
  assert.ok(skills.every((skill) => skill.installs >= 0 && skill.source.includes('/')));
  assert.ok(skills.every((skill) => skill.repoUrl.startsWith('https://github.com/')));
  assert.ok(skills.every((skill) => skill.installCommand.includes('https://github.com/')));
  assert.ok(catalog.categories.filter((category) => category.count > 0).length >= 8);
  assert.ok(skills.some((skill) => skill.installs > 100_000));
  assert.ok(skills.some((skill) => skill.tags.includes('testing')));
});

test('the metadata index has no guide payloads and every skill has a lazy guide shard entry', () => {
  assert.match(catalog.meta.guideVersion, /^[a-f0-9]{12}$/);
  assert.ok(skills.every((skill) => !('guide' in skill)));
  const guides = new Map<string, string>();
  for (let bucket = 0; bucket < 256; bucket++) {
    const hex = bucket.toString(16).padStart(2, '0');
    const guideUrl = new URL(`../public/guides/${catalog.meta.guideVersion}/${hex}.jsonz`, import.meta.url);
    if (!existsSync(guideUrl)) continue;
    const payload = JSON.parse(gunzipSync(readFileSync(guideUrl)).toString('utf8')) as { guides: Record<string, string> };
    for (const [id, guide] of Object.entries(payload.guides)) {
      assert.equal(typeof guide, 'string');
      assert.equal(guideBucket(id), hex);
      guides.set(id, guide);
    }
  }
  assert.equal(guides.size, skills.length);
  assert.ok(skills.every((skill) => guides.has(skill.id)));
  assert.ok([...guides.values()].filter((guide) => guide.trim().length > 0).length >= skills.length * 0.9);
  const sample = skills.find((skill) => skill.id === 'anthropics/skills/frontend-design');
  assert.ok(sample);
  assert.match(guides.get(sample.id) ?? '', /^# Frontend Design/m);
  assert.ok(existsSync(new URL('../public/catalog-index.jsonz', import.meta.url)));
  assert.deepEqual(
    JSON.parse(gunzipSync(readFileSync(new URL('../public/catalog-index.jsonz', import.meta.url))).toString('utf8')),
    catalog,
  );
});

test('search covers names, descriptions and tags with forgiving matching', () => {
  const react = search('react performance');
  assert.ok(react.some((skill) => skill.name === 'vercel-react-best-practices'));

  const testing = search('playwright testing');
  assert.ok(testing.some((skill) => skill.tags.includes('testing')));

  const typo = search('desgin');
  assert.ok(
    typo.some((skill) => skill.category === 'design-frontend' || skill.tags.includes('design')),
    'a single transposition should still reach design skills',
  );

  const tagOnly = search('seo');
  assert.ok(tagOnly.some((skill) => skill.tags.includes('seo') || skill.category === 'growth-content'));
});

test('category, tag and saved filters combine without losing URL-safe sort order', () => {
  const design = filterCatalog(skills, { ...baseQuery, category: 'design-frontend' }, new Set(), search);
  assert.ok(design.length > 5);
  assert.ok(design.every((skill) => skill.category === 'design-frontend'));
  assert.ok(design.every((skill, i) => i === 0 || design[i - 1]!.installs >= skill.installs));

  const tagged = filterCatalog(skills, { ...baseQuery, tag: 'react' }, new Set(), search);
  assert.ok(tagged.length > 0);
  assert.ok(tagged.every((skill) => skill.tags.includes('react')));

  const favorites = new Set([tagged[0]!.id]);
  const saved = filterCatalog(skills, { ...baseQuery, savedOnly: true, tag: 'react' }, favorites, search);
  assert.deepEqual(saved.map((skill) => skill.id), [tagged[0]!.id]);
  assert.equal(filterCatalog(skills, { ...baseQuery, savedOnly: true }, new Set(), search).length, 0);
});

test('search sorts by relevance when asked and otherwise uses the chosen field', () => {
  const byName = filterCatalog(skills, { ...baseQuery, sort: 'name' }, new Set(), search);
  assert.deepEqual(
    byName.slice(0, 8).map((skill) => skill.name),
    [...byName.slice(0, 8).map((skill) => skill.name)].sort((a, b) => a.localeCompare(b)),
  );

  const byStars = filterCatalog(skills, { ...baseQuery, sort: 'stars' }, new Set(), search);
  const withStars = byStars.filter((skill) => skill.stars !== null);
  assert.ok(withStars.every((skill, i) => i === 0 || withStars[i - 1]!.stars! >= skill.stars!));

  const byUpdated = filterCatalog(skills, { ...baseQuery, sort: 'updated' }, new Set(), search);
  const dated = byUpdated.filter((skill) => skill.repoUpdatedAt !== null);
  assert.ok(dated.every((skill, i) => i === 0 || Date.parse(dated[i - 1]!.repoUpdatedAt!) >= Date.parse(skill.repoUpdatedAt!)));

  const relevant = filterCatalog(skills, { ...baseQuery, query: 'vercel react', sort: 'relevance' }, new Set(), search);
  assert.ok(relevant.some((skill) => skill.name === 'vercel-react-best-practices'));
});

test('URL query validation drops unknown values and keeps valid shared state', () => {
  assert.deepEqual(
    validateCatalogQuery({ q: '  react  ', category: 'design-frontend', tag: 'React!', sort: 'stars', view: 'saved' }),
    { query: '  react  ', category: 'design-frontend', tag: 'react', savedOnly: true, sort: 'stars' },
  );
  const invalid = validateCatalogQuery({ q: null, category: 'bogus', sort: 'whatever', view: 'else' });
  assert.equal(invalid.category, '');
  assert.equal(invalid.sort, 'relevance');
  assert.equal(invalid.savedOnly, false);
});

test('similar skills exclude the current record and have a real relation', () => {
  const current = skills.find((skill) => skill.name === 'vercel-react-best-practices')!;
  const similar = getSimilarSkills(current, skills, 3);
  assert.ok(similar.length >= 1 && similar.length <= 3);
  assert.ok(similar.every((skill) => skill.id !== current.id));
  assert.ok(similar.some((skill) => skill.category === current.category || skill.tags.some((tag) => current.tags.includes(tag))));
  assert.deepEqual(getSimilarSkills(current, skills, 0), []);
});

test('display formatting is compact, stable and honest about missing dates', () => {
  assert.equal(formatCompact(999), '999');
  assert.equal(formatCompact(1_000), '1K');
  assert.equal(formatCompact(1_479_000), '1.5M');
  assert.equal(formatCompact(Number.NaN), '–');
  const now = new Date('2026-12-18T12:00:00Z');
  assert.equal(formatUpdated('2026-12-18T09:00:00Z', now), 'Today');
  assert.equal(formatUpdated('2026-12-17T09:00:00Z', now), 'Yesterday');
  assert.equal(formatUpdated('2026-12-08T09:00:00Z', now), '10 days ago');
  assert.equal(formatUpdated(null, now), '–');
  assert.equal(guideBucket('anthropics/skills/frontend-design'), guideBucket('anthropics/skills/frontend-design'));
  assert.match(guideBucket('find-skills'), /^[0-9a-f]{2}$/);
});

test('search is deterministic across repeated calls', () => {
  const first = search('typescript').map((skill) => skill.id);
  const second = search('typescript').map((skill) => skill.id);
  assert.deepEqual(first, second);
});

void fixture;
