import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { loadCatalog } from './data/catalog';
import './styles.css';

const container = document.getElementById('root')!;
const root = createRoot(container);

loadCatalog()
  .then(() => {
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  })
  .catch((error: unknown) => {
    console.error('Could not load the catalog index.', error);
    root.render(
      <div className="fatal-error" role="alert">
        <p className="fatal-error__code">Skill Atlas could not open the catalog.</p>
        <h1>The catalog index did not load.</h1>
        <p>
          Make sure the local server is still running, then try again. You can also rerun{' '}
          <code>npm run ingest</code> to rebuild the catalog.
        </p>
        <button type="button" className="button button--primary" onClick={() => window.location.reload()}>
          Retry loading Skill Atlas
        </button>
      </div>,
    );
  });
