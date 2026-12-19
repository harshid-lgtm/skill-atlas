import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';

export interface ParsedSkillDetail {
  id: string;
  ok: boolean;
  name: string;
  description: string;
  guide: string;
  installs: number | null;
  installsDisplay: string;
  stars: number | null;
  starsDisplay: string;
  firstSeenAt: string | null;
  error: string | null;
}

const MARKDOWN = new TurndownService({
  headingStyle: 'atx',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
  emDelimiter: '*',
  strongDelimiter: '**',
});
MARKDOWN.remove(['script', 'style', 'iframe', 'object', 'embed', 'form', 'button', 'input']);
MARKDOWN.use(gfm);
MARKDOWN.addRule('safeImages', {
  filter: 'img',
  replacement: (_content, node) => {
    const image = node as unknown as { getAttribute?: (name: string) => string | null };
    const src = image.getAttribute?.('src') ?? '';
    if (!/^https?:\/\//i.test(src)) return '';
    const alt = (image.getAttribute?.('alt') ?? '').replace(/[\[\]]/g, '');
    return `![${alt}](${src})`;
  },
});

export function parseCompact(value: string): number | null {
  const match = value.trim().replaceAll(',', '').match(/^([\d.]+)\s*([KMB])?$/i);
  if (!match) return null;
  const number = Number(match[1]);
  if (!Number.isFinite(number)) return null;
  const multiplier = { k: 1_000, m: 1_000_000, b: 1_000_000_000 }[match[2]?.toLowerCase() ?? ''];
  return Math.round(number * (multiplier ?? 1));
}

export function formatCompact(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return value.toLocaleString('en-US');
}

function decodeHtmlEntities(value: string): string {
  return value
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&#x27;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) => String.fromCodePoint(parseInt(code, 16)));
}

function parseJsonLd(html: string): Record<string, unknown> | null {
  const scripts = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const match of scripts) {
    try {
      const parsed = JSON.parse(match[1]!) as unknown;
      const candidates = Array.isArray(parsed) ? parsed : [parsed];
      for (const candidate of candidates) {
        if (
          candidate &&
          typeof candidate === 'object' &&
          (candidate as Record<string, unknown>)['@type'] === 'SoftwareApplication'
        ) {
          return candidate as Record<string, unknown>;
        }
      }
    } catch {
      // Try the next JSON-LD block.
    }
  }
  return null;
}

function readInstalls(jsonLd: Record<string, unknown> | null): number | null {
  if (!jsonLd) return null;
  const statistics = Array.isArray(jsonLd.interactionStatistic)
    ? jsonLd.interactionStatistic
    : [jsonLd.interactionStatistic];
  for (const entry of statistics) {
    if (!entry || typeof entry !== 'object') continue;
    const value = (entry as Record<string, unknown>).userInteractionCount;
    const number = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
    if (Number.isFinite(number)) return Math.round(number);
  }
  return null;
}

function parseMetricAfterLabel(html: string, label: string, tag: 'span' | 'div'): string | null {
  const labelAt = html.indexOf(label);
  if (labelAt < 0) return null;
  const slice = html.slice(labelAt, labelAt + 5000);
  const match = slice.match(new RegExp(`<${tag}[^>]*>\\s*([^<]+?)\\s*</${tag}>`));
  return match?.[1] ? decodeHtmlEntities(match[1]).trim() : null;
}

function extractGuideHtml(html: string): string {
  let flight = '';
  const pushes = html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/gs);
  for (const push of pushes) {
    try {
      flight += JSON.parse(push[1]!);
    } catch {
      // Ignore a malformed push chunk; the other chunks may still hold the guide.
    }
  }
  if (!flight) return '';

  const bytes = Buffer.from(flight, 'utf8');
  function textRow(id: string | undefined): string | null {
    if (!id) return null;
    const marker = Buffer.from(`${id}:T`, 'ascii');
    const at = bytes.indexOf(marker);
    if (at < 0) return null;
    const comma = bytes.indexOf(0x2c, at + marker.length);
    if (comma < 0) return null;
    const length = parseInt(bytes.subarray(at + marker.length, comma).toString('ascii'), 16);
    if (!Number.isFinite(length) || length <= 0) return null;
    return bytes.subarray(comma + 1, comma + 1 + length).toString('utf8');
  }

  function flightField(field: 'previewHtml' | 'restHtml'): string {
    const key = `"${field}":`;
    let from = 0;
    while (from < flight.length) {
      const at = flight.indexOf(key, from);
      if (at < 0) return '';
      from = at + key.length;
      if (flight[from] !== '"') continue;
      const literal = flight.slice(from).match(/^"(?:[^"\\]|\\.)*"/s)?.[0];
      if (!literal) continue;
      try {
        const value = JSON.parse(literal) as string;
        const reference = value.match(/^\$([0-9a-f]+)$/)?.[1];
        return reference ? textRow(reference) ?? '' : value;
      } catch {
        // Try the next occurrence of the field.
      }
    }
    return '';
  }

  return `${flightField('previewHtml')}${flightField('restHtml')}`;
}

export function htmlToMarkdown(renderedHtml: string): string {
  if (!renderedHtml.trim()) return '';
  return MARKDOWN.turndown(renderedHtml).trim();
}

export function parseSkillDetailPage(html: string, id: string): ParsedSkillDetail {
  const jsonLd = parseJsonLd(html);
  const name = typeof jsonLd?.name === 'string' ? jsonLd.name.trim() : '';
  let description = typeof jsonLd?.description === 'string' ? jsonLd.description.trim() : '';
  if (!description && jsonLd) {
    const meta = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i)?.[1];
    if (meta) description = decodeHtmlEntities(meta).trim();
  }
  const installs = readInstalls(jsonLd);
  const starsText = parseMetricAfterLabel(html, 'GitHub Stars', 'span');
  const stars = starsText ? parseCompact(starsText) : null;
  const firstSeenText = parseMetricAfterLabel(html, 'First Seen', 'div');
  let firstSeenAt: string | null = null;
  if (firstSeenText) {
    const date = new Date(`${firstSeenText} UTC`);
    if (!Number.isNaN(date.getTime())) firstSeenAt = date.toISOString();
  }
  const guideHtml = extractGuideHtml(html);
  let guide = '';
  let error: string | null = null;
  try {
    guide = htmlToMarkdown(guideHtml);
  } catch (conversionError) {
    error = conversionError instanceof Error ? conversionError.message : String(conversionError);
  }
  // Some live listings show “–” for installs/first-seen; their description and
  // guide are still real, so they remain complete records with a null count.
  const ok = Boolean(jsonLd && description);
  if (!ok && !error) {
    error = !jsonLd ? 'Skill page is not available.' : 'Description missing from the detail page.';
  }
  return {
    id,
    ok,
    name,
    description,
    guide,
    installs,
    installsDisplay: installs === null ? '–' : formatCompact(installs),
    stars,
    starsDisplay: starsText ?? (stars === null ? '–' : formatCompact(stars)),
    firstSeenAt,
    error,
  };
}
