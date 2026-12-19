import type { Category, CategoryId, CategorySource, SkillMetadata } from '../types';

export const CATEGORIES: readonly Category[] = [
  {
    id: 'design-frontend',
    name: 'Design & frontend',
    description: 'Interface craft, components, accessibility, and client-side engineering.',
  },
  {
    id: 'media-creative',
    name: 'Media & creative',
    description: 'Video, images, presentations, and visual production.',
  },
  {
    id: 'engineering',
    name: 'Engineering',
    description: 'Architecture, languages, debugging, code review, and developer craft.',
  },
  {
    id: 'testing-security',
    name: 'Testing & security',
    description: 'Tests, verification, audits, and safer systems.',
  },
  {
    id: 'data-backend',
    name: 'Data & backend',
    description: 'Databases, APIs, schemas, and data workflows.',
  },
  {
    id: 'cloud-devops',
    name: 'Cloud & DevOps',
    description: 'Deployment, infrastructure, observability, and operations.',
  },
  {
    id: 'ai-automation',
    name: 'AI & automation',
    description: 'Agents, prompts, browser automation, and model workflows.',
  },
  {
    id: 'growth-content',
    name: 'Growth & content',
    description: 'Marketing, SEO, copy, campaigns, and publishing.',
  },
  {
    id: 'workflow-docs',
    name: 'Workflow & docs',
    description: 'Planning, writing, documentation, and team process.',
  },
] as const;

const CATEGORY_BY_ID = new Map(CATEGORIES.map((category) => [category.id, category]));

const CATEGORY_ALIASES: Record<string, CategoryId> = {
  frontend: 'design-frontend',
  'front-end': 'design-frontend',
  design: 'design-frontend',
  ui: 'design-frontend',
  ux: 'design-frontend',
  react: 'design-frontend',
  mobile: 'design-frontend',
  creative: 'media-creative',
  media: 'media-creative',
  video: 'media-creative',
  image: 'media-creative',
  presentation: 'media-creative',
  code: 'engineering',
  development: 'engineering',
  dev: 'engineering',
  software: 'engineering',
  backend: 'data-backend',
  data: 'data-backend',
  database: 'data-backend',
  databases: 'data-backend',
  devops: 'cloud-devops',
  cloud: 'cloud-devops',
  infrastructure: 'cloud-devops',
  testing: 'testing-security',
  security: 'testing-security',
  quality: 'testing-security',
  ai: 'ai-automation',
  agents: 'ai-automation',
  automation: 'ai-automation',
  marketing: 'growth-content',
  growth: 'growth-content',
  content: 'growth-content',
  seo: 'growth-content',
  writing: 'workflow-docs',
  docs: 'workflow-docs',
  documentation: 'workflow-docs',
  workflow: 'workflow-docs',
  productivity: 'workflow-docs',
  product: 'workflow-docs',
};

interface CategoryRule {
  id: CategoryId;
  pattern: RegExp;
  weight: number;
}

