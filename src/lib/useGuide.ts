import { useCallback, useEffect, useState } from 'react';
import { catalog } from '../data/catalog';
import { assetUrl } from './app-base';
import { guideBucket } from './catalog';
import { readGzipJson } from './gzip';

type GuideStatus = 'loading' | 'ready' | 'error';

interface GuideState {
  skillId: string | null;
  status: GuideStatus;
  markdown: string;
  error: string;
}

const LOAD_ERROR =
  'The skill guide could not be loaded. Check that the local server is still running, then retry.';

export function useGuide(skillId: string | null) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<GuideState>({
    skillId: null,
    status: 'loading',
    markdown: '',
    error: '',
  });

  useEffect(() => {
    if (!skillId) {
      setState({ skillId: null, status: 'error', markdown: '', error: 'No skill was selected.' });
      return;
    }
    const controller = new AbortController();
    let active = true;
    setState({ skillId, status: 'loading', markdown: '', error: '' });
    const version = encodeURIComponent(catalog.meta.guideVersion);
    const revision = encodeURIComponent(catalog.meta.generatedAt);
    const bucket = guideBucket(skillId);
    fetch(assetUrl(`guides/${version}/${bucket}.jsonz?v=${revision}`), { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Guide request failed (${response.status})`);
        const payload = await readGzipJson(response);
        const guides =
          payload && typeof payload === 'object'
            ? (payload as { guides?: unknown }).guides
            : null;
        const markdown =
          guides && typeof guides === 'object' && typeof (guides as Record<string, unknown>)[skillId] === 'string'
            ? (guides as Record<string, string>)[skillId]
            : null;
        if (markdown === null) throw new Error('Guide file was not valid.');
        if (active) setState({ skillId, status: 'ready', markdown, error: '' });
      })
      .catch((error: unknown) => {
        if (!active || (error instanceof DOMException && error.name === 'AbortError')) return;
        setState({ skillId, status: 'error', markdown: '', error: LOAD_ERROR });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [skillId, attempt]);

  const retry = useCallback(() => {
    setState((current) =>
      current.skillId === skillId
        ? { ...current, status: 'loading', markdown: '', error: '' }
        : current,
    );
    setAttempt((value) => value + 1);
  }, [skillId]);

  // A route change can render once before effects run. Never expose the prior
  // skill's Markdown under the new title during that render.
  const current = state.skillId === skillId;
  return {
    status: current ? state.status : ('loading' as const),
    markdown: current ? state.markdown : '',
    error: current ? state.error : '',
    retry,
  };
}
