import type { Vec2 } from '../math.ts';
import { addToGrid, crowdGrid, moveInGrid, type CrowdGrid } from './crowd-grid.ts';
import type { MonsterState, World, WorldEvent } from './types.ts';

interface IdCache {
  length: number;
  firstId: number;
  lastId: number;
  bosses: boolean;
  readonly byId: Map<number, MonsterState>;
}

const ID_CACHE: WeakMap<readonly MonsterState[], IdCache> = new WeakMap<readonly MonsterState[], IdCache>();

function idCacheOf(monsters: readonly MonsterState[]): IdCache {
  const length: number = monsters.length;
  const firstId: number = length > 0 ? (monsters[0]?.id ?? -1) : -1;
  const lastId: number = length > 0 ? (monsters[length - 1]?.id ?? -1) : -1;
  const cached: IdCache | undefined = ID_CACHE.get(monsters);
  if (cached !== undefined) {
    if (cached.length === length && cached.firstId === firstId && cached.lastId === lastId) return cached;
    if (length > cached.length && cached.length > 0 && firstId === cached.firstId && monsters[cached.length - 1]?.id === cached.lastId) {
      for (let i: number = cached.length; i < length; i += 1) {
        const monster: MonsterState | undefined = monsters[i];
        if (monster === undefined) continue;
        cached.byId.set(monster.id, monster);
        if (monster.def.boss !== null) cached.bosses = true;
      }
      cached.length = length;
      cached.lastId = lastId;
      return cached;
    }
  }
  const byId: Map<number, MonsterState> = new Map<number, MonsterState>();
  let bosses: boolean = false;
  for (let i: number = 0; i < length; i += 1) {
    const monster: MonsterState | undefined = monsters[i];
    if (monster === undefined) continue;
    byId.set(monster.id, monster);
    if (monster.def.boss !== null) bosses = true;
  }
  const built: IdCache = { length, firstId, lastId, bosses, byId };
  ID_CACHE.set(monsters, built);
  return built;
}

export function monsterById(world: World, id: number): MonsterState | undefined {
  return idCacheOf(world.monsters).byId.get(id);
}

export function hasBoss(world: World): boolean {
  return idCacheOf(world.monsters).bosses;
}

export interface MonsterFrame {
  monstersRef: readonly MonsterState[];
  seenCount: number;
  readonly living: MonsterState[];
  readonly livingIndex: Map<MonsterState, number>;
  widest: number;
  onlyFaction: string | null;
  hasMultiFaction: boolean;
  hasFixedCollateral: boolean;
  livingGrid: CrowdGrid | null;
  livingGridReach: number;
  eventsRef: readonly WorldEvent[] | null;
  eventsSeen: number;
  hasNoise: boolean;
  noiseMinX: number;
  noiseMaxX: number;
  noiseMinZ: number;
  noiseMaxZ: number;
}

const FRAMES: WeakMap<World, MonsterFrame> = new WeakMap<World, MonsterFrame>();

function recordLiving(frame: MonsterFrame, monster: MonsterState): void {
  if (!monster.alive) return;
  const index: number = frame.living.length;
  frame.living.push(monster);
  frame.livingIndex.set(monster, index);
  if (monster.radius > frame.widest) frame.widest = monster.radius;
  const faction: string = monster.def.faction;
  if (frame.onlyFaction === null) frame.onlyFaction = faction;
  else if (frame.onlyFaction !== faction) frame.hasMultiFaction = true;
  if (monster.def.behaviour.type === 'fixed' && monster.def.behaviour.collateral > 0) frame.hasFixedCollateral = true;
  if (frame.livingGrid !== null) addToGrid(frame.livingGrid, index, monster.pos);
}

function populateFrame(frame: MonsterFrame, monsters: readonly MonsterState[]): void {
  frame.monstersRef = monsters;
  frame.seenCount = monsters.length;
  frame.living.length = 0;
  frame.livingIndex.clear();
  frame.widest = 0;
  frame.onlyFaction = null;
  frame.hasMultiFaction = false;
  frame.hasFixedCollateral = false;
  frame.livingGrid = null;
  frame.livingGridReach = 0;
  for (let i: number = 0; i < monsters.length; i += 1) {
    const monster: MonsterState | undefined = monsters[i];
    if (monster !== undefined) recordLiving(frame, monster);
  }
}

