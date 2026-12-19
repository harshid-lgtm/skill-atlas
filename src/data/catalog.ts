import type { Catalog, CatalogMeta, SkillSummary } from '../types';
import { createCatalogSearch } from '../lib/catalog';
import { assetUrl } from '../lib/app-base';
import { readGzipJson } from '../lib/gzip';

const EMPTY_META: CatalogMeta = {
  schemaVersion: 1,
  generatedAt: '',
  guideVersion: '',
  sources: [],
  upstream: { repository: '', cliVersion: '', inspectedCommit: '' },
  counts: {
    skills: 0,
    repositories: 0,
    owners: 0,
    categories: 0,
    tags: 0,
    withDetails: 0,
    withGuide: 0,
    withGithubMetadata: 0,
  },
  selection: { mode: 'full-sitemap', listedSkills: 0, limit: null, githubRepositories: 0 },
  rateLimit: {
    requestsMade: 0,
    budget: 0,
    limited: false,
    reason: null,
    resetAt: null,
    cacheHits: 0,
    staleCacheUses: 0,
  },
  warnings: [],
};

export let catalog: Catalog = { meta: EMPTY_META, categories: [], skills: [] };
export let skills: SkillSummary[] = [];
export let skillsById: ReadonlyMap<string, SkillSummary> = new Map();
export let searchSkills: (query: string) => SkillSummary[] = () => [];
export let popularTags: { tag: string; count: number }[] = [];

function isCatalog(value: unknown): value is Catalog {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<Catalog>;
  return (
    Array.isArray(candidate.skills) &&
    Array.isArray(candidate.categories) &&
    Boolean(candidate.meta) &&
    typeof candidate.meta?.generatedAt === 'string' &&
    typeof candidate.meta?.guideVersion === 'string'
  );
}

export async function loadCatalog(): Promise<void> {
  const response = await fetch(assetUrl('catalog-index.jsonz'), { cache: 'no-store' });
  if (!response.ok) throw new Error(`Catalog request failed (${response.status}).`);
  const payload = await readGzipJson(response);
  if (!isCatalog(payload)) throw new Error('Catalog file was not in the expected format.');

  catalog = payload;
  skills = payload.skills;
  skillsById = new Map(skills.map((skill) => [skill.id, skill]));
  searchSkills = createCatalogSearch(skills);

  const tagCounts = new Map<string, number>();
  for (const skill of skills) {
    for (const tag of skill.tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
  }
  popularTags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([tag, count]) => ({ tag, count }));
}
