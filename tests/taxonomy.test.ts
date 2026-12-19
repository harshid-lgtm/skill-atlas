import assert from 'node:assert/strict';
import test from 'node:test';
import { CATEGORIES, categorize, deriveTags, getCategory, inferTags, normalizeTag } from '../src/lib/taxonomy.ts';

test('category ids are unique and every category has a description', () => {
  assert.equal(new Set(CATEGORIES.map((category) => category.id)).size, CATEGORIES.length);
  assert.ok(CATEGORIES.every((category) => category.description.length > 20));
  assert.equal(getCategory('media-creative').name, 'Media & creative');
});

test('explicit metadata categories win over inference and aliases normalize', () => {
  assert.deepEqual(categorize('agent-browser', 'Browser automation for AI agents', { category: 'Marketing' }), {
    category: 'growth-content',
    categorySource: 'metadata',
  });
  assert.deepEqual(categorize('some-tool', 'A design helper', { category: 'frontend' }), {
    category: 'design-frontend',
    categorySource: 'metadata',
  });
  assert.deepEqual(categorize('some-tool', 'An accessible UI design helper', {}), {
    category: 'design-frontend',
    categorySource: 'inferred',
  });
});

test('inference recognizes distinct areas of work from real skill language', () => {
  assert.equal(categorize('agent-browser', 'Browser automation CLI for AI agents. Browser automation for testing web apps.', {}).category, 'ai-automation');
  assert.equal(categorize('frontend-design', 'Distinctive visual design for UI, typography, and interfaces.', {}).category, 'design-frontend');
  assert.equal(categorize('hyperframes', 'Make and render any video with HyperFrames: launch films, music videos and rendered video clips.', {}).category, 'media-creative');
  assert.equal(categorize('seo-audit', 'Audit SEO, search engine rankings, meta tags and technical search performance.', {}).category, 'growth-content');
  assert.equal(categorize('tdd-workflow', 'Use test-driven development, red-green-refactor, unit tests and verification.', {}).category, 'testing-security');
  assert.equal(categorize('supabase-postgres', 'Postgres database schema, migrations, indexes and SQL performance.', {}).category, 'data-backend');
  assert.equal(categorize('deploy-cloudflare', 'Deploy serverless Workers and manage Cloudflare infrastructure.', {}).category, 'cloud-devops');
  assert.equal(categorize('codebase-design', 'Design deep modules, seams and a shared architecture vocabulary for a codebase.', {}).category, 'engineering');
  assert.equal(categorize('triage', 'Move issues and pull requests through triage states and write briefs.', {}).category, 'workflow-docs');
});

test('inferred tags are scored toward the skill subject rather than passing mentions', () => {
  const react = inferTags(
    'vercel-react-best-practices',
    'React and Next.js performance optimization guidelines. React components, Next.js pages and React performance patterns.',
  );
  assert.ok(react.includes('react'));
  assert.ok(react.includes('nextjs'));
  assert.ok(react.includes('performance'));
  assert.ok(!react.includes('writing'));

  const browser = inferTags('agent-browser', 'Browser automation CLI for AI agents. Browser automation for testing web apps.');
  assert.deepEqual(browser.slice(0, 3).sort(), ['agents', 'automation', 'browser']);
  assert.ok(!browser.includes('cloud'));

  const video = inferTags('hyperframes', 'Make and edit any video with HyperFrames. Render a video for launch films and music videos.');
  assert.ok(video.includes('video'));
  assert.ok(video.includes('hyperframes'));
});

test('metadata tags are normalized, merged, capped and marked as mixed', () => {
  assert.equal(normalizeTag('  Best Practices! '), 'best-practices');
  const derived = deriveTags(
    'react-tool',
    'React React React performance and React component patterns.',
    { tags: ['UI Craft', 'best practices'], keywords: 'React, frontend' },
  );
  assert.equal(derived.tagOrigin, 'mixed');
  assert.ok(derived.tags.includes('ui-craft'));
  assert.ok(derived.tags.includes('best-practices'));
  assert.ok(derived.tags.length <= 6);
  assert.deepEqual(deriveTags('opaque', 'Nothing recognizable here.', {}), { tags: ['general'], tagOrigin: 'inferred' });
});
