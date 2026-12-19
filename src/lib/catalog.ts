import MiniSearch from 'minisearch';
import type {
  CatalogQuery,
  CategoryId,
  SkillSummary,
  SortId,
} from '../types';

export const SORT_OPTIONS: readonly { id: SortId; label: string }[] = [
  { id: 'relevance', label: 'Best match' },
  { id: 'installs', label: 'Most installed' },
  { id: 'stars', label: 'Most starred' },
  { id: 'updated', label: 'Recently updated' },
  { id: 'name', label: 'Name A–Z' },
];

export function sortLabel(id: SortId): string {
  return SORT_OPTIONS.find((option) => option.id === id)?.label ?? 'Most installed';
}

export function normalizeQuery(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function createCatalogSearch(skills: readonly SkillSummary[]): (query: string) => SkillSummary[] {
  const index = new MiniSearch<SkillSummary>({
    idField: 'id',
    fields: ['name', 'description', 'tags'],
    extractField: (document, field) => {
      const value = document[field as keyof SkillSummary];
      return Array.isArray(value) ? value.join(' ') : String(value ?? '');
    },
  });
  index.addAll(skills);
  const byId = new Map(skills.map((skill) => [skill.id, skill]));
  const searchOptions = {
    prefix: true,
    fuzzy: (term: string) => (term.length >= 8 ? 0.3 : term.length >= 4 ? 0.25 : false),
    boost: { name: 4, tags: 3, description: 1.5 },
    boostDocument: (documentId: string) => {
      const installs = byId.get(documentId)?.installs ?? 0;
      return 1 + Math.min(1.1, Math.log10(1 + installs) / 6);
    },
  };
  return (query: string) => {
    const normalized = normalizeQuery(query);
    if (!normalized) return [...skills];
    return index
      .search(normalized, searchOptions)
      .map((result) => byId.get(result.id as string))
      .filter((skill): skill is SkillSummary => Boolean(skill));
  };
}

export function filterCatalog(
  skills: readonly SkillSummary[],
  query: CatalogQuery,
  favorites: ReadonlySet<string>,
  search: (term: string) => SkillSummary[],
): SkillSummary[] {
  let matches = query.query.trim() ? search(query.query) : [...skills];

  if (query.category) {
    matches = matches.filter((skill) => skill.category === query.category);
  }
  if (query.tag) {
    const tag = query.tag.toLowerCase();
    matches = matches.filter((skill) => skill.tags.includes(tag));
  }
  if (query.savedOnly) {
    matches = matches.filter((skill) => favorites.has(skill.id));
  }

  if (query.sort === 'relevance' && query.query.trim()) return matches;

  const byPopularity = (a: SkillSummary, b: SkillSummary) =>
    b.installs - a.installs || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

  return [...matches].sort((a, b) => {
    if (query.sort === 'installs' || query.sort === 'relevance') return byPopularity(a, b);
    if (query.sort === 'stars') {
      return (b.stars ?? -1) - (a.stars ?? -1) || byPopularity(a, b);
    }
    if (query.sort === 'updated') {
      const aDate = a.repoUpdatedAt ? Date.parse(a.repoUpdatedAt) : -1;
      const bDate = b.repoUpdatedAt ? Date.parse(b.repoUpdatedAt) : -1;
      return bDate - aDate || byPopularity(a, b);
    }
    return a.name.localeCompare(b.name) || byPopularity(a, b);
  });
}

export function validateCatalogQuery(raw: {
  q?: string | null;
  category?: string | null;
  tag?: string | null;
  sort?: string | null;
  view?: string | null;
}): CatalogQuery {
  const validSorts = new Set(SORT_OPTIONS.map((option) => option.id));
  const category = raw.category && isCategoryId(raw.category) ? raw.category : '';
  const sort = raw.sort && validSorts.has(raw.sort as SortId) ? (raw.sort as SortId) : 'relevance';
  return {
    query: (raw.q ?? '').slice(0, 120),
    category,
    tag: (raw.tag ?? '').trim().toLowerCase().replace(/[^a-z0-9+#.-]/g, '').slice(0, 32),
    savedOnly: raw.view === 'saved',
    sort,
  };
}

function isCategoryId(value: string): value is CategoryId {
  return [
    'design-frontend',
    'media-creative',
    'engineering',
    'testing-security',
    'data-backend',
    'cloud-devops',
    'ai-automation',
    'growth-content',
    'workflow-docs',
  ].includes(value);
}

function tokenSet(skill: SkillSummary): Set<string> {
  const text = `${skill.name.replace(/[-_]+/g, ' ')} ${skill.description}`.toLowerCase();
  const tokens = text
    .replace(/[^a-z0-9+#.]+/g, ' ')
    .split(/\s+/)
    .map((token) => token.replace(/^[.-]+|[.-]+$/g, ''))
    .filter((token) => token.length >= 3 && token !== 'the' && token !== 'and' && token !== 'for');
  return new Set(tokens);
}

export function getSimilarSkills(
  current: SkillSummary,
  skills: readonly SkillSummary[],
  limit = 3,
): SkillSummary[] {
  if (limit <= 0) return [];
  const currentTokens = tokenSet(current);
  const currentTags = new Set(current.tags);
  // Tag/category/owner scoring is cheap enough to run over 20k rows. Only the
  // strongest shortlist pays the tokenization cost for vocabulary overlap.
  const shortlist = skills
    .filter((skill) => skill.id !== current.id)
    .map((skill) => {
      let score = skill.category === current.category ? 1.5 : 0;
      score += skill.tags.filter((tag) => currentTags.has(tag)).length * 4;
      if (skill.owner === current.owner) score += 0.7;
      return { skill, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.skill.installs - a.skill.installs)
    .slice(0, 80);
  return shortlist
    .map(({ skill, score }) => {
      let refined = score;
      for (const token of tokenSet(skill)) if (currentTokens.has(token)) refined += 0.8;
      return { skill, score: refined };
    })
    .filter((entry) => entry.score >= 1.5)
    .sort((a, b) => b.score - a.score || b.skill.installs - a.skill.installs)
    .slice(0, limit)
    .map((entry) => entry.skill);
}

export function formatCompact(value: number): string {
  if (!Number.isFinite(value)) return '–';
  if (value >= 1_000_000) {
    const result = (value / 1_000_000).toFixed(1).replace(/\.0$/, '');
    return `${result}M`;
  }
  if (value >= 1_000) {
    const result = (value / 1_000).toFixed(1).replace(/\.0$/, '');
    return `${result}K`;
  }
  return value.toLocaleString('en-US');
}

export function formatUpdated(value: string | null, now = new Date()): string {
  if (!value) return '–';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '–';
  const days = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 86_400_000));
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days} days ago`;
  if (days < 365) {
    const months = Math.floor(days / 30);
    return `${months} month${months === 1 ? '' : 's'} ago`;
  }
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatLongDate(value: string | null): string {
  if (!value) return '–';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '–';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatCount(value: number): string {
  return value.toLocaleString('en-US');
}

/** Stable two-hex bucket for lazy guide shards; must stay in sync with ingestion. */
export function guideBucket(id: string): string {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index++) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) & 255).toString(16).padStart(2, '0'); // taste-skill-ignore numbering: two-hex shard key, not a display ordinal
}
