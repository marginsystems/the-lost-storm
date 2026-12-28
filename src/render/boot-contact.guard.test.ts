import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Group, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { createActorView, type ActorPose, type ActorView, type SyncOptions } from './actor-view.ts';
import { bootContact, plantedGuard } from './boot-contact.ts';
import { instantiateRig, type CharacterLibrary, type LoadedRig, type RigClipSet } from './character-loader.ts';
import { soleHeight } from './stride-contact.ts';

const STILL: ActorPose = { pos: { x: 7, z: -4 }, facing: 0, motion: 'still', gait: 0, knockTime: 0, busy: true, held: false, beat: null, deadTime: 0 };
const SYNC: SyncOptions = { floor: 0.62, rise: 1, seen: true, sharedStride: true, monsterTurn: true, turnRate: 22 };
const DT = 1 / 60;

interface Foot {
  readonly hip: Group;
  readonly ankle: Group;
  readonly toe: Group;
  sole(): number;
  position(): Vector3;
}

function leg(root: Group, side: 'l' | 'r'): Foot {
  const hip = new Group();
  const knee = new Group();
  const ankle = new Group();
  const toe = new Group();
  const sign: number = side === 'l' ? 1 : -1;
  hip.name = 'thigh_' + side;
  knee.name = 'calf_' + side;
  ankle.name = 'foot_' + side;
  toe.name = 'ball_' + side;
  hip.position.set(0.24 * sign, 1.001, 0.22 * sign);
  knee.position.set(0, -0.45, 0.28);
  ankle.position.set(0, -0.45, -0.28);
  ankle.rotation.x = Math.PI / 2;
  toe.position.y = 0.159;
  root.add(hip.add(knee.add(ankle.add(toe))));
  return {
    hip, ankle, toe,
    sole(): number {
      toe.updateWorldMatrix(true, false);
      return soleHeight(ankle, toe) - SYNC.floor;
    },
    position(): Vector3 { return ankle.getWorldPosition(new Vector3()); },
  };
}

for (const hz of [30, 60, 120]) {
  void test(`a braced guard transfers weight onto the planted boot while the other steps through at ${hz} Hz`, (): void => {
    for (const scale of [0.86, 1, 1.38]) {
      const root = new Group();
      root.scale.setScalar(scale);
      root.rotation.y = 1.19;
      root.position.set(STILL.pos.x, SYNC.floor, STILL.pos.z);
      const left = leg(root, 'l');
      const right = leg(root, 'r');
      const boots = must(bootContact(root, scale), 'legs');
      const start = left.position();
      const support = right.position();
      boots.apply(SYNC.floor, true, 1 / hz, STILL);
      let highest = 0;
      for (let i: number = 1; i <= hz / 2; ++i) {
        boots.restore();
        left.hip.position.x = 0.24 + 0.4 * Math.min(1, i * 9 / hz);
        boots.apply(SYNC.floor, true, 1 / hz, STILL);
        assert.ok(support.distanceTo(right.position()) < 1e-6);
        assert.ok(left.sole() >= 0 && right.sole() < 0.01);
        highest = Math.max(highest, left.sole());
      }
      assert.ok(highest > 0.065 * scale && highest < 0.13 * scale);
      assert.ok(left.position().distanceTo(start) > 0.32 * scale);
      assert.ok(left.sole() < 0.01);
      boots.restore();
      assert.ok(Math.abs(left.position().distanceTo(start) - 0.4 * scale) < 1e-6);
    }
  });
}

void test('a pivot holds the supporting sole without rotating the root, survives a pause and restores the original keys', (): void => {
  const root = new Group();
  root.position.y = SYNC.floor;
  const left = leg(root, 'l');
  const right = leg(root, 'r');
  const boots = must(bootContact(root, 1), 'legs');
  const start = right.position();
  const joints = [left.hip, right.hip, left.ankle, right.ankle];
  const keys = joints.map((joint: Group): number[] => joint.quaternion.toArray());
  boots.apply(SYNC.floor, true, DT, STILL);
  boots.restore();
  root.rotation.y = 0.367;
  const raw = right.position();
  boots.apply(SYNC.floor, true, DT, STILL);
  const support = right.position();
  const lifted = left.position();
  assert.equal(root.rotation.y, 0.367);
  assert.ok(start.distanceTo(support) < start.distanceTo(raw) * 0.25);
  for (let i: number = 0; i < 3; ++i) {
    boots.restore();
    boots.apply(SYNC.floor, true, 0, STILL);
    assert.ok(right.position().distanceTo(support) < 1e-6 && left.position().distanceTo(lifted) < 1e-6);
  }
  boots.restore();
  assert.deepEqual(joints.map((joint: Group): number[] => joint.quaternion.toArray()), keys);
});

