# Design notes

Direction: `framed-sheet` (seed 1485137985), chosen because the catalog is a developer research tool used in short working sessions and the white sheet echoes a `SKILL.md` document on a field-guide desk.

Face: a low-chroma, sea-glass tinted frame derived from the product name and the atlas/map idea, paired with the dealt IBM Plex Sans and IBM Plex Mono (mono only for commands, paths, and figures). The accent is the dealt atlas teal.

Screen question: “Which skill can do this job, and how do I install it?”

Signature element: the “install slip” on each skill detail page — a compact field-guide card holding the exact `npx skills` command, copy action, and source provenance — plus category “territories” in the left rail.

Real inventory: **all 20,000 skills listed on skills.sh** in the recorded sitemap snapshot, with 19,946 complete detail pages, 19,078 rendered guide previews, 2,246 source repositories, 1,818 owners, and exact install counts from the detail page's JSON-LD when shown. It includes trigger-focused descriptions, repository stars, GitHub update dates where enriched, SKILL.md guides, licenses/versions where known, and authors. People scan for a problem (“PDF”, “accessibility”, “SEO”), browse a territory, save candidates, and leave with a command. No sample or invented skill data.

Tokens: sea-glass frame `#edf3f1`, white sheet, ink `#13201d`, muted `#4b605a`, faint `#5c706a`, teal accent `#1b6c80`, light rule `#e8efeb`; dark mode uses neutral green-charcoal (`#0e1514` frame, `#131d1b` sheet) with lifted teal `#78ccda`. Radii: 16px sheet, 8px nested panels, 6px controls. No resting-card shadows.

## Final direction

- **Dealt style:** `framed-sheet`, seed `1485137985`. No style redraw. The sea-glass tint and locally bundled IBM Plex faces are the “face” chosen from the brief, within the dealt sheet.
- **Idea sentence:** On Skill Atlas, the `SKILL.md` field guide becomes a searchable territory index with a take-away install slip.
- **Signature element:** the tinted “install slip” card, with the exact CLI command and copy action, paired with category “Territories” in the shell.
- **Sample data:** none. Every skill, repository, count, date, guide, and tag in the UI comes from the generated real snapshot.
- **Allowed checks:** none.

## Critique

ROUND 2 (final, app-screen rubric)

- **Seen in one second:** “Skill Atlas · All skills” in the sheet; search sits at the top center; a dense real-skill list starts directly below the heading and summary.
- **Idea:** a field guide to agent skills: browse territories, read the SKILL.md guide, leave with an install command.
- **Live thing:** instant typo-tolerant search plus copy-ready command on every row and detail page.
- **Layout words by section:** home = framed-sheet library ledger with a tinted left rail and sticky top search; detail = reading column plus sticky install slip and key-value details; phone = compact top bar, inline search, territory selector, two-line touch rows, install slip before the full guide.
- **Scores:** design 8.5 · usability 8.6 · creativity 8.2 · content 9.0 → weighted overall **8.50**. No app-screen caps triggered. The scores are a self-review, not third-party judging.
- **Meter results:** lint 0 FAIL / 0 WARN; home inspect 0 FAIL / 0 WARN; detail inspect 0 FAIL / 0 WARN at 1440, 768, 390; axe 0 WCAG A/AA violations in 8 light/dark/desktop/phone states.

Top three problems fixed in the last rounds:

1. At 390 px the detail view overflowed horizontally to 446 px because the guide panel was a fit-content flex child. `align-items: stretch` at the narrow breakpoint fixed it; final document width equals viewport at 390 px, with wide guide tables scrolling inside their own frame.
2. Numeric cells inside rendered SKILL.md tables were left-aligned and triggered the inspector's numeric-alignment warning. Numeric cells now receive `num-cell`, right-aligned with tabular figures; detail inspection is clean.
3. The detail Save button's accessible name did not include its visible “Save skill” text. Its label is now “Save skill: `<name>`” / “Saved: remove `<name>` from saved skills”; axe passes.

Remaining soft spots, deliberately accepted:

- Exact install counts are stored from JSON-LD and shown compactly; some live pages show “–” for installs or stars. Those records keep an honest dash (or 0/— for unavailable pages) and are labeled with the source. Only the top 48 repositories get GitHub metadata, so most repository push dates are not known.
- A few long SKILL.md guides run seven or more phone screens; the install slip is placed before the guide on narrow screens, and the reading measure is capped at 74ch on desktop.
- Category inference is heuristic at boundaries (for example a deployment-heavy AI platform skill can sit in either Cloud & DevOps or AI & automation); the detail page exposes whether the category came from metadata or inference.
- 54 sitemap-listed skills have unavailable detail pages and remain as minimal records; 922 have no rendered guide preview. Both cases are explicit in the UI, never filled with invented instructions.

## Full-listing expansion

The original 162-skill sample was replaced by the complete sitemap denominator. The visual direction did not change: the framed sheet, tinted territories rail, and install slip remain the signature. Scaling changed four things:

1. **Async, compressed data.** The metadata index is loaded at runtime from `public/catalog-index.jsonz` (gzip JSON); guide bodies are fetched on demand from 256 gzip JSON shards. The initial JS stays about 300 KB (96 KB gzip), and the boot screen covers the index load plus browser search-index construction (~3 s locally at 20k). A failed catalog load shows a retry screen rather than an empty list.
2. **Search at 20k.** Fuse.js took 0.6–3 s per query on a synthetic 20k index, so MiniSearch replaced it: ~1.3–1.5 s to build, then roughly 5–25 ms per query. Ranking combines name/tag/description relevance with a mild install-popularity boost. Typing `desgin` still finds design skills; `vercel react` puts the canonical popular skill first.
3. **Reaching every skill.** The catalog now pages 50 rows at a time with `?page=N`, First / Previous / Next / Last controls. Search, category, tag, sort, and saved-view changes reset the page. `20,000` counts are locale-formatted; 400 pages are reachable in two clicks via Last.
4. **Honest gaps.** Records without a guide, path, license, update date, or even a reachable detail page use the same ledger geometry with a dash, muted value, or explicit notice. The guide panel has a missing-preview state with links to skills.sh and the repository.

Final checks after the expansion: unit tests 27/27, E2E 19/19 at 1440 and 390 px, axe 0 WCAG A/AA violations in 8 states, design lint/inspect 0 FAIL/0 WARN, no horizontal overflow in 11 visual captures, live sitemap coverage 20,000/20,000. A full Playwright pass also caught and fixed a mobile drawer race: the drawer used to close on every `location.key` change, so a delayed search-param update could close it while a category click was in flight; it now closes only on pathname changes and explicit navigation clicks.
