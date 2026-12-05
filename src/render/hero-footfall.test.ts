import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARENA_CENTRE, arena } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { stepWorld } from '../../sim/world/step.ts';
import type { Command, World, WorldEvent } from '../../sim/world/types.ts';
import { heroFootfall } from './hero-footfall.ts';
import type { BurstOptions, ParticleSystem } from './particles.ts';

const TICK: number = 1 / 60;
type StepEvent = Extract<WorldEvent, { type: 'hero_step' }>;

function nextStep(world: World): StepEvent {
  const move: Command = { type: 'move', held: false, dest: { x: ARENA_CENTRE.x + 8, z: ARENA_CENTRE.z } };
  for (let frame: number = 0; frame < 90; frame += 1) {
    const step: StepEvent | undefined = stepWorld(world, frame === 0 ? [move] : [], TICK)
      .find((event: WorldEvent): event is StepEvent => event.type === 'hero_step');
    if (step !== undefined) return step;
  }
  throw new Error('missing walking footfall');
}

void test('a recorded stride lifts dust even if the hero has already stopped by render time', (): void => {
  const world: World = arena(1);
  world.zone = { ...world.zone, floors: Object.fromEntries(Object.keys(world.zone.floors).map((tile: string): [string, string] => [tile, 'dirt'])) };
  const step: StepEvent = nextStep(world);
  const direction = must(step.stride, 'recorded stride');
  assert.ok(direction.x > 0);
  stepWorld(world, [{ type: 'stop' }], TICK);
  assert.notEqual(world.player.motion, 'stride');
  const bursts: BurstOptions[] = [];
  const particles: Pick<ParticleSystem, 'burst'> = { burst(options: BurstOptions): void { bursts.push(options); } };

  heroFootfall(particles, world, step, false);
  heroFootfall(particles, world, { ...step, hero: step.hero + 1 }, false);
  heroFootfall(particles, world, { ...step, stride: null }, false);
  heroFootfall(particles, world, step, true);
  assert.equal(bursts.length, 1);
  const burst: BurstOptions = must(bursts[0], 'footfall dust');
  assert.equal(burst.x, step.pos.x);
  assert.equal(burst.z, step.pos.z);
  assert.equal(burst.dirX, -direction.x);
});
