import { Bookmark, Check, Copy } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { SkillSummary } from '../types';
import { formatUpdated } from '../lib/catalog';
import { useCopy } from '../lib/useCopy';

interface SkillRowProps {
  skill: SkillSummary;
  saved: boolean;
  onToggleSaved: (id: string) => void;
}

export function SkillRow({ skill, saved, onToggleSaved }: SkillRowProps) {
  const { status, copy } = useCopy();
  const updated = formatUpdated(skill.repoUpdatedAt);
  const updatedTitle = skill.repoUpdatedAt
    ? `Repository last pushed ${new Date(skill.repoUpdatedAt).toLocaleString('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })}`
    : 'Repository update date unavailable';

  return (
    <article className="skill-row">
      <div className="skill-main">
        <h2 className="skill-title">
          <Link to={`/skills/${skill.id}`} className="skill-name">
            {skill.name}
          </Link>
        </h2>
        <Link to={`/?category=${skill.category}`} className="skill-inline-category">
          {skill.categoryName}
        </Link>
        <p className="skill-description">
          {skill.description || 'Description unavailable at the last refresh. Open the skill for source links.'}
        </p>
        <p className="skill-mobile-meta">
          <span>{skill.categoryName}</span>
          <span>{skill.installsDisplay} installs</span>
          <span>{skill.starsDisplay} stars</span>
          <span>{updated}</span>
        </p>
      </div>

      <div className="cell-category">
        <Link to={`/?category=${skill.category}`} className="category-label">
          {skill.categoryName}
        </Link>
      </div>

      <div className="cell-number cell-installs num" aria-label={`${skill.installsDisplay} installs`}>
        {skill.installsDisplay}
      </div>
      <div className="cell-number cell-stars num" aria-label={`${skill.starsDisplay} GitHub stars`}>
        {skill.starsDisplay}
      </div>
      <div className="cell-updated">
        <time dateTime={skill.repoUpdatedAt ?? undefined} title={updatedTitle}>
          {updated}
        </time>
      </div>

      <div className="row-actions">
        <button
          type="button"
          className={`row-icon-button${saved ? ' is-saved' : ''}`}
          onClick={() => onToggleSaved(skill.id)}
          aria-pressed={saved}
          aria-label={saved ? `Remove ${skill.name} from saved skills` : `Save ${skill.name}`}
          title={saved ? 'Remove from saved' : 'Save skill'}
        >
          <Bookmark size={17} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`row-icon-button${status === 'copied' ? ' is-copied' : ''}`}
          onClick={() => void copy(skill.installCommand)}
          aria-label={`Copy install command for ${skill.name}`}
          title="Copy install command"
        >
          {status === 'copied' ? (
            <Check size={17} aria-hidden="true" />
          ) : (
            <Copy size={17} aria-hidden="true" />
          )}
        </button>
        <span className="sr-only" role="status">
          {status === 'copied'
            ? `Install command for ${skill.name} copied.`
            : status === 'error'
              ? 'Clipboard copy failed. Open the skill to copy the command.'
              : ''}
        </span>
      </div>
    </article>
  );
}
