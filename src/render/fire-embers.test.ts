import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group, InterleavedBufferAttribute } from 'three';
import type { BurstOptions } from './particles.ts';
import type { FireEmbers } from './fire-embers.ts';
import { createFireEmbers, EMBER_FLIGHT, emberGirth, emberRise, FIRE_EMBERS } from './fire-embers.ts';

const STEP: number = 1 / 60;
const ORANGE: Color = new Color(0xff7a1a);
const SHORT: Partial<BurstOptions> = { ...EMBER_FLIGHT, life: { min: 0.5, max: 0.5 } };
const MOST: number = FIRE_EMBERS.most.desktop;

interface Pit {
  readonly parent: Group;
  readonly embers: FireEmbers;
  readonly burn: (seconds: number) => void;
  readonly read: (name: string, place: number) => readonly number[];
}

function pit(density: number = 1, roll: number = 0.5): Pit {
  const parent: Group = new Group();
  const embers: FireEmbers = createFireEmbers(parent, (): number => density, (): number => roll);
  return {
    parent,
    embers,
    burn: (seconds: number): void => {
      for (let frame: number = 0; frame < Math.round(seconds / STEP); frame += 1) embers.update(STEP);
    },
    read: (name: string, place: number): readonly number[] => {
      const values = embers.mesh.geometry.getAttribute(name);
      return [values.getX(place), values.getY(place), values.getZ(place), values.getW(place)];
    },
  };
}

void test('all embers share one mesh of two triangles each, hidden until one is thrown', (): void => {
  const { parent, embers, burn } = pit();
  assert.equal(parent.children.length, 1);
  assert.equal(embers.mesh.visible, false);
  embers.spray(1, 0.5, 2, ORANGE, 6, EMBER_FLIGHT);
  embers.spray(4, 0.5, 2, ORANGE, 3, EMBER_FLIGHT);
  burn(STEP);
  assert.equal(parent.children.length, 1);
  assert.equal(embers.mesh.visible, true);
  assert.equal(embers.mesh.geometry.instanceCount, 9);
  assert.equal(embers.mesh.geometry.getIndex()?.count, 6);
});

void test('an ember leaves the fire where it was thrown, upwards, and the warm air keeps lifting it', (): void => {
  const { embers, burn, read } = pit();
  embers.spray(3, 0.8, -2, ORANGE, 1, EMBER_FLIGHT);
  burn(STEP);
  assert.deepEqual(read('iFrom', 0).map((value: number): number => Math.round(value * 100) / 100), [3, 0.8, -2, 0]);
  const lift: number = read('iThrow', 0)[1] ?? 0;
  const [, , rise = 0] = read('iLook', 0);
  assert.ok(lift >= EMBER_FLIGHT.lift.min && lift <= EMBER_FLIGHT.lift.max);
  assert.ok(rise > 0 && rise < lift);
  assert.equal(emberRise(2, 1), -2);
});

void test('an ember is a thin spark whatever size a fire asks for', (): void => {
  assert.equal(emberGirth(0), FIRE_EMBERS.thinnest);
  assert.equal(emberGirth(9), FIRE_EMBERS.thickest);
  assert.ok(emberGirth(EMBER_FLIGHT.size.max) <= FIRE_EMBERS.thickest);
});

void test('embers burn out on their own and leave nothing to draw', (): void => {
  const { embers, burn } = pit();
  embers.spray(0, 0, 0, ORANGE, 4, SHORT);
  burn(0.4);
  assert.equal(embers.flying, 4);
  burn(0.2);
  assert.equal(embers.flying, 0);
  assert.equal(embers.mesh.visible, false);
  assert.equal(embers.mesh.geometry.instanceCount, 0);
});

void test('a fire that keeps burning uses the places of the embers that went out', (): void => {
  const { embers, burn } = pit();
  for (let round: number = 0; round < 200; round += 1) {
    embers.spray(0, 0, 0, ORANGE, 40, SHORT);
    burn(0.2);
  }
  assert.ok(embers.mesh.geometry.instanceCount <= MOST);
  assert.ok(embers.flying >= 80 && embers.flying <= 160);
});

