import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import type { Team } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import { createEffectKit, KIT_BUDGETS } from './effect-kit.ts';
import type { ParticleSystem } from './particles.ts';
import { createStormBolts, STORM_BOLTS } from './storm-bolts.ts';

const QUIET: ParticleSystem = { burst(): void {}, setDensity(): void {}, update(): void {}, clear(): void {} };

interface Release {
  readonly lights: readonly number[];
  readonly sparks: readonly number[];
}

function released(team: Team): Release {
  const skill: SkillDef = must(loadContent().skills.get('forkline'), 'forkline');
  const lights: number[] = [];
  const sparks: number[] = [];
  const bolts = createStormBolts({
    add: (): void => {},
    spray: (_x: number, _y: number, _z: number, _color: Color, count: number): void => void sparks.push(count),
    flashLight: (x: number): void => void lights.push(x),
    colorOf: (hex: string): Color => new Color(hex),
    kit: createEffectKit(new Group(), QUIET, (): void => {}, () => KIT_BUDGETS.desktop),
  });
  bolts.chain({ type: 'chain', actorId: 1, team, skill, points: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 6, z: 2 }] });
  return { lights, sparks };
}

void test('a forked bolt leaves the hero with one flash of light and a few sparks at the hand', (): void => {
  const { lights, sparks } = released('player');
  assert.deepEqual(lights, [STORM_BOLTS.castReach]);
  assert.deepEqual(sparks, [STORM_BOLTS.castSparks]);
});

void test('a monster throwing the same bolt does not light its own hand', (): void => {
  assert.deepEqual(released('monster').lights, []);
});
