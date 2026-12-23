import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Scene } from 'three';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillDef } from '../../sim/content/types.ts';
import type { VfxImpact } from '../../sim/content/vfx-types.ts';
import type { WorldEvent } from '../../sim/world/types.ts';
import { createEffectKit, KIT_BUDGETS } from './effect-kit.ts';
import { createGhostWaves } from './ghost-wave.ts';
import type { BurstOptions, ParticleSystem } from './particles.ts';
import type { ShotEnd } from './projectile-views.ts';
import { createProjectileViews, hurtsBody, impactOfEnd, PROJECTILE_VIEWS } from './projectile-views.ts';

const IMPACT: VfxImpact = { sparks: 10, flash: 1 };
const content: Content = loadContent();
const quarrel: SkillDef = must(content.skills.get('quarrel'), 'quarrel');
const bolt: SkillDef = must(content.skills.get('storm_bolt'), 'storm_bolt');

function endAt(skill: SkillDef, hit: boolean): ShotEnd {
  return { type: 'projectile_end', id: 7, pos: { x: 4, z: 4 }, hit, skill };
}

function hurt(skill: SkillDef, x: number, burn: boolean = false): WorldEvent {
  return { type: 'damage', targetId: 3, sourceId: 1, targetTeam: 'monster', amount: 5, crit: false, killed: false, pos: { x, z: 4 }, direction: { x: 1, z: 0 }, skill, burn, shoveGraced: false };
}

function thrownBy(end: ShotEnd, events: readonly WorldEvent[]): { readonly motes: number; readonly lights: number } {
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
  });
  views.end(end, events);
  return seen;
}

void test('a solid shot that hurts a body leaves the pieces to the body, and keeps its light', (): void => {
  const end: ShotEnd = endAt(quarrel, true);
  assert.deepEqual(thrownBy(end, [hurt(quarrel, 4.5), end]), { motes: 0, lights: 1 });
});

void test('a solid shot that ends on a wall, or on a hero who dodges it, throws its own sparks, because no hurt body is there to throw any', (): void => {
  const end: ShotEnd = endAt(quarrel, true);
  const { motes, lights } = thrownBy(end, [end]);
  assert.ok(motes > 0);
  assert.equal(lights, 1);
});

void test('a spell still bursts on what it hits', (): void => {
  const end: ShotEnd = endAt(bolt, true);
  assert.ok(thrownBy(end, [hurt(bolt, 4), end]).motes > 0);
});

void test('a shot that hits nothing ends with a smaller burst of its own', (): void => {
  const missed: VfxImpact = impactOfEnd(IMPACT, false);
  assert.ok(missed.sparks > 0 && missed.sparks < IMPACT.sparks);
  assert.deepEqual(impactOfEnd(IMPACT, true), IMPACT);
  assert.ok(thrownBy(endAt(quarrel, false), []).motes > 0);
});

void test('only fresh damage from the same skill, beside the place where the shot ends, counts as a hurt body', (): void => {
  const end: ShotEnd = endAt(quarrel, true);
  assert.equal(hurtsBody(end, [hurt(quarrel, 4)]), true);
  assert.equal(hurtsBody(end, [hurt(quarrel, 4 + PROJECTILE_VIEWS.bodyReach + 0.1)]), false);
  assert.equal(hurtsBody(end, [hurt(bolt, 4)]), false);
  assert.equal(hurtsBody(end, [hurt(quarrel, 4, true)]), false);
  assert.equal(hurtsBody(endAt(quarrel, false), [hurt(quarrel, 4)]), false);
});
