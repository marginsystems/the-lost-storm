import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute } from 'three';
import type { RigChain, RigDynamics } from '../../sim/content/rig-types.ts';
import { createBoneDynamics, type BoneDynamics } from './bone-dynamics.ts';

const FRAME: number = 1 / 60;
const TAILS: readonly string[] = ['left.001', 'left.002', 'right.001', 'right.002'];

function skirt(): Group {
  const root: Group = new Group();
  const bones: Bone[] = TAILS.map((name: string, index: number): Bone => {
    const bone: Bone = new Bone();
    bone.name = name;
    bone.position.set(index < 2 ? -0.2 : 0.2, 1 - (index % 2) * 0.2, 0);
    root.add(bone);
    return bone;
  });
  const positions: number[] = [];
  const joints: number[] = [];
  const weights: number[] = [];
  for (let vertex: number = 0; vertex < 16; vertex += 1) {
    const joint: number = vertex % 4;
    positions.push(joint < 2 ? -0.2 - vertex * 0.01 : 0.2 + vertex * 0.01, 1 - (joint % 2) * 0.2 - 0.05, vertex % 2 === 0 ? 0.02 : -0.02);
    joints.push(joint, joint, (joint + 1) % 4, 0);
    weights.push(0.5, 0.25, 0.25, 0);
  }
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new Skeleton(bones));
  return root;
}

function chain(bones: readonly string[]): RigChain {
  return { bones, stiffness: 0.1, tipStiffness: 0, damping: 8, drag: 1.5, gravity: 1, wind: 0, radius: 0, maxAngleDegrees: 120 };
}

function posed(chains: readonly RigChain[], watched: readonly string[]): number[] {
  const root: Group = skirt();
  const dynamics: RigDynamics = { chains, colliders: [] };
  const built: BoneDynamics | null = createBoneDynamics(root, dynamics);
  assert.ok(built !== null);
  for (let frame: number = 0; frame < 30; frame += 1) {
    built.restore();
    root.position.x = Math.sin(frame * 0.4) * 0.3;
    built.step(FRAME, false);
  }
  return watched.flatMap((name: string): number[] => {
    const bone: unknown = root.getObjectByName(name);
    assert.ok(bone instanceof Bone);
    return [...bone.matrixWorld.elements];
  });
}

void test('chains built together from one outfit hang exactly as each would built alone', (): void => {
  const left: RigChain = chain(['left.001', 'left.002']);
  const right: RigChain = chain(['right.001', 'right.002']);
  assert.deepEqual(posed([left, right], ['left.002']), posed([left], ['left.002']));
  assert.deepEqual(posed([left, right], ['right.002']), posed([right], ['right.002']));
});

void test('a chain with a missing bone is left out without changing the chains beside it', (): void => {
  const left: RigChain = chain(['left.001', 'left.002']);
  const lost: RigChain = chain(['right.001', 'nowhere']);
  assert.deepEqual(posed([left, lost], ['left.002', 'right.002']), posed([left], ['left.002', 'right.002']));
});
