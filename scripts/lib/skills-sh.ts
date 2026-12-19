import { load } from 'cheerio';
import { errorMessage, fetchText, mapLimit } from './http.ts';

export const SKILLS_SH_ORIGIN = 'https://www.skills.sh';

const RESERVED_OWNERS = new Set([
  'about', 'agent', 'agents', 'api', 'audits', 'blog', 'contact', 'docs', 'internal', 'package',
  'privacy', 'rankings', 'search', 'site', 'terms', 'topic', 'topics', 'trending', 'hot', 'picks',
  'official', '_next',
]);

const TOPICS = [
  ['react', 'React'],
  ['nextjs', 'Next.js'],
  ['design', 'Design'],
  ['mobile', 'Mobile'],
  ['agent-workflows', 'Agent workflows'],
  ['databases', 'Databases'],
  ['testing', 'Testing'],
  ['marketing', 'Marketing'],
] as const;

export interface SeedCandidate {
  id: string;
  owner: string;
  repo: string;
  source: string;
  skillId: string;
  homeRank: number | null;
  signals: string[];
}

export interface SourceInfo {
  url: string;
  label: string;
  candidates: number;
  ok: boolean;
  error?: string;
}

export interface SeedResult {
  candidates: SeedCandidate[];
  sources: SourceInfo[];
  warnings: string[];
}

export interface SkillPageStats {
  installs: number | null;
  installsDisplay: string;
  stars: number | null;
  starsDisplay: string;
  firstSeenAt: string | null;
}

const SKILL_PATH = /^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/?$/;

export function parseCompactCount(value: string): number | null {
  const match = value.trim().replaceAll(',', '').match(/^([\d.]+)\s*([KMB])?$/i);
  if (!match) return null;
  const number = Number(match[1]);
  if (!Number.isFinite(number)) return null;
  const multiplier = { k: 1_000, m: 1_000_000, b: 1_000_000_000 }[match[2]?.toLowerCase() ?? ''];
  return Math.round(number * (multiplier ?? 1));
}

export function parseSkillAnchors(html: string): string[] {
  const $ = load(html);
  const ids: string[] = [];
  const seen = new Set<string>();
  $('a[href]').each((_, element) => {
    const href = $(element).attr('href');
    if (!href) return;
    const match = href.match(SKILL_PATH);
    if (!match || RESERVED_OWNERS.has(match[1]!.toLowerCase())) return;
    const id = `${match[1]}/${match[2]}/${match[3]}`;
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  });
  return ids;
}

export function parseHomeLeaderboard(html: string): string[] {
  const $ = load(html);
  const ids: string[] = [];
  const seen = new Set<string>();
  $('a[class*="group grid"]').each((_, element) => {
    const href = $(element).attr('href');
    const match = href?.match(SKILL_PATH);
    if (!match || RESERVED_OWNERS.has(match[1]!.toLowerCase())) return;
    const id = `${match[1]}/${match[2]}/${match[3]}`;
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  });
  return ids;
}

export function parseSkillPage(html: string): SkillPageStats {
  const $ = load(html);
  const text = $('body').text().replace(/\s+/g, ' ').trim();
  // Cheerio joins adjacent block-level values without spaces, so labels and values are separated by \s*.
  const installsMatch = text.match(/Installs\s*([\d.,]+[KMB]?)(?=Repository|Weekly|GitHub|$)/i);
  const starsMatch = text.match(/GitHub Stars\s*([\d.,]+[KMB]?)/i);
  const seenMatch = text.match(/First Seen\s*([A-Z][a-z]{2,8}\s+\d{1,2},\s+\d{4})/);
  const installsDisplay = installsMatch?.[1]?.replace(/\s+/g, '') ?? '';
  const starsDisplay = starsMatch?.[1]?.replace(/\s+/g, '') ?? '';
  let firstSeenAt: string | null = null;
  if (seenMatch?.[1]) {
    const parsed = new Date(`${seenMatch[1]} UTC`);
    if (!Number.isNaN(parsed.getTime())) firstSeenAt = parsed.toISOString();
  }
  return {
    installs: installsDisplay ? parseCompactCount(installsDisplay) : null,
    installsDisplay: installsDisplay || '–',
    stars: starsDisplay ? parseCompactCount(starsDisplay) : null,
    starsDisplay: starsDisplay || '–',
    firstSeenAt,
  };
}

function candidateFromId(id: string, signals: Set<string>, homeRank: number | null): SeedCandidate {
  const [owner, repo, skillId] = id.split('/') as [string, string, string];
  return {
    id,
    owner,
    repo,
    source: `${owner}/${repo}`,
    skillId,
    homeRank,
    signals: [...signals],
  };
}

