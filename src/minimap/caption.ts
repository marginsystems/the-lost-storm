import type { World } from '../../sim/world/types.ts';
import type { LevelSpan } from '../../sim/world/spawn.ts';
import { levelSpan } from '../../sim/world/spawn.ts';
import { t } from '../../sim/text/translate.ts';

export function zoneLevelText(world: World): string | null {
  if (world.zone.kind !== 'wild') return null;
  const span: LevelSpan = levelSpan(world);
  return span.least === span.most ? t('Level {level}', { level: span.least }) : t('Level {least}–{most}', { least: span.least, most: span.most });
}
