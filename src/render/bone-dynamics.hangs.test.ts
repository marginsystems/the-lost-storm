import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import type { RigChain, RigCollider } from '../../sim/content/rig-types.ts';
import { createBoneDynamics, type BoneDynamics } from './bone-dynamics.ts';

const FRAME: number = 1 / 60;
const LINKS: number = 4;
const LINK: number = 0.2;
const TOP: number = 0.9;
const RADIUS: number = 0.02;
const LEG: RigCollider = { from: 'thigh', to: 'shin', radius: 0.08 };

interface Skirt {
  readonly root: Group;
  readonly hips: Bone;
  readonly shin: Bone;
  readonly bones: readonly Bone[];
}

function skirt(): Skirt {
  const root: Group = new Group();
  const hips: Bone = new Bone();
  hips.position.y = TOP;
  root.add(hips);
  const bones: Bone[] = [];
  let parent: Bone = hips;
  for (let link: number = 0; link < LINKS; link += 1) {
    const bone: Bone = new Bone();
    bone.name = `drape.00${link + 1}`;
    bone.position.set(0, link === 0 ? 0 : -LINK, link === 0 ? 0.05 : 0);
    parent.add(bone);
    bones.push(bone);
    parent = bone;
  }
  const thigh: Bone = new Bone();
  thigh.name = 'thigh';
  const shin: Bone = new Bone();
  shin.name = 'shin';
  shin.position.y = -0.7;
  hips.add(thigh, shin);
  const positions: number[] = [];
  const joints: number[] = [];
  const weights: number[] = [];
  for (let link: number = 0; link < LINKS; link += 1) {
    for (const x of [-0.02, 0.02]) {
      for (const down of [0.02, LINK]) {
        positions.push(x, TOP - link * LINK - down, 0.05);
        joints.push(link, 0, 0, 0);
        weights.push(1, 0, 0, 0);
      }
    }
  }
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new Skeleton([...bones, thigh, shin]));
  return { root, hips, shin, bones };
}

function chain(hangs: boolean): RigChain {
  const names: readonly string[] = Array.from({ length: LINKS }, (_: unknown, link: number): string => `drape.00${link + 1}`);
  return { bones: names, stiffness: 10, tipStiffness: 2, damping: 6, drag: 1.4, gravity: 1, wind: 0, radius: RADIUS, maxAngleDegrees: 60, ...(hangs ? { hangs } : {}) };
}

function solved(made: Skirt, hangs: boolean, frames: number, each: (frame: number) => void): void {
  const dynamics: BoneDynamics | null = createBoneDynamics(made.root, { chains: [chain(hangs)], colliders: [LEG] });
  assert.ok(dynamics !== null);
  for (let frame: number = 0; frame < frames; frame += 1) {
    dynamics.restore();
    each(frame);
    dynamics.step(FRAME, true);
  }
  made.root.updateMatrixWorld(true);
}

function lowest(made: Skirt): number {
  return Math.min(...made.bones.slice(1).map((bone: Bone): number => new Vector3().setFromMatrixPosition(bone.matrixWorld).y));
}

function nearestToLeg(made: Skirt): number {
  return Math.min(...made.bones.slice(1).map((bone: Bone): number => {
    const at: Vector3 = new Vector3().setFromMatrixPosition(bone.matrixWorld);
    return Math.hypot(at.x, at.z);
  }));
}

void test('hanging cloth keeps its full distance from a leg it was drawn closer to', (): void => {
  const close: Skirt = skirt();
  const clear: Skirt = skirt();
  solved(close, false, 90, (): void => undefined);
  solved(clear, true, 90, (): void => undefined);
  assert.ok(nearestToLeg(close) < LEG.radius, 'a plain chain rests where it was drawn');
  assert.ok(nearestToLeg(clear) > LEG.radius + RADIUS - 0.005, `${nearestToLeg(clear)}`);
});

void test('hanging cloth lies on the ground when the body goes down', (): void => {
  const sunk: Skirt = skirt();
  const laid: Skirt = skirt();
  const fall = (made: Skirt): ((frame: number) => void) => (frame: number): void => {
    made.hips.position.y = Math.max(0.15, TOP - frame * 0.03);
    made.shin.position.set(0.7, -0.05, 0);
  };
  solved(sunk, false, 120, fall(sunk));
  solved(laid, true, 120, fall(laid));
  assert.ok(lowest(sunk) < -0.1, 'a plain chain hangs through the ground');
  assert.ok(lowest(laid) > 0, `${lowest(laid)}`);
});

void test('the ground is where the body stands, not height zero', (): void => {
  const made: Skirt = skirt();
  made.root.position.y = 3;
  solved(made, true, 120, (frame: number): void => {
    made.hips.position.y = Math.max(0.15, TOP - frame * 0.03);
  });
  assert.ok(lowest(made) > 3, `${lowest(made)}`);
});