void test('a full sky drops new embers and leaves the ones in flight alone', (): void => {
  const { embers, burn, read } = pit();
  for (let round: number = 0; round < 40; round += 1) embers.spray(round, 0, 0, ORANGE, 40, EMBER_FLIGHT);
  assert.equal(embers.flying, MOST);
  burn(STEP);
  assert.equal(embers.mesh.geometry.instanceCount, MOST);
  const before: readonly number[] = read('iFrom', 0);
  embers.spray(90, 0, 0, ORANGE, 40, EMBER_FLIGHT);
  assert.deepEqual(read('iFrom', 0), before);
  assert.equal(embers.flying, MOST);
});

void test('the effects setting thins embers down to none', (): void => {
  const none: Pit = pit(0);
  none.embers.spray(0, 0, 0, ORANGE, 40, EMBER_FLIGHT);
  assert.equal(none.embers.flying, 0);
  const half: Pit = pit(0.5);
  half.embers.spray(0, 0, 0, ORANGE, 40, EMBER_FLIGHT);
  assert.equal(half.embers.flying, 20);
});

void test('a fire far out of sight throws no embers, and one in sight does', (): void => {
  const { embers } = pit();
  embers.spray(200, 0, 0, ORANGE, 2, EMBER_FLIGHT);
  assert.equal(embers.flying, 2);
  embers.clear();
  embers.update(STEP, { x: 0, z: 0 });
  embers.spray(FIRE_EMBERS.sight + 1, 0, 0, ORANGE, 5, EMBER_FLIGHT);
  assert.equal(embers.flying, 0);
  embers.spray(FIRE_EMBERS.sight - 1, 0, 0, ORANGE, 5, EMBER_FLIGHT);
  assert.equal(embers.flying, 5);
});

void test('the clock is wound back in a long fight without putting an ember out', (): void => {
  const { embers, read } = pit();
  const time = embers.mesh.material.uniforms['uTime'];
  const long: Partial<BurstOptions> = { ...EMBER_FLIGHT, life: { min: 4, max: 4 } };
  embers.spray(0, 0, 0, ORANGE, 1, { ...EMBER_FLIGHT, life: { min: FIRE_EMBERS.rewindAfter + 9, max: FIRE_EMBERS.rewindAfter + 9 } });
  embers.update(FIRE_EMBERS.rewindAfter - 1);
  embers.spray(5, 0, 0, ORANGE, 1, long);
  embers.update(2);
  assert.equal(time?.value, 0);
  assert.ok(Math.abs((read('iFrom', 1)[3] ?? 0) + 2) < 1e-3);
  assert.equal(embers.flying, 2);
  embers.update(2.1);
  assert.equal(embers.flying, 1);
});

void test('clearing puts every ember out at once', (): void => {
  const { embers, burn } = pit();
  embers.spray(0, 0, 0, ORANGE, 12, EMBER_FLIGHT);
  burn(STEP);
  embers.clear();
  assert.equal(embers.flying, 0);
  assert.equal(embers.mesh.visible, false);
});

void test('only the embers just thrown are sent to the graphics card', (): void => {
  const { embers, burn } = pit();
  const thrown = embers.mesh.geometry.getAttribute('iFrom');
  assert.ok(thrown instanceof InterleavedBufferAttribute);
  const { data } = thrown;
  embers.spray(0, 0, 0, ORANGE, 10, EMBER_FLIGHT);
  burn(STEP);
  data.clearUpdateRanges();
  const sent: number = data.version;
  burn(4 * STEP);
  assert.equal(data.version, sent);
  embers.spray(0, 0, 0, ORANGE, 2, EMBER_FLIGHT);
  burn(STEP);
  assert.equal(data.version, sent + 1);
  assert.deepEqual(data.updateRanges, [{ start: 10 * data.stride, count: 2 * data.stride }]);
});