function enemy(): ActorView {
  const content = loadContent();
  const def = must(content.rigs.get('unfinished_heavy'), 'heavy');
  const idle = new AnimationClip('idle', 1, []);
  const clips: RigClipSet = { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() };
  const loaded: LoadedRig = { def, template: new Group(), clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), wearables: new Map(), attachments: new Map() };
  const rig = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false });
  return createActorView(rig, 1, 0);
}

void test('an interruption keeps the foot on the same ground until the guard changes pose', (): void => {
  const view = enemy();
  const root = view.rig.root;
  const left = leg(root, 'l');
  const right = leg(root, 'r');
  const guard = plantedGuard(view, 1, true);
  guard.sync(DT, STILL, SYNC);
  const support = right.position();
  left.hip.position.x += 0.42;
  guard.sync(DT, STILL, SYNC);
  const raised = left.position();
  guard.interrupt();
  guard.sync(DT, { ...STILL, busy: false }, SYNC);
  assert.ok(left.sole() > 0.04 && raised.distanceTo(left.position()) < 0.07);
  assert.ok(right.position().distanceTo(support) < 1e-6);
  guard.dispose();
});

void test('lost visibility, reduced motion, a charge or a teleport discards the previous stance', (): void => {
  const view = enemy();
  const root = view.rig.root;
  const left = leg(root, 'l');
  leg(root, 'r');
  const guard = plantedGuard(view, 1, true);
  guard.sync(DT, STILL, SYNC);
  for (const event of ['hidden', 'reduced', 'charge', 'jump', 'teleport', 'revive']) {
    left.hip.position.x += 0.32;
    guard.sync(DT, STILL, SYNC);
    assert.ok(left.sole() > 0.025);
    if (event === 'hidden') guard.sync(DT, STILL, { ...SYNC, seen: false });
    if (event === 'reduced') guard.sync(DT, STILL, { ...SYNC, reducePhysiqueMotion: true });
    if (event === 'charge') guard.sync(DT, { ...STILL, motion: 'lunge' }, SYNC);
    if (event === 'jump') guard.sync(DT, { ...STILL, leap: 0.5 }, SYNC);
    if (event === 'teleport') guard.sync(DT, { ...STILL, pos: { x: -10, z: 20 } }, SYNC);
    if (event === 'revive') {
      guard.die();
      guard.revive();
    }
    guard.sync(DT, STILL, SYNC);
    assert.ok(left.sole() < 0.01, event);
  }
  guard.dispose();
});

void test('a guard forced around in place gathers the supporting leg under the new hip without steering the airborne leg', (): void => {
  for (const scale of [0.86, 1, 1.38]) {
    for (const sign of [-1, 1]) {
      const root = new Group();
      root.scale.setScalar(scale);
      root.position.set(STILL.pos.x, SYNC.floor, STILL.pos.z);
      const support = leg(root, 'l');
      const free = leg(root, 'r');
      support.ankle.position.z += 0.35;
      free.hip.position.y += 0.13;
      const boots = must(bootContact(root, scale), 'legs');
      boots.apply(SYNC.floor, true, DT, STILL);
      const start = support.position();
      boots.restore();
      const yaw: number = sign * 163 * Math.PI / 180;
      root.rotation.y = yaw;
      const raw = support.position();
      const raised = free.position();
      boots.apply(SYNC.floor, true, DT, STILL);
      const caught = support.position();
      const width = support.hip.getWorldPosition(new Vector3()).sub(free.hip.getWorldPosition(new Vector3()));
      assert.ok(caught.distanceTo(start) < raw.distanceTo(start) - 0.08 * scale);
      assert.ok(caught.clone().sub(free.position()).dot(width) > 0);
      assert.ok(free.position().distanceTo(raised) < 1e-6);
      assert.ok(support.sole() >= 0 && support.sole() < 0.01);
      assert.equal(root.rotation.y, yaw);
      boots.restore();
      assert.ok(support.position().distanceTo(raw) < 1e-6);
      boots.apply(SYNC.floor, true, 0, STILL);
      assert.ok(support.position().distanceTo(caught) < 1e-6);
    }
  }
});

void test('a turning guard releases the old sole on teleports, jump preparation and full extension', (): void => {
  for (const event of ['teleport', 'jump', 'extension']) {
    const root = new Group();
    root.position.y = SYNC.floor;
    const support = leg(root, 'l');
    const free = leg(root, 'r');
    support.ankle.position.z += event === 'extension' ? 0.57 : 0.35;
    free.hip.position.y += 0.13;
    const boots = must(bootContact(root, 1), 'legs');
    boots.apply(SYNC.floor, true, DT, STILL);
    boots.restore();
    root.rotation.y = Math.PI;
    if (event === 'teleport') root.position.x += 4;
    const raw = support.position();
    boots.apply(SYNC.floor, true, DT, event === 'jump' ? { ...STILL, leap: -0.12 } : STILL);
    assert.ok(support.position().distanceTo(raw) < 1e-6);
  }
});
