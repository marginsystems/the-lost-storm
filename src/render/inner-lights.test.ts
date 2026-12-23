import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { InnerLight } from '../../sim/content/rig-types.ts';
import { INNER_LIGHT } from './inner-light.ts';
import { createInnerLights, type InnerLights, type LitMonster, type LitRig } from './inner-lights.ts';

const FRAME: number = 1 / 60;
const LIGHT: InnerLight = { color: '#ff5a1f', paint: [1, -1, -1], strength: 1, core: 0.2, coreGain: 2, from: 0.1, full: 0.2, low: 0, high: 2 };

interface Mutable {
  alive: boolean;
  aggro: boolean;
  deadTime: number;
  action: LitMonster['action'];
  life: number;
  maxLife: number;
}

interface Lamp extends LitRig {
  readonly shown: number[];
}

function lamp(): Lamp {
  const shown: number[] = [];
  return { def: { innerLight: LIGHT }, shown, setInnerLight: (level: number): void => void shown.push(level) };
}

function run(lights: InnerLights, monster: Mutable, rig: Lamp, seconds: number): readonly number[] {
  const from: number = rig.shown.length;
  for (let time: number = 0; time < seconds; time += FRAME) {
    if (!monster.alive) monster.deadTime += FRAME;
    lights.show(monster, rig, FRAME);
  }
  return rig.shown.slice(from);
}

function steepest(levels: readonly number[]): number {
  return levels.reduce((most: number, level: number, index: number): number => Math.max(most, index === 0 ? 0 : Math.abs(level - (levels[index - 1] ?? level))), 0);
}

void test('a sleeping enemy smoulders, flares as it notices the player and settles on the shared steady light', (): void => {
  const lights: InnerLights = createInnerLights();
  const monster: Mutable = { alive: true, aggro: false, deadTime: 0, action: null, life: 1, maxLife: 1 };
  const rig: Lamp = lamp();
  assert.ok(run(lights, monster, rig, 0.5).every((level: number): boolean => level === INNER_LIGHT.asleep));
  monster.aggro = true;
  const waking: readonly number[] = run(lights, monster, rig, 3);
  assert.ok(Math.max(...waking) > INNER_LIGHT.steady * 1.3, `flares to ${Math.max(...waking)}`);
  assert.ok(steepest(waking) < 0.35, `one frame moves it by ${steepest(waking)}`);
  assert.equal(waking.at(-1), INNER_LIGHT.steady);
});

void test('an enemy first seen awake is lit from its first frame, with no flare', (): void => {
  const rig: Lamp = lamp();
  const levels: readonly number[] = run(createInnerLights(), { alive: true, aggro: true, deadTime: 0, action: null, life: 1, maxLife: 1 }, rig, 0.5);
  assert.ok(levels.every((level: number): boolean => level === INNER_LIGHT.steady));
});

void test('the light of a killed enemy gutters and goes out', (): void => {
  const lights: InnerLights = createInnerLights();
  const monster: Mutable = { alive: true, aggro: true, deadTime: 0, action: null, life: 1, maxLife: 1 };
  const rig: Lamp = lamp();
  run(lights, monster, rig, 0.2);
  monster.alive = false;
  const dying: readonly number[] = run(lights, monster, rig, 4);
  assert.ok((dying.at(-1) ?? 1) < 0.01);
  assert.ok(dying.some((level: number, index: number): boolean => index > 0 && level > (dying[index - 1] ?? level)), 'it flickers on the way down');
});

void test('a body with no inner light stays steady while it lives and goes dark when it dies', (): void => {
  const lights: InnerLights = createInnerLights();
  const monster: Mutable = { alive: true, aggro: false, deadTime: 0, action: null, life: 1, maxLife: 1 };
  const rig: Lamp = { ...lamp(), def: {} };
  assert.ok(run(lights, monster, rig, 0.2).every((level: number): boolean => level === INNER_LIGHT.steady));
  monster.alive = false;
  const dying: readonly number[] = run(lights, monster, rig, 2);
  assert.equal(dying.at(-1), 0);
  assert.ok(steepest(dying) < 0.05, `one frame moves it by ${steepest(dying)}`);
});
