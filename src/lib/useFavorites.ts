import { useCallback, useEffect, useState } from 'react';
import { skillsById } from '../data/catalog';

const STORAGE_KEY = 'skill-atlas.favorites.v1';

function readStoredFavorites(): Set<string> {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(value)) return new Set();
    return new Set(value.filter((id): id is string => typeof id === 'string' && skillsById.has(id)));
  } catch {
    return new Set();
  }
}

export function useFavorites() {
  const [favorites, setFavorites] = useState<ReadonlySet<string>>(readStoredFavorites);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...favorites]));
    } catch {
      // The catalog stays usable when storage is blocked; the saved list lives for this tab only.
    }
  }, [favorites]);

  useEffect(() => {
    const syncAcrossTabs = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) setFavorites(readStoredFavorites());
    };
    window.addEventListener('storage', syncAcrossTabs);
    return () => window.removeEventListener('storage', syncAcrossTabs);
  }, []);

  const toggleFavorite = useCallback((id: string) => {
    if (!skillsById.has(id)) return;
    setFavorites((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  return { favorites, toggleFavorite };
}
