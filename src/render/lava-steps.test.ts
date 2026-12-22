import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cuesForEvent } from '../../sim/audio.ts';
import type { SoundCue } from '../../sim/audio.ts';
import type { CueTable, WeaponCue } from '../../sim/content/audio.ts';
import { loadAudio } from '../../sim/content/audio.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { heatAt } from '../../sim/world/heat.ts';
import { surfaceAt } from '../../sim/world/ground-surface.ts';
import type { World } from '../../sim/world/types.ts';
import { must, worldIn } from '../../test/support.ts';
import { heroFootfall } from './hero-footfall.ts';
import { LAVA_STEP_SLOTS } from './lava-liquid.ts';
import type { LavaUnderfoot } from './lava-steps.ts';
import { lavaStepGround, lavaUnderfoot } from './lava-steps.ts';
import type { BurstOptions } from './particles.ts';

const content: Content = loadContent();
const world: World = worldIn(content, 'lava_depths_2', 5);
const START: Vec2 = { x: world.zone.playerStart.x, z: world.zone.playerStart.z };

function spot(wanted: LavaUnderfoot, burns: boolean): Vec2 {
  for (let x: number = START.x - 16; x < START.x + 16; x += 0.4) {
    for (let z: number = START.z - 10; z < START.z + 16; z += 0.4) {
      if (surfaceAt(world.zone, x, z) === null || surfaceAt(world.zone, x, z) === 'molten' || (heatAt(world, x, z) !== null) !== burns) continue;
      if (lavaUnderfoot(content, world.zone, { x, z }) === wanted) return { x, z };
    }
  }
  throw new Error(`no ${wanted} near the start`);
}

function heard(at: Vec2): readonly string[] {
  return cuesForEvent(loadAudio(content), world, { type: 'hero_step', hero: world.player.id, pos: at, stride: { x: 1, z: 0 } }, lavaStepGround).map((cue: SoundCue): string => cue.sound);
}

void test('a foot in a vein of lava makes a thick sound and a foot on the rock beside it does not', (): void => {
  assert.deepEqual(heard(spot('vein', false)), ['lava_glop', 'step_ash']);
  assert.deepEqual(heard(spot('none', false)), ['step_ash']);
});

void test('a pool over a vent sounds as lava too', (): void => {
  assert.deepEqual(heard(spot('pool', true)), ['lava_glop', 'step_ash']);
});

void test('every surface that lies as a pool has a thick step of its own', (): void => {
  const pools: readonly string[] = [...content.surfaces.values()].filter((surface): boolean => surface.glow?.lit === 'pool').map((surface): string => surface.id);
  assert.ok(pools.includes('vent_ground'));
  const steps: CueTable = loadAudio(content).steps;
  for (const id of pools) assert.ok(steps.get(id)?.some((cue: WeaponCue): boolean => cue.sound === 'lava_glop') === true, id);
});

void test('a step in lava breaks the skin where the foot lands and throws embers, and only the embers rest for reduced motion', (): void => {
  const at: Vec2 = spot('vein', false);
  const bursts: BurstOptions[] = [];
  const particles = { burst(options: BurstOptions): void { bursts.push(options); } };
  const pressed = (): number => LAVA_STEP_SLOTS.filter((slot): boolean => slot.x === at.x && slot.y === at.z).length;
  heroFootfall(particles, world, { type: 'hero_step', hero: world.player.id, pos: at, stride: { x: 1, z: 0 } }, false);
  assert.equal(pressed(), 1);
  assert.equal(must(bursts[0], 'embers').x, at.x);
  heroFootfall(particles, world, { type: 'hero_step', hero: world.player.id, pos: at, stride: { x: 1, z: 0 } }, true);
  assert.equal(pressed(), 2);
  assert.equal(bursts.length, 1);
});