// These rules answer "what job does this skill help with?" and only run when
// metadata does not name a category. Each matching phrase adds its rule's weight.
const CATEGORY_RULES: readonly CategoryRule[] = [
  {
    id: 'testing-security',
    pattern: /\b(tests?|testing|tdd|playwright|vitest|jest|cypress|qa|security|secure|vulnerab\w*|owasp|threat model\w*|penetration|pentest|audit|lint|regression|coverage|verify|verification)\b/gi,
    weight: 3,
  },
  {
    id: 'design-frontend',
    pattern: /\b(react|react native|next\.?js|frontend|front-end|ui|ux|css|tailwind|shadcn|components?|accessib\w*|a11y|design systems?|animation|animations|motion|responsive|typography|figma|wireframe|visual design|expo|swiftui|view transitions|web interface|interface craft)\b/gi,
    weight: 4,
  },
  {
    id: 'cloud-devops',
    pattern: /\b(deploy|deployment|deployments|vercel|cloudflare|aws|azure|gcp|docker|kubernetes|k8s|devops|ci\/cd|github actions|terraform|infrastructure|serverless|workers|observability|monitoring|sre|nix|linux|shell|turborepo|provisioning|credentials|ci secrets)\b/gi,
    weight: 4,
  },
  {
    id: 'data-backend',
    pattern: /\b(supabase|postgres|postgresql|database|databases|sql|schema|migration|migrations|firebase|firestore|mongodb|convex|redis|backend|back-end|graphql|rest|prisma|drizzle|data model|etl|excel|spreadsheet|spreadsheets)\b/gi,
    weight: 4,
  },
  {
    id: 'growth-content',
    pattern: /\b(marketing|seo|copywriting|social media|newsletter|email marketing|campaign|campaigns|conversion|cro|pricing|launch|brand|ads|advertising|growth|sales|cold email|influencer|podcast|public relations)\b/gi,
    weight: 5,
  },
  {
    id: 'ai-automation',
    pattern: /\b(agent|agents|subagent|subagents|llm|llms|rag|prompt|prompts|prompting|mcp|model context|openai|claude|gemini|ai sdk|automation|browser automation|browser use|browser-use|computer use|chatbot|embedding|embeddings|ai image|ai video|image generation|video generation|agent skills?)\b/gi,
    weight: 4,
  },
  {
    id: 'workflow-docs',
    pattern: /\b(documentation|docs|readme|writing|plan|plans|planning|notes|handoff|brainstorm|brainstorming|meeting|meetings|prd|spec|specs|pdf|docx|markdown|research|productivity|knowledge|organize|checklist|requirements|triage|issue tracker|pull requests?|\bprs?\b|briefs?|questionnaires?|message|re-?pitch|feedback|router|decision tickets?|glossary|\badrs?\b)\b/gi,
    weight: 3,
  },
  {
    id: 'engineering',
    pattern: /\b(code|codebase|software|typescript|javascript|python|rust|golang|java|git|refactor|refactoring|architecture|debug|debugging|pattern|patterns|programming|developer|cli|sdk|framework|monorepo|dependency|dependencies|build|performance|best practices|modules?|domain model\w*|api design|designing|engineer\w*|reviewing)\b/gi,
    weight: 3,
  },
  {
    id: 'media-creative',
    pattern: /\b(video|videos|filmmaking|slideshow|slides|presentations?|decks?|motion graphics|storyboards?|voiceover|voice-over|music videos?|image generation|ai image|ai video|text-to-image|thumbnails?|hyperframes|remotion)\b/gi,
    weight: 5,
  },
];

export const MAX_TAGS = 6;

interface TagRule {
  tag: string;
  pattern: RegExp;
}