export function beginMonsterFrame(world: World): MonsterFrame {
  const frame: MonsterFrame = {
    monstersRef: world.monsters,
    seenCount: 0,
    living: [],
    livingIndex: new Map<MonsterState, number>(),
    widest: 0,
    onlyFaction: null,
    hasMultiFaction: false,
    hasFixedCollateral: false,
    livingGrid: null,
    livingGridReach: 0,
    eventsRef: null,
    eventsSeen: 0,
    hasNoise: false,
    noiseMinX: Infinity,
    noiseMaxX: -Infinity,
    noiseMinZ: Infinity,
    noiseMaxZ: -Infinity,
  };
  populateFrame(frame, world.monsters);
  FRAMES.set(world, frame);
  return frame;
}

export function endMonsterFrame(world: World): void {
  FRAMES.delete(world);
}

export function monsterFrameOf(world: World): MonsterFrame | null {
  const frame: MonsterFrame | undefined = FRAMES.get(world);
  if (frame === undefined) return null;
  if (frame.monstersRef !== world.monsters || world.monsters.length < frame.seenCount) {
    populateFrame(frame, world.monsters);
    return frame;
  }
  if (world.monsters.length > frame.seenCount) {
    for (let i: number = frame.seenCount; i < world.monsters.length; i += 1) {
      const monster: MonsterState | undefined = world.monsters[i];
      if (monster !== undefined) recordLiving(frame, monster);
    }
    frame.seenCount = world.monsters.length;
  }
  return frame;
}

export function moveLivingInFrame(frame: MonsterFrame, monster: MonsterState): void {
  if (frame.livingGrid === null) return;
  const index: number | undefined = frame.livingIndex.get(monster);
  if (index !== undefined) moveInGrid(frame.livingGrid, index, monster.pos);
}

export function livingGridOf(frame: MonsterFrame, minReach: number): CrowdGrid | null {
  if (frame.living.length === 0) return null;
  const needed: number = Math.max(minReach, 1 + 3 * frame.widest);
  if (frame.livingGrid !== null && frame.livingGridReach >= needed) return frame.livingGrid;
  const positions: Vec2[] = frame.living.map((monster: MonsterState): Vec2 => monster.pos);
  frame.livingGrid = crowdGrid(positions, needed);
  frame.livingGridReach = needed;
  return frame.livingGrid;
}

export function canFactionHitLivingMonster(frame: MonsterFrame, faction: string): boolean {
  if (frame.living.length === 0) return false;
  if (frame.hasFixedCollateral || frame.hasMultiFaction) return true;
  return frame.onlyFaction !== null && frame.onlyFaction !== faction;
}

export function canFactionFeudMonster(frame: MonsterFrame, faction: string): boolean {
  if (frame.living.length === 0) return false;
  if (frame.hasMultiFaction) return true;
  return frame.onlyFaction !== null && frame.onlyFaction !== faction;
}

export function noiseMightReach(world: World, frame: MonsterFrame, pos: Vec2, radius: number): boolean {
  const events: readonly WorldEvent[] = world.events;
  if (frame.eventsRef !== events || events.length < frame.eventsSeen) {
    frame.eventsRef = events;
    frame.eventsSeen = 0;
    frame.hasNoise = false;
    frame.noiseMinX = Infinity;
    frame.noiseMaxX = -Infinity;
    frame.noiseMinZ = Infinity;
    frame.noiseMaxZ = -Infinity;
  }
  for (let i: number = frame.eventsSeen; i < events.length; i += 1) {
    const event: WorldEvent | undefined = events[i];
    if (event === undefined) continue;
    let at: Vec2 | null = null;
    if (event.type === 'skill_impact') at = event.origin;
    else if (event.type === 'damage' || event.type === 'death') at = event.pos;
    if (at === null) continue;
    frame.hasNoise = true;
    if (at.x < frame.noiseMinX) frame.noiseMinX = at.x;
    if (at.x > frame.noiseMaxX) frame.noiseMaxX = at.x;
    if (at.z < frame.noiseMinZ) frame.noiseMinZ = at.z;
    if (at.z > frame.noiseMaxZ) frame.noiseMaxZ = at.z;
  }
  frame.eventsSeen = events.length;
  if (!frame.hasNoise) return false;
  return pos.x >= frame.noiseMinX - radius && pos.x <= frame.noiseMaxX + radius && pos.z >= frame.noiseMinZ - radius && pos.z <= frame.noiseMaxZ + radius;
}
