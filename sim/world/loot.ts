import type { Content, ItemBaseDef, RarityDef } from '../content/types.ts';
import { pickWeighted } from '../rng.ts';
import { writeFlags } from './flags.ts';
import { makeItem } from './ledger.ts';
import type { FightSource, ItemSource } from './ledger.ts';
import type { ItemInstance, PlayerState, World } from './types.ts';

function held(player: PlayerState): ReadonlySet<string> {
  const bases: Set<string> = new Set<string>();
  for (const item of Object.values(player.equipped)) if (item !== null) bases.add(item.base);
  for (const member of player.company) for (const item of Object.values(member.gear)) if (item !== null) bases.add(item.base);
  for (const item of player.inventory) if (item !== null) bases.add(item.base);
  return bases;
}

export function firstDropBases(content: Content, player: PlayerState, level: number): readonly ItemBaseDef[] {
  const owned: ReadonlySet<string> = held(player);
  return [...content.itemBases.values()].filter(
    (base: ItemBaseDef): boolean => base.dropWeight > 0 && base.power === null && base.minLevel <= level && base.slot !== null && player.equipped[base.slot] === null && !owned.has(base.id),
  );
}

function rank(content: Content, rarity: string | null): number {
  return rarity === null ? -1 : content.rarities.findIndex((candidate: RarityDef): boolean => candidate.id === rarity);
}

function fightSource(source: ItemSource): FightSource | null {
  switch (source.kind) {
    case 'monster':
    case 'boss':
    case 'moment':
      return source;
    case 'forge':
    case 'leader':
    case 'lifted':
    case 'first':
    case 'find':
    case 'cache':
    case 'start':
    case 'trader':
      return null;
  }
  return null;
}

function firstDrop(world: World, level: number, rarity: string | null, from: FightSource, hero: PlayerState): ItemInstance | null {
  const content: Content = world.content;
  const base: ItemBaseDef | null = pickWeighted(world.rng, firstDropBases(content, hero, level).map((candidate: ItemBaseDef): { weight: number; base: ItemBaseDef } => ({ weight: candidate.dropWeight, base: candidate })))?.base ?? null;
  if (base === null) return null;
  const floor: string = content.player.firstDrop.rarity;
  const chosen: string = rarity !== null && rank(content, rarity) > rank(content, floor) ? rarity : floor;
  return makeItem(world, level, base.id, chosen, { kind: 'first', base: base.id, from }, world.rng, null, hero);
}

export function rollDrop(world: World, level: number, rarity: string | null, source: ItemSource, floor: string | null = null, hero: PlayerState = world.player): ItemInstance | null {
  const flag: string = world.content.player.firstDrop.flag;
  const from: FightSource | null = fightSource(source);
  const wantFirst: boolean = hero.flags[flag] === undefined && floor === null && from !== null;
  if (wantFirst && world.ledger.tickets.length === 0) {
    return makeItem(world, level, null, rarity, source, world.rng, floor, hero);
  }
  const first: ItemInstance | null = wantFirst && from !== null ? firstDrop(world, level, rarity, from, hero) : null;
  const item: ItemInstance | null = first ?? makeItem(world, level, null, rarity, source, world.rng, floor, hero);
  if (item === null) return null;
  writeFlags(world, { [flag]: 'yes' }, hero);
  return item;
}
