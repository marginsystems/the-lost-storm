import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import type { RigChain, RigDynamics } from '../../sim/content/rig-types.ts';
import { must } from '../../test/support.ts';
import { type BoneDynamics, createBoneDynamics } from './bone-dynamics.ts';

const FRAME: number = 1 / 60;
const LINKS: number = 3;
const LINK: number = 0.2;
const WAIST: number = 1;
const CHAIN: RigChain = { bones: ['tail_0', 'tail_1', 'tail_2'], stiffness: 0, tipStiffness: 0, damping: 1, drag: 0.5, gravity: 1, wind: 0, radius: 0, maxAngleDegrees: 180, hangs: true };

interface Tailed {
  readonly root: Group;
  readonly waist: Bone;
  readonly mesh: SkinnedMesh;
}

function tailed(tilt: number = 0): Tailed {
  const root: Group = new Group();
  const waist: Bone = new Bone();
  waist.position.y = WAIST;
  root.add(waist);
  const tail: Bone[] = [];
  for (let link: number = 0; link < LINKS; link += 1) {
    const bone: Bone = new Bone();
    bone.name = `tail_${link}`;
    bone.position.x = link === 0 ? 0 : LINK;
    (tail[link - 1] ?? waist).add(bone);
    tail.push(bone);
  }
  root.updateMatrixWorld(true);
  const across: readonly number[] = Array.from({ length: LINKS * 2 }, (_none: unknown, half: number): number => (half + 1) * LINK / 2);
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(across.flatMap((x: number, index: number): number[] => [x, WAIST, index % 2 === 0 ? 0.02 : -0.02]), 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(across.flatMap((_x: number, index: number): number[] => [Math.floor(index / 2), 0, 0, 0]), 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(across.flatMap((): number[] => [1, 0, 0, 0]), 4));
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
  root.add(mesh);
  mesh.bind(new Skeleton(tail));
  waist.rotation.z = tilt;
  root.updateMatrixWorld(true);
  return { root, waist, mesh };
}

function dynamicsOf({ root }: Tailed, dynamics: RigDynamics): BoneDynamics {
  return must(createBoneDynamics(root, dynamics), 'dynamics');
}

function end({ root, mesh }: Tailed): Vector3 {
  root.updateMatrixWorld(true);
  return mesh.localToWorld(mesh.getVertexPosition(LINKS * 2 - 1, new Vector3()));
}

function shown(body: Tailed, dynamics: RigDynamics): Vector3 {
  dynamicsOf(body, dynamics).step(FRAME, true);
  return end(body);
}

void test('a chain may be told where the floor is, for a body that does not stand at its own height', (): void => {
  const low: Tailed = tailed();
  const dynamics: BoneDynamics = dynamicsOf(low, { chains: [CHAIN], colliders: [] });
  dynamics.step(FRAME, true, WAIST - LINK);
  assert.ok(end(low).y > WAIST - LINK - 0.03, `${end(low).y}`);
  assert.ok(shown(tailed(), { chains: [CHAIN], colliders: [] }).y < WAIST - LINK * 2);
});

void test('a body that stands like the one before it starts from where that one came to rest', (): void => {
  const pack: RigDynamics = { chains: [CHAIN], colliders: [], sharesRest: true };
  const straight: Vector3 = new Vector3(0, WAIST - LINK * LINKS, 0);
  const first: number = shown(tailed(), pack).distanceTo(straight);
  let last: number = first;
  for (let body: number = 0; body < 12; body += 1) last = shown(tailed(), pack).distanceTo(straight);
  assert.ok(last < first * 0.8 || last < 0.03, `the first starts ${first} away, a later one ${last}`);
});

void test('a body that leans or stands higher works out its own rest', (): void => {
  const pack: RigDynamics = { chains: [{ ...CHAIN }], colliders: [], sharesRest: true };
  const alone: RigDynamics = { chains: [CHAIN], colliders: [] };
  shown(tailed(), pack);
  assert.ok(shown(tailed(0.6), pack).distanceTo(shown(tailed(0.6), alone)) < 1e-6);
});

void test('the shape can be read before the body is first shown', (): void => {
  const early: Tailed = tailed();
  const dynamics: BoneDynamics = dynamicsOf(early, { chains: [CHAIN], colliders: [] });
  dynamics.ready();
  assert.ok(end(early).distanceTo(new Vector3(LINK * LINKS, WAIST, -0.02)) < 1e-6);
  dynamics.step(FRAME, true);
  assert.ok(end(early).distanceTo(shown(tailed(), { chains: [CHAIN], colliders: [] })) < 1e-6);
});
