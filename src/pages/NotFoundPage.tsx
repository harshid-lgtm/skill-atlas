import { ArrowLeft, MapPinOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../lib/useDocumentTitle';

export function NotFoundPage({ detail = false }: { detail?: boolean }) {
  useDocumentTitle('Not found');
  return (
    <div className="not-found page-enter">
      <span className="empty-state__icon" aria-hidden="true">
        <MapPinOff size={24} />
      </span>
      <p className="not-found__code">404 · Off the map</p>
      <h1>{detail ? 'That skill is not in this edition of the atlas.' : 'This page is not in the atlas.'}</h1>
      <p>
        The skill may have moved since the last refresh. Search all indexed skills or head back to
        the catalog.
      </p>
      <Link to="/" className="button button--primary">
        <ArrowLeft size={16} aria-hidden="true" />
        Back to all skills
      </Link>
    </div>
  );
}
