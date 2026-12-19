# Skill Atlas delivery plan

Goal: install and understand `vercel-labs/skills`, then ship a locally runnable catalog populated from real skills, with documented and tested ingest and UX flows.

1. **Study the upstream tool.** Read its README and discovery, frontmatter, source, search, and install code; run its CLI against live data and install one real skill into a smoke project.
   - Check: `skills find react --owner vercel` returns live entries and `skills add vercel-labs/agent-skills --skill web-design-guidelines` installs `SKILL.md` plus `skills-lock.json`.
   - Status: done. Evidence is recorded in `.ds-ledger.tsv`.
2. **Define the catalog model and ingestion.** Scaffold Vite + React + TypeScript; implement taxonomy, tag derivation, and catalog selectors/tests; ingest real skills from skills.sh pages and public GitHub repositories with a metadata cache and rate-limit handling.
   - Check: `npm test` passes pure-model tests; `npm run ingest` writes a catalog whose entries have real names, descriptions, source repos, tags, categories, install counts, and SKILL.md content.
   - Status: done. `npm run ingest` produced 162 complete skills from 41 repositories, 162 guides and 162 GitHub metadata records; the final `npm test` passed 25/25 including the explicit GitHub 403/quota/budget and publish-guard paths.
3. **Build the catalog experience.** Implement the framed-sheet UI shell, instant fuzzy search, category and tag filters, sorting, URL state, saved skills, dark mode, pagination, responsive navigation, and empty/error states.
   - Check: production build succeeds and a browser script can search, filter, sort, save, reload shared URLs, and load more.
   - Status: done. Production build succeeds; Playwright `test:e2e` covers every listed flow plus phone drawer/touch checks and passed 19/19.
4. **Build the skill detail experience.** Render the skill guide safely, repository and source links, authors, update dates, stars, install command with clipboard copy, metadata, and related skills.
   - Check: a catalog install command copies correctly and works with the installed upstream CLI; the detail page survives reload and mobile width without overflow.
   - Status: done. Detail E2E checks passed; the copied command pattern installed `frontend-design` via the real upstream CLI into `.cli-command-smoke`; mobile detail has no page overflow.
5. **Finish and verify.** Run unit tests, full ingest refresh, production build, browser E2E and visual checks; inspect screenshots at desktop and phone widths; document model, ingestion, limits, and run steps.
   - Check: tests pass; screenshots reviewed; README run steps reproduce the app from a clean install; rate-limit fallback is exercised by a test.
   - Status: done. Final self-contained `npm run verify` passes 25/25 unit tests, production build, 19/19 browser checks and 0 axe WCAG A/AA violations in 8 states; design lint and both production inspect runs are 0 FAIL / 0 WARN; screenshots reviewed at 1440, 768 and 390 px; README/DESIGN/PLAN completed. Independent review raised publish atomicity, collapse guard, guide switching, sort fallback and README precision issues; all were fixed and re-verified.

## Expansion: every skill listed on skills.sh

New goal: the catalog denominator is the skills.sh skill sitemap, not a 180-candidate sample.

1. **Prove the complete source.** Load `sitemap.xml` and every listed skill sitemap; parse each detail page's JSON-LD for exact installs + full description, raw page for stars/first-seen, and the flight payload for the complete rendered guide HTML converted to Markdown.
   - Check: the sitemap has 20,000 unique three-segment skill URLs; a cross-section of 27 pages parses with descriptions/installs and all but one legitimate no-preview page yields non-empty guides.
   - Status: done. Two `sitemap-skills-*.xml` files yielded exactly 20,000 unique three-segment IDs (1,818 owners, 2,246 repositories). Final detail pass after review fixes: 19,946 complete detail pages, 19,078 non-empty guides, 54 live pages unavailable. Evidence: `data/cache/skill-details.jsonl`, `data/ingest-report.json`.
2. **Make the ingestion resumable and full-coverage.** Add an append-only detail cache, retries, sitemap fallback records for unavailable detail pages, a full-listing report, and preserve prior GitHub/front-matter enrichment where an ID matches.
   - Check: `npm run ingest` includes exactly every sitemap ID; report says listed = included; unavailable pages are explicit; a rerun uses fresh cache and only fills gaps.
   - Status: done. Report: mode full-sitemap, listed 20,000, included 20,000; 19,946 detail pages complete, 54 unavailable retained as explicit minimal records with `detailStatus: 'unavailable'`. A rerun skipped valid cached pages and retried only the missing/dead pages; the final recovery run fetched the large valid page `simonlin1212/a-stock-data/a-stock-data` after raising the page-size guard from 3 MiB to 16 MiB. `--limit` now only warms/checks the detail cache and never publishes, so small smoke runs cannot drop prior metadata from the live snapshot. Detail cache, retries, cache TTL/refresh flags, top-48 GitHub enrichment budget, preserving prior metadata, full report and 70% publish guard are implemented.
