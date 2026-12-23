import type { Content } from '../../sim/content/types.ts';
import { itemName } from '../../sim/items.ts';
import type { GroundItem } from '../../sim/world/types.ts';
import { promptText, use } from './prompts.ts';
import { t } from '../../sim/text/translate.ts';

export const PICKUP_NOTE = {
  bagClass: 'got-item',
  bagWaitMs: 500,
  bagMs: 220,
} as const;

export function pickupLine(content: Content, ground: GroundItem): string | null {
  return ground.content.kind === 'item' ? t('Picked up {item}', { item: itemName(content, ground.content.item) }) : null;
}

export function findLabel(touch: boolean): string {
  return promptText(touch, use(t('pick up')));
}
