import type { ZoneEncounter, ZoneVoid } from '../content/story-types.ts';
import type { ItemSlot } from '../content/types.ts';
import { slotOf } from '../items.ts';
import { makeItem } from './ledger.ts';
import type { Vec2 } from '../math.ts';
import { distance, dot, length, normalize } from '../math.ts';
import { allHold } from './conditions.ts';
import { equipFromInventory } from './character.ts';
import { moveExit } from './exits.ts';
import { LIGHT_SEEKS, seeksHero, startSeek, stepSeek } from './light-seek.ts';
import { isWalkable, nearestWalkable } from '../nav/grid.ts';
import { findComes, SHORE_COMES } from './shore-early.ts';
import { beyondRoom, insideRoom } from './shore-props.ts';
import { fromShore } from './shore.ts';
import { removeGround } from './ground.ts';
import { setFlags } from './story.ts';
import type { EncounterState, GroundItem, Intent, ItemInstance, LightSeek, World, WorldEvent } from './types.ts';

const DEGREES: number = Math.PI / 180;

const ENCOUNTER = {
  settled: 0.01,
  closeShare: 0.5,
  clearReach: 8,
  approach: 1.6,
} as const;

function groundOf(world: World, state: EncounterState): GroundItem | null {
  return world.ground.find((ground: GroundItem): boolean => ground.id === state.groundId) ?? null;
}

function layItem(world: World, met: ZoneEncounter, state: EncounterState, base: string, pos: Vec2): void {
  const lying: GroundItem | null = groundOf(world, state);
  if (lying !== null) {
    lying.pos = { x: pos.x, z: pos.z };
    lying.from = { x: pos.x, z: pos.z };
    return;
  }
  const commonRarity: string | null = world.content.rarities[0]?.id ?? null;
  const item: ItemInstance | null = makeItem(world, 1, base, commonRarity, { kind: 'find', find: met.id, zone: world.zone.id });
  if (item === null) return;
  const ground: GroundItem = { id: world.nextId, pos: { x: pos.x, z: pos.z }, from: { x: pos.x, z: pos.z }, content: { kind: 'item', item }, age: 0, kept: false, find: met.id };
  world.nextId += 1;
  world.ground.push(ground);
  world.events.push({ type: 'drop', ground });
  state.groundId = ground.id;
}

function standing(world: World, aim: Vec2): Vec2 {
  return isWalkable(world.grid, aim.x, aim.z) ? aim : (nearestWalkable(world.grid, aim, ENCOUNTER.clearReach) ?? aim);
}

function shoreSpot(world: World, met: ZoneEncounter): Vec2 | null {
  if (met.shoreAt === null || world.shore === null || world.shore.returned || beyondRoom(world, world.player.pos)) return null;
  return standing(world, fromShore(world.shore, met.shoreAt));
}

function place(world: World, met: ZoneEncounter, state: EncounterState, ahead: number): Vec2 {
  return placeAt(world, met, state, standing(world, insideRoom(world, { x: world.player.pos.x + world.heading.x * ahead, z: world.player.pos.z + world.heading.z * ahead })));
}

function placeAt(world: World, met: ZoneEncounter, state: EncounterState, pos: Vec2): Vec2 {
  state.pos = pos;
  state.off = 0;
  switch (met.find.type) {
    case 'item':
      layItem(world, met, state, met.find.item, pos);
      break;
    case 'exit':
      moveExit(world, met.find.exit, pos);
      state.seek = startSeek(distance(pos, world.player.pos), state.seek?.lost ?? state.moving);
      break;
  }
  return pos;
}

function withdraw(world: World, state: EncounterState): void {
  if (state.groundId !== null) removeGround(world, state.groundId);
}

export function clearFinds(world: World): void {
  for (const state of world.encounters) {
    const lying: GroundItem | null = groundOf(world, state);
    if (lying === null || isWalkable(world.grid, lying.pos.x, lying.pos.z)) continue;
    const open: Vec2 = standing(world, lying.pos);
    lying.pos = { x: open.x, z: open.z };
    lying.from = { x: open.x, z: open.z };
    state.pos = { x: open.x, z: open.z };
  }
}

function seekLight(world: World, state: EncounterState, pos: Vec2, walked: number): LightSeek {
  const away: number = distance(pos, world.player.pos);
  const seek: LightSeek = state.seek === undefined ? startSeek(away, state.moving) : stepSeek(state.seek, away, walked);
  state.seek = seek;
  return seek;
}

function onTheWay(world: World, exit: string, seek: LightSeek): boolean {
  const intent: Intent = world.player.intent;
  return seek.closing || (intent.type === 'travel' && intent.exit === exit);
}

