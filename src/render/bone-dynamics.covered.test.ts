import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute } from 'three';
import type { RigChain } from '../../sim/content/rig-types.ts';
import { must } from '../../test/support.ts';
import { createBoneDynamics, type BoneDynamics } from './bone-dynamics.ts';

const FRAME: number = 1 / 60;
const LOOSE: RigChain = { bones: ['back'], stiffness: 20, tipStiffness: 20, damping: 8, drag: 1, gravity: 0.1, wind: 0, radius: 0, maxAngleDegrees: 60 };
const TUCKED: RigChain = { ...LOOSE, bones: ['front'], stillWhenCovered: true };

function head(): Group {
  const root: Group = new Group();
  const bones: Bone[] = ['front', 'back'].map((name: string, index: number): Bone => {
    const bone: Bone = new Bone();
    bone.name = name;
    bone.position.set(0, 1, index === 0 ? 0.1 : -0.1);
    root.add(bone);
    return bone;
  });
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([0, 0.8, 0.1, 0, 0.7, 0.1, 0, 0.8, -0.1, 0, 0.7, -0.1], 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new Skeleton(bones));
  return root;
}

function swing(root: Group, dynamics: BoneDynamics, name: string): number {
  const bone: unknown = root.getObjectByName(name);
  assert.ok(bone instanceof Bone);
  let widest: number = 0;
  for (let frame: number = 0; frame < 40; frame += 1) {
    dynamics.restore();
    root.position.x = Math.sin(frame * 0.4) * 0.3;
    dynamics.step(FRAME, true);
    widest = Math.max(widest, Math.abs(bone.quaternion.z));
  }
  return widest;
}

void test('a lock tucked under a helmet stays with the head while the hair below it swings, and swings again once bare', (): void => {
  const root: Group = head();
  let covered: boolean = true;
  const dynamics: BoneDynamics = must(createBoneDynamics(root, { chains: [TUCKED, LOOSE], colliders: [] }, undefined, (): boolean => covered), 'dynamics');
  assert.equal(swing(root, dynamics, 'front'), 0);
  assert.ok(swing(root, dynamics, 'back') > 0.05);
  covered = false;
  assert.ok(swing(root, dynamics, 'front') > 0.05);
  covered = true;
  assert.equal(swing(root, dynamics, 'front'), 0);
});
