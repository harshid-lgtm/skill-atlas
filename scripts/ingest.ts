import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { appendFile, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import type {
  Catalog,
  CatalogMeta,
  IngestRateLimit,
  SkillRecord,
  SkillSummary,
} from '../src/types.ts';
import { formatCompact, guideBucket } from '../src/lib/catalog.ts';
import { CATEGORIES, categorize, deriveTags, getCategory } from '../src/lib/taxonomy.ts';
import { errorMessage, fetchResponse, mapLimit } from './lib/http.ts';
import {
  getRepoMetadata,
  normalizeRepoCache,
  type GithubContext,
  type RepoCache,
  type RepoMetadataFreshness,
} from './lib/github.ts';
import { checkPublishSize, computeGuideVersion, DEFAULT_MIN_PUBLISH_RATIO } from './lib/publish.ts';
import { parseSkillDetailPage, type ParsedSkillDetail } from './lib/skill-detail.ts';
import { fetchSitemapSkillIds } from './lib/skills-sh.ts';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DATA_DIR = join(PROJECT_ROOT, 'data');
const PUBLIC_DIR = join(PROJECT_ROOT, 'public');
const CACHE_DIR = join(DATA_DIR, 'cache');
const CATALOG_DATA_PATH = join(DATA_DIR, 'catalog-index.json');
// `.jsonz` is our own gzip-JSON suffix. Generic `.gz` static servers add a
// Content-Encoding header, which would make fetch decompress it automatically.
const CATALOG_PUBLIC_PATH = join(PUBLIC_DIR, 'catalog-index.jsonz');
const REPORT_PATH = join(DATA_DIR, 'ingest-report.json');
const REPO_CACHE_PATH = join(CACHE_DIR, 'github-repos.json');
const DETAIL_CACHE_PATH = join(CACHE_DIR, 'skill-details.jsonl');
const LEGACY_FULL_CATALOG_PATH = join(DATA_DIR, 'catalog.json');
const GUIDES_DIR = join(PUBLIC_DIR, 'guides');
const SKILLS_SH_ORIGIN = 'https://www.skills.sh';
const CACHE_FLUSH_EVERY = 100;
// Some valid skill pages ship very large rendered guides (one observed page is
// 3.29 MB with a 340k-character guide). Allow up to 16 MiB before refusing.
const MAX_DETAIL_BYTES = 16 * 1024 * 1024;

interface IngestArgs {
  limit: number | null;
  concurrency: number;
  refreshDetails: boolean;
  detailCacheHours: number;
  refreshRepos: boolean;
  repoCacheHours: number;
  maxGithubRequests: number | null;
  githubRepos: number;
  help: boolean;
}

interface DetailEntry extends ParsedSkillDetail {
  fetchedAt: string;
}

function positiveInteger(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return parsed;
}

function nonNegativeNumber(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${name} must be zero or a positive number.`);
  }
  return parsed;
}

function readArgs(): IngestArgs {
  const { values } = parseArgs({
    options: {
      limit: { type: 'string' },
      concurrency: { type: 'string' },
      'refresh-details': { type: 'boolean', default: false },
      'detail-cache-hours': { type: 'string' },
      'refresh-repos': { type: 'boolean', default: false },
      'repo-cache-hours': { type: 'string' },
      'max-github-requests': { type: 'string' },
      'github-repos': { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
    allowPositionals: false,
  });
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
  const defaultBudget = token ? 100 : 50;
  const concurrency = positiveInteger(
    values.concurrency ?? process.env.DETAIL_CONCURRENCY,
    12,
    '--concurrency',
  );
  if (concurrency > 32) throw new Error('--concurrency must be 32 or less.');
  return {
    limit: values.limit !== undefined ? positiveInteger(values.limit, 0, '--limit') : null,
    concurrency,
    refreshDetails: values['refresh-details'] === true,
    detailCacheHours: nonNegativeNumber(
      values['detail-cache-hours'] ?? process.env.DETAIL_CACHE_HOURS,
      24,
      '--detail-cache-hours',
    ),
    refreshRepos: values['refresh-repos'] === true,
    repoCacheHours: nonNegativeNumber(
      values['repo-cache-hours'] ?? process.env.REPO_CACHE_HOURS,
      24,
      '--repo-cache-hours',
    ),
    maxGithubRequests: values['max-github-requests']
      ? positiveInteger(values['max-github-requests'], defaultBudget, '--max-github-requests')
      : null,
    githubRepos: nonNegativeNumber(
      values['github-repos'] ?? process.env.GITHUB_REPOS,
      48,
      '--github-repos',
    ),
    help: values.help === true,
  };
}

function printHelp(): void {
  console.log(`Skill Atlas full-catalog ingestion

Usage: npm run ingest -- [options]

Default: every skill listed by the skills.sh skill sitemaps.

Options:
  --limit <n>                 Fetch/check only the first n listed skills; warm cache, never publish
  --concurrency <n>           Parallel detail-page requests, 1-32 (default 12)
  --refresh-details           Ignore fresh detail cache entries and re-fetch pages
  --detail-cache-hours <n>    Max age of cached detail pages (default 24; 0 disables fresh hits)
  --github-repos <n>          Top repositories to enrich with GitHub metadata (default 48)
  --refresh-repos             Ignore fresh GitHub metadata cache entries
  --repo-cache-hours <n>      Max cache age before re-fetching GitHub metadata (default 24)
  --max-github-requests <n>   Hard cap for GitHub API calls this run
  --help                      Show this message

Environment:
  GITHUB_TOKEN or GH_TOKEN    Optional; raises the GitHub metadata budget
  DETAIL_CONCURRENCY          Same as --concurrency
  DETAIL_CACHE_HOURS          Same as --detail-cache-hours
  GITHUB_REPOS                Same as --github-repos
  REPO_CACHE_HOURS            Same as --repo-cache-hours
  MIN_PUBLISH_RATIO           Minimum new/previous skill-count ratio (default 0.70)
`);
}

async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as unknown;
  } catch {
    return null;
  }
}

async function atomicWrite(path: string, value: unknown): Promise<void> {
  await mkdir(resolve(path, '..'), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(temporary, path);
}

async function readOptionalBuffer(path: string): Promise<Buffer | null> {
  try {
    return await readFile(path);
  } catch {
    return null;
  }
}

function readUpstream(): CatalogMeta['upstream'] {
  const upstreamDir = resolve(PROJECT_ROOT, '..', 'skills-cli-upstream');
  let cliVersion = '1.11.0';
  let inspectedCommit = '97dc068369c333513f644050f39315cb745d73d4';
  try {
    const manifestPath = join(upstreamDir, 'package.json');
    if (existsSync(manifestPath)) {
      const raw = JSON.parse(readFileSync(manifestPath, 'utf8')) as { version?: string };
      if (raw.version) cliVersion = raw.version;
      inspectedCommit = execFileSync('git', ['-C', upstreamDir, 'rev-parse', 'HEAD'], {
        encoding: 'utf8',
      }).trim();
    }
  } catch {
    // The catalog remains self-contained when the reference clone is not beside it.
  }
  return { repository: 'https://github.com/vercel-labs/skills', cliVersion, inspectedCommit };
}

async function loadDetailCache(): Promise<{ entries: Map<string, DetailEntry>; raw: string }> {
  let raw = '';
  try {
    raw = await readFile(DETAIL_CACHE_PATH, 'utf8');
  } catch {
    return { entries: new Map(), raw: '' };
  }
  const entries = new Map<string, DetailEntry>();
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line) as DetailEntry;
      if (entry && typeof entry.id === 'string' && typeof entry.guide === 'string' && typeof entry.fetchedAt === 'string') {
        entries.set(entry.id, entry);
      }
    } catch {
      // Skip a corrupt line; a later refresh will fetch the missing page again.
    }
  }
  return { entries, raw };
}

function minimalDetail(id: string): ParsedSkillDetail {
  return {
    id,
    ok: false,
    name: '',
    description: '',
    guide: '',
    installs: null,
    installsDisplay: '–',
    stars: null,
    starsDisplay: '–',
    firstSeenAt: null,
    error: 'Detail page unavailable.',
  };
}

async function fetchSkillDetail(id: string): Promise<ParsedSkillDetail> {
  const response = await fetchResponse(
    `${SKILLS_SH_ORIGIN}/${id}`,
    { headers: { Accept: 'text/html' } },
    2,
    25_000,
  );
  const html = await response.text();
  if (html.length > MAX_DETAIL_BYTES) {
    throw new Error(`detail page was larger than ${MAX_DETAIL_BYTES} bytes`);
  }
  const parsed = parseSkillDetailPage(html, id);
  if (!parsed.ok) throw new Error(parsed.error ?? 'detail page did not contain complete data');
  return parsed;
}

async function collectMissingDetails(
  ids: string[],
  cached: Map<string, DetailEntry>,
  args: IngestArgs,
  now: number,
): Promise<{
  details: Map<string, DetailEntry>;
  stats: {
    listed: number;
    freshCache: number;
    fetched: number;
    retried: number;
    staleFallback: number;
    unavailable: number;
    failed: Array<{ id: string; error: string }>;
  };
}> {
  const maxAgeMs = args.detailCacheHours * 3_600_000;
  const details = new Map<string, DetailEntry>();
  const toFetch: string[] = [];
  let freshCache = 0;
  for (const id of ids) {
    const entry = cached.get(id);
    if (entry && entry.ok && !args.refreshDetails && now - Date.parse(entry.fetchedAt) < maxAgeMs) {
      details.set(id, entry);
      freshCache++;
    } else {
      toFetch.push(id);
    }
  }
  console.log(
    `  ${ids.length.toLocaleString('en-US')} listed; ${freshCache.toLocaleString('en-US')} fresh cached detail pages; ${toFetch.length.toLocaleString('en-US')} to fetch.`,
  );

  const cacheDir = resolve(DETAIL_CACHE_PATH, '..');
  await mkdir(cacheDir, { recursive: true });
  if (cached.size > 0) {
    const raw = await readOptionalBuffer(DETAIL_CACHE_PATH);
    if (raw && raw.length > 0 && raw[raw.length - 1] !== 0x0a) {
      await appendFile(DETAIL_CACHE_PATH, '\n', 'utf8');
    }
  }
  let pendingLines: string[] = [];
  let appendQueue: Promise<void> = Promise.resolve();
  const flush = () => {
    if (pendingLines.length === 0) return appendQueue;
    const chunk = `${pendingLines.join('\n')}\n`;
    pendingLines = [];
    appendQueue = appendQueue.then(() => appendFile(DETAIL_CACHE_PATH, chunk, 'utf8'));
    return appendQueue;
  };

  const failures = new Map<string, string>();
  let processed = 0;
  let fetched = 0;
  const started = Date.now();
  let lastLog = 0;
  const noteProgress = (force = false) => {
    const nowMs = Date.now();
    if (!force && nowMs - lastLog < 5000) return;
    lastLog = nowMs;
    const elapsedSeconds = Math.max(1, (nowMs - started) / 1000);
    console.log(
      `  details ${processed.toLocaleString('en-US')}/${toFetch.length.toLocaleString('en-US')} · fetched ${fetched.toLocaleString('en-US')} · failed ${failures.size.toLocaleString('en-US')} · ${Math.round(processed / elapsedSeconds)}/s`,
    );
  };

  await mapLimit(toFetch, args.concurrency, async (id) => {
    try {
      const parsed = await fetchSkillDetail(id);
      const entry: DetailEntry = { ...parsed, fetchedAt: new Date().toISOString() };
      details.set(id, entry);
      fetched++;
      pendingLines.push(JSON.stringify(entry));
      if (pendingLines.length >= CACHE_FLUSH_EVERY) await flush();
    } catch (error) {
      failures.set(id, errorMessage(error));
    }
    processed++;
    noteProgress();
  });
  await flush();
  noteProgress(true);

  let retried = 0;
  if (failures.size > 0) {
    const retryIds = [...failures.keys()];
    console.log(`  Retrying ${retryIds.length.toLocaleString('en-US')} failed detail pages…`);
    for (const id of retryIds) failures.delete(id);
    await mapLimit(retryIds, Math.min(4, args.concurrency), async (id) => {
      try {
        const parsed = await fetchSkillDetail(id);
        const entry: DetailEntry = { ...parsed, fetchedAt: new Date().toISOString() };
        details.set(id, entry);
        fetched++;
        retried++;
        pendingLines.push(JSON.stringify(entry));
        if (pendingLines.length >= CACHE_FLUSH_EVERY) await flush();
      } catch (error) {
        failures.set(id, errorMessage(error));
      }
    });
    await flush();
  }

  let unavailable = 0;
  let staleFallback = 0;
  for (const id of ids) {
    if (details.has(id)) continue;
    const stale = cached.get(id);
    if (stale?.ok) {
      details.set(id, stale);
      staleFallback++;
    } else {
      unavailable++;
      details.set(id, { ...minimalDetail(id), fetchedAt: new Date().toISOString() });
    }
  }
  return {
    details,
    stats: {
      listed: ids.length,
      freshCache,
      fetched,
      retried,
      staleFallback,
      unavailable,
      failed: [...failures.entries()].map(([id, error]) => ({ id, error })),
    },
  };
}

function assertSafePathSegment(segment: string): void {
  if (!/^[A-Za-z0-9_.-]+$/.test(segment) || segment === '.' || segment === '..') {
    throw new Error(`Refusing to write a guide outside the guide snapshot: ${segment}`);
  }
}

async function writeGuideSnapshot(
  records: readonly SkillRecord[],
  guideVersion: string,
  reuseExisting: boolean,
): Promise<number> {
  const snapshotDir = join(GUIDES_DIR, guideVersion);
  if (reuseExisting && existsSync(snapshotDir)) {
    const existingShards = await countGuideShards(snapshotDir);
    if (existingShards > 0) return existingShards;
  }
  const stagingDir = join(GUIDES_DIR, `.staging-${guideVersion}-${process.pid}`);
  await rm(stagingDir, { recursive: true, force: true });
  const buckets = new Map<string, Record<string, string>>();
  for (const record of records) {
    assertSafePathSegment(record.owner);
    assertSafePathSegment(record.repo);
    assertSafePathSegment(record.skillId);
    const bucket = guideBucket(record.id);
    const guides = buckets.get(bucket) ?? {};
    guides[record.id] = record.guide;
    buckets.set(bucket, guides);
  }
  try {
    await mkdir(stagingDir, { recursive: true });
    await mapLimit([...buckets.entries()], 12, async ([bucket, guides]) => {
      await writeFile(join(stagingDir, `${bucket}.jsonz`), gzipSync(JSON.stringify({ guides })));
    });
    // A snapshot at a different content hash is not referenced by the live index.
    await rm(snapshotDir, { recursive: true, force: true });
    await rename(stagingDir, snapshotDir);
    return buckets.size;
  } catch (error) {
    await rm(stagingDir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

async function countGuideShards(directory: string): Promise<number> {
  try {
    return (await readdir(directory)).filter((name) => /^[0-9a-f]{2}\.jsonz$/.test(name)).length;
  } catch {
    return 0;
  }
}

async function cleanupOldGuideSnapshots(currentVersion: string): Promise<void> {
  for (const entry of await readdir(GUIDES_DIR, { withFileTypes: true })) {
    if (entry.name === currentVersion) continue;
    await rm(join(GUIDES_DIR, entry.name), { recursive: true, force: true });
  }
}

async function publishSnapshot(opts: {
  catalog: Catalog;
  report: unknown;
  records: readonly SkillRecord[];
  guideVersion: string;
  previousGuideVersion: string | null;
}): Promise<number> {
  const { catalog, report, records, guideVersion, previousGuideVersion } = opts;
  // Write guide bytes first, then data backups, then make the served index the commit marker.
  const catalogText = JSON.stringify(catalog);
  const entries = [
    { path: CATALOG_DATA_PATH, data: Buffer.from(catalogText, 'utf8') },
    { path: REPORT_PATH, data: Buffer.from(`${JSON.stringify(report, null, 2)}\n`, 'utf8') },
    { path: CATALOG_PUBLIC_PATH, data: gzipSync(catalogText) },
  ];
  const backups = new Map<string, Buffer | null>();
  const staged: Array<{ path: string; temp: string }> = [];
  let publicIndexCommitted = false;
  let shards = 0;
  try {
    shards = await writeGuideSnapshot(records, guideVersion, previousGuideVersion === guideVersion);
    for (const entry of entries) {
      backups.set(entry.path, await readOptionalBuffer(entry.path));
      await mkdir(resolve(entry.path, '..'), { recursive: true });
      const temp = `${entry.path}.${process.pid}.tmp`;
      await writeFile(temp, entry.data);
      staged.push({ path: entry.path, temp });
    }
    const applied: string[] = [];
    try {
      for (const entry of staged) {
        try {
          await rename(entry.temp, entry.path);
          applied.push(entry.path);
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          const original = entries.find((candidate) => candidate.path === entry.path);
          if (
            entry.path === CATALOG_PUBLIC_PATH &&
            original &&
            (code === 'EPERM' || code === 'EACCES' || code === 'EEXIST')
          ) {
            // Some Windows scanners/handles block replacing this published file
            // by rename even though writing it in place is allowed.
            applied.push(entry.path);
            await writeFile(entry.path, original.data);
            await rm(entry.temp, { force: true }).catch(() => {});
          } else {
            throw error;
          }
        }
        if (entry.path === CATALOG_PUBLIC_PATH) publicIndexCommitted = true;
      }
    } catch (error) {
      for (const path of applied.reverse()) {
        const backup = backups.get(path) ?? null;
        try {
          if (backup === null) await rm(path, { force: true });
          else await writeFile(path, backup);
        } catch {
          // Keep the original publish error; a future ingest repairs the snapshot.
        }
      }
      throw error;
    }
    if (previousGuideVersion !== guideVersion) {
      try {
        await cleanupOldGuideSnapshots(guideVersion);
      } catch (error) {
        console.warn(`Published, but could not remove old guide snapshots: ${errorMessage(error)}`);
      }
    }
    await rm(LEGACY_FULL_CATALOG_PATH, { force: true }).catch(() => {});
    await rm(join(PUBLIC_DIR, 'catalog-index.json'), { force: true }).catch(() => {});
    await rm(join(PUBLIC_DIR, 'catalog-index.json.gz'), { force: true }).catch(() => {});
    return shards;
  } catch (error) {
    if (!publicIndexCommitted && previousGuideVersion !== guideVersion) {
      await rm(join(GUIDES_DIR, guideVersion), { recursive: true, force: true }).catch(() => {});
    }
    throw error;
  } finally {
    for (const entry of staged) await rm(entry.temp, { force: true }).catch(() => {});
  }
}

interface PreviousCatalog {
  skills?: SkillSummary[];
  meta?: { guideVersion?: string };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

async function main(): Promise<void> {
  const args = readArgs();
  if (args.help) {
    printHelp();
    return;
  }
  const startedAt = new Date();
  const now = Date.now();
  console.log('Skill Atlas full-catalog ingestion');
  console.log('Reading skills.sh sitemaps…');
  const sitemap = await fetchSitemapSkillIds();
  const listedIds = args.limit ? sitemap.ids.slice(0, args.limit) : sitemap.ids;
  const limitedMode = args.limit !== null;
  console.log(
    `  ${sitemap.ids.length.toLocaleString('en-US')} unique listed skills in ${sitemap.sitemaps.length} skill sitemap(s); loading ${listedIds.length.toLocaleString('en-US')}.`,
  );

  const previousRaw = (await readJson(CATALOG_DATA_PATH)) as PreviousCatalog | null;
  const previousSkills = Array.isArray(previousRaw?.skills) ? previousRaw.skills : [];
  const previousById = new Map(previousSkills.map((skill) => [skill.id, skill]));
  const previousGuideVersion =
    typeof previousRaw?.meta?.guideVersion === 'string' && /^[a-f0-9]{12}$/.test(previousRaw.meta.guideVersion)
      ? previousRaw.meta.guideVersion
      : null;

  const cachedDetails = await loadDetailCache();
  const { details, stats: detailStats } = await collectMissingDetails(
    listedIds,
    cachedDetails.entries,
    args,
    now,
  );
  if (limitedMode) {
    console.log(
      `Limited run checked ${listedIds.length.toLocaleString('en-US')} listed skills. The live catalog, guide shards, report and GitHub cache were NOT changed; only detail-cache entries may have been added. Re-run without --limit to publish the full listing.`,
    );
    return;
  }

  // GitHub metadata is a best-effort enrichment for the most-installed repos.
  const repoScore = new Map<string, number>();
  for (const id of listedIds) {
    const source = id.split('/').slice(0, 2).join('/');
    const detail = details.get(id);
    const installs = detail?.installs ?? previousById.get(id)?.installs ?? 0;
    repoScore.set(source, (repoScore.get(source) ?? 0) + installs);
  }
  const topRepos = [...repoScore.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, args.githubRepos)
    .map(([source]) => source);
  const cache: RepoCache = normalizeRepoCache(await readJson(REPO_CACHE_PATH));
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || null;
  const rateLimit: IngestRateLimit = {
    requestsMade: 0,
    budget: args.maxGithubRequests ?? (token ? 100 : 50),
    limited: false,
    reason: null,
    resetAt: null,
    cacheHits: 0,
    staleCacheUses: 0,
  };
  const githubContext: GithubContext = {
    cache,
    state: rateLimit,
    token,
    maxAgeMs: args.refreshRepos ? 0 : args.repoCacheHours * 3_600_000,
    now,
  };
  const repoMetaResults = new Map<
    string,
    { metadata: import('./lib/github.ts').RepoMetadata | null; freshness: RepoMetadataFreshness }
  >();
  await mapLimit(topRepos, 3, async (source) => {
    repoMetaResults.set(source, await getRepoMetadata(source, githubContext));
  });
  await atomicWrite(REPO_CACHE_PATH, cache);
  if (rateLimit.limited) {
    console.log(`  GitHub metadata: ${rateLimit.reason ?? 'rate limit reached'} (${rateLimit.requestsMade} requests).`);
  }

  console.log('Building the full catalog…');
  const records: SkillRecord[] = [];
  for (const id of listedIds) {
    const [owner, repo, skillId] = id.split('/') as [string, string, string];
    const source = `${owner}/${repo}`;
    const detail = details.get(id);
    const previous = previousById.get(id);
    const repoResult = repoMetaResults.get(source);
    const repoData = repoResult?.metadata ?? null;
    const name = detail?.name?.trim() || previous?.name || skillId;
    const description = detail?.ok ? detail.description : '';
    const metadata = previous?.metadata ?? {};
    const hasGithubStars = repoData !== null;
    const stars = hasGithubStars ? repoData.stars : detail?.stars ?? previous?.stars ?? null;
    const starsDisplay = hasGithubStars
      ? formatCompact(repoData.stars)
      : detail?.stars != null
        ? detail.starsDisplay
        : previous?.starsDisplay ?? '–';
    const starsSource: SkillSummary['starsSource'] = hasGithubStars
      ? 'github'
      : detail?.stars != null
        ? 'skills.sh'
        : previous?.starsSource ?? 'unavailable';
    const category = categorize(name, description, metadata);
    const tags = deriveTags(name, description, metadata);
    const installs = detail?.installs ?? previous?.installs ?? 0;
    const installsDisplay =
      detail?.installs != null ? detail.installsDisplay : previous?.installsDisplay ?? '–';
    const commandSkillName = /^[A-Za-z0-9_.:@+-]+$/.test(name) ? name : skillId;
    records.push({
      id,
      name,
      description,
      guide: detail?.guide ?? '',
      source,
      owner,
      repo,
      skillId,
      path: previous?.path ?? null,
      metadata,
      author:
        typeof metadata.author === 'string' && metadata.author.trim()
          ? metadata.author.trim()
          : previous?.author ?? owner,
      category: category.category,
      categoryName: getCategory(category.category).name,
      categorySource: category.categorySource,
      tags: tags.tags,
      tagOrigin: tags.tagOrigin,
      installCommand: `npx skills add https://github.com/${source} --skill ${commandSkillName}`,
      installs,
      installsDisplay,
      stars,
      starsDisplay,
      starsSource,
      repoUpdatedAt: repoData?.pushedAt ?? previous?.repoUpdatedAt ?? null,
      firstSeenAt: detail?.firstSeenAt ?? previous?.firstSeenAt ?? null,
      license: previous?.license ?? repoData?.license ?? null,
      skillUrl: `${SKILLS_SH_ORIGIN}/${id}`,
      repoUrl: `https://github.com/${source}`,
      signals: [...new Set([...(previous?.signals ?? []), 'Sitemap'])],
      featuredRank: previous?.featuredRank ?? null,
      detailStatus: detail?.ok ? 'complete' : 'unavailable',
    });
  }

  records.sort((a, b) => b.installs - a.installs || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const previousSkillCount = previousSkills.length;
  const requestedRatio = process.env.MIN_PUBLISH_RATIO ? Number(process.env.MIN_PUBLISH_RATIO) : DEFAULT_MIN_PUBLISH_RATIO;
  const minPublishRatio =
    Number.isFinite(requestedRatio) && requestedRatio > 0 && requestedRatio <= 1
      ? requestedRatio
      : DEFAULT_MIN_PUBLISH_RATIO;
  const sizeCheck = checkPublishSize({
    previousSkillCount,
    nextSkillCount: records.length,
    minRatio: minPublishRatio,
  });
  if (!sizeCheck.allowed) {
    throw new Error(`${sizeCheck.reason ?? 'New snapshot was rejected by the publish guard.'}`);
  }

  const categories = CATEGORIES.map((category) => ({
    ...category,
    count: records.filter((record) => record.category === category.id).length,
  }));
  const uniqueWarnings = detailStats.unavailable
    ? [
        `${detailStats.unavailable} listed skill(s) had unavailable detail data and are included with limited metadata; see ingest-report.json.`,
      ]
    : [];
  const guideVersion = computeGuideVersion(records);
  const meta: CatalogMeta = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    guideVersion,
    sources: [SKILLS_SH_ORIGIN, 'https://www.skills.sh/sitemap.xml', ...sitemap.sitemaps],
    upstream: readUpstream(),
    counts: {
      skills: records.length,
      repositories: new Set(records.map((record) => record.source)).size,
      owners: new Set(records.map((record) => record.owner)).size,
      categories: categories.filter((category) => category.count > 0).length,
      tags: new Set(records.flatMap((record) => record.tags)).size,
      withDetails: records.filter((record) => record.detailStatus === 'complete').length,
      withGuide: records.filter((record) => record.guide.trim().length > 0).length,
      withGithubMetadata: records.filter((record) => record.repoUpdatedAt !== null).length,
    },
    selection: {
      mode: 'full-sitemap',
      listedSkills: sitemap.ids.length,
      limit: null,
      githubRepositories: topRepos.length,
    },
    rateLimit,
    warnings: uniqueWarnings,
  };
  const catalog: Catalog = {
    meta,
    categories,
    skills: records.map(({ guide: _guide, ...summary }) => summary),
  };
  const finishedAt = new Date();
  const report = {
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    mode: 'full-sitemap',
    guideVersion,
    sitemaps: {
      urls: sitemap.sitemaps,
      listedSkills: sitemap.ids.length,
      includedSkills: records.length,
      limit: null,
    },
    details: {
      ...detailStats,
      concurrency: args.concurrency,
      cacheHours: args.detailCacheHours,
      unavailableIds: records.filter((record) => record.detailStatus === 'unavailable').map((record) => record.id),
    },
    github: {
      repositoriesConsidered: topRepos.length,
      rateLimit,
      accounting: {
        github: [...repoMetaResults.values()].filter((result) => result.freshness === 'github').length,
        cached: [...repoMetaResults.values()].filter((result) => result.freshness === 'fresh-cache').length,
        staleCache: [...repoMetaResults.values()].filter((result) => result.freshness === 'stale-cache').length,
        unavailable: [...repoMetaResults.values()].filter((result) => result.freshness === 'unavailable').length,
      },
      repositories: topRepos.map((source) => ({
        source,
        freshness: repoMetaResults.get(source)?.freshness ?? 'unavailable',
      })),
    },
    skipped: detailStats.failed,
    warnings: uniqueWarnings,
    counts: meta.counts,
  };

  const shards = await publishSnapshot({
    catalog,
    report,
    records,
    guideVersion,
    previousGuideVersion,
  });

  console.log(
    `Catalogued ${records.length.toLocaleString('en-US')} skills from ${meta.counts.repositories.toLocaleString('en-US')} repositories across ${meta.counts.categories} categories.`,
  );
  console.log(
    `  Details: ${meta.counts.withDetails.toLocaleString('en-US')}; guides: ${meta.counts.withGuide.toLocaleString('en-US')} in ${shards} shards; GitHub-enriched skills: ${meta.counts.withGithubMetadata.toLocaleString('en-US')}.`,
  );
  console.log(
    `  Detail pages: cached ${detailStats.freshCache.toLocaleString('en-US')}; fetched ${detailStats.fetched.toLocaleString('en-US')}; retried ${detailStats.retried.toLocaleString('en-US')}; unavailable ${detailStats.unavailable.toLocaleString('en-US')}.`,
  );
  console.log(`  Wrote ${CATALOG_DATA_PATH}`);
  console.log(`  Wrote ${CATALOG_PUBLIC_PATH} and guide shards in public/guides/${guideVersion}`);
  if (detailStats.failed.length > 0) {
    console.log('  Unavailable detail pages:');
    for (const failure of detailStats.failed.slice(0, 8)) console.log(`   - ${failure.id}: ${failure.error}`);
    if (detailStats.failed.length > 8) console.log(`   … and ${detailStats.failed.length - 8} more in data/ingest-report.json`);
  }
  if (uniqueWarnings.length > 0) console.log(`  First warning: ${uniqueWarnings[0]}`);
}

main().catch((error) => {
  console.error(`Ingestion failed: ${errorMessage(error)}`);
  process.exitCode = 1;
});