function wandered(world: World, rules: ZoneVoid, met: ZoneEncounter, state: EncounterState, pos: Vec2, travelled: number, dt: number): boolean {
  const toward: Vec2 = { x: pos.x - world.player.pos.x, z: pos.z - world.player.pos.z };
  const away: number = length(toward);
  const cosine: number = dot(normalize(toward, world.heading), world.heading);
  const astray: boolean = away > met.ahead * ENCOUNTER.closeShare && cosine < Math.cos(rules.wander.degrees * DEGREES);
  if (!astray) state.off = 0;
  else if (travelled > 0) state.off += dt;
  return away > met.ahead * rules.wander.farther || state.off > rules.wander.seconds;
}

function stepOne(world: World, rules: ZoneVoid, met: ZoneEncounter, travelled: number, dt: number): void {
  const index: number = world.encounters.findIndex((entry: EncounterState): boolean => entry.id === met.id);
  const existing: EncounterState | undefined = world.encounters[index];
  if (!allHold(world, met.when)) {
    if (existing === undefined) return;
    withdraw(world, existing);
    world.encounters.splice(index, 1);
    return;
  }
  const state: EncounterState = existing ?? { id: met.id, walked: 0, moving: 0, neared: false, approached: false, pos: null, off: 0, groundId: null };
  if (existing === undefined) world.encounters.push(state);
  state.walked += travelled;
  if (travelled > 0) state.moving += dt;
  if (met.shoreAt !== null && world.shore === null && rules.shore !== null) return;
  const spot: Vec2 | null = shoreSpot(world, met);
  const late: boolean = met.latest !== null && state.moving >= met.latest;
  if (state.pos === null) {
    const comes: boolean = findComes(world, rules.shore);
    if (!state.neared && met.nearing !== null && (comes || state.walked >= met.after * met.nearing)) {
      state.neared = true;
      world.events.push({ type: 'encounter_nearing', encounter: met.id });
    }
    const ahead: number | null = late ? 0 : state.walked >= met.after ? met.ahead : comes ? SHORE_COMES.findAhead : null;
    if (ahead === null) return;
    const laid: Vec2 = spot === null ? place(world, met, state, ahead) : placeAt(world, met, state, spot);
    world.events.push({ type: 'encounter_shown', encounter: met.id, pos: { x: laid.x, z: laid.z } });
    return;
  }
  if (met.find.type === 'item') {
    if (groundOf(world, state) === null) return;
    if (met.find.walkPast !== undefined) {
      const away: number = distance(state.pos, world.player.pos);
      if (away <= ENCOUNTER.approach) state.approached = true;
      if (state.approached && away >= met.ahead) {
        setFlags(world, met.find.walkPast);
        return;
      }
      if (state.approached) return;
    }
  }
  const strayed: boolean = spot === null && !late && wandered(world, rules, met, state, state.pos, travelled, dt);
  if (met.find.type === 'exit') {
    const walked: number = travelled > 0 ? dt : 0;
    const seek: LightSeek = seekLight(world, state, state.pos, walked);
    if (onTheWay(world, met.find.exit, seek)) {
      state.off = 0;
      return;
    }
    if (met.shoreAt !== null && world.shore !== null && seeksHero(seek, walked)) {
      state.sought = true;
      state.seek = startSeek(seek.away, 0);
      place(world, met, state, LIGHT_SEEKS.ahead);
      return;
    }
  }
  if (spot !== null) {
    if (state.sought !== true && distance(state.pos, spot) > ENCOUNTER.settled) placeAt(world, met, state, spot);
    return;
  }
  if (late) {
    if (distance(state.pos, world.player.pos) > 0) place(world, met, state, 0);
    return;
  }
  if (strayed) place(world, met, state, met.ahead);
}

function wieldFound(world: World, item: ItemInstance): void {
  const slot: ItemSlot | null = slotOf(world.content, item);
  const index: number = world.player.inventory.findIndex((held: ItemInstance | null): boolean => held?.uid === item.uid);
  if (slot === null || index < 0 || world.player.equipped[slot] !== null) return;
  equipFromInventory(world, index);
}

function takeFinds(world: World, rules: ZoneVoid, events: readonly WorldEvent[]): void {
  for (const event of events) {
    if (event.type !== 'pickup' || event.ground.find === null) continue;
    const found: string = event.ground.find;
    const met: ZoneEncounter | undefined = rules.encounters.find((entry: ZoneEncounter): boolean => entry.id === found);
    if (met === undefined || met.find.type !== 'item') continue;
    setFlags(world, met.find.sets);
    if (met.find.equip && event.ground.content.kind === 'item') wieldFound(world, event.ground.content.item);
  }
}

export function stepEncounters(world: World, rules: ZoneVoid, travelled: number, dt: number): void {
  takeFinds(world, rules, world.events);
  for (const met of rules.encounters) stepOne(world, rules, met, travelled, dt);
}
