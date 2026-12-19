import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
} from 'lucide-react';
import { isValidElement, useMemo, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import { Link, useParams } from 'react-router-dom';
import remarkGfm from 'remark-gfm';
import { useApp } from '../app-context';
import { GithubMark } from '../components/GithubMark';
import { catalog, skills, skillsById } from '../data/catalog';
import { formatLongDate, formatUpdated, getSimilarSkills } from '../lib/catalog';
import { useCopy } from '../lib/useCopy';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { useGuide } from '../lib/useGuide';
import type { SkillSummary } from '../types';
import { NotFoundPage } from './NotFoundPage';

function normalizeRelative(baseFilePath: string | null, relative: string): string {
  const hashIndex = relative.indexOf('#');
  const hash = hashIndex >= 0 ? relative.slice(hashIndex) : '';
  let path = (hashIndex >= 0 ? relative.slice(0, hashIndex) : relative).split('?')[0] ?? '';
  path = path.replace(/^\.\//, '');
  const parts = baseFilePath ? baseFilePath.split('/') : [];
  if (parts.length > 0) parts.pop();
  if (path.startsWith('/')) parts.length = 0;
  for (const segment of path.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') parts.pop();
    else parts.push(segment);
  }
  return `${parts.join('/')}${hash}`;
}

function resolveGuideHref(href: string | undefined, skill: SkillSummary): string | undefined {
  if (!href || href.startsWith('#') || /^(https?:|mailto:)/i.test(href)) return href;
  if (!skill.path) return skill.repoUrl;
  return `https://github.com/${skill.source}/blob/HEAD/${normalizeRelative(skill.path, href)}`;
}

function resolveGuideImage(src: string | undefined, skill: SkillSummary): string | undefined {
  if (!src || /^(https?:|data:)/i.test(src)) return src;
  if (!skill.path) return undefined;
  return `https://raw.githubusercontent.com/${skill.source}/HEAD/${normalizeRelative(skill.path, src)}`;
}

function plainText(value: ReactNode): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map(plainText).join('');
  if (isValidElement<{ children?: ReactNode }>(value)) return plainText(value.props.children);
  return '';
}

function isNumericCell(value: ReactNode): boolean {
  return /^[\s$£€¥]*-?[\d,]+(?:\.\d+)?(?:\s*[%x×])?\s*$/i.test(plainText(value));
}

function createMarkdownComponents(skill: SkillSummary): Components {
  return {
    h1: ({ node: _node, ...props }) => <h2 {...props} />,
    h2: ({ node: _node, ...props }) => <h3 {...props} />,
    h3: ({ node: _node, ...props }) => <h4 {...props} />,
    h4: ({ node: _node, ...props }) => <h5 {...props} />,
    h5: ({ node: _node, ...props }) => <h6 {...props} />,
    h6: ({ node: _node, ...props }) => <h6 {...props} />,
    a: ({ node: _node, href, children, ...props }) => {
      const resolved = resolveGuideHref(href, skill);
      const external = Boolean(resolved && /^https?:/i.test(resolved));
      return (
        <a
          {...props}
          href={resolved}
          {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
        >
          {children}
        </a>
      );
    },
    img: ({ node: _node, src, alt, ...props }) => {
      const resolved = resolveGuideImage(typeof src === 'string' ? src : undefined, skill);
      return resolved ? <img {...props} src={resolved} alt={alt ?? ''} loading="lazy" /> : null;
    },
    table: ({ node: _node, ...props }) => (
      <div className="guide-table-wrap">
        <table {...props} />
      </div>
    ),
    td: ({ node: _node, children, ...props }) => (
      <td {...props} className={isNumericCell(children) ? 'num-cell' : props.className}>
        {children}
      </td>
    ),
    th: ({ node: _node, children, ...props }) => (
      <th {...props} className={isNumericCell(children) ? 'num-cell' : props.className}>
        {children}
      </th>
    ),
  };
}

function DetailValue({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function SkillDetailPage() {
  const params = useParams();
  const id = decodeURIComponent(params['*'] ?? '').replace(/^\/+|\/+$/g, '');
  const skill = skillsById.get(id);
  const { favorites, toggleFavorite } = useApp();
  const { status, copy } = useCopy();
  const guide = useGuide(skill?.id ?? null);
  useDocumentTitle(skill ? skill.name : 'Not found');

  const similar = useMemo(
    () => (skill ? getSimilarSkills(skill, skills, 3) : []),
    [skill?.id],
  );
  const markdownComponents = useMemo(
    () => (skill ? createMarkdownComponents(skill) : {}),
    [skill?.id],
  );

  if (!skill) return <NotFoundPage detail />;

  const saved = favorites.has(skill.id);
  const version =
    typeof skill.metadata.version === 'string' || typeof skill.metadata.version === 'number'
      ? String(skill.metadata.version)
      : null;
  const updated = formatUpdated(skill.repoUpdatedAt);
  const updatedTitle = skill.repoUpdatedAt
    ? new Date(skill.repoUpdatedAt).toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' })
    : 'Repository update date unavailable';

  return (
    <div className="detail-page page-enter">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to="/">
          <ArrowLeft size={14} aria-hidden="true" />
          All skills
        </Link>
        <ChevronRight size={13} aria-hidden="true" />
        <Link to={`/?category=${skill.category}`}>{skill.categoryName}</Link>
        <ChevronRight size={13} aria-hidden="true" />
        <span aria-current="page">{skill.name}</span>
      </nav>

      <header className="detail-header">
        <div className="detail-lead">
          <h1>{skill.name}</h1>
          {skill.description ? (
            <p className="detail-description">{skill.description}</p>
          ) : (
            <p className="detail-description">
              This skill was discovered from the skills.sh sitemap, but its detail page could not be read during the last refresh. The install command and source links are still available.
            </p>
          )}
          <div className="detail-tags" aria-label="Skill tags">
            {skill.tags.map((tag) => (
              <Link key={tag} to={`/?tag=${encodeURIComponent(tag)}`} className="tag-chip">
                #{tag}
              </Link>
            ))}
          </div>
        </div>
        <button
          type="button"
          className={`button button--outline detail-save${saved ? ' is-saved' : ''}`}
          onClick={() => toggleFavorite(skill.id)}
          aria-pressed={saved}
          aria-label={saved ? `Saved: remove ${skill.name} from saved skills` : `Save skill: ${skill.name}`}
        >
          <Bookmark size={16} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
          {saved ? 'Saved' : 'Save skill'}
        </button>
      </header>

      <dl className="stat-strip" aria-label="Skill metrics">
        <div>
          <dt>Installs</dt>
          <dd>
            <span className="num">{skill.installsDisplay}</span>
            <small>on skills.sh</small>
          </dd>
        </div>
        <div>
          <dt>GitHub stars</dt>
          <dd>
            <span className="num">{skill.starsDisplay}</span>
            <small>{skill.starsSource === 'github' ? 'repository' : skill.starsSource === 'skills.sh' ? 'from skills.sh' : 'unavailable'}</small>
          </dd>
        </div>
        <div>
          <dt>Repository pushed</dt>
          <dd>
            <span>{formatLongDate(skill.repoUpdatedAt)}</span>
            <small title={updatedTitle}>{skill.repoUpdatedAt ? updated : 'not fetched'}</small>
          </dd>
        </div>
        <div>
          <dt>First seen</dt>
          <dd>
            <span>{formatLongDate(skill.firstSeenAt)}</span>
            <small>on skills.sh</small>
          </dd>
        </div>
      </dl>

      <div className="detail-grid">
        <article className="guide-panel" aria-labelledby="skill-guide-title">
          <div className="guide-heading-row">
            <div>
              <h2 id="skill-guide-title">Skill guide</h2>
              <p>
                Rendered from the skills.sh preview of the upstream SKILL.md. The upstream file is authoritative.
              </p>
            </div>
            {skill.path && (
              <span className="guide-file">
                <FileText size={14} aria-hidden="true" />
                <code>{skill.path}</code>
              </span>
            )}
          </div>
          <div className="guide-content" aria-busy={guide.status === 'loading'}>
            {guide.status === 'loading' && (
              <div className="guide-loading" role="status">
                <span className="guide-loading__label">Loading the skill guide…</span>
                <span className="guide-loading__bar guide-loading__bar--title" aria-hidden="true" />
                <span className="guide-loading__bar" aria-hidden="true" />
                <span className="guide-loading__bar guide-loading__bar--short" aria-hidden="true" />
                <span className="guide-loading__bar" aria-hidden="true" />
                <span className="guide-loading__bar guide-loading__bar--medium" aria-hidden="true" />
                <span className="guide-loading__bar guide-loading__bar--short" aria-hidden="true" />
              </div>
            )}
            {guide.status === 'error' && (
              <div className="guide-error" role="alert">
                <p>{guide.error}</p>
                <button type="button" className="button button--outline" onClick={guide.retry}>
                  Retry loading guide
                </button>
              </div>
            )}
            {guide.status === 'ready' && guide.markdown.trim() === '' && (
              <div className="guide-empty">
                <p>
                  A rendered guide preview is not available from skills.sh for this skill. Open the skill page or repository to read the upstream instructions.
                </p>
                <div className="guide-empty__actions">
                  <a className="button button--outline" href={skill.skillUrl} target="_blank" rel="noreferrer">
                    View on skills.sh
                    <ExternalLink size={13} aria-hidden="true" />
                  </a>
                  <a className="button button--outline" href={skill.repoUrl} target="_blank" rel="noreferrer">
                    Open the repository
                    <ExternalLink size={13} aria-hidden="true" />
                  </a>
                </div>
              </div>
            )}
            {guide.status === 'ready' && guide.markdown.trim() !== '' && (
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                {guide.markdown}
              </ReactMarkdown>
            )}
          </div>
        </article>

        <aside className="detail-rail" aria-label="Install and source details">
          <section className="install-slip" aria-labelledby="install-title">
            <div className="install-slip__head">
              <span>Install slip</span>
              <code>{skill.name}</code>
            </div>
            <h2 id="install-title">Install this skill</h2>
            <p>Run this in your project. The skills CLI lets you choose which coding agent receives it.</p>
            <pre className="install-command">
              <code>{skill.installCommand}</code>
            </pre>
            <button
              type="button"
              className="button button--primary button--block"
              onClick={() => void copy(skill.installCommand)}
            >
              {status === 'copied' ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <Copy size={16} aria-hidden="true" />
              )}
              {status === 'copied' ? 'Copied to clipboard' : 'Copy install command'}
            </button>
            <p className="copy-status" role="status">
              {status === 'copied'
                ? 'Install command copied.'
                : status === 'error'
                  ? 'Clipboard access failed. Select the command above and copy it manually.'
                  : ''}
            </p>
            <a className="button button--outline button--block" href={skill.repoUrl} target="_blank" rel="noreferrer">
              <GithubMark size={16} />
              Open the repository
              <ExternalLink size={13} aria-hidden="true" />
            </a>
          </section>

          <section className="detail-facts" aria-labelledby="details-title">
            <h2 id="details-title">Details</h2>
            <dl>
              <DetailValue label="Author">{skill.author}</DetailValue>
              <DetailValue label="Publisher">
                <a href={`https://github.com/${skill.owner}`} target="_blank" rel="noreferrer">
                  {skill.owner}
                </a>
              </DetailValue>
              {version && <DetailValue label="Version">{version}</DetailValue>}
              <DetailValue label="License">{skill.license ?? 'Not declared'}</DetailValue>
              <DetailValue label="Repository">
                <a href={skill.repoUrl} target="_blank" rel="noreferrer" className="inline-link">
                  {skill.source}
                  <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              </DetailValue>
              <DetailValue label="Skill page">
                <a href={skill.skillUrl} target="_blank" rel="noreferrer" className="inline-link">
                  View on skills.sh
                  <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              </DetailValue>
              {skill.path && (
                <DetailValue label="Guide file">
                  <code className="path-code">{skill.path}</code>
                </DetailValue>
              )}
              <DetailValue label="Metadata">
                {skill.categorySource === 'metadata' ? 'Category from metadata' : 'Category inferred from text'}
                {' · '}
                {skill.tagOrigin === 'inferred' ? 'Tags inferred' : skill.tagOrigin === 'mixed' ? 'Tags from metadata + inferred' : 'Tags from metadata'}
              </DetailValue>
            </dl>
          </section>
        </aside>
      </div>

      {similar.length > 0 && (
        <section className="related" aria-labelledby="related-title">
          <div className="related-head">
            <h2 id="related-title">Related skills</h2>
            <p>Close by territory, tags, and vocabulary.</p>
          </div>
          <div className="related-list">
            {similar.map((item) => (
              <Link key={item.id} to={`/skills/${item.id}`} className="related-row">
                <span className="related-row__main">
                  <strong>{item.name}</strong>
                  <span>{item.description || 'Description unavailable at the last refresh.'}</span>
                </span>
                <span className="related-row__meta">
                  {item.categoryName} · {item.installsDisplay} installs
                </span>
                <ChevronRight size={17} aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      )}

      <footer className="page-footer">
        <p>
          Installing a skill gives its instructions to an agent with your permissions. Read the guide
          above before you install. Source metadata was refreshed {formatLongDate(catalog.meta.generatedAt)}.
        </p>
        <Link to="/?view=saved" className="page-footer__link">
          Your saved skills
        </Link>
      </footer>
    </div>
  );
}
