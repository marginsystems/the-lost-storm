import type { SkillDef } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { distance, facingOf } from '../math.ts';
import { lineOfSight } from '../nav/grid.ts';
import { attacksHeld } from './glitch-hold.ts';
import { LADDER, shapedHere } from './run-state.ts';
import type { RunSetup } from './run-types.ts';
import { blockedReason, startSkill, stepAction } from './skills.ts';
import type { MonsterState, World } from './types.ts';

export function stepClock(world: World, clock: MonsterState, dt: number): void {
  if (clock.summonerId === null || clock.def.id !== world.content.runTable.forge.clock) return;
  const setup: RunSetup | null = shapedHere(world);
  if (setup === null || world.runTrial?.clocks?.includes(clock.id) !== true) {
    clock.alive = false;
    clock.life = 0;
    clock.action = null;
    return;
  }
  stepAction(world, clock, dt);
  clock.restTime -= dt;
  if (clock.restTime > 0 || clock.action !== null || attacksHeld(world)) return;
  const skill: SkillDef | undefined = world.content.skills.get(clock.def.skill);
  if (skill === undefined || skill.delivery.type !== 'area' || blockedReason(clock, skill) !== null) return;
  const reach: number = skill.delivery.length;
  const target = world.heroes.filter((hero): boolean => hero.alive && distance(clock.pos, hero.pos) <= reach && lineOfSight(world.grid, clock.pos, hero.pos))
    .toSorted((a, b): number => distance(clock.pos, a.pos) - distance(clock.pos, b.pos))[0];
  if (target === undefined) return;
  const aim: Vec2 = { x: target.pos.x - clock.pos.x, z: target.pos.z - clock.pos.z };
  clock.facing = facingOf(aim);
  startSkill(world, clock, skill, aim);
  const table = world.content.runTable;
  clock.restTime = setup.depth >= LADDER.initial ? table.forge.finalInterval : table.forge.interval;
}
