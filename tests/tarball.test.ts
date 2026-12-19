import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import test from 'node:test';
import { pack as tarPack } from 'tar-stream';
import {
  extractSkillMarkdownFiles,
  findSkillInRepo,
  parseSkillMarkdown,
  type RepoSkill,
} from '../scripts/lib/skill-file.ts';

async function archive(files: Record<string, string>): Promise<Buffer> {
  const pack = tarPack();
  const chunks: Buffer[] = [];
  pack.on('data', (chunk: unknown) => chunks.push(Buffer.from(chunk as Uint8Array)));
  const finished = new Promise<void>((resolve, reject) => {
    pack.on('end', resolve);
    pack.on('error', reject);
  });
  for (const [name, content] of Object.entries(files)) {
    const bytes = Buffer.from(content, 'utf8');
    pack.entry({ name, size: bytes.byteLength }, bytes);
  }
  pack.finalize();
  await finished;
  return gzipSync(Buffer.concat(chunks));
}

test('tar extraction reads only SKILL.md files and strips the archive root', async () => {
  const bytes = await archive({
    'repo-main/README.md': '# Repo readme',
    'repo-main/skills/alpha/SKILL.md': '---\nname: alpha\ndescription: Alpha skill\n---\nAlpha guide',
    'repo-main/skills/beta/skill.md': '---\nname: beta\ndescription: Beta skill\n---\nBeta guide',
    'repo-main/assets/logo.png': 'not really a png',
  });
  const files = await extractSkillMarkdownFiles(bytes);
  assert.deepEqual([...files.keys()].sort(), ['skills/alpha/SKILL.md', 'skills/beta/skill.md']);
  assert.match(files.get('skills/alpha/SKILL.md') ?? '', /Alpha guide/);
  await assert.rejects(() => extractSkillMarkdownFiles(Buffer.from('not gzip')), /valid gzip/);
});

test('matching a skills.sh slug finds the corresponding frontmatter or directory', () => {
  const alpha = parseSkillMarkdown('---\nname: example-alpha\ndescription: Alpha\n---\nGuide')!;
  const second = parseSkillMarkdown('---\nname: display-name\ndescription: Second\n---\nGuide')!;
  const skills: RepoSkill[] = [
    { parsed: alpha, path: 'skills/alpha/SKILL.md', directoryName: 'alpha' },
    { parsed: second, path: 'skills/tool-name/SKILL.md', directoryName: 'tool-name' },
  ];
  assert.equal(findSkillInRepo(skills, 'example-alpha')?.path, 'skills/alpha/SKILL.md');
  assert.equal(findSkillInRepo(skills, 'tool-name')?.path, 'skills/tool-name/SKILL.md');
  assert.equal(findSkillInRepo(skills, 'missing'), null);
});