3. **Scale the app data layer.** Move metadata to a runtime-fetched index, store guides in 256 content-addressed shards, load the app asynchronously with boot/error states, handle missing guides/repo dates/paths, and update tests to the new format.
   - Check: production build stays small and boots; every skill ID has a guide-shard entry; full-catalog search/filter/sort behavior passes.
   - Status: done. Metadata loads from `public/catalog-index.jsonz` (4.76 MB compressed; 24.65 MB canonical JSON); guides are 256 gzip JSON shards (73.6 MB compressed) under `public/guides/289569cf3dd2/`. Initial JS is ~300 KB (96 KB gzip). Async boot/error states, missing-guide/path/date UI, and gzip `.jsonz` decompression are covered by 27/27 unit tests and production build.
   - Note: Fuse.js was replaced by MiniSearch after a synthetic 20k benchmark showed 0.6–3 s per query versus 5–25 ms for MiniSearch. The index takes ~1.3–1.5 s to build in Node; full local headless boot to first rows was ~3.0 s.
4. **Verify full-catalog UX.** Update Playwright assertions for the full count; check search latency on 20k skills, category counts, filtering, pagination, detail guides from shards, mobile overflow; run axe and visual inspection on the full build.
   - Check: `npm run verify` passes, axe remains 0 violations, and full search returns expected known skills.
   - Status: done. Final `npm run verify`: 27/27 unit tests, build (initial JS ~300 KB / 96 KB gzip; detail chunk 175 KB / 52 KB gzip), 19/19 Playwright checks at 1440 and 390 px, 0 axe WCAG A/AA violations across 8 states. Design lint and home/detail inspect 0 FAIL / 0 WARN at 1440, 768, 390. 11 visual captures had no console errors or page-level horizontal overflow. Menu paging is 50 per page across 400 pages with URL `page`. Full browser checks cover sharded guides, missing/error/retry states, mobile drawer and the phone territory selector.
5. **Document and review.** Update README/DESIGN/PLAN/ledger with the full source, exact counts, cache/retry behavior, coverage reconciliation and new limits; run a fresh-context review and final verification.
   - Check: fresh review has no blocking findings; coverage reconciliation is 100% of the live sitemap for the recorded refresh.
   - Status: docs updated (README, DESIGN, PLAN, ledger); live `npm run verify:coverage` says 20,000 in catalog / 20,000 listed across 2 skill sitemaps, 0 missing, 0 extra. Fresh-context review found two blocking issues: a valid 3.29 MB detail page was refused by the 3 MiB guard, and `--limit` could publish a smaller snapshot and drop prior-only metadata. Both fixed: the guard is 16 MiB (large page recovered; counts now 19,946 details / 19,078 guides / 54 unavailable), and `--limit` never publishes. Final verify rerun after fixes is recorded in the last ledger row.

## GitHub Pages deployment

1. **Make the app base-aware.** `vite.config.ts` accepts `VITE_BASE_PATH`; `src/lib/app-base.ts` derives the router basename, catalog/guide asset URLs, and fatal-error redirect from Vite's `BASE_URL`.
   - Check: `VITE_BASE_PATH=/skill-atlas/ npm run build` produces `/skill-atlas/assets/...`; local preview at `/skill-atlas/` rendered the 20k catalog, search, guide shards, and direct deep links with every asset under the base.
   - Status: done.
2. **Deploy with GitHub Actions.** `.github/workflows/deploy-pages.yml` runs unit tests and the base-path build on Node 24, uploads `dist/`, and deploys to the `github-pages` environment. `scripts/postbuild-pages.mjs` writes the `404.html` SPA fallback and `.nojekyll`, and asserts the JS asset base.
   - Check: Pages site exists with `build_type: workflow`; push `a7a68ef` triggered workflow run `50473509721`; build and deploy jobs both succeeded.
   - Status: done.
3. **Verify live.** Playwright against `https://harshid-lgtm.github.io/skill-atlas/`: 50 rows and `Showing 20,000 of 20,000 skills`; search `vercel react` returned 1,180 matches with `vercel-react-best-practices` first; client-side navigation and a direct deep link both loaded their guides; all 13 asset requests were under `/skill-atlas/`, with no failed requests or unexpected errors.
   - Status: live at `https://harshid-lgtm.github.io/skill-atlas/`.
