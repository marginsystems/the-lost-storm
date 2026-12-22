import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene } from 'three';
import { GESTURES } from '../../sim/content/gestures.ts';
import type { LiveAct } from '../backend/live-protocol.ts';
import type { ParticleSystem } from '../render/particles.ts';
import { PORTAL_LOOKS } from '../render/portal-look.ts';
import type { PortalLook } from '../render/portal-look.ts';
import { STORM_CALL } from '../render/storm-call.ts';
import { callsStorm, createSupporterView } from './supporter-view.ts';

const STORM: LiveAct = { id: 'call_storm', at: 100 };
const QUIET: ParticleSystem = {
  burst(): void {
    return;
  },
  update(): void {
    return;
  },
  clear(): void {
    return;
  },
  setDensity(): void {
    return;
  },
};
const ALONE = { present: (): readonly string[] => [], groundOf: (): null => null, performing: (): null => null };

void test('only a gesture with the storm effect calls lightning, and once for each time it is performed', (): void => {
  assert.equal(callsStorm(STORM, null), true);
  assert.equal(callsStorm(STORM, STORM), false);
  assert.equal(callsStorm({ ...STORM, at: 900 }, STORM), true);
  assert.equal(callsStorm({ id: 'nod', at: 100 }, null), false);
  assert.equal(callsStorm(null, null), false);
  assert.equal([...GESTURES.gestures.values()].filter((gesture): boolean => gesture.effect === 'storm_call').every((gesture): boolean => gesture.supporter !== null), true);
});

void test('the own portal takes the storm look at Stormkeeper and gives it back when the mark goes', (): void => {
  const dressed: PortalLook[] = [];
  const view = createSupporterView({ scene: new Scene(), particles: QUIET, reducedMotion: (): boolean => false, dressPortal: (look: PortalLook): void => void dressed.push(look) });
  view.handle({ type: 'supporter', supporter: { tier: 'wayfarer', beta: true } });
  view.handle({ type: 'supporter', supporter: { tier: 'stormkeeper', beta: true } });
  assert.equal(view.tier(), 'stormkeeper');
  view.handle({ type: 'supporter', supporter: null });
  assert.deepEqual(dressed, [PORTAL_LOOKS.plain, PORTAL_LOOKS.storm, PORTAL_LOOKS.plain]);
});

void test('a performed storm call and a Warden aura stand in the scene, and clearing removes both', (): void => {
  const scene: Scene = new Scene();
  const view = createSupporterView({ scene, particles: QUIET, reducedMotion: (): boolean => false, dressPortal: (): void => undefined });
  const own = { x: 3, y: 0, z: 4, act: STORM };
  view.frame(0.1, own, ALONE, (): number => 0);
  const before: number = scene.children.length;
  view.handle({ type: 'supporter', supporter: { tier: 'warden', beta: true } });
  view.frame(STORM_CALL.delay, own, ALONE, (): number => 0);
  assert.ok(scene.children.length >= before + 4);
  assert.equal(before, 0);
  view.clear();
  assert.equal(scene.children.length, 0);
});
