import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const configuredBase = process.env.VITE_BASE_PATH || '/';
const base = configuredBase.endsWith('/') ? configuredBase : `${configuredBase}/`;
const dist = new URL('../dist/', import.meta.url);
const index = new URL('index.html', dist);

if (!existsSync(index)) throw new Error('dist/index.html is missing; run vite build first.');

const html = readFileSync(index, 'utf8');
const expectedAssets = `src="${base}assets/`;
if (!html.includes(expectedAssets)) {
  throw new Error(`Built index does not reference JavaScript under ${base}assets/ (set VITE_BASE_PATH before building).`);
}

// GitHub Pages serves 404.html for unknown paths. The client-side router then
// reads the deep link from window.location and renders the catalog detail.
copyFileSync(index, new URL('404.html', dist));
writeFileSync(new URL('.nojekyll', dist), '');
console.log(`GitHub Pages build prepared: base ${base}, 404.html fallback and .nojekyll written.`);
