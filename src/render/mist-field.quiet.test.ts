import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Vec2 } from '../../sim/math.ts';
import type { MistDrive, MistField } from './mist-field.ts';
import { clearing, createMistDrive, createMistField, MIST, stepField } from './mist-field.ts';

const CELLS: number = 96;
const FRAME: number = 1 / 60;

function smooth(edge0: number, edge1: number, value: number): number {
  const t: number = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function wrapped(offset: number): number {
  return offset - MIST.span * Math.round(offset / MIST.span);
}

function relaxed(field: MistField, index: number, goal: number, dt: number): void {
  const value: number = field.value[index] ?? 0;
  const speed: number = field.speed[index] ?? 0;
  const [stiffness, damping] = goal > value ? [MIST.openStiffness, MIST.openDamping] : [MIST.closeStiffness, MIST.closeDamping];
  const faster: number = speed + ((goal - value) * stiffness - speed * damping) * dt;
  const next: number = Math.min(1, Math.max(0, value + faster * dt));
  field.value[index] = next;
  field.speed[index] = next <= 0 || next >= 1 ? 0 : faster;
  field.bytes[index] = Math.round(next * 255);
}

function stepEveryCell(field: MistField, drive: MistDrive, hero: Vec2, dt: number): void {
  const steps: number = Math.max(1, Math.ceil(dt / MIST.springStep));
  for (let index: number = 0; index < field.cells * field.cells; index += 1) {
    const dx: number = wrapped(((index % field.cells) + 0.5) * field.cell - hero.x);
    const dz: number = wrapped((Math.floor(index / field.cells) + 0.5) * field.cell - hero.z);
    const edge: number = Math.max(Math.abs(dx), Math.abs(dz)) / (MIST.span / 2);
    if (edge >= MIST.edgeEnd) {
      for (const list of [field.value, field.speed, field.held, field.bytes]) list[index] = 0;
      continue;
    }
    const stamp: number = clearing(drive, dx, dz) * (1 - smooth(MIST.edgeStart, MIST.edgeEnd, edge));
    const age: number = field.age[index] ?? 0;
    const fresh: boolean = stamp >= (field.held[index] ?? 0);
    field.age[index] = fresh ? 0 : age + dt;
    if (fresh || age + dt > MIST.linger) field.held[index] = stamp;
    for (let sub: number = 0; sub < steps; sub += 1) relaxed(field, index, field.held[index] ?? 0, dt / steps);
  }
}

interface Moment {
  readonly seconds: number;
  readonly speed: number;
  readonly turn: number;
  readonly momentum: number;
  readonly gust: number;
  readonly wake: number | null;
}

const WALK: readonly Moment[] = [
  { seconds: 1.5, speed: 0, turn: 0, momentum: 0, gust: 0, wake: 0.3 },
  { seconds: 1, speed: 0, turn: 0, momentum: 0, gust: 0, wake: 0.9 },
  { seconds: 2, speed: 6, turn: 0.6, momentum: 1, gust: 0, wake: null },
  { seconds: 2, speed: 9, turn: -1.4, momentum: 0.4, gust: 1, wake: null },
  { seconds: 1.5, speed: 0, turn: 0, momentum: 0, gust: 0.5, wake: null },
  { seconds: 4, speed: 0, turn: 0, momentum: 0, gust: 0, wake: null },
  { seconds: 2, speed: 12, turn: 2.2, momentum: 0.15, gust: 0, wake: null },
];

void test('leaving still patches of mist alone gives the same mist as working out every one, on a whole walk', (): void => {
  const quick: MistField = createMistField(CELLS);
  const every: MistField = createMistField(CELLS);
  const drive: MistDrive = createMistDrive();
  const hero: Vec2 = { x: 3, z: -11 };
  let facing: number = 0.4;
  for (const moment of WALK) {
    for (let time: number = 0; time < moment.seconds; time += FRAME) {
      facing += moment.turn * FRAME;
      hero.x += Math.sin(facing) * moment.speed * FRAME;
      hero.z += Math.cos(facing) * moment.speed * FRAME;
      drive.dir.x = Math.sin(facing);
      drive.dir.z = Math.cos(facing);
      drive.momentum = moment.momentum;
      drive.wake = moment.wake;
      drive.gust = moment.gust === 0 ? null : { dir: { x: Math.cos(facing), z: -Math.sin(facing) }, aimed: true, phase: 0, strength: moment.gust };
      stepField(quick, drive, hero, FRAME);
      stepEveryCell(every, drive, hero, FRAME);
      assert.deepEqual(quick.bytes, every.bytes);
      assert.deepEqual(quick.value, every.value);
    }
  }
});

void test('while the hero stands still, few patches are worked out', (): void => {
  const field: MistField = createMistField(CELLS);
  const drive: MistDrive = createMistDrive();
  const hero: Vec2 = { x: 0, z: 0 };
  let worked: number = 0;
  for (let time: number = 0; time < 3; time += FRAME) worked = stepField(field, drive, hero, FRAME);
  assert.ok(worked > 0);
  assert.ok(worked < CELLS * CELLS * 0.03, `${worked} of ${CELLS * CELLS}`);
});
