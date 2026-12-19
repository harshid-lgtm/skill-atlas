import type { IngestRateLimit } from '../../src/types';

export interface RepoMetadata {
  fullName: string;
  stars: number;
  pushedAt: string | null;
  defaultBranch: string;
  description: string | null;
  license: string | null;
  htmlUrl: string;
  archived: boolean;
}

export interface CachedRepo {
  fetchedAt: string;
  data: RepoMetadata;
}

export interface RepoCache {
  version: 1;
  repos: Record<string, CachedRepo>;
}

export interface GithubContext {
  cache: RepoCache;
  state: IngestRateLimit;
  token: string | null;
  maxAgeMs: number;
  now: number;
  fetchImpl?: typeof fetch;
}

export type RepoMetadataFreshness = 'fresh-cache' | 'github' | 'stale-cache' | 'unavailable';

export interface RepoMetadataResult {
  metadata: RepoMetadata | null;
  freshness: RepoMetadataFreshness;
}

function emptyCache(): RepoCache {
  return { version: 1, repos: {} };
}

export function normalizeRepoCache(value: unknown): RepoCache {
  if (!value || typeof value !== 'object') return emptyCache();
  const raw = value as Partial<RepoCache>;
  if (raw.version !== 1 || !raw.repos || typeof raw.repos !== 'object') return emptyCache();
  return { version: 1, repos: raw.repos as Record<string, CachedRepo> };
}

function resetAtFrom(response: Response): string | null {
  const reset = Number(response.headers.get('x-ratelimit-reset'));
  return Number.isFinite(reset) && reset > 0 ? new Date(reset * 1000).toISOString() : null;
}

function parseGithubRepo(payload: unknown, fallbackSource: string): RepoMetadata | null {
  if (!payload || typeof payload !== 'object') return null;
  const data = payload as Record<string, unknown>;
  if (typeof data.stargazers_count !== 'number') return null;
  const license =
    data.license && typeof data.license === 'object'
      ? ((data.license as Record<string, unknown>).spdx_id as string | undefined) ?? null
      : null;
  return {
    fullName: typeof data.full_name === 'string' ? data.full_name : fallbackSource,
    stars: data.stargazers_count,
    pushedAt: typeof data.pushed_at === 'string' ? data.pushed_at : null,
    defaultBranch: typeof data.default_branch === 'string' ? data.default_branch : 'main',
    description: typeof data.description === 'string' ? data.description : null,
    license: license === 'NOASSERTION' ? null : license,
    htmlUrl: typeof data.html_url === 'string' ? data.html_url : `https://github.com/${fallbackSource}`,
    archived: data.archived === true,
  };
}

/**
 * Reads GitHub repository metadata with a persistent cache and a hard request budget.
 * A 403/429 or exhausted remaining quota turns off further API calls for this run; cached
 * values are reused with an explicit stale marker, and the caller can fall back to skills.sh.
 */
export async function getRepoMetadata(
  source: string,
  context: GithubContext,
): Promise<RepoMetadataResult> {
  const cached = context.cache.repos[source];
  const cachedAge = cached ? context.now - Date.parse(cached.fetchedAt) : Number.POSITIVE_INFINITY;
  if (cached && cachedAge >= 0 && cachedAge < context.maxAgeMs) {
    context.state.cacheHits++;
    return { metadata: cached.data, freshness: 'fresh-cache' };
  }

  const staleResult = (): RepoMetadataResult => {
    if (!cached) return { metadata: null, freshness: 'unavailable' };
    context.state.staleCacheUses++;
    return { metadata: cached.data, freshness: 'stale-cache' };
  };

  if (context.state.limited || context.state.requestsMade >= context.state.budget) {
    if (!context.state.limited && context.state.requestsMade >= context.state.budget) {
      context.state.limited = true;
      context.state.reason = `Per-run GitHub request budget of ${context.state.budget} reached.`;
    }
    return staleResult();
  }

  context.state.requestsMade++;
  const fetchImpl = context.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(`https://api.github.com/repos/${source}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'skill-atlas-ingest/1.0',
        ...(context.token ? { Authorization: `Bearer ${context.token}` } : {}),
      },
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return staleResult();
  }

  if (response.status === 403 || response.status === 429) {
    context.state.limited = true;
    context.state.resetAt = resetAtFrom(response);
    context.state.reason = `GitHub API returned ${response.status}; remaining repositories use cached or skills.sh metadata.`;
    return staleResult();
  }

  if (!response.ok) {
    return staleResult();
  }

  let metadata: RepoMetadata | null = null;
  try {
    metadata = parseGithubRepo(await response.json(), source);
  } catch {
    metadata = null;
  }
  if (!metadata) return staleResult();

  context.cache.repos[source] = { fetchedAt: new Date(context.now).toISOString(), data: metadata };

  const remainingHeader = response.headers.get('x-ratelimit-remaining');
  const remaining = remainingHeader === null ? Number.NaN : Number(remainingHeader);
  if (Number.isFinite(remaining) && remaining <= 0) {
    context.state.limited = true;
    context.state.resetAt = resetAtFrom(response);
    context.state.reason = 'GitHub API quota exhausted; remaining repositories use cached or skills.sh metadata.';
  }
  return { metadata, freshness: 'github' };
}
