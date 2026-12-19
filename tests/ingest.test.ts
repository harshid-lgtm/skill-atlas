import assert from 'node:assert/strict';
import test from 'node:test';
import { getRepoMetadata, type GithubContext, type RepoMetadata } from '../scripts/lib/github.ts';
import { checkPublishSize, computeGuideVersion } from '../scripts/lib/publish.ts';
import { parseSkillDetailPage } from '../scripts/lib/skill-detail.ts';
import { parseSkillMarkdown } from '../scripts/lib/skill-file.ts';
import { parseCompactCount, parseSkillAnchors, parseSkillPage, selectSeeds, type SeedCandidate } from '../scripts/lib/skills-sh.ts';
import type { IngestRateLimit, SkillRecord } from '../src/types.ts';

const repo: RepoMetadata = {
  fullName: 'acme/demo',
  stars: 42,
  pushedAt: '2026-12-01T10:00:00Z',
  defaultBranch: 'main',
  description: 'Demo repository',
  license: 'MIT',
  htmlUrl: 'https://github.com/acme/demo',
  archived: false,
};

function state(budget = 50): IngestRateLimit {
  return {
    requestsMade: 0,
    budget,
    limited: false,
    reason: null,
    resetAt: null,
    cacheHits: 0,
    staleCacheUses: 0,
  };
}

function context(overrides: Partial<GithubContext> & Pick<GithubContext, 'fetchImpl'>): GithubContext {
  return {
    cache: { version: 1, repos: {} },
    state: state(),
    token: null,
    maxAgeMs: 3_600_000,
    now: Date.parse('2026-12-18T12:00:00Z'),
    ...overrides,
  };
}

test('compact counts and skills.sh detail metrics parse real page shapes', () => {
  assert.equal(parseCompactCount('1.0M'), 1_000_000);
  assert.equal(parseCompactCount('999.2K'), 999_200);
  assert.equal(parseCompactCount('44'), 44);
  assert.equal(parseCompactCount('nonsense'), null);

  const html = `<html><body>
    <a href="/vercel-labs/agent-skills/vercel-react-best-practices">skill</a>
    <a href="/topic/react">not a skill</a>
    <div>Installs</div><div>1.0M</div><div>Weekly installs: 23,623</div>
    <div>GitHub Stars</div><div>36.1K</div><div>First Seen</div><div>Jan 19, 2026</div>
  </body></html>`;
  assert.deepEqual(parseSkillAnchors(html), ['vercel-labs/agent-skills/vercel-react-best-practices']);
  assert.deepEqual(parseSkillPage(html), {
    installs: 1_000_000,
    installsDisplay: '1.0M',
    stars: 36_100,
    starsDisplay: '36.1K',
    firstSeenAt: '2026-01-19T00:00:00.000Z',
  });
});

test('SKILL.md parsing requires the upstream name and description fields', () => {
  const parsed = parseSkillMarkdown(`---
name: example-skill
description: >
  A real description
  split over lines.
license: MIT
metadata:
  author: Example Author
  version: "1.2.3"
---

# Example

Follow the guide.
`);
  assert.ok(parsed);
  assert.equal(parsed.name, 'example-skill');
  assert.equal(parsed.description, 'A real description split over lines.');
  assert.equal(parsed.license, 'MIT');
  assert.equal(parsed.metadata.author, 'Example Author');
  assert.equal(parsed.guide, '# Example\n\nFollow the guide.');
  assert.equal(parseSkillMarkdown('---\nname: missing-description\n---\nbody'), null);
  assert.equal(parseSkillMarkdown('no frontmatter'), null);
});

