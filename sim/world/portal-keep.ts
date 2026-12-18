import type { MonsterDef, ZoneDef, ZonePack } from '../content/types.ts';
import type { ReadonlyVec2, Vec2 } from '../math.ts';
import { isWalkable, routedGrid } from '../nav/grid.ts';
import { nearestReached, reachFrom } from '../nav/path.ts';
import { momentOfEcho } from './moments.ts';
import type { KeptGround, KeptLive, KeptMonster, KeptSaved, KeptZone, PortalState } from './portal-types.ts';
import { spawnMonster } from './spawn.ts';
import type { GroundItem, MonsterState, World } from './types.ts';

export const PORTAL_KEEP = {
  monsters: 400,
  ground: 64,
  settledAge: 60,
  places: 100,
  recoverRadius: 12,
} as const;

function keptMonster(world: World, monster: MonsterState): boolean {
  return monster.alive && monster.summonerId === null && momentOfEcho(world, monster.id) === null;
}

export function keepLive(world: World): KeptLive {
  return {
    type: 'live',
    monsters: world.monsters.filter((monster: MonsterState): boolean => keptMonster(world, monster)),
    spawnedPacks: [...world.spawnedPacks],
    roused: [...world.roused],
    packReturns: [...world.packReturns],
    rankRun: { ...world.rankRun },
    cachesOpened: [...world.cachesOpened],
    ground: world.ground.filter((ground: GroundItem): boolean => !ground.kept),
  };
}

export function closePortal(world: World): void {
  const portal: PortalState | null = world.portal;
  if (portal === null) return;
  world.portal = null;
  world.events.push({ type: 'portal', stage: 'closed', zone: portal.zone, pos: { x: portal.pos.x, z: portal.pos.z } });
}

export function parkZone(world: World): void {
  const portal: PortalState | null = world.portal;
  if (portal === null || portal.zone !== world.zone.id) return;
  portal.kept = keepLive(world);
}

function placed(value: number): number {
  return Math.round(value * PORTAL_KEEP.places) / PORTAL_KEEP.places;
}

function packIndices(zone: ZoneDef, packs: readonly ZonePack[]): number[] {
  return packs.map((pack: ZonePack): number => zone.packs.indexOf(pack)).filter((index: number): boolean => index >= 0);
}

function saveGround(ground: GroundItem): KeptGround {
  const saved: KeptGround = { x: placed(ground.pos.x), z: placed(ground.pos.z), content: ground.content };
  return ground.discarded === true ? { ...saved, discarded: true } : saved;
}

export function keptToSave(zone: ZoneDef, live: KeptLive): KeptSaved {
  return {
    type: 'saved',
    packs: packIndices(zone, live.spawnedPacks),
    roused: packIndices(zone, live.roused),
    monsters: live.monsters.slice(0, PORTAL_KEEP.monsters).map((monster: MonsterState): KeptMonster => ({ monster: monster.def.id, group: monster.packId, level: monster.level, x: placed(monster.pos.x), z: placed(monster.pos.z), life: Math.max(1, Math.round(monster.life)) })),
    caches: [...live.cachesOpened],
    ground: live.ground.slice(0, PORTAL_KEEP.ground).map(saveGround),
  };
}

function calm(monster: MonsterState): MonsterState {
  monster.aggro = false;
  monster.path = [];
  monster.action = null;
  monster.foeId = null;
  monster.stance = 'approach';
  return monster;
}

function packsAt(zone: ZoneDef, indices: readonly number[]): ZonePack[] {
  return indices.flatMap((index: number): ZonePack[] => {
    const pack: ZonePack | undefined = zone.packs[index];
    return pack === undefined ? [] : [pack];
  });
}

type Recovery = (point: ReadonlyVec2) => Vec2;

function recovery(world: World, anchor: Vec2): Recovery {
  let reached: Uint8Array | null = null;
  return (point: ReadonlyVec2): Vec2 => {
    if (isWalkable(world.grid, point.x, point.z)) return { x: point.x, z: point.z };
    reached ??= reachFrom(routedGrid(world.grid), anchor);
    return nearestReached(world.grid, reached, point, PORTAL_KEEP.recoverRadius) ?? { ...anchor };
  };
}

function restoreSaved(world: World, kept: KeptSaved, recover: Recovery): void {
  world.spawnedPacks = packsAt(world.zone, kept.packs);
  world.roused = packsAt(world.zone, kept.roused);
  world.cachesOpened = [...kept.caches];
  const groups: Map<number, number> = new Map<number, number>();
  for (const saved of kept.monsters) {
    const def: MonsterDef | undefined = world.content.monsters.get(saved.monster);
    if (def === undefined) continue;
    const packId: number = groups.get(saved.group) ?? world.nextPackId;
    if (!groups.has(saved.group)) {
      groups.set(saved.group, packId);
      world.nextPackId += 1;
    }
    const monster: MonsterState = spawnMonster(world, def, packId, recover(saved), { summonerId: null, scatter: 0, revived: false, level: saved.level });
    monster.life = Math.min(monster.maxLife, saved.life);
  }
  for (const ground of kept.ground) {
    const pos: Vec2 = recover(ground);
    world.ground.push({ id: world.nextId, pos, from: { ...pos }, content: ground.content, find: null, age: PORTAL_KEEP.settledAge, kept: false, discarded: ground.discarded === true });
    world.nextId += 1;
  }
}

function restoreLive(world: World, kept: KeptLive): void {
  world.spawnedPacks = [...kept.spawnedPacks];
  world.roused = [...kept.roused];
  world.packReturns = [...kept.packReturns];
  world.rankRun = { ...kept.rankRun };
  world.cachesOpened = [...kept.cachesOpened];
  for (const monster of kept.monsters) {
    world.monsters.push(calm(monster));
    world.events.push({ type: 'monster_spawn', monsterId: monster.id });
  }
  world.ground.push(...kept.ground);
}

export function restoreKept(world: World): boolean {
  const portal: PortalState | null = world.portal;
  if (portal === null || portal.zone !== world.zone.id) return false;
  const grid = world.grid;
  const anchor: Vec2 | null = isWalkable(grid, world.player.pos.x, world.player.pos.z) ? world.player.pos : nearestReached(grid, grid.walkable, world.zone.playerStart, Math.hypot(grid.columns, grid.rows) * grid.cellSize);
  if (anchor === null) {
    world.portal = null;
    return false;
  }
  const recover: Recovery = recovery(world, anchor);
  const landing: Vec2 = recover(portal.pos);
  portal.pos.x = landing.x;
  portal.pos.z = landing.z;
  if (portal.kept === null) return false;
  const kept: KeptZone = portal.kept;
  portal.kept = null;
  if (kept.type === 'live') restoreLive(world, kept);
  else restoreSaved(world, kept, recover);
  return true;
}
