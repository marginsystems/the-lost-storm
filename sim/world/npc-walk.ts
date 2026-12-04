import type { ZoneExit } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { distance, facingOf, normalize } from '../math.ts';
import { nearestWalkable } from '../nav/grid.ts';
import { findPath } from '../nav/path.ts';
import { isLeaving } from './dialogue.ts';
import type { Escort } from './scene-state.ts';
import type { NpcState, World } from './types.ts';

export const NPC_WALK = {
  settle: 1e-6,
  beside: 1.4,
  behind: 0.6,
  reach: 3,
} as const;

const WICK_WALK = {
  id: 'wick',
  greetRange: 9,
  stopRange: 2.6,
  leash: 5.5,
  stepFloor: 0.6,
  greetPace: 1.8,
  departPace: 2.4,
  departStep: 14,
  departReach: 6,
  campPace: 1.15,
  campOffsetX: 2.2,
  campOffsetZ: -0.8,
  campPauseRange: 3.5,
  homeEpsilon: 0.5,
  facingRest: 1e-3,
} as const;

function faceToward(npc: NpcState, target: Vec2): void {
  const dx: number = target.x - npc.pos.x;
  const dz: number = target.z - npc.pos.z;
  if (Math.hypot(dx, dz) > WICK_WALK.facingRest) npc.facing = facingOf({ x: dx, z: dz });
}

function clampLeash(home: Vec2, point: Vec2, leash: number): Vec2 {
  const span: number = distance(home, point);
  if (span <= leash) return point;
  const dir: Vec2 = normalize({ x: point.x - home.x, z: point.z - home.z }, { x: 1, z: 0 });
  return { x: home.x + dir.x * leash, z: home.z + dir.z * leash };
}

function stepWick(world: World, npc: NpcState, talking: boolean): void {
  if (talking) return;
  if (isLeaving(world, npc)) {
    if (npc.route.length > 0) return;
    const exit: ZoneExit | undefined = world.zone.exits.find((candidate: ZoneExit): boolean => candidate.id === 'up') ?? world.zone.exits[0];
    if (exit === undefined) return;
    const toward: Vec2 = normalize({ x: exit.x - npc.pos.x, z: exit.z - npc.pos.z }, { x: 0, z: -1 });
    const step: number = Math.min(WICK_WALK.departStep, distance(npc.pos, exit));
    const goal: Vec2 | null = nearestWalkable(world.grid, { x: npc.pos.x + toward.x * step, z: npc.pos.z + toward.z * step }, WICK_WALK.departReach);
    if (goal === null) return;
    const path: Vec2[] = findPath(world.grid, npc.pos, goal);
    if (path.length === 0) return;
    npc.route = path;
    npc.pace = WICK_WALK.departPace;
    return;
  }
  const home: Vec2 = { x: npc.placement.x, z: npc.placement.z };
  const hero: Vec2 = world.player.pos;
  const gap: number = distance(npc.pos, hero);
  if (world.zone.id === world.content.world.town) {
    if (gap <= WICK_WALK.campPauseRange) {
      npc.route = [];
      npc.pace = 0;
      faceToward(npc, hero);
      return;
    }
    if (npc.route.length > 0) return;
    const aside: Vec2 | null = nearestWalkable(world.grid, { x: home.x + WICK_WALK.campOffsetX, z: home.z + WICK_WALK.campOffsetZ }, NPC_WALK.reach);
    const goal: Vec2 = distance(npc.pos, home) < WICK_WALK.homeEpsilon && aside !== null ? aside : home;
    const path: Vec2[] = findPath(world.grid, npc.pos, goal);
    if (path.length > 0) {
      npc.route = path;
      npc.pace = WICK_WALK.campPace;
    }
    return;
  }
  if (gap <= WICK_WALK.stopRange) {
    npc.route = [];
    npc.pace = 0;
    faceToward(npc, hero);
    return;
  }
  if (gap > WICK_WALK.greetRange || npc.route.length > 0) return;
  const fromHero: Vec2 = normalize({ x: npc.pos.x - hero.x, z: npc.pos.z - hero.z }, { x: 1, z: 0 });
  const meet: Vec2 = clampLeash(home, { x: hero.x + fromHero.x * WICK_WALK.stopRange, z: hero.z + fromHero.z * WICK_WALK.stopRange }, WICK_WALK.leash);
  if (distance(npc.pos, meet) <= WICK_WALK.stepFloor) {
    faceToward(npc, hero);
    return;
  }
  const spot: Vec2 | null = nearestWalkable(world.grid, meet, NPC_WALK.reach);
  if (spot === null) return;
  const path: Vec2[] = findPath(world.grid, npc.pos, spot);
  if (path.length > 0) {
    npc.route = path;
    npc.pace = WICK_WALK.greetPace;
  }
}

export function walkNpc(npc: NpcState, dt: number): void {
  const from: Vec2 = { x: npc.pos.x, z: npc.pos.z };
  let travel: number = npc.pace * dt;
  while (travel > 0) {
    const next: Vec2 | undefined = npc.route[0];
    if (next === undefined) break;
    const gap: number = distance(npc.pos, next);
    if (gap <= travel) {
      npc.pos.x = next.x;
      npc.pos.z = next.z;
      npc.route.shift();
      travel -= gap;
      continue;
    }
    npc.pos.x += ((next.x - npc.pos.x) / gap) * travel;
    npc.pos.z += ((next.z - npc.pos.z) / gap) * travel;
    travel = 0;
  }
  const moved: number = distance(from, npc.pos);
  const walking: boolean = moved > NPC_WALK.settle;
  if (walking) npc.facing = facingOf({ x: npc.pos.x - from.x, z: npc.pos.z - from.z });
  npc.motion = walking ? 'stride' : 'still';
  npc.gait = walking && dt > 0 ? moved / dt : 0;
}

export function stepNpcs(world: World, dt: number): void {
  const staged: number | null = world.scene?.npcId ?? null;
  for (const npc of world.npcs) {
    const talking: boolean = world.dialogue?.npcId === npc.id;
    if (npc.def.id === WICK_WALK.id && npc.id !== staged) stepWick(world, npc, talking);
    const homing: boolean = npc !== world.porter && npc.id !== staged && npc.def.id !== WICK_WALK.id && npc.route.length > 0;
    walkNpc(npc, talking ? 0 : dt);
    if (homing && npc.route.length === 0) {
      npc.facing = npc.homeFacing;
      npc.pace = 0;
    }
  }
}

export function arriveWith(world: World, escort: Escort): void {
  const npc: NpcState | undefined = world.npcs.find((candidate: NpcState): boolean => candidate.def.id === escort.npc);
  if (npc === undefined) return;
  const home: Vec2 = { x: npc.placement.x, z: npc.placement.z };
  const hero: Vec2 = world.player.pos;
  const toward: Vec2 = normalize({ x: home.x - hero.x, z: home.z - hero.z }, { x: 1, z: 0 });
  const aside: Vec2 = { x: hero.x - toward.z * NPC_WALK.beside - toward.x * NPC_WALK.behind, z: hero.z + toward.x * NPC_WALK.beside - toward.z * NPC_WALK.behind };
  const start: Vec2 = nearestWalkable(world.grid, aside, NPC_WALK.reach) ?? { x: hero.x, z: hero.z };
  npc.pos.x = start.x;
  npc.pos.z = start.z;
  npc.facing = facingOf(toward);
  npc.route = findPath(world.grid, start, home);
  npc.pace = escort.pace;
}
