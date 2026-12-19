import { Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

interface GlobalSearchProps {
  variant: 'topbar' | 'inline';
}

export function GlobalSearch({ variant }: GlobalSearchProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const isCatalog = pathname === '/';
  const urlQuery = isCatalog ? (params.get('q') ?? '') : '';
  const [draft, setDraft] = useState(urlQuery);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();

  useEffect(() => {
    setDraft(urlQuery);
  }, [urlQuery]);

  function updateQuery(value: string) {
    setDraft(value);
    if (isCatalog) {
      const next = new URLSearchParams(params);
      next.delete('page');
      if (value) next.set('q', value);
      else {
        next.delete('q');
        if (next.get('sort') === 'relevance') next.delete('sort');
      }
      setParams(next, { replace: true });
    } else {
      const next = new URLSearchParams();
      if (value) next.set('q', value);
      navigate({ pathname: '/', search: next.size > 0 ? `?${next.toString()}` : '' });
    }
  }

  useEffect(() => {
    function onShortcut(event: KeyboardEvent) {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (target?.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const input = inputRef.current;
      if (!input || input.offsetParent === null) return;
      event.preventDefault();
      input.focus();
      input.select();
    }
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Escape') return;
    if (draft) {
      event.preventDefault();
      updateQuery('');
    } else if (document.activeElement === inputRef.current) {
      inputRef.current?.blur();
    }
  }

  return (
    <div className={`global-search global-search--${variant}`}>
      <label htmlFor={inputId} className="sr-only">
        Search skills
      </label>
      <Search className="global-search__icon" size={16} aria-hidden="true" />
      <input
        ref={inputRef}
        id={inputId}
        className="global-search__input"
        type="search"
        value={draft}
        onChange={(event) => updateQuery(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder={
          variant === 'topbar'
            ? 'Search skills, tools, or tasks…'
            : 'Search names, descriptions, or tags…'
        }
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="search"
        aria-keyshortcuts="/"
      />
      {draft ? (
        <button
          type="button"
          className="global-search__clear"
          onClick={() => {
            updateQuery('');
            inputRef.current?.focus();
          }}
          aria-label="Clear search"
        >
          <X size={15} aria-hidden="true" />
        </button>
      ) : variant === 'topbar' ? (
        <kbd className="search-shortcut" aria-hidden="true">
          /
        </kbd>
      ) : null}
    </div>
  );
}
