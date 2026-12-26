import { isFields } from '../content/read.ts';
import type { World, WorldEvent } from '../world/types.ts';
import type { ContentIndex, EntityRef } from './codec.ts';
import { contentIndex, decodeValue, encodeValue } from './codec.ts';

export const PRIVATE_EVENTS: ReadonlySet<WorldEvent['type']> = new Set<WorldEvent['type']>([
  'xp',
  'item_found',
  'pickup',
  'skill_unlocked',
  'chart_point',
  'quest_started',
  'quest_advanced',
  'quest_completed',
  'act_ended',
  'flags_changed',
  'waypoint_unlocked',
  'explored',
  'checkpoint',
  'flasks_refilled',
  'powers_changed',
  'tailwind_rise',
  'tailwind_end',
  'notice',
]);

export const FIRST_HERO_EVENTS: ReadonlySet<WorldEvent['type']> = new Set<WorldEvent['type']>(['item_identified', 'flask_upgraded', 'armed', 'run_set', 'descent_warden', 'run_ended', 'stair_opened', 'hoard_lost', 'hoard_won', 'path_marked']);

export function seenBy(event: WorldEvent, heroId: number, firstHero: number): boolean {
  if (FIRST_HERO_EVENTS.has(event.type)) return heroId === firstHero;
  if (event.type === 'drop') return event.ground.owner === undefined || event.ground.owner === heroId;
  if (!PRIVATE_EVENTS.has(event.type) || !('hero' in event)) return true;
  return event.hero === heroId;
}

function entitiesOf(world: World): Map<object, EntityRef> {
  const entities: Map<object, EntityRef> = new Map<object, EntityRef>();
  const add = (list: string, all: readonly { readonly id: number }[]): void => {
    for (const entity of all) entities.set(entity, { list, id: entity.id });
  };
  add('monsters', world.monsters);
  add('heroes', world.heroes);
  add('npcs', world.npcs);
  add('projectiles', world.projectiles);
  add('hazards', world.hazards);
  add('areas', world.areas);
  add('wards', world.wards);
  add('moments', world.moments);
  add('ground', world.ground);
  return entities;
}

export function eventsFor(world: World, events: readonly WorldEvent[], heroId: number): unknown[] {
  const index: ContentIndex = contentIndex(world.content);
  const entities: Map<object, EntityRef> = entitiesOf(world);
  return events.filter((event: WorldEvent): boolean => seenBy(event, heroId, world.player.id)).map((event: WorldEvent): unknown => encodeValue(index, event, entities));
}

function isEvent(value: unknown): value is WorldEvent {
  return isFields(value) && typeof value.type === 'string';
}

export function readEvents(world: World, encoded: readonly unknown[]): WorldEvent[] {
  const lists: Readonly<Record<string, readonly { readonly id: number }[]>> = {
    monsters: world.monsters,
    heroes: world.heroes,
    npcs: world.npcs,
    projectiles: world.projectiles,
    hazards: world.hazards,
    areas: world.areas,
    wards: world.wards,
    moments: world.moments,
    ground: world.ground,
  };
  const find = (ref: EntityRef): object | null => lists[ref.list]?.find((entity: { readonly id: number }): boolean => entity.id === ref.id) ?? null;
  return encoded.map((value: unknown): WorldEvent => {
    const event: unknown = decodeValue(world.content, value, find);
    if (!isEvent(event)) throw new Error('an event is malformed');
    return event;
  });
}
