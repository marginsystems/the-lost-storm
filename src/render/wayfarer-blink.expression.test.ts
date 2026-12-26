import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh } from 'three';
import { createWayfarerBlink } from './wayfarer-blink.ts';

function part(name: string, shapes: readonly string[]): Mesh {
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([0.032, 1.701, 0.079], 3));
  geometry.morphAttributes.position = shapes.map((shape: string): Float32BufferAttribute => {
    const target = new Float32BufferAttribute([0, -0.008, 0], 3);
    target.name = shape;
    return target;
  });
  geometry.morphTargetsRelative = true;
  const mesh: Mesh = new Mesh(geometry);
  mesh.name = name;
  return mesh;
}

void test('the lashes follow the lid, and neither a blink nor a glance flattens the eyeball', (): void => {
  const head: Mesh = part('Head', ['close_eyes', 'serious']);
  const brow: Mesh = part('Eyebrows', ['eyes_happy', 'close_eyes', 'serious']);
  const eyes: Mesh = part('Eyes', ['eyes_look_up', 'eyes_look_left']);
  const rest = eyes.geometry;
  const clone: Mesh = head.clone();
  const face = createWayfarerBlink(new Group().add(head, brow, eyes));
  face.update(2410);
  assert.ok((eyes.morphTargetInfluences?.[1] ?? 0) > 0.2);
  assert.ok((eyes.morphTargetInfluences?.[0] ?? 0) > 0);
  face.update(3276);
  assert.equal(head.morphTargetInfluences?.[0], 1);
  assert.equal(brow.morphTargetInfluences?.[1], 1);
  assert.deepEqual(eyes.morphTargetInfluences, [0, 0]);
  assert.equal(eyes.geometry, rest);
  assert.deepEqual(clone.morphTargetInfluences, [0, 0]);
  face.dispose();
  assert.deepEqual(brow.morphTargetInfluences, [0, 0, 0]);
});

void test('the man firms his brow in combat, rests after recovery and keeps his eyes shut after falling', (): void => {
  const head: Mesh = part('Head', ['serious', 'close_eyes', 'mouth_smile_01']);
  const face = createWayfarerBlink(head);
  const weight = (i: number): number => head.morphTargetInfluences?.[i] ?? -1;
  for (let t: number = 0; t < 3000; t += 16) face.update(t, t > 400 && t < 2100);
  assert.ok(weight(0) > 0.8);
  assert.ok(weight(2) < 0.1);
  for (let t: number = 3000; t < 5100; t += 16) face.update(t);
  assert.ok(weight(0) < 0.01);
  assert.ok(weight(2) > 0 && weight(2) < 0.1);
  for (let t: number = 5100; t < 15000; t += 16) {
    face.update(t, false, true);
    if (t > 5600) assert.ok(weight(1) > 0.99);
  }
  face.update(0);
  assert.equal(weight(1), 0);
  assert.equal(weight(0), 0);
  face.dispose();
});

void test('a blink during combat closes the eyelids without releasing the brow or moving the gaze', (): void => {
  const head: Mesh = part('Head', ['serious', 'close_eyes']);
  const eyes: Mesh = part('Eyes', ['eyes_look_left', 'eyes_look_right']);
  const face = createWayfarerBlink(new Group().add(head, eyes));
  for (let t: number = 0; t < 3276; t += 16) face.update(t, true);
  face.update(3276, true);
  assert.ok((head.morphTargetInfluences?.[0] ?? 0) > 0.99);
  assert.equal(head.morphTargetInfluences?.[1], 1);
  assert.deepEqual(eyes.morphTargetInfluences, [0, 0]);
  face.dispose();
});

void test('the resting face starts neutral and only softens slightly through the idle cycle', (): void => {
  const head: Mesh = part('Head', ['mouth_smile_01', 'eyes_happy']);
  const face = createWayfarerBlink(head);
  face.update(0);
  assert.deepEqual(head.morphTargetInfluences, [0, 0]);
  for (let t: number = 0; t <= 19200; t += 50) {
    face.update(t);
    const [smile = -1, brow = -1] = head.morphTargetInfluences ?? [];
    assert.ok(smile >= 0 && smile < 0.2);
    assert.ok(brow >= 0 && brow < 0.06);
  }
  face.dispose();
});
