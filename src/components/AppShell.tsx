import { ArrowUpRight, Bookmark, Menu, Moon, Search, Sun, X } from 'lucide-react';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { useApp } from '../app-context';
import { catalog } from '../data/catalog';
import { formatCount } from '../lib/catalog';
import { GlobalSearch } from './GlobalSearch';
import { GithubMark } from './GithubMark';
import { Logo } from './Logo';

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { favorites } = useApp();
  const location = useLocation();
  const [params] = useSearchParams();
  const onCatalog = location.pathname === '/';
  const savedActive = onCatalog && params.get('view') === 'saved';
  const categoryActive = onCatalog && params.get('view') !== 'saved' ? params.get('category') : null;
  const visibleCategories = catalog.categories.filter((category) => category.count > 0);

  return (
    <div className="sidebar-content">
      <div>
        <p className="sidebar-intro">A field guide to real agent skills.</p>
        <nav aria-label="Skill library" className="sidebar-nav">
          <div className="nav-group">
            <p className="nav-label">Library</p>
            <Link
              to="/"
              className={`nav-item${onCatalog && !savedActive && !categoryActive ? ' is-active' : ''}`}
              onClick={onNavigate}
            >
              <Search size={16} aria-hidden="true" />
              <span>All skills</span>
            </Link>
            <Link
              to="/?view=saved"
              className={`nav-item${savedActive ? ' is-active' : ''}`}
              onClick={onNavigate}
            >
              <Bookmark size={16} aria-hidden="true" />
              <span>Saved skills</span>
              {favorites.size > 0 && (
                <span className="nav-count nav-count--saved" aria-label={`${favorites.size} saved`}>
                  {favorites.size}
                </span>
              )}
            </Link>
          </div>

          <div className="nav-group nav-group--categories">
            <p className="nav-label">Territories</p>
            <ul className="category-nav">
              {visibleCategories.map((category) => (
                <li key={category.id}>
                  <Link
                    to={`/?category=${category.id}`}
                    className={`nav-item nav-item--category${categoryActive === category.id ? ' is-active' : ''}`}
                    onClick={onNavigate}
                    aria-current={categoryActive === category.id ? 'page' : undefined}
                  >
                    <span>{category.name}</span>
                    <span className="nav-count">{formatCount(category.count)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </nav>
      </div>

      <div className="sidebar-foot">
        <a
          className="sidebar-upstream"
          href="https://github.com/vercel-labs/skills"
          target="_blank"
          rel="noreferrer"
        >
          Built on <span>vercel-labs/skills</span>
          <ArrowUpRight size={13} aria-hidden="true" />
        </a>
        <p title={`${formatCount(catalog.meta.counts.skills)} skills indexed`}>
          CLI {catalog.meta.upstream.cliVersion} · {formatCount(catalog.meta.counts.skills)} skills
        </p>
      </div>
    </div>
  );
}

function MobileDrawer({ onClose }: { onClose: () => void }) {
  const drawerRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !drawerRef.current) return;
      const focusable = [...drawerRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')];
      if (focusable.length === 0) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [onClose]);

  return (
    <div className="drawer-layer">
      <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside className="mobile-drawer" role="dialog" aria-modal="true" aria-label="Browse Skill Atlas" ref={drawerRef}>
        <div className="drawer-head">
          <Logo />
          <button
            ref={closeRef}
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close navigation"
          >
            <X size={19} aria-hidden="true" />
          </button>
        </div>
        <Link to="/" className="drawer-search-link" onClick={onClose}>
          <Search size={16} aria-hidden="true" />
          Search all skills
        </Link>
        <div className="drawer-body">
          <SidebarContent onNavigate={onClose} />
        </div>
      </aside>
    </div>
  );
}

export function AppShell() {
  const { theme, toggleTheme } = useApp();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();
  const closeDrawer = () => setDrawerOpen(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  return (
    <div className="app-frame">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <header className="topbar">
        <div className="topbar-brand">
          <button
            type="button"
            className="icon-button mobile-menu-button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation"
            aria-expanded={drawerOpen}
            aria-controls="mobile-navigation"
          >
            <Menu size={19} aria-hidden="true" />
          </button>
          <Logo />
        </div>
        <GlobalSearch variant="topbar" />
        <div className="topbar-actions">
          <a
            className="icon-button topbar-github"
            href="https://github.com/vercel-labs/skills"
            target="_blank"
            rel="noreferrer"
            aria-label="skills CLI on GitHub"
            title="skills CLI on GitHub"
          >
            <GithubMark size={17} />
          </a>
          <button
            type="button"
            className="icon-button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
          >
            {theme === 'light' ? <Moon size={17} aria-hidden="true" /> : <Sun size={17} aria-hidden="true" />}
          </button>
        </div>
      </header>

      <aside className="sidebar" aria-label="Skill Atlas navigation">
        <SidebarContent />
      </aside>

      <main className="sheet" id="main-content" tabIndex={-1}>
        <Suspense fallback={<div className="route-loading" role="status">Opening the atlas…</div>}>
          <Outlet />
        </Suspense>
      </main>

      {drawerOpen && (
        <div id="mobile-navigation">
          <MobileDrawer onClose={closeDrawer} />
        </div>
      )}
    </div>
  );
}
