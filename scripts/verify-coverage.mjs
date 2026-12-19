import { readFileSync } from 'node:fs';
import { fetchSitemapSkillIds } from './lib/skills-sh.ts';

const catalog = JSON.parse(readFileSync(new URL('../data/catalog-index.json', import.meta.url), 'utf8'));
const listed = await fetchSitemapSkillIds();
const catalogIds = new Set(catalog.skills.map((skill) => skill.id));
const listedIds = new Set(listed.ids);
const missing = listed.ids.filter((id) => !catalogIds.has(id));
const extra = catalog.skills.map((skill) => skill.id).filter((id) => !listedIds.has(id));

console.log(
  `Skill Atlas coverage: ${catalogIds.size.toLocaleString('en-US')} in catalog / ${listed.ids.length.toLocaleString('en-US')} listed in ${listed.sitemaps.length} live skill sitemaps.`,
);
console.log(`Missing from catalog: ${missing.length}; not currently listed (extra): ${extra.length}.`);
if (missing.length > 0) {
  console.log('First missing:', missing.slice(0, 12));
  process.exitCode = 1;
}
if (extra.length > 0) console.log('First extra:', extra.slice(0, 12));
if (missing.length === 0) console.log('Coverage check passed: every currently listed skill is present.');
