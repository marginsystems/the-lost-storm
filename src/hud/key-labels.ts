import type { SkillDef } from '../../sim/content/types.ts';
import type { World } from '../../sim/world/types.ts';
import type { ActionId, ResolvedKeys } from '../settings/bindings.ts';
import { slotAction } from '../settings/bindings.ts';
import { key, t } from '../../sim/text/translate.ts';

const NAMED: Readonly<Record<string, ActionId>> = {
  inventory: 'inventory',
  tree: 'tree',
  map: 'map',
  flask: 'flask1',
  names: 'names',
};

export function hintAction(name: string): ActionId | null {
  const slot: RegExpMatchArray | null = name.match(/^slot_(\d+)$/);
  return slot !== null ? slotAction(Number(slot[1]) - 1) : (NAMED[name] ?? null);
}

export function keyLabel(keys: ResolvedKeys, name: string): string {
  const action: ActionId | null = hintAction(name);
  return action === null ? '' : keys.labelOf(action);
}

export const TOUCH_NAMES = {
  icon: 'tag',
  name: key('Show item names'),
} as const;

export const TOUCH_FLASK = {
  icon: 'flask',
  name: key('Life flask'),
} as const;

export const PANEL_ICONS = {
  inventory: 'armour',
  character: 'bust',
  tree: 'fork',
  map: 'eye',
} as const;

export type TouchLabel = { readonly kind: 'icon'; readonly icon: string; readonly name: string } | { readonly kind: 'words'; readonly text: string };

export function touchLabel(world: World, name: string): TouchLabel {
  const slot: RegExpMatchArray | null = name.match(/^slot_(\d+)$/);
  if (slot !== null) {
    const skill: SkillDef | null = world.player.skills[Number(slot[1]) - 1] ?? null;
    return skill === null ? { kind: 'words', text: '' } : { kind: 'icon', icon: skill.icon, name: skill.name };
  }
  switch (name) {
    case 'inventory':
      return { kind: 'icon', icon: PANEL_ICONS.inventory, name: t('Inventory') };
    case 'tree':
      return { kind: 'icon', icon: PANEL_ICONS.tree, name: t('Skill Tree') };
    case 'map':
      return { kind: 'icon', icon: PANEL_ICONS.map, name: t('Map') };
    case 'flask':
      return { kind: 'icon', icon: TOUCH_FLASK.icon, name: t(TOUCH_FLASK.name) };
    case 'names':
      return { kind: 'icon', icon: TOUCH_NAMES.icon, name: t(TOUCH_NAMES.name) };
    default:
      return { kind: 'words', text: '' };
  }
}
