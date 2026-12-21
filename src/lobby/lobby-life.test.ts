import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, PropertyBinding } from 'three';
import { bodyRoles, createLobbyLife, LOBBY_LIFE, lifeOffsets, spineBelow } from './lobby-life.ts';

const FRAME: number = 1 / 60;

void test('the lobby hero breathes with the chest only, within its small amplitude', (): void => {
  for (let t: number = 0; t < 8; t += 0.05) assert.ok(Math.abs(lifeOffsets(t, 1).lean) <= LOBBY_LIFE.breathRadians + 1e-9);
  assert.deepEqual(lifeOffsets(1, 0), { lean: 0, headYaw: 0, headPitch: 0 });
});

void test('the head glances slowly around and never jumps between frames', (): void => {
  let maxYaw: number = 0;
  let maxPitch: number = 0;
  let maxJump: number = 0;
  let prev = lifeOffsets(0, 1);
  for (let t: number = FRAME; t < 120; t += FRAME) {
    const o = lifeOffsets(t, 1);
    maxYaw = Math.max(maxYaw, Math.abs(o.headYaw));
    maxPitch = Math.max(maxPitch, Math.abs(o.headPitch));
    maxJump = Math.max(maxJump, Math.abs(o.headYaw - prev.headYaw), Math.abs(o.headPitch - prev.headPitch));
    prev = o;
  }
  assert.ok(maxYaw > LOBBY_LIFE.glanceYawRadians * 0.6 && maxYaw <= LOBBY_LIFE.glanceYawRadians * 1.01, `peak head yaw ${maxYaw.toFixed(3)}`);
  assert.ok(maxPitch > LOBBY_LIFE.glancePitchRadians * 0.5 && maxPitch <= LOBBY_LIFE.glancePitchRadians * 1.01, `peak head pitch ${maxPitch.toFixed(3)}`);
  assert.ok(maxJump < 0.0008, `the head moved ${maxJump.toFixed(5)} rad in one frame`);
});

void test('the life layer never piles up on a bone the idle clip leaves alone', (): void => {
  const root: Bone = new Bone();
  const head: Bone = new Bone();
  head.name = PropertyBinding.sanitizeNodeName('DEF-head');
  root.add(head);
  const life = createLobbyLife(root, 0.3, { head: 'DEF-head', torso: [] });
  const angles: number[] = [];
  for (let frame: number = 0; frame < 60 * 30; frame += 1) {
    life.step(FRAME);
    angles.push(2 * Math.acos(Math.min(1, Math.abs(head.quaternion.w))));
  }
  const widest: number = Math.max(...angles);
  assert.ok(widest <= Math.hypot(LOBBY_LIFE.glanceYawRadians, LOBBY_LIFE.glancePitchRadians) * 1.05, `the head turned ${widest.toFixed(3)} rad`);
});

void test('the breathing spine is found from the rig\'s own head and torso roles, whatever the bones are called', (): void => {
  const hips: Bone = new Bone();
  const spine: Bone = new Bone();
  const chest: Bone = new Bone();
  const neck: Bone = new Bone();
  const head: Bone = new Bone();
  const shoulder: Bone = new Bone();
  hips.name = 'Hips';
  spine.name = 'Spine';
  chest.name = 'Chest';
  neck.name = 'Neck';
  head.name = 'Head';
  shoulder.name = 'Shoulder.L';
  hips.add(spine);
  spine.add(chest);
  chest.add(neck, shoulder);
  neck.add(head);
  const roles = bodyRoles({ head: ['Head'], torso: ['Spine', 'Chest', 'Shoulder.L'] });
  assert.deepEqual(roles, { head: 'Head', torso: ['Spine', 'Chest', 'Shoulder.L'] });
  assert.deepEqual(spineBelow(head, roles.torso), [spine, chest]);
  assert.deepEqual(bodyRoles({}), { head: null, torso: [] });
});

for (const [rig, lower, upper, skull] of [['mage', 'DEF-spine.001', 'DEF-spine.003', 'DEF-spine.006'], ['man', 'spine_01', 'spine_03', 'Head']] as const) void test(`the ${rig} shifts above planted feet and yields the spine to emotes`, (): void => {
  const root = new Bone();
  const waist = new Bone();
  const chest = new Bone();
  const head = new Bone();
  waist.name = lower;
  chest.name = upper;
  head.name = skull;
  root.add(waist);
  waist.add(chest);
  chest.add(head);
  const life = createLobbyLife(root, 0.3, { head: head.name, torso: [waist.name, chest.name] }, true);
  let peak: number = 0;
  for (let i: number = 0; i < 720; i += 1) {
    life.step(FRAME);
    peak = Math.max(peak, Math.abs(waist.rotation.z));
  }
  assert.ok(peak > 0.025 && peak <= LOBBY_LIFE.shiftRadians + 1e-6);
  assert.equal(root.rotation.z, 0);
  life.step(FRAME, 0);
  assert.ok(Math.abs(waist.rotation.z) + Math.abs(chest.rotation.x) < 1e-6);
});
