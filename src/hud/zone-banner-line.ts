import { t } from '../../sim/text/translate.ts';
import type { World } from '../../sim/world/types.ts';
import { shapedLine } from './run-table-model.ts';

export function zoneBannerLine(world: World): string | null {
  return shapedLine(world, world.zone.id) ?? (world.zone.kind === 'town' ? t('Safe ground. Your flasks are full.') : null);
}
