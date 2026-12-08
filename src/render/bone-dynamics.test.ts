import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, Quaternion, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import type { RigChain, RigDynamics } from '../../sim/content/rig-types.ts';
import { BONE_DYNAMICS, createBoneDynamics, type BoneDynamics } from './bone-dynamics.ts';

const FRAME: number = 1 / 60;
const PIVOT: Vector3 = new Vector3(0, 1, 0);

interface Panel {
  readonly root: Group;
  readonly mesh: SkinnedMesh;
  readonly bones: readonly Bone[];
}

function panel(): Panel {
  const root: Group = new Group();
  const bones: Bone[] = [0, 1, 2].map((index: number): Bone => {
    const bone: Bone = new Bone();
    bone.name = `tail.00${index + 1}`;
    bone.position.set(index * 0.2, PIVOT.y, 0);
    root.add(bone);
    return bone;
  });
  for (const [name, y] of [['leg', 0.9], ['foot', 0], ['far', 3], ['farther', 4]] as const) {
    const bone: Bone = new Bone();
    bone.name = name;
    bone.position.set(0.05, y, 0);
    root.add(bone);
    bones.push(bone);
  }
  const positions: number[] = [];
  const joints: number[] = [];
  const weights: number[] = [];
  for (let vertex: number = 0; vertex < 6; vertex += 1) {
    positions.push(0.1 + vertex * 0.1, PIVOT.y, vertex % 2 === 0 ? 0.02 : -0.02);
    joints.push(Math.floor(vertex / 2), 0, 0, 0);
    weights.push(1, 0, 0, 0);
  }
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new Skeleton(bones));
  return { root, mesh, bones };
}

function chain(overrides: Partial<RigChain> = {}): RigChain {
  return { bones: ['tail.001', 'tail.002', 'tail.003'], stiffness: 0, tipStiffness: 0, damping: 8, drag: 1.5, gravity: 1, wind: 0, radius: 0, maxAngleDegrees: 180, ...overrides };
}

function dynamicsOf(made: Panel, dynamics: RigDynamics): BoneDynamics {
  const built: BoneDynamics | null = createBoneDynamics(made.root, dynamics);
  assert.ok(built !== null);
  return built;
}

function hem(made: Panel): Vector3 {
  made.root.updateMatrixWorld(true);
  const bone: Bone | undefined = made.bones[2];
  const inverse = made.mesh.skeleton.boneInverses[2];
  assert.ok(bone !== undefined && inverse !== undefined);
  return new Vector3(0.6, PIVOT.y, 0).applyMatrix4(made.mesh.bindMatrix).applyMatrix4(inverse).applyMatrix4(bone.matrixWorld);
}

function run(dynamics: BoneDynamics, frames: number, each: () => void = (): void => undefined): void {
  for (let frame: number = 0; frame < frames; frame += 1) {
    dynamics.restore();
    each();
    dynamics.step(FRAME, false);
  }
}

void test('a rig with no chains gets no dynamics', (): void => {
  const made: Panel = panel();
  assert.equal(createBoneDynamics(made.root, { chains: [], colliders: [] }), null);
});

void test('a chain whose bones are missing leaves the pose alone', (): void => {
  const made: Panel = panel();
  const missing: BoneDynamics = dynamicsOf(made, { chains: [chain({ bones: ['nowhere'] })], colliders: [] });
  run(missing, 30);
  assert.ok(new Vector3(0.6, PIVOT.y, 0).distanceTo(hem(made)) < 1e-6);
});

void test('a chain through a bone no cloth is weighted to leaves the pose alone', (): void => {
  const made: Panel = panel();
  const bare: BoneDynamics = dynamicsOf(made, { chains: [chain({ bones: ['tail.001', 'leg', 'tail.003'] })], colliders: [] });
  run(bare, 30);
  assert.ok(new Vector3(0.6, PIVOT.y, 0).distanceTo(hem(made)) < 1e-6);
});

void test('a refresh keeps this frame\'s pose and carries the motion into the rebuilt chains', (): void => {
  const plain: Panel = panel();
  const refreshed: Panel = panel();
  const steady: BoneDynamics = dynamicsOf(plain, { chains: [chain()], colliders: [] });
  const rebuilt: BoneDynamics = dynamicsOf(refreshed, { chains: [chain()], colliders: [] });
  const sprint = (made: Panel): (() => void) => (): void => {
    made.root.position.x += 5 * FRAME;
  };
  run(steady, 12, sprint(plain));
  run(rebuilt, 12, sprint(refreshed));
  const written: Vector3 = hem(refreshed);
  rebuilt.refresh();
  assert.ok(hem(refreshed).distanceTo(written) < 1e-9, 'a refresh must not undo the pose written this frame');
  run(steady, 1, sprint(plain));
  run(rebuilt, 1, sprint(refreshed));
  const apart: number = hem(plain).sub(plain.root.position).distanceTo(hem(refreshed).sub(refreshed.root.position));
  assert.ok(apart < 1e-3, `the rebuilt chain should carry on from where it was, it sits ${(apart * 100).toFixed(2)} cm away`);
});

