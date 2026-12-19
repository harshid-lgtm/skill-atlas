import { gunzipSync } from 'node:zlib';
import { parse as parseYaml } from 'yaml';
import { extract as tarExtract } from 'tar-stream';
import type { SkillMetadata } from '../../src/types';

export interface ParsedSkillFile {
  name: string;
  description: string;
  metadata: SkillMetadata;
  license: string | null;
  guide: string;
  path?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeSkillName(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_]+/g, '-');
}

export function parseSkillMarkdown(raw: string): ParsedSkillFile | null {
  const normalized = raw.replace(/^\uFEFF/, '');
  const match = normalized.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  if (!match) return null;
  let data: unknown;
  try {
    data = parseYaml(match[1]!);
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;
  const { name, description } = data;
  if (typeof name !== 'string' || typeof description !== 'string') return null;
  if (!name.trim() || !description.trim()) return null;

  const rawMetadata = isRecord(data.metadata) ? data.metadata : {};
  const metadata: SkillMetadata = { ...rawMetadata };
  if (typeof data.category === 'string' && !metadata.category) metadata.category = data.category;
  if (data.tags && !metadata.tags) metadata.tags = data.tags as string[];
  if (data.keywords && !metadata.keywords) metadata.keywords = data.keywords as string[];
  if (typeof data.author === 'string' && !metadata.author) metadata.author = data.author;
  if (typeof data.version === 'string' && !metadata.version) metadata.version = data.version;

  return {
    name: name.trim(),
    description: description.trim(),
    metadata,
    license: typeof data.license === 'string' ? data.license : null,
    guide: normalized.slice(match[0].length).trim(),
  };
}

export async function extractSkillMarkdownFiles(tarGz: Buffer): Promise<Map<string, string>> {
  let tarBytes: Buffer;
  try {
    tarBytes = gunzipSync(tarGz);
  } catch {
    throw new Error('Repository archive was not valid gzip.');
  }

  return await new Promise<Map<string, string>>((resolve, reject) => {
    const files = new Map<string, string>();
    const extractor = tarExtract();
    let failed = false;
    const fail = (error: unknown) => {
      if (failed) return;
      failed = true;
      reject(error instanceof Error ? error : new Error(String(error)));
    };
    extractor.on('error', fail);
    extractor.on('entry', (header, stream, next) => {
      const fullPath = header.name.replaceAll('\\', '/');
      const slash = fullPath.indexOf('/');
      const path = slash === -1 ? fullPath : fullPath.slice(slash + 1);
      const filename = path.split('/').pop()?.toLowerCase();
      const isFile = header.type === 'file' || header.type === 'contiguous-file';
      if (isFile && filename === 'skill.md' && header.size <= 1_500_000) {
        const chunks: Buffer[] = [];
        stream.on('data', (chunk: unknown) => chunks.push(Buffer.from(chunk as Uint8Array)));
        stream.on('end', () => {
          files.set(path, Buffer.concat(chunks).toString('utf8'));
          next();
        });
        stream.on('error', fail);
      } else {
        stream.on('end', next);
        stream.resume();
      }
    });
    extractor.on('finish', () => {
      if (!failed) resolve(files);
    });
    extractor.end(tarBytes);
  });
}

export interface RepoSkill {
  parsed: ParsedSkillFile;
  path: string;
  directoryName: string;
}

export function findSkillInRepo(
  skills: readonly RepoSkill[],
  skillId: string,
): RepoSkill | null {
  const wanted = normalizeSkillName(skillId);
  const exact = skills
    .filter((skill) => skill.parsed.name === skillId)
    .sort((a, b) => a.path.split('/').length - b.path.split('/').length || a.path.localeCompare(b.path));
  if (exact.length > 0) return exact[0]!;

  const normalized = skills
    .filter((skill) => normalizeSkillName(skill.parsed.name) === wanted)
    .sort((a, b) => a.path.split('/').length - b.path.split('/').length || a.path.localeCompare(b.path));
  if (normalized.length > 0) return normalized[0]!;

  const directory = skills
    .filter((skill) => normalizeSkillName(skill.directoryName) === wanted)
    .sort((a, b) => a.path.split('/').length - b.path.split('/').length || a.path.localeCompare(b.path));
  return directory[0] ?? null;
}
