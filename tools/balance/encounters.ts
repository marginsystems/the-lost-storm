import { rollCommand } from '../../sim/bot-plan.ts';
import { distance } from '../../sim/math.ts';
import type { Vec2 } from '../../sim/math.ts';
import { isWalkable, lineWalkable } from '../../sim/nav/grid.ts';
import { spawnSpot } from '../../sim/rl/arena.ts';
import { sameFloor } from '../../sim/world/floors.ts';
import { glidesWith } from '../../sim/world/momentum.ts';
import { spawnPackNear } from '../../sim/world/monsters.ts';
import type { Command, MonsterState, World } from '../../sim/world/types.ts';

const FORMATION = { spacing: 8, attempts: 12, size: 2 } as const;
const REACTION = { delay: 0.35, margin: 0.55, step: 0.35, angles: 16 } as const;

export function firingPositions(world: World, groups: number): readonly Vec2[] {
  const points: Vec2[] = [];
  const gap = (at: Vec2): number => Math.min(...points.map((point: Vec2): number => distance(point, at)));
  for (let group = 0; group < groups; group += 1) {
    let best: Vec2 = spawnSpot(world, world.rng);
    for (let trial = 1; trial < FORMATION.attempts && gap(best) < FORMATION.spacing; trial += 1) {
      const next: Vec2 = spawnSpot(world, world.rng);
      if (gap(next) > gap(best)) best = next;
    }
    points.push(best);
  }
  return points;
}

export function rangedPacks(world: World, monster: string, count: number): MonsterState[] {
  if (count % FORMATION.size !== 0) throw new Error('Incomplete firing group');
  return firingPositions(world, count / FORMATION.size).flatMap((at: Vec2): MonsterState[] => spawnPackNear(world, monster, FORMATION.size, at));
}

export function evadeSlam(world: World, target: MonsterState, planned: readonly Command[]): Command[] | null {
  const { action } = target;
  if (action?.phase !== 'windup' || action.skill.lifeStrike <= 0 || action.skill.delivery.type !== 'nova') return null;
  if (action.windup - action.timeLeft < REACTION.delay) return null;
  const hero = world.player;
  const release = hero.held.map((slot: number): Command => ({ type: 'hold', slot, down: false }));
  const range: number = action.skill.delivery.radius + hero.radius + REACTION.margin;
  const gap: number = distance(hero.pos, target.pos);
  if (gap >= range) {
    if (hero.intent.type === 'attack') return [...release, { type: 'stop' }];
    const cast = planned.find((command: Command): boolean => command.type === 'skill');
    if (cast?.type !== 'skill') return hero.action !== null && glidesWith(hero.action.skill.press) ? release : null;
    const skill = hero.skills[cast.slot];
    if (skill === null || skill === undefined || glidesWith(skill.press) || skill.delivery.type === 'dash' || skill.delivery.type === 'blink') return release;
    return gap - target.radius <= skill.engageRange && sameFloor(world, hero.pos, target.pos) ? null : release;
  }
  const base: number = Math.atan2(hero.pos.z - target.pos.z, hero.pos.x - target.pos.x);
  for (let i = 0; i < REACTION.angles; i += 1) {
    const offset: number = Math.ceil(i / 2) * (i % 2 === 0 ? 1 : -1);
    const angle: number = base + offset * Math.PI * 2 / REACTION.angles;
    const dest: Vec2 = { x: target.pos.x + Math.cos(angle) * (range + REACTION.step), z: target.pos.z + Math.sin(angle) * (range + REACTION.step) };
    if (!isWalkable(world.grid, dest.x, dest.z) || !lineWalkable(world.grid, hero.pos, dest)) continue;
    return [...release, rollCommand(world, dest) ?? { type: 'move', held: false, dest }];
  }
  return null;
}
