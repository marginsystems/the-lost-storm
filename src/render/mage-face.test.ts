import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Mesh } from 'three';
import { createMageFace, FOCUS_LOOK, GLANCES, MAGE_FACE, REST_LOOKS, type MageFace } from './mage-face.ts';

const FRAME: number = 1 / 60;
const EASED: readonly string[] = ['mouth_smile_01', 'serious', 'eyes_happy', 'eyes_look_left', 'eyes_look_right', 'eyes_look_up', 'eyes_look_down'];
const SHAPES: readonly string[] = ['close_eyes', ...EASED, 'mouth_smirk', 'mouth_tongue_out'];
const FOCUSED: Readonly<Record<'serious' | 'smile', number>> = { serious: FOCUS_LOOK.serious ?? 0, smile: FOCUS_LOOK.mouth_smile_01 ?? 0 };

interface Subject {
  readonly face: MageFace;
  readonly amount: (shape: string) => number;
}

function subject(shapes: readonly string[] = SHAPES): Subject {
  const mesh: Mesh = new Mesh();
  const influences: number[] = shapes.map((): number => 0);
  mesh.morphTargetDictionary = Object.fromEntries(shapes.map((shape: string, index: number): [string, number] => [shape, index]));
  mesh.morphTargetInfluences = influences;
  return { face: createMageFace(mesh), amount: (shape: string): number => influences[shapes.indexOf(shape)] ?? -1 };
}

function run({ face }: Subject, seconds: number, busy: boolean = false, reduced: boolean = false): void {
  for (let frame: number = 0; frame < seconds / FRAME; frame += 1) face.step(FRAME, reduced, busy);
}

void test('her eyelids close briefly and reopen without a jump', (): void => {
  const { face, amount } = subject();
  let closed: number = 0;
  let before: number = 0;
  for (let frame: number = 0; frame < 900; frame += 1) {
    face.step(FRAME, false, false);
    const lid: number = amount('close_eyes');
    assert.ok(lid >= 0 && lid <= 1);
    assert.ok(Math.abs(lid - before) < 0.36);
    if (lid === 1 && before < 1) closed += 1;
    before = lid;
  }
  assert.equal(closed, 3);
});

void test('she opens on her resting look instead of easing into it', (): void => {
  const her: Subject = subject();
  her.face.step(FRAME, false, false);
  assert.ok(Math.abs(her.amount('mouth_smile_01') - (REST_LOOKS[0].look.mouth_smile_01 ?? 0)) < 1e-9);
});

void test('every expression and glance eases and stays in range', (): void => {
  const { face, amount } = subject();
  const before: Map<string, number> = new Map<string, number>();
  const moved: Set<string> = new Set<string>();
  for (let frame: number = 0; frame < 2400; frame += 1) {
    face.step(FRAME, false, frame > 1500 && frame < 1700);
    for (const shape of EASED) {
      const now: number = amount(shape);
      const was: number = before.get(shape) ?? now;
      assert.ok(now >= 0 && now <= 1, `${shape} leaves its range`);
      assert.ok(Math.abs(now - was) < (shape.startsWith('eyes_look') ? 0.16 : 0.06), `${shape} jumps`);
      if (Math.abs(now - was) > 0.0001) moved.add(shape);
      before.set(shape, now);
    }
  }
  assert.deepEqual([...moved].toSorted(), EASED.toSorted());
  for (const shape of ['mouth_tongue_out', 'mouth_smirk']) assert.equal(amount(shape), 0, shape);
});

void test('a fight brings the focused look, which lasts a moment after the last action', (): void => {
  const her: Subject = subject();
  run(her, 1);
  assert.ok(her.amount('serious') < 0.01);
  run(her, 1.5, true);
  assert.ok(FOCUSED.serious > 0.3);
  assert.ok(Math.abs(her.amount('serious') - FOCUSED.serious) < 0.02);
  assert.ok(Math.abs(her.amount('mouth_smile_01') - FOCUSED.smile) < 0.02);
  run(her, MAGE_FACE.focusSeconds - 0.2);
  assert.ok(Math.abs(her.amount('serious') - FOCUSED.serious) < 0.02);
  run(her, 1.8);
  assert.ok(her.amount('serious') < 0.02);
  assert.ok(her.amount('mouth_smile_01') > 0.3);
});

void test('reduced motion keeps her eyes open and still but keeps the mood', (): void => {
  const her: Subject = subject();
  run(her, 1, false, true);
  const calm: readonly number[] = EASED.map(her.amount);
  for (let frame: number = 0; frame < 1200; frame += 1) {
    her.face.step(FRAME, true, false);
    assert.equal(her.amount('close_eyes'), 0);
    for (const [index, shape] of EASED.entries()) assert.ok(Math.abs(her.amount(shape) - (calm[index] ?? -1)) < 1e-6);
  }
  run(her, 1.5, true, true);
  assert.ok(Math.abs(her.amount('serious') - FOCUSED.serious) < 0.02);
});

void test('a long frame and a body without face shapes are both safe', (): void => {
  const her: Subject = subject();
  for (let frame: number = 0; frame < 40; frame += 1) her.face.step(1.5, false, frame % 2 === 0);
  for (const shape of SHAPES) assert.ok(her.amount(shape) >= 0 && her.amount(shape) <= 1);
  createMageFace(new Mesh()).step(FRAME, false, true);
});

void test('at rest she always smiles a little, and most of all with her eyes', (): void => {
  for (const { look } of REST_LOOKS) assert.ok((look.mouth_smile_01 ?? 0) >= 0.5 && (look.serious ?? 0) === 0);
  assert.ok(REST_LOOKS.some(({ look }): boolean => (look.eyes_happy ?? 0) > 0.2));
});

void test('glances stay small and return to the middle', (): void => {
  for (const { across, up } of GLANCES) assert.ok(Math.hypot(across, up) < 0.4);
  assert.ok(GLANCES.filter(({ across, up }): boolean => across === 0 && up === 0).length >= 3);
});