test('seed selection honors limits and keeps per-repository breadth', () => {
  const candidates: SeedCandidate[] = Array.from({ length: 30 }, (_, index) => ({
    id: `acme/repo-${index % 4}/skill-${index}`,
    owner: 'acme',
    repo: `repo-${index % 4}`,
    source: `acme/repo-${index % 4}`,
    skillId: `skill-${index}`,
    homeRank: index < 20 ? index + 1 : null,
    signals: [index % 2 ? 'Trending' : 'Popular'],
  }));
  const selected = selectSeeds(candidates, 11, 3, 4);
  assert.equal(selected.length, 11);
  assert.ok(new Set(selected.map((candidate) => candidate.source)).size <= 3);
  assert.ok([...new Set(selected.map((candidate) => candidate.source))].every((source) => selected.filter((candidate) => candidate.source === source).length <= 4));
});

test('fresh cached GitHub metadata avoids any request', async () => {
  let calls = 0;
  const ctx = context({
    cache: { version: 1, repos: { 'acme/demo': { fetchedAt: '2026-12-18T11:30:00Z', data: repo } } },
    fetchImpl: (async () => {
      calls++;
      throw new Error('should not fetch');
    }) as typeof fetch,
  });
  const result = await getRepoMetadata('acme/demo', ctx);
  assert.equal(result.freshness, 'fresh-cache');
  assert.equal(result.metadata?.stars, 42);
  assert.equal(calls, 0);
  assert.equal(ctx.state.requestsMade, 0);
  assert.equal(ctx.state.cacheHits, 1);
});

test('GitHub 403 or quota exhaustion disables later calls and keeps stale cache explicitly stale', async () => {
  let calls = 0;
  const ctx = context({
    cache: { version: 1, repos: { 'acme/cached': { fetchedAt: '2026-12-01T00:00:00Z', data: repo } } },
    maxAgeMs: 1000,
    fetchImpl: (async () => {
      calls++;
      return new Response('rate limit', {
        status: 403,
        headers: { 'x-ratelimit-reset': '1790000000' },
      });
    }) as typeof fetch,
  });
  const limited = await getRepoMetadata('acme/new', ctx);
  assert.equal(limited.freshness, 'unavailable');
  assert.equal(ctx.state.limited, true);
  assert.equal(ctx.state.requestsMade, 1);
  assert.ok(ctx.state.resetAt);

  const fallback = await getRepoMetadata('acme/cached', ctx);
  assert.equal(fallback.freshness, 'stale-cache');
  assert.equal(fallback.metadata?.stars, 42);
  assert.equal(ctx.state.staleCacheUses, 1);
  assert.equal(calls, 1, 'the fetch closure must not run after the quota is exhausted');
});

test('remaining=0 on a successful response still turns off future API requests', async () => {
  let calls = 0;
  const ctx = context({
    maxAgeMs: 0,
    fetchImpl: (async () => {
      calls++;
      return new Response(JSON.stringify({
        full_name: 'acme/demo',
        stargazers_count: 77,
        pushed_at: '2026-12-17T08:00:00Z',
        default_branch: 'main',
        html_url: 'https://github.com/acme/demo',
        archived: false,
      }), {
        status: 200,
        headers: { 'content-type': 'application/json', 'x-ratelimit-remaining': '0' },
      });
    }) as typeof fetch,
  });
  const first = await getRepoMetadata('acme/demo', ctx);
  assert.equal(first.freshness, 'github');
  assert.equal(first.metadata?.stars, 77);
  assert.equal(ctx.state.limited, true);
  const second = await getRepoMetadata('acme/other', ctx);
  assert.equal(second.freshness, 'unavailable');
  assert.equal(calls, 1);
});

test('the per-run request budget is a hard cap even when the API would allow more', async () => {
  let calls = 0;
  const ctx = context({
    state: state(1),
    fetchImpl: (async () => {
      calls++;
      return new Response(JSON.stringify({ stargazers_count: 1 }), { status: 200 });
    }) as typeof fetch,
  });
  await getRepoMetadata('acme/one', ctx);
  const second = await getRepoMetadata('acme/two', ctx);
  assert.equal(second.freshness, 'unavailable');
  assert.equal(ctx.state.requestsMade, 1);
  assert.equal(calls, 1);
  assert.match(ctx.state.reason ?? '', /budget of 1/i);
});

