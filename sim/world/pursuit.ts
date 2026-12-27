import { clamp, distance, type Vec2 } from '../math.ts';
import { lineWalkable, routedGrid } from '../nav/grid.ts';
import { crowdGrid, neighboursAfterView, type CrowdGrid } from './crowd-grid.ts';
import { ledAim } from './lead.ts';
import type { Actor, MonsterState, World } from './types.ts';

const PACK = {
  reach: 4, clearance: 0.45, lookAhead: 2.6, lead: 0.16, maxLead: 1.1,
  heavy: 0.65, tight: 0.55, normal: 1.35, wide: 2, maxSlope: 0.58,
  fade: 2.5, step: 0.25, phase: 0.61803398875,
} as const;

export interface Pursuit {
  readonly members: readonly MonsterState[];
  readonly grid: CrowdGrid;
}

export function pursuitGroup(world: World): Pursuit | null {
  if (world.monsters.some((m: MonsterState): boolean => m.alive && m.aggro && m.def.boss !== null)) return null;
  const members = world.monsters.filter((m: MonsterState): boolean => m.alive && m.def.boss === null && m.summonerId === null && m.aggro && !m.returning && m.spawnTime <= 0);
  return members.length < 2 ? null : { members, grid: crowdGrid(members.map((m: MonsterState): Vec2 => m.pos), PACK.reach) };
}

function width(m: MonsterState): number {
  const type = m.def.behaviour.type;
  return type === 'stalker' || type === 'ambush' || type === 'swarm' ? PACK.wide : m.radius >= PACK.heavy ? PACK.tight : PACK.normal;
}

export function pursuitGoal(world: World, group: Pursuit | null, m: MonsterState, foe: Actor, range: number): Vec2 {
  const goal = foe.pos;
  if (group === null || foe.kind !== 'player' || m.def.boss !== null || m.summonerId !== null || m.root > 0) return goal;
  const gap = distance(m.pos, goal);
  const remaining = gap - foe.radius - range;
  if (remaining <= PACK.step) return goal;
  const x = (goal.x - m.pos.x) / gap;
  const z = (goal.z - m.pos.z) / gap;
  const side = m.id % 2 === 0 ? 1 : -1;
  let pressure = 0;
  let aligned = 0;
  let blocked = false;
  let crowd = 0;
  const reachSq: number = PACK.reach * PACK.reach;
  const near: Int32Array = neighboursAfterView(group.grid, m.pos, -1);
  for (let i: number = 0; i < near.length; i += 1) {
    const index: number | undefined = near[i];
    const other = index === undefined ? undefined : group.members[index];
    if (other === undefined || other === m) continue;
    const dx = other.pos.x - m.pos.x;
    const dz = other.pos.z - m.pos.z;
    if (dx * dx + dz * dz >= reachSq) continue;
    const separation = Math.hypot(dx, dz);
    if (separation >= PACK.reach) continue;
    const ahead = dx * x + dz * z;
    const across = dz * x - dx * z;
    const room = m.radius + other.radius + PACK.clearance;
    if (Math.abs(across) < room && Math.abs(ahead) > PACK.step) {
      aligned++;
      if (ahead > 0 && ahead < PACK.lookAhead) blocked = true;
    }
    crowd = Math.max(crowd, Math.min(1, PACK.reach - separation));
    if (ahead < 0 || ahead >= PACK.lookAhead || Math.abs(across) >= room) continue;
    const away = Math.abs(across) < PACK.step ? side : -Math.sign(across);
    pressure += away * (room - Math.abs(across)) * (1 - ahead / PACK.lookAhead);
  }
  if (crowd === 0) return goal;
  const nav = routedGrid(world.grid);
  if (blocked && aligned >= 2 && remaining > 1) {
    const forward = Math.min(remaining, PACK.lookAhead);
    const center = { x: m.pos.x + x * forward, z: m.pos.z + z * forward };
    const turn = Math.abs(pressure) > PACK.step ? Math.sign(pressure) : side;
    const shift = turn * Math.min(forward, Math.max(1.1, width(m)));
    if (lineWalkable(nav, m.pos, center)) {
      for (const offset of [shift, -shift]) {
        const shoulder = { x: m.pos.x - z * offset, z: m.pos.z + x * offset };
        const lane = { x: center.x - z * offset, z: center.z + x * offset };
        if (lineWalkable(nav, m.pos, shoulder) && lineWalkable(nav, m.pos, lane) && lineWalkable(nav, lane, center)) return lane;
      }
    }
  }
  if ((!foe.moving && pressure === 0) || m.stuckTime > 0 || !lineWalkable(nav, m.pos, goal)) return goal;
  const spread = width(m);
  const lane = side * spread * (0.5 + 0.5 * ((m.id * PACK.phase) % 1));
  const aim = foe.moving && m.id % 3 === 0 ? ledAim(foe, PACK.lead) : goal;
  const intercept = distance(aim, goal) <= PACK.maxLead ? aim : goal;
  const shift = ((foe.moving ? lane : 0) + clamp(pressure, -spread, spread)) * crowd * Math.min(1, remaining / PACK.fade);
  const limit = remaining * PACK.maxSlope;
  const offset = clamp(shift, -limit, limit);
  const candidate = { x: intercept.x - z * offset, z: intercept.z + x * offset };
  if (distance(candidate, goal) > limit || !lineWalkable(nav, m.pos, candidate) || !lineWalkable(nav, candidate, goal)) return goal;
  const shoulder = { x: m.pos.x - z * offset, z: m.pos.z + x * offset };
  return lineWalkable(nav, m.pos, shoulder) ? candidate : goal;
}
