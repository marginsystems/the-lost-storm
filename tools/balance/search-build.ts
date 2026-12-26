import { heroWears } from '../../sim/content/item-rules.ts';
import { ITEM_SLOTS } from '../../sim/content/types.ts';
import type { Content, ItemBaseDef, ItemSlot } from '../../sim/content/types.ts';
import { emptyEquipment, generateItem } from '../../sim/items.ts';
import { wouldPassLimit } from '../../sim/powers.ts';
import type { Rng } from '../../sim/rng.ts';
import { buildPoints, mustBeLegal } from '../../sim/rl/build.ts';
import type { Build } from '../../sim/rl/build.ts';
import { DUEL_KIT } from '../../sim/rl/kit.ts';
import { barChoices, growRoute, mutateBuild, weaponGroupId } from '../../sim/rl/tree-build.ts';
import type { Equipment } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';

export interface Candidate {
  readonly build: Build;
  readonly gear: Equipment;
}

export const SEARCH_BUDGET = { skills: 4, powers: 3 } as const;

function pick<T>(rng: Rng, options: readonly T[]): T {
  return must(options[rng.int(0, options.length - 1)], 'empty search pool');
}

function shuffle<T>(rng: Rng, options: readonly T[]): T[] {
  const pool: T[] = [...options];
  const result: T[] = [];
  while (pool.length > 0) result.push(must(pool.splice(rng.int(0, pool.length - 1), 1)[0], 'draw'));
  return result;
}

function roll(content: Content, rng: Rng, level: number, weapon: string, gear: Equipment, slot: ItemSlot, legendary: boolean): void {
  const group = weaponGroupId(content, weapon);
  const options = [...content.itemBases.values()].filter((item: ItemBaseDef): boolean =>
    item.slot === slot && item.minLevel <= level && item.dropWeight > 0 && heroWears(content, item)
    && (item.power !== null) === legendary && (slot !== 'weapon' || weaponGroupId(content, item.id) === group));
  const base = pick(rng, options);
  const piece = must(generateItem(content, rng, 10000 + ITEM_SLOTS.indexOf(slot), level, base.id, DUEL_KIT.rareRarity), base.id);
  if (wouldPassLimit(content, gear, piece)) throw new Error('search exceeded legendary limit');
  gear[slot] = piece;
}

function fill(content: Content, rng: Rng, level: number, build: Build): Build {
  const spare = barChoices(content, build.route, level).filter((id: string): boolean => !build.skills.includes(id));
  const skills: string[] = [...build.skills, ...shuffle(rng, spare)].slice(0, SEARCH_BUDGET.skills);
  if (build.route.length !== buildPoints(content, level)) throw new Error('unspent points');
  return mustBeLegal(content, DUEL_KIT, { ...build, skills }, 'search', level);
}

export function founder(content: Content, rng: Rng, level: number, weapon: string): Candidate {
  const route = growRoute(content, rng, [], buildPoints(content, level), weaponGroupId(content, weapon));
  const build = fill(content, rng, level, { name: 'Search', weapon, route, skills: [], hero: null });
  const gear = emptyEquipment();
  const legendary = new Set(shuffle(rng, ITEM_SLOTS).slice(0, SEARCH_BUDGET.powers));
  for (const slot of ITEM_SLOTS) roll(content, rng, level, weapon, gear, slot, legendary.has(slot));
  return { build, gear };
}

export function offspring(content: Content, rng: Rng, level: number, parent: Candidate, kind: number): Candidate {
  const gear = { ...parent.gear };
  let build: Build = parent.build;
  if (kind === 0 || kind === 3) {
    const slot = pick(rng, ITEM_SLOTS);
    const powered = (key: ItemSlot): boolean => must(content.itemBases.get(must(gear[key], key).base), key).power !== null;
    if (rng.chance(0.5)) {
      const other = pick(rng, ITEM_SLOTS.filter((key: ItemSlot): boolean => powered(key) !== powered(slot)));
      const first: boolean = powered(slot);
      roll(content, rng, level, build.weapon, gear, slot, !first);
      roll(content, rng, level, build.weapon, gear, other, first);
    } else roll(content, rng, level, build.weapon, gear, slot, powered(slot));
  }
  if (kind === 1 || kind === 3) {
    const kit = { ...DUEL_KIT, weapons: [build.weapon] };
    build = mutateBuild(content, kit, rng, build, level);
  }
  if (kind === 2) {
    const keep = parent.build.route.slice(0, rng.int(0, parent.build.route.length - 1));
    const route = growRoute(content, rng, keep, buildPoints(content, level), weaponGroupId(content, build.weapon));
    build = { ...build, route, skills: [] };
  }
  return { build: fill(content, rng, level, build), gear };
}
