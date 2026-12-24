import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import type { Spring } from './spring-token.ts';
import { coreShare, createTreeLights, farFloor, TREE_LIGHT } from './tree-light-model.ts';
import type { LitSpot, TreeLights } from './tree-light-model.ts';

const SMOOTH: Spring = { ms: 500, stops: [0, 0.25, 0.5, 0.75, 1] };
const BOUNCY: Spring = { ms: 700, stops: [0, 0.6, 1.1, 1] };
const FRAME: number = 1000 / 60;

function lights(): TreeLights {
  return createTreeLights({ smooth: SMOOTH, bouncy: BOUNCY });
}

function spot(made: TreeLights, id: string, now: number): LitSpot {
  return must(made.spots(now).find((entry: LitSpot): boolean => entry.id === id), id);
}

void test('a light grows and goes over many frames and never jumps in one', (): void => {
  const made: TreeLights = lights();
  made.show({ lit: ['a', 'b'], at: null, dusk: TREE_LIGHT.dusk.search }, 0);
  let last: number = 0;
  let lastDusk: number = 0;
  let frames: number = 0;
  const watch = (now: number): void => {
    const light: number = made.spots(now).find((entry: LitSpot): boolean => entry.id === 'a')?.light ?? 0;
    assert.ok(Math.abs(light - last) < 0.12 && Math.abs(made.dusk(now) - lastDusk) < 0.12, `${now}: ${last} to ${light}`);
    if (light !== last) frames += 1;
    last = light;
    lastDusk = made.dusk(now);
  };
  for (let now: number = 0; now <= 600; now += FRAME) watch(now);
  assert.equal(last, 1);
  made.show({ lit: [], at: null, dusk: TREE_LIGHT.dusk.none }, 600);
  for (let now: number = 600; now <= 1300; now += FRAME) watch(now);
  assert.equal(last, 0);
  assert.equal(made.spots(1300).length, 0);
  assert.equal(made.moving(1300), false);
  assert.ok(frames > 40);
});

void test('the place it stands on is the brightest and the others step back without going out', (): void => {
  const made: TreeLights = lights();
  made.show({ lit: ['a', 'b', 'c'], at: 'b', dusk: 1 }, 0);
  assert.equal(spot(made, 'b', 1000).light, 1);
  assert.equal(spot(made, 'b', 1000).here, 1);
  for (const id of ['a', 'c']) {
    assert.equal(spot(made, id, 1000).light, TREE_LIGHT.beside);
    assert.equal(spot(made, id, 1000).here, 0);
  }
});

void test('a step hands the light over in both directions at once, from wherever each one was', (): void => {
  const made: TreeLights = lights();
  made.show({ lit: ['a', 'b'], at: 'a', dusk: 1 }, 0);
  made.show({ lit: ['a', 'b'], at: 'b', dusk: 1 }, 250);
  assert.equal(spot(made, 'a', 250).here, 0.5);
  assert.equal(spot(made, 'b', 250).here, 0);
  assert.equal(spot(made, 'a', 1000).here, 0);
  assert.equal(spot(made, 'b', 1000).here, 1);
});

void test('without a place to stand on every match is lit alike', (): void => {
  const made: TreeLights = lights();
  made.show({ lit: ['a', 'b'], at: null, dusk: 1 }, 0);
  assert.equal(spot(made, 'a', 1000).light, spot(made, 'b', 1000).light);
  made.show({ lit: ['a', 'b'], at: 'elsewhere', dusk: 1 }, 1000);
  assert.equal(spot(made, 'a', 2000).light, 1);
});

void test('a light far away never shrinks past what can be seen, and a crowd of them stays apart', (): void => {
  assert.equal(farFloor(1), TREE_LIGHT.far.few);
  assert.equal(farFloor(5), TREE_LIGHT.far.few);
  assert.equal(farFloor(400), TREE_LIGHT.far.many);
  assert.ok(farFloor(80) < TREE_LIGHT.far.few && farFloor(80) > TREE_LIGHT.far.many);
});

void test('the light fills a circle too small to see and leaves the face clear when it is near', (): void => {
  assert.equal(coreShare(3), 1);
  assert.equal(coreShare(20), 0);
  assert.ok(coreShare(8) > 0 && coreShare(8) < 1);
});
