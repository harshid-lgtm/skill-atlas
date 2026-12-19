import { createHash } from 'node:crypto';
import type { SkillRecord } from '../../src/types.ts';

export const DEFAULT_MIN_PUBLISH_RATIO = 0.7;

/**
 * Content-addressed guide snapshots let the metadata index switch to a new
 * release in one rename, without exposing a half-rebuilt guide directory.
 */
export function computeGuideVersion(records: readonly SkillRecord[]): string {
  const hash = createHash('sha256');
  for (const record of [...records].sort((a, b) => a.id.localeCompare(b.id))) {
    hash.update(record.id).update('\0').update(record.path ?? '').update('\0').update(record.guide).update('\0');
  }
  return hash.digest('hex').slice(0, 12);
}

export interface PublishSizeCheck {
  allowed: boolean;
  reason?: string;
}

export function checkPublishSize(input: {
  previousSkillCount: number;
  nextSkillCount: number;
  minRatio?: number;
}): PublishSizeCheck {
  if (input.nextSkillCount <= 0) {
    return { allowed: false, reason: 'Ingestion found no complete skill records.' };
  }
  if (input.previousSkillCount < 20) return { allowed: true };

  const ratio = input.minRatio ?? DEFAULT_MIN_PUBLISH_RATIO;
  const minimum = Math.ceil(input.previousSkillCount * ratio);
  if (input.nextSkillCount < minimum) {
    return {
      allowed: false,
      reason:
        `Refusing to replace ${input.previousSkillCount} skills with ${input.nextSkillCount}: ` +
        `this is below the ${Math.round(ratio * 100)}% sanity floor (${minimum}). ` +
        'The existing catalog was left unchanged. Check the sitemap refresh or set MIN_PUBLISH_RATIO to override.',
    };
  }
  return { allowed: true };
}