// Tags are scored: a name match counts six, and repeated description matches
// count up to three. This keeps a passing mention ("writing, reviewing…")
// below the skill's actual subject.
const TAG_RULES: readonly TagRule[] = [
  { tag: 'agent-skills', pattern: /\bagent skills?\b/gi },
  { tag: 'discovery', pattern: /\b(find skills?|skill discovery|discover and install.*skills?|find and install.*skills?|find or install a skill)\b/gi },
  { tag: 'browser', pattern: /\b(browser|chrome devtools|computer use)\b/gi },
  { tag: 'agents', pattern: /\b(agent|agents|subagent|subagents)\b/gi },
  { tag: 'prompts', pattern: /\b(prompt|prompts|prompting)\b/gi },
  { tag: 'mcp', pattern: /\b(mcp|model context protocol)\b/gi },
  { tag: 'llm', pattern: /\b(llm|llms|language models?|ai sdk|openai|claude|gemini)\b/gi },
  { tag: 'automation', pattern: /\b(automat\w*|workflow automation)\b/gi },
  { tag: 'video', pattern: /\b(video|videos|filmmaking|motion graphics|voiceover|voice-over)\b/gi },
  { tag: 'remotion', pattern: /\bremotion\b/gi },
  { tag: 'hyperframes', pattern: /\bhyperframes\b/gi },
  { tag: 'slides', pattern: /\b(slideshow|slides|presentations?|decks?|speaker notes)\b/gi },
  { tag: 'figma', pattern: /\bfigma\b/gi },
  { tag: 'image-generation', pattern: /\b(image generation|image models?|generate images?|text-to-image|ai image)\b/gi },
  { tag: 'react', pattern: /\breact(?:\.js|js)?\b/gi },
  { tag: 'react-native', pattern: /\breact native\b/gi },
  { tag: 'nextjs', pattern: /\bnext\.?js\b/gi },
  { tag: 'typescript', pattern: /\btypescript\b/gi },
  { tag: 'javascript', pattern: /\bjavascript\b/gi },
  { tag: 'python', pattern: /\bpython\b/gi },
  { tag: 'rust', pattern: /\brust\b/gi },
  { tag: 'golang', pattern: /\bgolang\b|\bgo (?:api|code|project|module|package|service)\b/gi },
  { tag: 'frontend', pattern: /\bfront-?end\b/gi },
  { tag: 'design', pattern: /\b(design|designer|ui\/ux|wireframe|visual craft|interface craft)\b/gi },
  { tag: 'accessibility', pattern: /\b(accessib\w*|a11y|wcag)\b/gi },
  { tag: 'css', pattern: /\b(css|tailwind|styled-components|sass)\b/gi },
  { tag: 'ui-components', pattern: /\b(components?|shadcn|design system|radix|headless ui)\b/gi },
  { tag: 'animation', pattern: /\b(animat\w*|view transitions?|motion|framer)\b/gi },
  { tag: 'testing', pattern: /\b(tests?|testing|tdd|test-driven|playwright|vitest|jest|cypress|end-to-end|e2e)\b/gi },
  { tag: 'security', pattern: /\b(security|secure|vulnerab\w*|owasp|hardening|threat model\w*)\b/gi },
  { tag: 'code-review', pattern: /\b(code review|review)\b/gi },
  { tag: 'debugging', pattern: /\b(debug\w*|troubleshoot\w*|root cause)\b/gi },
  { tag: 'performance', pattern: /\b(performance|optimi[sz]\w*|bundle size|core web vitals|lazy loading|profiling)\b/gi },
  { tag: 'architecture', pattern: /\b(architecture|architectural|design patterns?|system design|monorepo|refactor\w*|modules?|seams?|deep modules?)\b/gi },
  { tag: 'database', pattern: /\b(database|databases|postgres\w*|sql|firestore|mongodb|supabase|redis|convex|prisma|drizzle)\b/gi },
  { tag: 'backend', pattern: /\b(back-?end|server-side|api endpoints?|rest api|graphql)\b/gi },
  { tag: 'api', pattern: /\b(api design|rest api|graphql api|api endpoints?|openapi|api client|api integration|apis? for)\b/gi },
  { tag: 'cloud', pattern: /\b(cloud|aws|azure|gcp|workers|serverless|infrastructure|foundry)\b/gi },
  { tag: 'deployment', pattern: /\b(deploy\w*|release|preview deployment|production)\b/gi },
  { tag: 'vercel', pattern: /\bvercel\b/gi },
  { tag: 'cloudflare', pattern: /\bcloudflare\b/gi },
  { tag: 'github', pattern: /\bgithub\b/gi },
  { tag: 'git', pattern: /\bgit\b/gi },
  { tag: 'mobile', pattern: /\b(mobile|ios|android|swiftui|expo)\b/gi },
  { tag: 'marketing', pattern: /\b(marketing|campaigns?|growth|advertis\w*|ads)\b/gi },
  { tag: 'seo', pattern: /\b(seo|search engine|keywords?|serp|aeo|geo|ai search)\b/gi },
  { tag: 'copywriting', pattern: /\b(copywriting|copy (?:editing|writing)|headlines?|landing page|sales page|messaging|email copy|cold emails?)\b/gi },
  { tag: 'content', pattern: /\b(content|newsletter|blog|social media|publishing|editorial)\b/gi },
  { tag: 'pricing', pattern: /\b(pricing|prices?|paywalls?|monetization|offers?)\b/gi },
  { tag: 'research', pattern: /\b(research\w*|competitive analysis|user interviews?|customer interviews?|primary sources)\b/gi },
  { tag: 'writing', pattern: /\b(prose|proofread\w*|style guide|grammar|tone of voice|docs voice|writing (?:style|guide|guidelines|documentation|docs|content)|technical writing|editing prose|readme|documentation)\b/gi },
  { tag: 'planning', pattern: /\b(plans?|planning|roadmap|requirements?|specs?|prd|questionnaires?)\b/gi },
  { tag: 'docs', pattern: /\b(docs|documentation|markdown|readme|glossary|\badrs?\b)\b/gi },
  { tag: 'pdf', pattern: /\bpdfs?\b/gi },
  { tag: 'office', pattern: /\b(docx|xlsx|pptx|office|spreadsheets?|powerpoint|word documents?)\b/gi },
  { tag: 'data', pattern: /\b(data (?:analysis|analytics|engineering|pipelines?|modeling|models|processing|quality|science|workflows?)|datasets?|etl|analytics|spreadsheets?|excel)\b/gi },
  { tag: 'product', pattern: /\b(product|roadmap|prd|user research|customer|customers)\b/gi },
  { tag: 'workflow', pattern: /\b(workflow|process|productivity|task|issue tracker|triage|project management)\b/gi },
  { tag: 'cli', pattern: /\b(cli|command line|command-line)\b/gi },
];

