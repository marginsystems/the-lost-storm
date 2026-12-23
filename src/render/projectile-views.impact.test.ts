import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Scene } from 'three';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillDef } from '../../sim/content/types.ts';
import type { VfxImpact } from '../../sim/content/vfx-types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World } from '../../sim/world/types.ts';
import { createEffectKit, KIT_BUDGETS } from './effect-kit.ts';
import { createGhostWaves } from './ghost-wave.ts';
import type { BurstOptions, ParticleSystem } from './particles.ts';
import type { ShotEnd } from './projectile-views.ts';
import { createProjectileViews, impactOfEnd } from './projectile-views.ts';

const IMPACT: VfxImpact = { sparks: 10, flash: 1 };
const content: Content = loadContent();
const quarrel: SkillDef = must(content.skills.get('quarrel'), 'quarrel');
const world: World = createWorld(content, { seed: 1, save: null });
const bolt: SkillDef = must(content.skills.get('storm_bolt'), 'storm_bolt');

function endAt(skill: SkillDef, hit: boolean, hurt: boolean = false): ShotEnd {
  return { type: 'projectile_end', id: 7, pos: { x: 4, z: 4 }, hit, hurt, skill };
}

function thrownBy(end: ShotEnd): { readonly motes: number; readonly lights: number } {
  const seen: { motes: number; lights: number } = { motes: 0, lights: 0 };
  const particles: ParticleSystem = {
    burst(options: BurstOptions): void {
      seen.motes += options.count;
    },
    setDensity(): void {},
    update(): void {},
    clear(): void {},
  };
  const scene: Scene = new Scene();
  const light = (): void => {
    seen.lights += 1;
  };
  const views = createProjectileViews({
    scene,
    kit: createEffectKit(scene, particles, light, () => KIT_BUDGETS.desktop),
    waves: createGhostWaves({ parent: scene, spray: (): void => {} }),
    spray: (): void => {},
    ring: (): void => {},
    flashLight: (): void => {},
    colorOf: (hex: string): Color => new Color(hex),
    tintOf: (): null => null,
    landed: (): void => {},
    still: (): boolean => false,
  });
  views.end(end, world);
  return seen;
}

void test('a solid shot that hurts a body leaves the pieces to the body, and keeps its light', (): void => {
  assert.deepEqual(thrownBy(endAt(quarrel, true, true)), { motes: 0, lights: 1 });
});

void test('a solid shot that ends on a hero who dodges it throws its own sparks, because no hurt body is there to throw any', (): void => {
  const { motes, lights } = thrownBy(endAt(quarrel, true));
  assert.ok(motes > 0);
  assert.equal(lights, 1);
});

void test('a spell still bursts on what it hits', (): void => {
  assert.ok(thrownBy(endAt(bolt, true, true)).motes > 0);
});

void test('a shot that hits nothing ends with a smaller burst of its own', (): void => {
  const missed: VfxImpact = impactOfEnd(IMPACT, false);
  assert.ok(missed.sparks > 0 && missed.sparks < IMPACT.sparks);
  assert.deepEqual(impactOfEnd(IMPACT, true), IMPACT);
  assert.ok(thrownBy(endAt(bolt, false)).motes > 0);
});
