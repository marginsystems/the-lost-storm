import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cast, damageTo, dummy, offset, run, shapeArena, SHAPE_DT } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { FollowUp } from '../content/minion-types.ts';
import type { SkillDef } from '../content/types.ts';
import type { VfxRipple } from '../content/vfx-types.ts';
import { distance } from '../math.ts';
import type { Vec2 } from '../math.ts';
import type { World, WorldEvent } from './types.ts';

const WAVE: number = 0;

function waveImpacts(events: readonly WorldEvent[], echo: boolean): readonly WorldEvent[] {
  return events.filter((event: WorldEvent): boolean => event.type === 'skill_impact' && event.skill.form === 'ghost_wave' && event.echo === echo);
}

function untilLaunched(world: World): WorldEvent[] {
  const events: WorldEvent[] = cast(world, WAVE, offset(8, 0));
  for (let waited: number = 0; waited < 2 && waveImpacts(events, false).length === 0; waited += SHAPE_DT) events.push(...run(world, SHAPE_DT));
  return events;
}

void test('Ghost Wave rolls on in lighter waves after the first, and each one strikes the foes in its path', (): void => {
  const world: World = shapeArena(['ghost_wave']);
  const skill: SkillDef = must(world.player.skills[WAVE], 'Ghost Wave');
  const target = dummy(world, offset(5, 0));
  const events: WorldEvent[] = untilLaunched(world);
  events.push(...run(world, 2.5));
  assert.equal(waveImpacts(events, true).length, skill.followUps.length);
  assert.ok(damageTo(events, target.id).length > skill.followUps.length);
  for (const impact of waveImpacts(events, true)) if (impact.type === 'skill_impact') assert.ok(impact.skill.shake < skill.shake && impact.skill.hitStop <= skill.hitStop);
});

void test('the later waves of Ghost Wave start from where the hero stands when they break', (): void => {
  const world: World = shapeArena(['ghost_wave']);
  untilLaunched(world);
  const moved: Vec2 = offset(0, -4);
  world.player.pos = { x: moved.x, z: moved.z };
  const later: readonly WorldEvent[] = waveImpacts(run(world, 2.5), true);
  assert.ok(later.length > 0);
  for (const impact of later) if (impact.type === 'skill_impact') assert.ok(distance(impact.origin, world.player.pos) < 0.5);
});

void test('the waves of Ghost Wave break when its ripples are drawn', (): void => {
  const skill: SkillDef = must(shapeArena(['ghost_wave']).player.skills[WAVE], 'Ghost Wave');
  const ripples: readonly number[] = skill.vfx.wave?.ripples.map((ripple: VfxRipple): number => ripple.delay) ?? [];
  assert.deepEqual(skill.followUps.map((follow: FollowUp): number => follow.delay), ripples);
});
