# Skill Atlas

A searchable field guide to **every skill listed on [skills.sh](https://www.skills.sh/)**. Search by the job you need done, browse territories, read a skill's guide, save candidates, and leave with a copy-ready `npx skills` command.

**Live site:** [harshid-lgtm.github.io/skill-atlas](https://harshid-lgtm.github.io/skill-atlas/)  
**GitHub repository:** [harshid-lgtm/skill-atlas](https://github.com/harshid-lgtm/skill-atlas)

![Skill Atlas catalog on desktop](docs/screenshots/desktop-home.png)

The current bundled snapshot covers **20,000 of 20,000 sitemap-listed skills** across **2,246 repositories** and **1,818 owners**:

- **19,946** have complete skills.sh detail pages (full description, with the exact install count when the page exposes one)
- **19,078** have a rendered guide preview
- **54** dead or unavailable skills.sh detail pages are kept as sitemap-listed records with explicit limited metadata and links to the source
- **2,424** skills are additionally enriched with GitHub repository metadata for the top 48 repositories
- **9 categories** and **60 tags** are derived for browsing

No skill records are hand-authored or mocked.

## Run it

Prerequisite: **Node.js 22.20 or newer** and npm.

```bash
npm install
npm run dev          # http://127.0.0.1:5173
```

The repository already ships with the populated 20k catalog and guide shards, so `npm run dev` works immediately after install. To refresh the complete listing from live sources:

```bash
npm run ingest
```

Production build:

```bash
npm run build
npm run preview      # http://127.0.0.1:4173
```

The local build serves from `/`. The GitHub Pages project-site build uses the same app with `VITE_BASE_PATH=/skill-atlas/`, so links, assets, the catalog index, and lazy guide shards all resolve under the repository page:

```bash
VITE_BASE_PATH=/skill-atlas/ npm run build
VITE_BASE_PATH=/skill-atlas/ npm run preview   # http://127.0.0.1:4173/skill-atlas/
```

## Live on GitHub Pages

The site is deployed at **[https://harshid-lgtm.github.io/skill-atlas/](https://harshid-lgtm.github.io/skill-atlas/)**. Every push to `main` (and manual workflow dispatch) runs [the Pages workflow](.github/workflows/deploy-pages.yml):

1. Checkout `main`, install Node 24, and run `npm ci --ignore-scripts`.
2. Run `npm test` against the committed 20k catalog.
3. Run `VITE_BASE_PATH=/skill-atlas/ npm run build`.
4. Upload `dist/` with `actions/upload-pages-artifact` and deploy it to the `github-pages` environment with `actions/deploy-pages`.

The workflow has only `contents: read`, `pages: write`, and `id-token: write`, and uses the repository's GitHub Pages “GitHub Actions” build type.

Project-site details:

- `src/lib/app-base.ts` derives `BASE_PATH` and the React Router basename from Vite's `BASE_URL`; the catalog index and guide loader use the same base-aware `assetUrl()` helper.
- `scripts/postbuild-pages.mjs` checks that the built HTML references its JavaScript under the configured base, copies `index.html` to `404.html` for direct-link fallback on Pages, and writes `.nojekyll`.
- GitHub Pages serves `404.html` for a URL such as `/skill-atlas/skills/anthropics/skills/frontend-design`; the client router then reads the path and renders that skill guide.
- Local `npm run dev`, `npm run preview`, `npm test`, E2E, and axe still default to `/`. Set `VITE_BASE_PATH` only when building/previewing the GitHub Pages base.

The upstream CLI is pinned exactly in `devDependencies` as `skills@1.11.0`, so `npx skills --version` works inside this project. The inspected source is [vercel-labs/skills](https://github.com/vercel-labs/skills) at commit `97dc068369c333513f644050f39315cb745d73d4`.

## What a skill is in this ecosystem

These findings come from the upstream README, `docs/creating-skills.md`, `src/skills/discovery.ts`, `src/skills/frontmatter.ts`, `src/sources/search.ts`, and the install pipeline.

- A skill is a folder whose entry point is a case-insensitive `SKILL.md`, normally with exact casing. It has YAML frontmatter followed by Markdown instructions and can include supporting files, references, scripts, or assets.
- Upstream requires two non-empty string fields: `name` and `description`. The description says what the skill does and when an agent should use it.
- Optional frontmatter includes `metadata` (commonly `author` and `version`), `metadata.internal`, `license`, and agent-specific fields such as `allowed-tools`, `context`, or `compatibility`. Skill Atlas preserves the metadata, license, and author it can read, and the original upstream file path when known.
- The CLI discovers a root `SKILL.md`, standard containers such as `skills/`, `.agents/skills/`, `.claude/skills/`, and others documented upstream, catalog layouts up to three levels deep, plugin manifests under `.claude-plugin/`, and extra directories declared in `skills.sh.json`. It has a full-depth fallback; duplicate names are deduped by discovery order.
- Sources accepted by `skills add` include GitHub/GitLab/Azure repositories, Git URLs, local paths, well-known endpoints, direct `SKILL.md` or archive URLs, Notion packs, and packages synced from `package.json`. `skills.sh` is the public directory: its search API is what `skills find` calls, and its detail pages list each skill's source repository, install count, stars, first-seen date, and rendered guide.
- Installing is not executing the skill. The CLI fetches the source, selects the named skill, copies or links its folder into agent directories such as `.agents/skills/<name>` or `.claude/skills/<name>`, and records provenance in `skills-lock.json` (or the global lock). Project and global scope differ.

The install command shown for every skill in Skill Atlas is the format printed by skills.sh:

```bash
npx skills add https://github.com/<owner>/<repo> --skill <skill-name>
```

If a listing's display name contains spaces or characters that are unsafe in a shell argument, Skill Atlas uses the normalized slug (`skillId`) for `--skill`; the CLI matches it against the frontmatter name or folder name.

Skill Atlas reads and displays skills; it never runs ingest-time skill code or executes an install from the browser. Run commands in your terminal and review a skill before installing it.

## What is in the app

- **Instant full-catalog search** across skill names, descriptions, and tags. MiniSearch builds a token index in the browser with prefix matching, typo tolerance (`desgin` finds design skills), and a mild install-popularity boost. The complete 20k index is loaded and searched locally.
- **Nine browsable categories** with counts, usable as sidebar items, a compact phone territory selector, detail-page links, or shareable URL filters.
- **Sorting** by best match, most installed, most starred, recently updated, or name. Records without a GitHub push date sort after dated records.
- **50 skills per page** with shareable `?page=2` URLs and First / Previous / Next / Last controls, so all 20,000 skills are reachable.
- **Skill detail pages** with the rendered guide, repository and skills.sh links, author/publisher, installs, GitHub stars, repository push date when enriched, first-seen date, license, version when known, tags, optional guide path, and whether category/tags came from metadata or inference.
- **A copy-to-clipboard install command** on every result row and in the detail-page “install slip,” with visible and screen-reader confirmation.
- **Saved skills** in a browser-local list, with a dedicated Saved view and a real empty state.
- **Shareable URLs** for search, category, tag, saved view, sort, and page, for example:

  ```text
  /?q=react&category=design-frontend&sort=stars&page=2
  /?tag=testing
  /?view=saved
  /skills/anthropics/skills/frontend-design
  ```

- **Dark mode**, followed from the OS preference on first visit and remembered afterward.
- **Keyboard shortcuts:** `/` focuses search; `Escape` clears search, or closes the mobile navigation sheet.
- **Related skills**, shortlisted by shared tags/category/owner and reranked by vocabulary overlap.
- **Responsive navigation:** a tinted desktop sidebar becomes a full-height mobile drawer with focus handling and Escape-to-close. On phones the install slip appears before the long guide.
- **Honest states:** boot/loading and boot-error screens for the full index, loading placeholders for lazy guide shards, retryable guide-load errors, an explicit “guide preview not available” state, no-results suggestions, unsaved empty state, 404 pages, and a render error boundary.

### Screenshots

| Desktop detail | Phone detail |
| --- | --- |
| ![Skill detail with install slip](docs/screenshots/desktop-detail.png) | ![Phone detail with install slip](docs/screenshots/mobile-detail-install.png) |

| Dark desktop | Phone catalog |
| --- | --- |
| ![Skill Atlas catalog in dark mode](docs/screenshots/desktop-home-dark.png) | ![Skill Atlas catalog on a phone](docs/screenshots/mobile-home.png) |

The phone navigation drawer screenshot is in [docs/screenshots](docs/screenshots).

## Catalog data model

The app loads `public/catalog-index.jsonz` at boot. It is gzip-compressed JSON containing only metadata (no guide bodies). The canonical uncompressed copy for tests and tooling is `data/catalog-index.json`; both are produced from the same snapshot.

Guide bodies live in `public/guides/<guideVersion>/<bucket>.jsonz`. There are 256 FNV-1a buckets; each gzip-JSON shard maps skill IDs to Markdown guides. A detail page fetches only its bucket, including when that bucket is shared with other skills. The custom `.jsonz` suffix keeps generic static servers from adding a `Content-Encoding` header that would double-decompress the body.

| Field | Meaning |
| --- | --- |
| `id` | Stable skills.sh slug from the sitemap: `owner/repo/skill`. Used for routes, favorites, and guide shard keys. |
| `name` | Skill name from the skills.sh page's JSON-LD, falling back to a preserved prior name or the sitemap slug. |
| `description` | Full description from the detail page's `SoftwareApplication` JSON-LD. Empty only for unavailable detail pages. |
| `source`, `owner`, `repo`, `skillId` | Repository and identifier components. |
| `path` | Original upstream `SKILL.md` path when known from prior enrichment; otherwise `null`. |
| `installCommand` | `npx skills add https://github.com/<source> --skill <skillId-or-safe-name>`. |
| `installs`, `installsDisplay` | Exact install count from JSON-LD `interactionStatistic.userInteractionCount` when available; otherwise `0`/`—`. Display is compact (`1.3M`, `4.9M`). |
| `stars`, `starsDisplay`, `starsSource` | GitHub stars from enriched GitHub API metadata (`github`) or the skills.sh detail page (`skills.sh`); `unavailable` when neither has it. |
| `repoUpdatedAt` | GitHub repository `pushed_at` (last push to any branch), not a per-skill timestamp. Only GitHub-enriched repositories have it. |
| `firstSeenAt` | “First Seen” date on the skills.sh detail page when present. |
| `license` | Preserved frontmatter license or enriched GitHub license; otherwise `null`. |
| `metadata`, `author` | Preserved frontmatter metadata and author; defaults to the repository owner. |
| `category`, `categoryName`, `categorySource` | One of nine categories; `metadata` when an explicit category/alias exists, otherwise `inferred`. |
| `tags`, `tagOrigin` | Up to six normalized tags; merged from metadata tags/keywords and scored text inference. |
| `skillUrl`, `repoUrl` | Links back to the skills.sh detail page and GitHub repository. |
| `signals`, `featuredRank` | `Sitemap`, plus preserved earlier discovery signals/leaderboard rank where a skill was in the initial curated snapshot. |
| `detailStatus` | `complete` when a real description and install snapshot were read (install count may be displayed as `–` on the live page); `unavailable` for sitemap-listed pages that returned no usable skill detail. |

The catalog also carries `meta` (generation time, `guideVersion`, source/sitemap URLs, upstream commit/CLI version, counts, selection mode, the GitHub enrichment rate-limit record, warnings) and `categories` (id, name, description, count).

### Categories and tags

Categories are **not official skills.sh categories**. The listing pages do not supply a per-skill category field, so Skill Atlas uses frontmatter `metadata.category` when present where known, and otherwise infers a category from the name and description.

The fixed taxonomy is: Design & frontend, Media & creative, Engineering, Testing & security, Data & backend, Cloud & DevOps, AI & automation, Growth & content, and Workflow & docs. Inferred categories use weighted phrase rules in [src/lib/taxonomy.ts](src/lib/taxonomy.ts); each detail page shows whether its category/tags came from metadata or inference.

Tags come from frontmatter `tags`/`keywords` when preserved, then from a scored phrase dictionary. A tag in the skill name scores highest; description matches count only when repeated enough to describe the work. The fallback `general` appears only when nothing else can be supported. Treat inferred categories and tags as discovery aids, not upstream claims.

## Ingestion

`npm run ingest` runs [scripts/ingest.ts](scripts/ingest.ts) with Node's native TypeScript stripping. By default it ingests the **entire** skills.sh skill sitemap. The pipeline is resumable and safe to rerun.

### Pipeline

1. **Load every listed skill.** It fetches `https://www.skills.sh/sitemap.xml`, discovers all `sitemap-skills-*.xml` files, and requires every skill sitemap to load. It deduplicates three-segment skill URLs. The 2026-12-18 refresh found 20,000 skills in two sitemaps. It deliberately does not call `/api/` endpoints.
2. **Read every selected detail page.** With default concurrency 12, it fetches each `https://www.skills.sh/<owner>/<repo>/<skill>` page and parses:
   - the `SoftwareApplication` JSON-LD for the full description, display name, and exact install count,
   - the HTML metric labels for GitHub stars and First Seen,
   - the Next.js flight payload for `previewHtml` + `restHtml`, handles both inline strings and referenced text rows, and converts the complete rendered guide HTML to Markdown with Turndown.

   Detail pages are cached as append-only NDJSON in `data/cache/skill-details.jsonl` (24-hour freshness window by default). A run resumes from whatever pages were already completed. Failed pages get one retry pass; pages that still fail after retry reuse a previously cached valid detail if one exists, otherwise they become explicit `unavailable` records rather than being dropped, so sitemap coverage stays at 100%. The page-size guard is 16 MiB so unusually large but valid rendered guides are still read.
3. **Enrich the top repositories.** The 48 repositories with the highest summed installs are enriched through GitHub's repository API (stars, `pushed_at`, default branch, license) using a persistent cache and a hard request budget. A 403/429, a response with `x-ratelimit-remaining: 0`, or reaching the per-run budget stops further GitHub calls. Fresh cache is reused first, stale cache is reused and marked per repository in `data/ingest-report.json` under `github.repositories[].freshness`, and repositories without either fall back to skills.sh stars with `repoUpdatedAt: null`. Set `GITHUB_TOKEN` or `GH_TOKEN` for a higher optional budget.
4. **Preserve useful prior metadata.** If a skill ID existed in an earlier snapshot, fields such as the original frontmatter metadata, license, version, guide file path, prior signals/rank, and prior GitHub stars remain. The guide body itself is always refreshed from the latest skills.sh preview.
5. **Build the catalog.** It derives categories/tags for all records, normalizes counts, sorts by installs, and computes a content-addressed `guideVersion` from the guide bytes.
6. **Publish safely.** It writes a complete new guide snapshot under `public/guides/<guideVersion>/` as 256 gzip-JSON shards, stages the data index, report, and served gzip index, then commits the served `public/catalog-index.jsonz` last as the app's switchover marker. Normal publish errors roll back already-replaced files. Old guide snapshots are removed only after a successful commit. An in-place write fallback handles Windows file locks on the served index.
7. **Refuse a collapsed refresh.** Zero complete records fail; a full run below 70% of the previous skill count is rejected (`MIN_PUBLISH_RATIO` can override). An explicit `--limit n` never publishes: it is a cache-warming/check-only run, so it cannot shrink or drop anything from the live snapshot.

All 20,000 sitemap-listed IDs are included in the catalog. At the recorded refresh, 54 point to detail pages that reported the skill is unavailable/removed; they remain visible as limited records with working source links, install commands, and an explicit notice.

### Options and refresh behavior

```bash
npm run ingest                          # all sitemap skills; cached pages within TTL are reused
npm run ingest -- --refresh-details     # re-fetch every detail page (about 5 minutes at current scale)
npm run ingest -- --limit 30            # check only the first 30 and warm cache; never publishes
npm run ingest -- --concurrency 8       # parallel detail requests (1-32, default 12)
npm run ingest -- --detail-cache-hours 0
npm run ingest -- --github-repos 0      # skip new GitHub enrichment
npm run ingest -- --refresh-repos       # ignore fresh GitHub metadata cache
npm run ingest -- --max-github-requests 20
GITHUB_TOKEN=... npm run ingest
```

`DETAIL_CONCURRENCY`, `DETAIL_CACHE_HOURS`, `GITHUB_REPOS`, `REPO_CACHE_HOURS`, and `MIN_PUBLISH_RATIO` mirror the common options. A limited run only fetches/parses details and warms the detail cache; it does not touch the live catalog, guide shards, report, or GitHub cache. Rerun the default command to build and publish the full snapshot.

### Outputs

| File | Purpose |
| --- | --- |
| `data/catalog-index.json` | Canonical uncompressed metadata index (about 24.6 MB). Used by tests and the coverage verifier. |
| `public/catalog-index.jsonz` | Served gzip copy of the same index (about 4.8 MB); loaded by the app at boot. |
| `public/guides/<guideVersion>/<00..ff>.jsonz` | 256 gzip-JSON guide shards (about 74 MB compressed total); a detail page fetches only its bucket. |
| `data/ingest-report.json` | Sitemap/listing counts, guide version, detail fetch/cache/retry/unavailable stats, GitHub enrichment accounting per repository, skipped records, warnings, duration. |
| `data/cache/skill-details.jsonl` | Resumable append-only parsed detail cache (guides included). |
| `data/cache/github-repos.json` | GitHub repository metadata cache with fetch timestamps. |

### Coverage check

```bash
npm run verify:coverage
```

This fetches the live sitemap index again and compares every listed ID against `data/catalog-index.json`. It passed with **20,000 in catalog / 20,000 listed**, 0 missing and 0 not-currently-listed at the recorded refresh. If skills.sh adds or removes listings later, rerun `npm run ingest` and then this check.

## Project map

```text
skill-atlas/
├─ src/
│  ├─ pages/                 Catalog, skill detail, not found
│  ├─ components/            Shell, global search, skill row, logo, error boundary
│  ├─ lib/                   Taxonomy, MiniSearch, filters/sort/similarity, theme, favorites, copy, gzip, guide loader
│  ├─ data/catalog.ts        Async full-index loader (live exports + original search instance)
│  ├─ App.tsx, main.tsx, styles.css
├─ scripts/
│  ├─ ingest.ts + lib/       Sitemap/detail parser, GitHub cache/budget, publication, verification helpers
│  ├─ e2e.mjs                Playwright browser verification (desktop + phone)
│  ├─ a11y.mjs               axe-core WCAG audit
│  ├─ verify-coverage.mjs    Live sitemap ↔ catalog coverage reconciliation
│  └─ visual-audit.mjs       Screenshot capture and overflow/console checks
├─ tests/                    Node test runner unit/integration tests
├─ data/                     Metadata snapshot, report, caches
├─ public/                   Compressed metadata index and guide shards
├─ docs/screenshots/         Final UI screenshots
└─ README.md, DESIGN.md, PLAN.md
```

Stack: Vite 8, React 19, TypeScript, React Router, MiniSearch, react-markdown + remark-gfm, lucide-react, IBM Plex Sans/Mono bundled locally with `@fontsource`. Ingestion adds Turndown. Cheerio, yaml, and tar-stream remain as dev-only helpers/tests for earlier seed/archive parsing (the full catalog no longer downloads repository tarballs). Playwright-core, axe-core, and the upstream CLI are dev/verification tools.

Routes are client-side at `/`, `/skills/<owner>/<repo>/<skill>`, and `*`. Vite preview already serves the SPA fallback for direct URLs. On GitHub Pages the project base is `/skill-atlas/`; `scripts/postbuild-pages.mjs` writes `404.html` and `.nojekyll`, and `.github/workflows/deploy-pages.yml` builds and deploys on every push to `main`. For another static host, configure matching `VITE_BASE_PATH` and unknown-path rewrites or 404 fallback to `index.html`.

## Verification

Measured on Windows with Node 26.13.0 and npm 11.20.0:

| Command | Result |
| --- | --- |
| `npm test` | **27/27** tests pass: full-listing coverage, index/guide-shard integrity, MiniSearch relevance/typo behavior, filters/sort/similarity, taxonomy, detail-page parsing (JSON-LD, metrics, inline + referenced guides), publish guard/versioning, GitHub cache/rate-limit/budget behavior. |
| `npm run build` | TypeScript check and production build succeed. Initial JS is about 300 KB (96 KB gzip); detail Markdown rendering is lazy-loaded. |
| `npm run test:e2e` | **19/19** browser checks pass against the 20,000-skill production build at 1440 px and 390 px: full search/typo/URL state, categories, sort, tags, page navigation across 400 pages, favorites, duplicate-name-safe copy, detail metadata/guide/related/404, guide switching without stale content, theme persistence, guide loading/error/retry, mobile drawer/Escape, touch sizes, and overflow. |
| `npm run a11y` | **0 axe WCAG A/AA violations** across 8 states: home light/dark, home phone light/dark, detail desktop light/dark, detail phone, empty state. |
| `npm run verify:coverage` | **20,000 / 20,000 listed skills in catalog**, 0 missing, 0 extra. |
| GitHub Pages | [Live site](https://harshid-lgtm.github.io/skill-atlas/) deployed from `main` by [Actions run 50473509721](https://github.com/harshid-lgtm/skill-atlas/actions/runs/50473509721): build + deploy succeeded. Live Chrome check: 20,000-skill home, 50 rows, MiniSearch query `vercel react` returned 1,180 matches, client-side guide navigation loaded 6,283 chars, and a direct `/skill-atlas/skills/anthropics/skills/frontend-design` link rendered its 9,031-char guide with every asset under `/skill-atlas/`. |
| Design lint | `lint.mjs --app src index.html scripts` → **0 FAIL, 0 WARN**. |
| Design inspection | `inspect.mjs --app` on production home and a long detail page → **0 FAIL, 0 WARN** at 1440, 768, and 390 px. |
| Real upstream CLI | `npx skills --version` → `1.11.0`. The catalog's command pattern installed `frontend-design` from `anthropics/skills` and wrote `SKILL.md` + `skills-lock.json`. |
| Visual / performance audit | 11 final captures (desktop light/dark, tablet, phone, drawer, search, detail light/dark/phone/scrolled guide) had no console errors, page errors, or page-level horizontal overflow. Local full-index boot to first rows was about 3.0 s in headless Chrome; client search queries measured roughly 5–25 ms of index time. |
| Audit | `npm audit --omit=dev` reports **0** vulnerabilities. The full dev audit has **4 moderate** advisories in Cheerio's transitive CSS selector parser; ingestion feeds it fixed selectors over external pages, not user-controlled selectors. |

Run the automated checks yourself:

```bash
npm test
npm run build
npm run verify              # unit tests + build + browser E2E + axe audit
npm run verify:coverage     # live sitemap coverage check
npm run screenshots         # optional; start preview and set APP_URL=http://127.0.0.1:4173
```

Browser commands need a local Chrome or Edge. Set `CHROME_PATH` if it is not in a standard location. `test:e2e` and `a11y` start and close their own preview servers; `APP_URL` can point them at an already-running server instead.

### Manual smoke commands for the upstream CLI

```bash
npx skills --version
npx skills find react --owner vercel
npx skills add https://github.com/anthropics/skills --skill frontend-design -a universal --copy -y
```

The last command was run in a throwaway workspace directory and wrote `.agents/skills/frontend-design/SKILL.md` plus `skills-lock.json`.

## Limitations and assumptions

- **Full means the complete sitemap listing at refresh time.** The live directory can change after the snapshot; `verify:coverage` re-fetches the sitemaps to check the gap. The 20,000 count is the recorded 2026-12-18 listing.
- **54 dead listings have limited metadata.** They are still included because they are listed in the sitemap. Their title comes from the slug and their description/guide are absent with an explicit UI notice and source links.
- **922 listings have no rendered guide preview from skills.sh.** Of these, 868 have complete metadata and 54 are the unavailable listings above. Those detail pages show an explicit empty-guide state with links to the skill page and repository.
- **Guides are converted from skills.sh's rendered preview.** Turndown converts the HTML back to Markdown, which can normalize list spacing, collapse some HTML-only features, or omit relative images. The upstream `SKILL.md` remains authoritative; raw guide files are not fetched from GitHub for every repository at this scale.
- **Install counts are exact when JSON-LD exposes them; some live pages show `–`.** Such records have a dash display (or 0/— for unavailable records) and sort at the bottom by installs. Stars come from the skills.sh page unless GitHub enrichment succeeds.
- **GitHub enrichment covers only the top 48 repositories** by summed installs (2,424 skills in this snapshot) because unauthenticated GitHub API quota is small. Other records still have skills.sh stars where available, but no repository push date or license, so “Recently updated” ranks dated records only. Set `GITHUB_TOKEN` + `--github-repos` to enrich more.
- **Category/tag inference is heuristic.** Most listings have no frontmatter or directory category; the detail page states whether the category/tags came from metadata or inference.
- **No security verdict.** Skill Atlas renders guide Markdown as React elements (raw HTML is disabled) but does not scan skill scripts or mirror security audit verdicts. Installing gives an agent instructions and possibly executable files with your permissions; review before installing.
- **Full data is much larger than the earlier sample.** The index is 4.8 MB gzipped (24.6 MB raw), guide shards total about 74 MB gzipped, and first render builds the MiniSearch index in the browser; local headless boot to rows was about 3.0 s. Details and search remain fully local after load.
- **Local-only personalization.** Favorites and theme live in `localStorage`; there are no accounts or sync. Clearing site data clears favorites.
- **Live upstream pages can change.** The skills.sh HTML, JSON-LD, and flight formats are parsed from public pages. If markup changes affect a slice, the publish guard stops a collapsed snapshot; pages that still fail are marked unavailable or skipped by the report rather than invented. Relative guide links with an unknown repository path go to the repository root.
- **Static hosting needs SPA fallback.** Local `npm run dev` and `npm run preview` default to the root. GitHub Pages works through the included workflow, `/skill-atlas/` base, and `404.html` copy of the SPA shell. Another host needs the matching base and rewrite/404 rules for `/skills/*`.

## Ideas deliberately left out

- **Accounts and cloud-synced favorites:** browser-local saved skills solve the core job without auth, a database, or a backend.
- **In-browser install execution:** browsers cannot safely or directly install agent files; a copy-ready CLI command is honest and lets the user choose the agent.
- **Security scores:** a homegrown badge would imply a guarantee the catalog cannot verify.
- **A raw-GitHub mirror of every guide and script:** fetching every repository archive/guide file for 2,246 repositories would add hundreds of megabytes and substantial rate-limit work; the skills.sh preview covers 19,078 skills with full metadata for 19,946.
- **Ratings, submissions, and semantic embeddings:** these need moderation, identity, and a server; the local token + popularity search covers the catalog workflow now.

## Provenance

Skill instructions and repository files belong to their upstream authors. Metadata and rendered guides are collected from public skills.sh pages; GitHub repository metadata comes from the public GitHub API. Each record links to both. Skill Atlas is an independent catalog and is not affiliated with Vercel Labs or skills.sh. The upstream CLI is MIT licensed. Review each skill's own license before redistribution or use.