void test('a refresh after the outfit changes finds the cloth that is worn now', (): void => {
  const made: Panel = panel();
  made.root.remove(made.mesh);
  const dynamics: BoneDynamics = dynamicsOf(made, { chains: [chain()], colliders: [] });
  run(dynamics, 30);
  assert.ok(new Vector3(0.6, PIVOT.y, 0).distanceTo(hem(made)) < 1e-6);
  made.root.add(made.mesh);
  dynamics.refresh();
  run(dynamics, 30);
  assert.ok(hem(made).y < PIVOT.y - 0.4, `hem should drop once the cloth is worn, it sits at ${hem(made).y.toFixed(3)}`);
});

void test('a panel authored sticking straight out falls to hang under its root', (): void => {
  const made: Panel = panel();
  const dynamics: BoneDynamics = dynamicsOf(made, { chains: [chain()], colliders: [] });
  run(dynamics, 30);
  const tip: Vector3 = hem(made);
  assert.ok(tip.y < PIVOT.y - 0.4, `hem should drop, it sits at ${tip.y.toFixed(3)}`);
  assert.ok(Math.abs(tip.x) < 0.08, `hem should hang under the root, it sits ${tip.x.toFixed(3)} across`);
});

void test('the animated pose still holds a stiff chain up', (): void => {
  const made: Panel = panel();
  const dynamics: BoneDynamics = dynamicsOf(made, { chains: [chain({ stiffness: 4000, tipStiffness: 4000 })], colliders: [] });
  run(dynamics, 30);
  assert.ok(hem(made).y > PIVOT.y - 0.05);
});

void test('restore puts every bone back on the animated pose', (): void => {
  const made: Panel = panel();
  const authored: { readonly position: Vector3; readonly rotation: Quaternion }[] = made.bones.map((bone: Bone): { readonly position: Vector3; readonly rotation: Quaternion } => ({ position: bone.position.clone(), rotation: bone.quaternion.clone() }));
  const dynamics: BoneDynamics = dynamicsOf(made, { chains: [chain()], colliders: [] });
  run(dynamics, 10);
  assert.ok(made.bones[2]?.quaternion.angleTo(authored[2]?.rotation ?? new Quaternion()) !== 0);
  dynamics.restore();
  made.bones.forEach((bone: Bone, index: number): void => {
    assert.ok(bone.position.distanceTo(authored[index]?.position ?? new Vector3()) < 1e-9);
    assert.ok(bone.quaternion.angleTo(authored[index]?.rotation ?? new Quaternion()) < 1e-6);
  });
});

void test('the panel trails behind when the body runs and settles back when it stops', (): void => {
  const made: Panel = panel();
  const dynamics: BoneDynamics = dynamicsOf(made, { chains: [chain()], colliders: [] });
  run(dynamics, 30);
  run(dynamics, 20, (): void => {
    made.root.position.x += 5 * FRAME;
  });
  const running: number = hem(made).x - made.root.position.x;
  assert.ok(running < -0.1, `hem should trail behind the run, it sits ${running.toFixed(3)} across`);
  run(dynamics, 240);
  assert.ok(Math.abs(hem(made).x - made.root.position.x) < 0.08);
});

void test('a jump far across the world lands the panel already hanging', (): void => {
  const made: Panel = panel();
  const dynamics: BoneDynamics = dynamicsOf(made, { chains: [chain()], colliders: [] });
  run(dynamics, 30);
  made.root.position.x += BONE_DYNAMICS.jump * 4;
  run(dynamics, 1);
  assert.ok(Math.abs(hem(made).x - made.root.position.x) < 0.08);
});

void test('a leg capsule keeps the hanging panel out of the leg', (): void => {
  const made: Panel = panel();
  const radius: number = 0.12;
  const dynamics: BoneDynamics = dynamicsOf(made, { chains: [chain()], colliders: [{ from: 'far', to: 'farther', radius: 0.1 }, { from: 'leg', to: 'foot', radius }] });
  run(dynamics, 60);
  made.root.updateMatrixWorld(true);
  const tip: Vector3 = hem(made);
  assert.ok(tip.y < PIVOT.y - 0.3);
  assert.ok(Math.hypot(tip.x - 0.05, tip.z) > radius - 0.03, `hem should clear the leg, it sits ${Math.hypot(tip.x - 0.05, tip.z).toFixed(3)} from it`);
});

void test('wind keeps a settled panel moving and a calm step holds it still', (): void => {
  const made: Panel = panel();
  const dynamics: BoneDynamics = dynamicsOf(made, { chains: [chain({ wind: 3 })], colliders: [] });
  run(dynamics, 120);
  const before: Vector3 = hem(made);
  run(dynamics, 20);
  assert.ok(hem(made).distanceTo(before) > 0.005);
  const still: Panel = panel();
  const held: BoneDynamics = dynamicsOf(still, { chains: [chain({ wind: 3 })], colliders: [] });
  for (let frame: number = 0; frame < 120; frame += 1) {
    held.restore();
    held.step(FRAME, true);
  }
  const settled: Vector3 = hem(still);
  for (let frame: number = 0; frame < 20; frame += 1) {
    held.restore();
    held.step(FRAME, true);
  }
  assert.ok(hem(still).distanceTo(settled) < 0.002);
});
