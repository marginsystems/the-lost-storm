import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { createBoneDynamics, type BoneDynamics } from './bone-dynamics.ts';

const FRAME: number = 1 / 60;
const RUN: number = 5;

interface Chest {
  readonly root: Group;
  readonly mesh: SkinnedMesh;
  readonly tip: Bone;
}

function chest(): Chest {
  const root: Group = new Group();
  const bones: Bone[] = [0, 1].map((index: number): Bone => {
    const bone: Bone = new Bone();
    bone.name = `chest.00${index + 1}`;
    bone.position.set(0, 1.3, index * 0.02);
    root.add(bone);
    return bone;
  });
  const positions: number[] = [];
  const joints: number[] = [];
  const weights: number[] = [];
  for (let vertex: number = 0; vertex < 4; vertex += 1) {
    positions.push(vertex % 2 === 0 ? 0.01 : -0.01, 1.3, vertex < 2 ? 0.01 : 0.03 + vertex * 0.02);
    joints.push(vertex < 2 ? 0 : 1, 0, 0, 0);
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
  const tip: Bone | undefined = bones[1];
  assert.ok(tip !== undefined);
  return { root, mesh, tip };
}

function tipOffset(made: Chest): Vector3 {
  made.root.updateMatrixWorld(true);
  const inverse = made.mesh.skeleton.boneInverses[1];
  assert.ok(inverse !== undefined);
  return new Vector3(0, 1.3, 0.09).applyMatrix4(made.mesh.bindMatrix).applyMatrix4(inverse).applyMatrix4(made.tip.matrixWorld).sub(made.root.position);
}

void test('a short springy chain carried at a steady run holds its authored pose', (): void => {
  const made: Chest = chest();
  const rest: Vector3 = tipOffset(made);
  const built: BoneDynamics | null = createBoneDynamics(made.root, { chains: [{ bones: ['chest.001', 'chest.002'], stiffness: 160, tipStiffness: 160, damping: 10, drag: 0, gravity: 0, wind: 0, radius: 0, maxAngleDegrees: 90 }], colliders: [] });
  assert.ok(built !== null);
  for (let frame: number = 0; frame < 120; frame += 1) {
    built.restore();
    made.root.position.x += RUN * FRAME;
    built.step(FRAME, false);
  }
  const drift: number = tipOffset(made).distanceTo(rest);
  assert.ok(drift < 0.002, `the tip should ride on its pose at a steady run, it sits ${(drift * 100).toFixed(1)} cm off`);
});
