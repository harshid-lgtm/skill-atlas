import { useEffect } from 'react';

export function useDocumentTitle(title: string | null) {
  useEffect(() => {
    document.title = title ? `${title} · Skill Atlas` : 'Skill Atlas · Find your next agent skill';
  }, [title]);
}