export async function fetchSeeds(): Promise<SeedResult> {
  const pages = [
    { url: `${SKILLS_SH_ORIGIN}/`, label: 'Popular', home: true },
    { url: `${SKILLS_SH_ORIGIN}/trending`, label: 'Trending', home: false },
    { url: `${SKILLS_SH_ORIGIN}/hot`, label: 'Hot', home: false },
    ...TOPICS.map(([slug, name]) => ({
      url: `${SKILLS_SH_ORIGIN}/topic/${slug}`,
      label: `Topic: ${name}`,
      home: false,
    })),
  ];

  const responses = await mapLimit(pages, 4, async (page) => {
    try {
      return { page, html: await fetchText(page.url, {}, 2, 25_000) };
    } catch (error) {
      return { page, html: null, error: errorMessage(error) };
    }
  });

  const signalsByCandidate = new Map<string, Set<string>>();
  const homeRanks = new Map<string, number>();
  const sources: SourceInfo[] = [];
  const warnings: string[] = [];

  for (const response of responses) {
    if (response.html === null) {
      const message = `Could not fetch ${response.page.url}: ${response.error}`;
      warnings.push(message);
      sources.push({
        url: response.page.url,
        label: response.page.label,
        candidates: 0,
        ok: false,
        error: response.error,
      });
      continue;
    }
    const ids = parseSkillAnchors(response.html);
    const leaderboard = response.page.home ? parseHomeLeaderboard(response.html) : [];
    leaderboard.forEach((id, index) => {
      if (!homeRanks.has(id)) homeRanks.set(id, index + 1);
    });
    for (const id of ids) {
      let signals = signalsByCandidate.get(id);
      if (!signals) signalsByCandidate.set(id, (signals = new Set()));
      signals.add(response.page.label);
    }
    sources.push({
      url: response.page.url,
      label: response.page.label,
      candidates: ids.length,
      ok: true,
    });
  }

  if (signalsByCandidate.size === 0) {
    throw new Error('No real skill seeds were found on skills.sh; check network access and try again.');
  }

  const candidates = [...signalsByCandidate.entries()].map(([id, signals]) =>
    candidateFromId(id, signals, homeRanks.get(id) ?? null),
  );
  return { candidates, sources, warnings };
}

function candidatePriority(candidate: SeedCandidate): number {
  let score = candidate.homeRank ? 20_000 - candidate.homeRank * 10 : 100;
  if (candidate.signals.includes('Trending')) score += 700;
  if (candidate.signals.includes('Hot')) score += 350;
  score += candidate.signals.filter((signal) => signal.startsWith('Topic:')).length * 160;
  return score;
}

export function selectSeeds(
  candidates: readonly SeedCandidate[],
  maxSkills: number,
  maxRepositories: number,
  perRepositoryCap = 12,
): SeedCandidate[] {
  const repos = new Map<string, { source: string; score: number; count: number }>();
  for (const candidate of candidates) {
    const entry = repos.get(candidate.source) ?? { source: candidate.source, score: 0, count: 0 };
    entry.score = Math.max(entry.score, candidatePriority(candidate)) + 35;
    entry.count++;
    repos.set(candidate.source, entry);
  }
  const chosenRepos = new Set(
    [...repos.values()]
      .sort((a, b) => b.score - a.score || a.source.localeCompare(b.source))
      .slice(0, maxRepositories)
      .map((entry) => entry.source),
  );
  const grouped = new Map<string, SeedCandidate[]>();
  for (const candidate of candidates) {
    if (!chosenRepos.has(candidate.source)) continue;
    const list = grouped.get(candidate.source) ?? [];
    list.push(candidate);
    grouped.set(candidate.source, list);
  }
  const chosen: SeedCandidate[] = [];
  for (const list of grouped.values()) {
    list.sort((a, b) => candidatePriority(b) - candidatePriority(a) || a.id.localeCompare(b.id));
    chosen.push(...list.slice(0, perRepositoryCap));
  }
  return chosen
    .sort((a, b) => candidatePriority(b) - candidatePriority(a) || a.id.localeCompare(b.id))
    .slice(0, maxSkills);
}

export async function fetchSkillPageStats(id: string): Promise<SkillPageStats> {
  const html = await fetchText(`${SKILLS_SH_ORIGIN}/${id}`, {}, 2, 25_000);
  const stats = parseSkillPage(html);
  if (stats.installs === null) {
    throw new Error(`The skills.sh page for ${id} did not expose its install count.`);
  }
  return stats;
}

export interface SitemapSkillList {
  ids: string[];
  sitemaps: string[];
}

function decodeXmlText(value: string): string {
  return value
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .trim();
}

/**
 * The skills.sh sitemap index is the authoritative listing used for full
 * coverage. Every listed skill sitemap must load; a partial listing is never
 * treated as the whole directory.
 */
export async function fetchSitemapSkillIds(): Promise<SitemapSkillList> {
  const indexUrl = `${SKILLS_SH_ORIGIN}/sitemap.xml`;
  const indexXml = await fetchText(indexUrl, {}, 2, 30_000);
  let sitemaps = [...indexXml.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => decodeXmlText(match[1]!))
    .filter((url) => /\/sitemap-skills-\d+\.xml(?:$|\?)/.test(url));
  if (sitemaps.length === 0) {
    sitemaps = [1, 2].map((number) => `${SKILLS_SH_ORIGIN}/sitemap-skills-${number}.xml`);
  }

  const loaded = await mapLimit(sitemaps, 3, async (url) => {
    try {
      const xml = await fetchText(url, {}, 2, 30_000);
      return { url, xml, error: null as string | null };
    } catch (error) {
      return { url, xml: '', error: errorMessage(error) };
    }
  });
  const failed = loaded.filter((entry) => entry.error);
  if (failed.length > 0) {
    throw new Error(`Could not load every skill sitemap: ${failed.map((entry) => `${entry.url} (${entry.error})`).join('; ')}`);
  }

  const seen = new Set<string>();
  const ids: string[] = [];
  for (const entry of loaded) {
    for (const match of entry.xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      try {
        const path = new URL(decodeXmlText(match[1]!)).pathname.replace(/^\/+|\/+$/g, '');
        const segments = path.split('/');
        if (segments.length !== 3 || segments.some((segment) => !/^[A-Za-z0-9_.-]+$/.test(segment) || segment === '.' || segment === '..')) {
          continue;
        }
        if (!seen.has(path)) {
          seen.add(path);
          ids.push(path);
        }
      } catch {
        // Ignore malformed sitemap locations.
      }
    }
  }
  if (ids.length === 0) throw new Error('The skills.sh sitemaps contained no valid skill URLs.');
  return { ids, sitemaps };
}
