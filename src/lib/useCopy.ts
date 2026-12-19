import { useCallback, useEffect, useRef, useState } from 'react';

type CopyStatus = 'idle' | 'copied' | 'error';

async function writeToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  field.select();
  const copied = document.execCommand('copy');
  field.remove();
  if (!copied) throw new Error('Clipboard copy was not available.');
}

export function useCopy(resetAfterMs = 1800) {
  const [status, setStatus] = useState<CopyStatus>('idle');
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  const copy = useCallback(
    async (text: string) => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      try {
        await writeToClipboard(text);
        setStatus('copied');
        timer.current = window.setTimeout(() => setStatus('idle'), resetAfterMs);
        return true;
      } catch {
        setStatus('error');
        timer.current = window.setTimeout(() => setStatus('idle'), resetAfterMs);
        return false;
      }
    },
    [resetAfterMs],
  );

  return { status, copy };
}
