export const DEFAULT_HEADERS = {
  'User-Agent': 'skill-atlas-ingest/1.0 (local research catalog)',
  Accept: 'application/json, text/plain, */*',
};

export class HttpError extends Error {
  readonly url: string;
  readonly status: number;

  constructor(
    url: string,
    status: number,
    message?: string,
  ) {
    super(message ?? `Request failed (${status}) for ${url}`);
    this.name = 'HttpError';
    this.url = url;
    this.status = status;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryDelay(attempt: number, response?: Response): number {
  const retryAfter = response?.headers.get('retry-after');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) return Math.min(seconds * 1000, 4000);
    const date = Date.parse(retryAfter);
    if (Number.isFinite(date)) return Math.min(Math.max(date - Date.now(), 0), 4000);
  }
  return 500 * 2 ** attempt;
}

export async function fetchResponse(
  url: string,
  init: RequestInit = {},
  retries = 2,
  timeoutMs = 30_000,
): Promise<Response> {
  const headers = { ...DEFAULT_HEADERS, ...(init.headers as Record<string, string> | undefined) };
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        ...init,
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.ok) return response;
      lastError = new HttpError(url, response.status);
      if (response.status === 429 || response.status >= 500) {
        if (attempt < retries) {
          await sleep(retryDelay(attempt, response));
          continue;
        }
      }
      throw lastError;
    } catch (error) {
      lastError = error;
      if (error instanceof HttpError && error.status < 500 && error.status !== 429) throw error;
      if (attempt < retries) {
        await sleep(retryDelay(attempt));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

export async function fetchText(
  url: string,
  init: RequestInit = {},
  retries = 2,
  timeoutMs = 30_000,
): Promise<string> {
  return (await fetchResponse(url, init, retries, timeoutMs)).text();
}

export async function fetchJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetchResponse(url, init);
  return (await response.json()) as T;
}

export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const runners = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await worker(items[index]!, index);
    }
  });
  await Promise.all(runners);
  return results;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
