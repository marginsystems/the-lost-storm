import { PerspectiveCamera, Vector3 } from 'three';
import { ADVENTURE, CAMERA, createIsoCamera, type IsoCamera } from './iso-camera.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CENTRED, encounterFrame, FRAMING, settleFrame, type EncounterFrame } from './encounter-frame.ts';

const ORIGIN = { x: 0, z: 0 } as const;
const CHIEF = { pos: { x: 0, z: 9 }, alive: true, aggro: true, def: { boss: {} } } as const;

void test('framing follows only a living, engaged boss inside the encounter', (): void => {
  for (const change of [{ aggro: false }, { alive: false }, { def: { boss: null } }, { pos: { x: FRAMING.edge, z: 0 } }, { pos: ORIGIN }]) {
    assert.equal(encounterFrame(ORIGIN, [{ ...CHIEF, ...change }]), CENTRED);
  }
  const close = { ...CHIEF, pos: { x: -2, z: 0 } };
  assert.deepEqual(encounterFrame(ORIGIN, [CHIEF, close]), { x: -2 * FRAMING.bias, z: 0, widen: 0 });
  const far: EncounterFrame = encounterFrame(ORIGIN, [CHIEF]);
  assert.ok(Math.abs(far.z - FRAMING.limit) < 1e-9);
  assert.equal(far.widen, FRAMING.widen);
});

void test('the boss and hero share the frame consistently at different render cadences', (): void => {
  const target: EncounterFrame = encounterFrame(ORIGIN, [CHIEF]);
  const track = (count: number): EncounterFrame => {
    let pose: EncounterFrame = CENTRED;
    for (let i: number = 0; i < count; i += 1) pose = settleFrame(pose, target, 1 / count);
    return pose;
  };
  const early: EncounterFrame = track(30);
  assert.ok(early.z > 0 && early.z < FRAMING.limit);
  for (const frames of [60, 120, 144]) {
    assert.ok(Math.abs(track(frames).widen - early.widen) < 1e-9);
    assert.ok(Math.abs(track(frames).z - early.z) < 1e-9);
  }
  assert.ok(settleFrame(early, CENTRED, 2).z < 0.002);
});

void test('the adventure camera preserves the wide sightline for long zooms and authored framing', (): void => {
  const view: PerspectiveCamera = new PerspectiveCamera();
  const camera: IsoCamera = createIsoCamera(view, { width: 1280, height: 720 }, (): boolean => false, 'adventure');
  const pitch = (): number => Math.asin(-view.getWorldDirection(new Vector3()).y) * 180 / Math.PI;
  camera.snap(0, 0);
  assert.ok(Math.abs(pitch() - ADVENTURE.pitchDegrees) < 1e-6);
  assert.ok(Math.abs(view.position.distanceTo(new Vector3(0, ADVENTURE.lookHeight, 0)) - ADVENTURE.distance) < 1e-6);
  const before: Vector3 = view.position.clone();
  camera.update(0, 0, 0, 0, 'framing');
  assert.ok(view.position.distanceTo(before) < 1e-6);
  camera.update(1 / 60, 0, 0, 0, 'framing');
  assert.ok(pitch() > ADVENTURE.pitchDegrees && pitch() < ADVENTURE.pitchDegrees + 1);
  camera.update(2, 0, 0, 0, 'framing');
  assert.ok(Math.abs(pitch() - CAMERA.pitchDegrees) < 1e-6);
  camera.update(1 / 60, 0, 0);
  assert.ok(pitch() < CAMERA.pitchDegrees && pitch() > CAMERA.pitchDegrees - 1);
  camera.update(2, 0, 0);
  assert.ok(view.position.distanceTo(before) < 1e-6);
  for (const reach of [CAMERA.distance, CAMERA.maxDistance]) {
    camera.holdDistance(reach);
    camera.update(0, 0, 0);
    assert.ok(Math.abs(pitch() - CAMERA.pitchDegrees) < 1e-6);
    assert.ok(Math.abs(view.position.distanceTo(new Vector3(0, CAMERA.lookHeight, 0)) - reach) < 1e-6);
  }
});

void test('entering combat builds up camera speed and an interrupted pan brakes before it turns', (): void => {
  const target: EncounterFrame = encounterFrame(ORIGIN, [CHIEF]);
  const dt: number = 1 / 60;
  const start: EncounterFrame = settleFrame(CENTRED, target, dt);
  assert.ok(start.z > 0 && start.z < 0.04);
  const chase: EncounterFrame = settleFrame(start, target, dt);
  assert.ok(chase.z - start.z > start.z);
  const brake: EncounterFrame = settleFrame(chase, CENTRED, dt);
  assert.ok(brake.z > chase.z);
  assert.ok(settleFrame(brake, CENTRED, 1).z < 0.01);
});

void test('reduced motion keeps boss framing stable', (): void => {
  const view: PerspectiveCamera = new PerspectiveCamera();
  const camera: IsoCamera = createIsoCamera(view, { width: 1280, height: 720 }, (): boolean => true, 'adventure');
  camera.snap(0, 0);
  const before: Vector3 = view.position.clone();
  camera.update(1, 0, 0, 0, 'motion', false, encounterFrame(ORIGIN, [CHIEF]));
  assert.ok(view.position.distanceTo(before) < 1e-6);
});