const STOP_WORDS = new Set([
  'about', 'after', 'again', 'also', 'always', 'another', 'application', 'applications', 'based',
  'before', 'being', 'between', 'build', 'building', 'code', 'create', 'from', 'have', 'includes',
  'into', 'more', 'most', 'need', 'other', 'over', 'should', 'some', 'such', 'tasks', 'than', 'that',
  'their', 'them', 'then', 'these', 'they', 'this', 'those', 'through', 'using', 'when', 'where',
  'which', 'while', 'with', 'without', 'work', 'works', 'your', 'you', 'use', 'used', 'skill',
  'skills', 'guide', 'guidelines', 'best', 'practices', 'helps', 'help', 'make', 'makes', 'can', 'will',
  'only', 'every', 'each', 'much', 'many', 'well', 'very', 'like', 'just', 'project', 'projects', 'user',
  'users', 'what', 'want', 'wants', 'does', 'doing', 'done', 'onto', 'within', 'across',
]);

function isCategoryId(value: string): value is CategoryId {
  return CATEGORY_BY_ID.has(value as CategoryId);
}

function slugifyCategory(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_/]+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-');
}

export function normalizeTag(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9+#.]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function getMetadataTags(metadata: SkillMetadata): string[] {
  const sources = [metadata.tags, metadata.keywords];
  const raw: string[] = [];
  for (const source of sources) {
    if (Array.isArray(source)) {
      for (const item of source) if (typeof item === 'string') raw.push(item);
    } else if (typeof source === 'string') {
      raw.push(...source.split(/[,\n]/));
    }
  }
  return [...new Set(raw.map(normalizeTag).filter((tag) => tag.length >= 2))];
}

function countMatches(text: string, pattern: RegExp): number {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  return text.match(new RegExp(pattern.source, flags))?.length ?? 0;
}

export function inferTags(name: string, description: string): string[] {
  const nameText = name.replace(/[-_]+/g, ' ');
  return TAG_RULES.map((rule, order) => {
    const nameHits = countMatches(nameText, rule.pattern);
    const descriptionHits = countMatches(description, rule.pattern);
    return { tag: rule.tag, order, score: nameHits * 6 + Math.min(descriptionHits, 3) };
  })
    .filter((entry) => entry.score >= 2)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, MAX_TAGS)
    .map((entry) => entry.tag);
}

export function deriveTags(
  name: string,
  description: string,
  metadata: SkillMetadata,
): { tags: string[]; tagOrigin: 'metadata' | 'inferred' | 'mixed' } {
  const metadataTags = getMetadataTags(metadata);
  const inferred = inferTags(name, description);
  const tags = [...new Set([...metadataTags, ...inferred])].slice(0, MAX_TAGS);
  if (tags.length === 0) return { tags: ['general'], tagOrigin: 'inferred' };
  return {
    tags,
    tagOrigin:
      metadataTags.length > 0 && inferred.length > 0
        ? 'mixed'
        : metadataTags.length > 0
          ? 'metadata'
          : 'inferred',
  };
}

export function getCategory(id: CategoryId): Category {
  return CATEGORY_BY_ID.get(id)!;
}

export function categorize(
  name: string,
  description: string,
  metadata: SkillMetadata,
): { category: CategoryId; categorySource: CategorySource } {
  const explicit = typeof metadata.category === 'string' ? metadata.category : undefined;
  if (explicit) {
    const slug = slugifyCategory(explicit);
    if (isCategoryId(slug)) return { category: slug, categorySource: 'metadata' };
    if (CATEGORY_ALIASES[slug]) return { category: CATEGORY_ALIASES[slug], categorySource: 'metadata' };
  }

  const text = `${name.replace(/[-_]+/g, ' ')}. ${description}`;
  const scores = new Map<CategoryId, number>();
  for (const rule of CATEGORY_RULES) {
    const score = countMatches(text, rule.pattern) * rule.weight;
    if (score > 0) scores.set(rule.id, (scores.get(rule.id) ?? 0) + score);
  }
  let best: CategoryId = 'engineering';
  let bestScore = 0;
  for (const rule of CATEGORY_RULES) {
    const score = scores.get(rule.id) ?? 0;
    if (score > bestScore) {
      best = rule.id;
      bestScore = score;
    }
  }
  return { category: best, categorySource: 'inferred' };
}

export function meaningfulWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+#.-]+/g, ' ')
    .split(/\s+/)
    .map((word) => word.replace(/^[.-]+|[.-]+$/g, ''))
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word));
}
