import { ChevronLeft, ChevronRight, SearchX, X } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../app-context';
import { GlobalSearch } from '../components/GlobalSearch';
import { SkillRow } from '../components/SkillRow';
import { catalog, popularTags, searchSkills, skills } from '../data/catalog';
import {
  filterCatalog,
  formatCount,
  formatLongDate,
  SORT_OPTIONS,
  sortLabel,
  validateCatalogQuery,
} from '../lib/catalog';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import type { CategoryId, SortId } from '../types';

const PAGE_SIZE = 50;

export function CatalogPage() {
  const { favorites, toggleFavorite } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const parsed = validateCatalogQuery(Object.fromEntries(searchParams));
  const requestedSort: SortId = parsed.query.trim() ? parsed.sort : parsed.sort === 'relevance' ? 'installs' : parsed.sort;
  const effectiveSort: SortId = requestedSort;
  const currentCategory = parsed.category
    ? catalog.categories.find((category) => category.id === parsed.category)
    : undefined;
  const title = parsed.savedOnly
    ? 'Saved skills'
    : currentCategory?.name ?? 'All skills';
  useDocumentTitle(title);

  const results = useMemo(
    () =>
      filterCatalog(
        skills,
        {
          ...parsed,
          sort: effectiveSort,
        },
        favorites,
        searchSkills,
      ),
    [parsed.query, parsed.category, parsed.tag, parsed.savedOnly, effectiveSort, favorites],
  );
  const pageCount = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const requestedPage = Number(searchParams.get('page'));
  const currentPage =
    Number.isInteger(requestedPage) && requestedPage >= 1 ? Math.min(requestedPage, pageCount) : 1;
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const visibleResults = results.slice(startIndex, startIndex + PAGE_SIZE);

  function updateParams(patch: {
    q?: string;
    category?: CategoryId | '';
    tag?: string;
    sort?: SortId;
    savedOnly?: boolean;
  }) {
    const next = new URLSearchParams(searchParams);
    next.delete('page');
    if (patch.q !== undefined) {
      if (patch.q) next.set('q', patch.q);
      else next.delete('q');
    }
    if (patch.category !== undefined) {
      if (patch.category) next.set('category', patch.category);
      else next.delete('category');
    }
    if (patch.tag !== undefined) {
      if (patch.tag) next.set('tag', patch.tag);
      else next.delete('tag');
    }
    if (patch.sort !== undefined) {
      next.set('sort', patch.sort);
    }
    if (patch.savedOnly !== undefined) {
      if (patch.savedOnly) next.set('view', 'saved');
      else next.delete('view');
    }
    setSearchParams(next, { replace: true });
  }

  function clearFilters() {
    const next = new URLSearchParams(searchParams);
    for (const key of ['q', 'category', 'tag', 'view', 'page']) next.delete(key);
    if (next.get('sort') === 'relevance') next.delete('sort');
    setSearchParams(next, { replace: true });
  }

  const hasFilters = Boolean(
    parsed.query.trim() || parsed.category || parsed.tag || parsed.savedOnly,
  );
  function goToPage(page: number) {
    const next = new URLSearchParams(searchParams);
    const target = Math.max(1, Math.min(page, pageCount));
    if (target === 1) next.delete('page');
    else next.set('page', String(target));
    setSearchParams(next);
  }
  const visibleCategories = catalog.categories.filter((category) => category.count > 0);
  const helperText = parsed.savedOnly
    ? favorites.size === 0
      ? 'Save a skill and it will wait for you here.'
      : 'Only skills saved on this device are shown.'
    : currentCategory
      ? currentCategory.description
      : parsed.tag
        ? `Skills tagged #${parsed.tag}.`
        : parsed.query.trim()
          ? 'Closest matches appear first. Sort by any column value instead.'
          : `${formatCount(catalog.meta.counts.repositories)} public repositories, ${catalog.meta.counts.categories} territories.`;

  return (
    <div className="catalog-page page-enter">
      <header className="page-header">
        <div>
          <h1>{title}</h1>
          <p className="page-subline" aria-live="polite">
            <span>
              Showing {formatCount(results.length)} of {formatCount(skills.length)} skills
            </span>
            <span aria-hidden="true"> · </span>
            <span title="Time of the last completed ingestion">
              Refreshed {formatLongDate(catalog.meta.generatedAt)}
            </span>
          </p>
        </div>
      </header>

      <div className="catalog-mobile-search">
        <GlobalSearch variant="inline" />
      </div>

      <div className="category-strip" aria-label="Browse categories">
        <button
          type="button"
          className={`category-chip${!parsed.category && !parsed.savedOnly ? ' is-active' : ''}`}
          aria-pressed={!parsed.category && !parsed.savedOnly}
          onClick={() => updateParams({ category: '', savedOnly: false })}
        >
          All
        </button>
        {visibleCategories.map((category) => (
          <button
            key={category.id}
            type="button"
            className={`category-chip${parsed.category === category.id ? ' is-active' : ''}`}
            aria-pressed={parsed.category === category.id}
            onClick={() => updateParams({ category: category.id, savedOnly: false })}
          >
            {category.name}
            <span>{formatCount(category.count)}</span>
          </button>
        ))}
      </div>

      <label className="mobile-category-select">
        <span>Territory</span>
        <select
          aria-label="Filter by territory"
          value={parsed.savedOnly ? '' : parsed.category}
          onChange={(event) =>
            updateParams({ category: event.target.value as CategoryId | '', savedOnly: false })
          }
        >
          <option value="">All territories</option>
          {catalog.categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name} ({formatCount(category.count)})
            </option>
          ))}
        </select>
      </label>

      <div className="catalog-toolbar">
        <div className="active-filters">
          {hasFilters ? (
            <>
              <span className="filter-label">Filtered by</span>
              {parsed.query.trim() && (
                <button
                  type="button"
                  className="filter-chip"
                  onClick={() => updateParams({ q: '' })}
                  aria-label={`Remove search for ${parsed.query.trim()}`}
                >
                  “{parsed.query.trim()}”
                  <X size={13} aria-hidden="true" />
                </button>
              )}
              {currentCategory && (
                <button
                  type="button"
                  className="filter-chip"
                  onClick={() => updateParams({ category: '' })}
                  aria-label={`Remove category ${currentCategory.name}`}
                >
                  {currentCategory.name}
                  <X size={13} aria-hidden="true" />
                </button>
              )}
              {parsed.tag && (
                <button
                  type="button"
                  className="filter-chip"
                  onClick={() => updateParams({ tag: '' })}
                  aria-label={`Remove tag ${parsed.tag}`}
                >
                  #{parsed.tag}
                  <X size={13} aria-hidden="true" />
                </button>
              )}
              {parsed.savedOnly && (
                <button
                  type="button"
                  className="filter-chip"
                  onClick={() => updateParams({ savedOnly: false })}
                  aria-label="Remove saved-only filter"
                >
                  Saved on this device
                  <X size={13} aria-hidden="true" />
                </button>
              )}
              <button type="button" className="text-button" onClick={clearFilters}>
                Clear all
              </button>
            </>
          ) : (
            <span className="toolbar-caption">{helperText}</span>
          )}
        </div>
        <div className="sort-control">
          <label htmlFor="catalog-sort">Sort</label>
          <select
            id="catalog-sort"
            value={effectiveSort}
            onChange={(event) => updateParams({ sort: event.target.value as SortId })}
          >
            {SORT_OPTIONS.filter((option) => option.id !== 'relevance' || parsed.query.trim()).map(
              (option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ),
            )}
          </select>
        </div>
      </div>

      {results.length > 0 ? (
        <>
          <div className="table-head" aria-hidden="true">
            <span>Skill</span>
            <span>Territory</span>
            <span className="cell-number">Installs</span>
            <span className="cell-number">Stars</span>
            <span>Repo pushed</span>
            <span />
          </div>
          <div className="skill-list" aria-label={`${sortLabel(effectiveSort)} skills`}>
            {visibleResults.map((skill) => (
              <SkillRow
                key={skill.id}
                skill={skill}
                saved={favorites.has(skill.id)}
                onToggleSaved={toggleFavorite}
              />
            ))}
          </div>
          <div className="pagination">
            <p>
              Showing {formatCount(startIndex + 1)}–{formatCount(startIndex + visibleResults.length)} of {formatCount(results.length)} skills
            </p>
            <nav className="pagination-controls" aria-label="Catalog pages">
              <button
                type="button"
                className="button button--outline"
                onClick={() => goToPage(1)}
                disabled={currentPage === 1}
              >
                <ChevronLeft size={14} aria-hidden="true" />
                First
              </button>
              <button
                type="button"
                className="button button--outline"
                onClick={() => goToPage(currentPage - 1)}
                disabled={currentPage === 1}
              >
                Previous
              </button>
              <span className="pagination-status" aria-current="page">
                Page {formatCount(currentPage)} of {formatCount(pageCount)}
              </span>
              <button
                type="button"
                className="button button--outline"
                onClick={() => goToPage(currentPage + 1)}
                disabled={currentPage === pageCount}
              >
                Next
                <ChevronRight size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="button button--outline"
                onClick={() => goToPage(pageCount)}
                disabled={currentPage === pageCount}
              >
                Last
              </button>
            </nav>
          </div>
        </>
      ) : parsed.savedOnly && favorites.size === 0 ? (
        <section className="empty-state" aria-live="polite">
          <span className="empty-state__icon" aria-hidden="true">
            <SearchX size={23} />
          </span>
          <h2>Nothing saved yet</h2>
          <p>
            Use the bookmark button on any skill to keep it here. Saved skills stay in this browser
            and do not need an account.
          </p>
          <button type="button" className="button button--primary" onClick={clearFilters}>
            Browse all skills
          </button>
        </section>
      ) : (
        <section className="empty-state" aria-live="polite">
          <span className="empty-state__icon" aria-hidden="true">
            <SearchX size={23} />
          </span>
          <h2>No skills match these filters</h2>
          <p>Try a shorter search, a different spelling, or clear a filter to widen the results.</p>
          <div className="empty-state__actions">
            <button type="button" className="button button--primary" onClick={clearFilters}>
              Clear all filters
            </button>
            <button
              type="button"
              className="button button--outline"
              onClick={() => updateParams({ q: '', category: '', tag: '', savedOnly: false })}
            >
              Start over
            </button>
          </div>
          <div className="popular-tags">
            <span>Try a popular tag</span>
            {popularTags.slice(0, 5).map(({ tag }) => (
              <button
                key={tag}
                type="button"
                className="tag-chip"
                onClick={() => updateParams({ q: '', category: '', savedOnly: false, tag })}
              >
                #{tag}
              </button>
            ))}
          </div>
        </section>
      )}

      <footer className="page-footer">
        <p>
          Skill guides and install commands belong to their upstream authors. Metadata is read from{' '}
          <a href="https://skills.sh" target="_blank" rel="noreferrer">
            skills.sh
          </a>{' '}
          and public repository archives. Review a skill before installing it.
        </p>
        <Link to="/?view=saved" className="page-footer__link">
          Your saved skills
        </Link>
      </footer>
    </div>
  );
}