test('publish size guard rejects a collapsed refresh but allows normal drift', () => {
  const defaults = { previousSkillCount: 20000 };
  const collapsed = checkPublishSize({ ...defaults, nextSkillCount: 200 });
  assert.equal(collapsed.allowed, false);
  assert.match(collapsed.reason ?? '', /existing catalog was left unchanged/i);
  assert.equal(checkPublishSize({ ...defaults, nextSkillCount: 19850 }).allowed, true);
  assert.equal(checkPublishSize({ ...defaults, nextSkillCount: 0 }).allowed, false);
  assert.equal(
    checkPublishSize({ ...defaults, previousSkillCount: 12, nextSkillCount: 5 }).allowed,
    true,
  );
});

test('guide snapshot version is content-addressed and order-independent', () => {
  const makeRecord = (id: string, guide: string, path: string | null = null): SkillRecord =>
    ({ id, guide, path }) as SkillRecord;
  const records = [
    makeRecord('acme/demo/one', '# One'),
    makeRecord('acme/demo/two', '# Two', 'skills/two/SKILL.md'),
  ];
  const first = computeGuideVersion(records);
  const reordered = computeGuideVersion([...records].reverse());
  assert.match(first, /^[a-f0-9]{12}$/);
  assert.equal(first, reordered);
  const changed = [makeRecord('acme/demo/one', '# One\nnew line'), records[1]!];
  assert.notEqual(first, computeGuideVersion(changed));
});

test('detail-page parser reads full JSON-LD metadata, metrics, inline preview and referenced remainder', () => {
  const rest = '<p>Rest of the guide.</p><ul><li>Step one</li></ul>';
  const restLength = Buffer.byteLength(rest, 'utf8').toString(16);
  const flight =
    `1:["$","$L3d",null,{"previewHtml":${JSON.stringify('<h1>Example Skill</h1><p>Opening guide.</p>')},"restHtml":"$cd"}]` +
    `\ncd:T${restLength},${rest}\nab:${JSON.stringify({ ignored: true })}`;
  const html = `<!doctype html><html><head>
    <meta name="description" content="Short fallback description">
    <script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'example-skill',
      description: 'The full description of the example skill with every sentence kept.',
      interactionStatistic: { '@type': 'InstallAction', userInteractionCount: 1_234_567 },
    })}</script></head><body>
    <div><span>GitHub Stars</span></div><div><svg></svg><span>12.3K</span></div>
    <div><div><span>First Seen</span></div><div>Jan 19, 2026</div></div>
    <script>self.__next_f.push([1,${JSON.stringify(flight)}])</script>
    </body></html>`;
  const parsed = parseSkillDetailPage(html, 'acme/demo/example-skill');
  assert.equal(parsed.ok, true);
  assert.equal(parsed.name, 'example-skill');
  assert.equal(parsed.description, 'The full description of the example skill with every sentence kept.');
  assert.equal(parsed.installs, 1_234_567);
  assert.equal(parsed.installsDisplay, '1.2M');
  assert.equal(parsed.stars, 12_300);
  assert.equal(parsed.firstSeenAt, '2026-01-19T00:00:00.000Z');
  assert.match(parsed.guide, /^# Example Skill/m);
  assert.match(parsed.guide, /Opening guide\./);
  assert.match(parsed.guide, /Rest of the guide\./);
  assert.match(parsed.guide, /- +Step one/);
});

test('detail-page parser reports incomplete external pages instead of inventing records', () => {
  const parsed = parseSkillDetailPage('<html><body>Not a skill page</body></html>', 'acme/demo/missing');
  assert.equal(parsed.ok, false);
  assert.equal(parsed.installs, null);
  assert.equal(parsed.description, '');
  assert.match(parsed.error ?? '', /not available|missing/i);
});
