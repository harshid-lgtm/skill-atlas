export type CategoryId =
  | 'design-frontend'
  | 'media-creative'
  | 'engineering'
  | 'testing-security'
  | 'data-backend'
  | 'cloud-devops'
  | 'ai-automation'
  | 'growth-content'
  | 'workflow-docs';

export type CategorySource = 'metadata' | 'inferred';

export interface Category {
  id: CategoryId;
  name: string;
  description: string;
}

export interface CategorySummary extends Category {
  count: number;
}

export interface SkillMetadata {
  author?: string;
  version?: string;
  category?: string;
  tags?: string[];
  [key: string]: unknown;
}

export interface SkillSummary {
  /** Stable skills.sh slug: owner/repo/skill. */
  id: string;
  name: string;
  description: string;
  source: string;
  owner: string;
  repo: string;
  skillId: string;
  /** Repo-relative path when known from prior tree/frontmatter ingestion; null for web-only records. */
  path: string | null;
  metadata: SkillMetadata;
  author: string;
  category: CategoryId;
  categoryName: string;
  categorySource: CategorySource;
  tags: string[];
  tagOrigin: 'metadata' | 'inferred' | 'mixed';
  installCommand: string;
  installs: number;
  installsDisplay: string;
  stars: number | null;
  starsDisplay: string;
  starsSource: 'github' | 'skills.sh' | 'unavailable';
  repoUpdatedAt: string | null;
  firstSeenAt: string | null;
  license: string | null;
  skillUrl: string;
  repoUrl: string;
  signals: string[];
  featuredRank: number | null;
  /** complete means skills.sh description + install count were read; unavailable is a sitemap fallback. */
  detailStatus: 'complete' | 'unavailable';
}

export interface SkillRecord extends SkillSummary {
  /** Markdown body of the authoritative SKILL.md, with frontmatter removed. */
  guide: string;
}

export interface IngestRateLimit {
  requestsMade: number;
  budget: number;
  limited: boolean;
  reason: string | null;
  resetAt: string | null;
  cacheHits: number;
  staleCacheUses: number;
}

export interface CatalogMeta {
  schemaVersion: 1;
  generatedAt: string;
  /** Content hash of the guide snapshot used in lazy guide URLs. */
  guideVersion: string;
  sources: string[];
  upstream: {
    repository: string;
    cliVersion: string;
    inspectedCommit: string;
  };
  counts: {
    skills: number;
    repositories: number;
    owners: number;
    categories: number;
    tags: number;
    withDetails: number;
    withGuide: number;
    withGithubMetadata: number;
  };
  selection: {
    mode: 'full-sitemap' | 'limited';
    listedSkills: number;
    limit: number | null;
    githubRepositories: number;
  };
  rateLimit: IngestRateLimit;
  warnings: string[];
}

export interface Catalog {
  meta: CatalogMeta;
  categories: CategorySummary[];
  skills: SkillSummary[];
}

export type CatalogIndex = Catalog;

export type SortId = 'relevance' | 'installs' | 'stars' | 'updated' | 'name';

export interface CatalogQuery {
  query: string;
  category: CategoryId | '';
  tag: string;
  savedOnly: boolean;
  sort: SortId;
}
