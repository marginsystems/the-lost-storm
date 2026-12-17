import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Scene, ShaderMaterial } from 'three';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import { placeArea } from '../../sim/world/areas.ts';
import { offenceOf } from '../../sim/world/combat.ts';
import type { AreaState, World } from '../../sim/world/types.ts';
import { offset, shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { CurtainPiece, CurtainPost, FireCurtains } from './fire-curtain.ts';
import { createFireCurtains, CURTAIN, curtainFade, curtainLevel, curtainPiece, curtainPosts, followFlare, pieceEnd, piecePoint, pieceTangent } from './fire-curtain.ts';

const ROWS = CURTAIN.rows.desktop;

function lay(world: World, skill: string, at: ReadonlyVec2 = { x: 0, z: 0 }, toward: ReadonlyVec2 = { x: 1, z: 0 }): AreaState {
  return must(placeArea(world, offenceOf(world.player), shapeSkill(skill), offset(at.x, at.z), toward), skill);
}

interface WallMesh {
  readonly geometry: InstancedBufferGeometry;
  readonly material: ShaderMaterial;
}

function wallMesh(scene: Scene): WallMesh {
  const mesh: unknown = scene.children[0];
  assert.ok(mesh instanceof Mesh);
  const geometry: unknown = mesh.geometry;
  const material: unknown = mesh.material;
  assert.ok(geometry instanceof InstancedBufferGeometry && material instanceof ShaderMaterial);
  return { geometry, material };
}

function firstLevel(scene: Scene): number {
  const life: unknown = wallMesh(scene).geometry.getAttribute('aLife');
  assert.ok(life instanceof InstancedBufferAttribute);
  return life.getX(0);
}

void test('a straight piece runs its flames evenly along its lane, in rows across its width', (): void => {
  const piece: CurtainPiece = must(curtainPiece({ pos: { x: 0, z: 0 }, toward: { x: 1, z: 0 }, reach: 1.5 }, 0.5, null), 'piece');
  const posts: CurtainPost[] = curtainPosts(piece, ROWS);
  const steps: number = Math.round(1.5 / CURTAIN.spacing);
  assert.equal(posts.length, steps * ROWS.length);
  for (const post of posts) {
    assert.ok(post.x > 0 && post.x < 1.5);
    assert.ok(Math.abs(post.z) <= 0.5 + CURTAIN.placeJitter);
  }
  const sides: number[] = posts.map((post: CurtainPost): number => post.z);
  assert.ok(Math.max(...sides) - Math.min(...sides) > 0.5);
});

void test('a piece that follows a turn leaves the joint along the heading before it, so the wall bends instead of kinking', (): void => {
  const first: CurtainPiece = must(curtainPiece({ pos: { x: 0, z: 0 }, toward: { x: 1, z: 0 }, reach: 1.5 }, 0.5, null), 'first');
  const end: ReadonlyVec2 = pieceEnd(first);
  const turned: ReadonlyVec2 = { x: Math.cos(0.7), z: Math.sin(0.7) };
  const second: CurtainPiece = must(curtainPiece({ pos: end, toward: turned, reach: 1.5 }, 0.5, first.heading), 'second');
  const joinA: ReadonlyVec2 = piecePoint(first, 1);
  const joinB: ReadonlyVec2 = piecePoint(second, 0);
  assert.ok(Math.hypot(joinA.x - joinB.x, joinA.z - joinB.z) < 1e-9);
  const outA: ReadonlyVec2 = pieceTangent(first, 1);
  const inB: ReadonlyVec2 = pieceTangent(second, 0);
  assert.ok(Math.abs(outA.x - inB.x) < 1e-6 && Math.abs(outA.z - inB.z) < 1e-6);
  const arrive: ReadonlyVec2 = pieceTangent(second, 1);
  assert.ok(Math.abs(arrive.x - turned.x) < 1e-6 && Math.abs(arrive.z - turned.z) < 1e-6);
  const lastA: CurtainPost | undefined = curtainPosts(first, ROWS).at(-1 - Math.floor(ROWS.length / 2));
  const firstB: CurtainPost | undefined = curtainPosts(second, ROWS).at(Math.floor(ROWS.length / 2));
  assert.ok(lastA !== undefined && firstB !== undefined);
  const gap: number = Math.hypot(lastA.x - firstB.x, lastA.z - firstB.z);
  assert.ok(gap > CURTAIN.spacing * 0.7 && gap < CURTAIN.spacing * 1.3);
});

void test('a piece that doubles back on the one before starts straight', (): void => {
  const piece: CurtainPiece = must(curtainPiece({ pos: { x: 0, z: 0 }, toward: { x: -1, z: 0 }, reach: 1.5 }, 0.5, { x: 1, z: 0 }), 'piece');
  assert.deepEqual(piece.entry, piece.heading);
  assert.equal(curtainPiece({ pos: { x: 0, z: 0 }, toward: { x: 0, z: 0 }, reach: 1 }, 0.5, null), null);
  assert.equal(curtainPiece({ pos: { x: 0, z: 0 }, toward: { x: 1, z: 0 }, reach: 0 }, 0.5, null), null);
});

void test('the wall rises in and dies down eased, and a flare swells and settles instead of jumping', (): void => {
  assert.equal(curtainFade(0, 6), 0);
  assert.ok(curtainFade(CURTAIN.fadeIn / 2, 6) > 0 && curtainFade(CURTAIN.fadeIn / 2, 6) < 1);
  assert.equal(curtainFade(CURTAIN.fadeIn, 6), 1);
  assert.equal(curtainFade(3, CURTAIN.fadeOut), 1);
  assert.ok(curtainFade(3, CURTAIN.fadeOut / 2) > 0 && curtainFade(3, CURTAIN.fadeOut / 2) < 1);
  assert.equal(curtainFade(3, 0), 0);
  assert.equal(curtainLevel(1, 3), CURTAIN.strength);
  const frame: number = 1 / 60;
  const step: number = followFlare(0, 1, frame);
  assert.ok(step > 0 && step < 0.25);
  assert.ok(followFlare(1, 0, frame) > 0.9);
});

void test('every wall piece shares one instanced mesh, which fades in, fades out and empties once the pieces are gone', (): void => {
  const world: World = shapeArena([]);
  const scene: Scene = new Scene();
  const curtains: FireCurtains = createFireCurtains(scene);
  const first: AreaState = lay(world, 'firewall_segment');
  lay(world, 'firewall_segment', { x: 0, z: 3 });
  lay(world, 'fire_slam_line');
  curtains.update(0.05, world);
  assert.equal(curtains.count(), 2);
  assert.equal(scene.children.length, 1);
  const perPiece: number = curtainPosts(must(curtainPiece(first, 0.5, null), 'piece'), ROWS).length;
  assert.equal(wallMesh(scene).geometry.instanceCount, perPiece * 2);
  const early: number = firstLevel(scene);
  curtains.update(0.5, world);
  assert.ok(firstLevel(scene) > early);
  world.areas = [];
  curtains.update(CURTAIN.fadeOut / 2, world);
  assert.equal(curtains.count(), 2);
  assert.ok(firstLevel(scene) > 0);
  curtains.update(CURTAIN.fadeOut, world);
  assert.equal(curtains.count(), 0);
  assert.equal(scene.children.length, 0);
});

void test('a long trail grows the shared mesh instead of adding meshes', (): void => {
  const world: World = shapeArena([]);
  const scene: Scene = new Scene();
  const curtains: FireCurtains = createFireCurtains(scene);
  const pieces: number = 24;
  for (let index: number = 0; index < pieces; index += 1) lay(world, 'firewall_segment', { x: (index % 6) * 1.5 - 4.5, z: Math.floor(index / 6) * 1.5 - 2.25 });
  curtains.update(0.1, world);
  assert.equal(curtains.count(), pieces);
  assert.equal(scene.children.length, 1);
  const perPiece: number = curtainPosts(must(curtainPiece({ pos: { x: 0, z: 0 }, toward: { x: 1, z: 0 }, reach: 1.5 }, 0.5, null), 'piece'), ROWS).length;
  assert.ok(perPiece * pieces > CURTAIN.capacity);
  assert.equal(wallMesh(scene).geometry.instanceCount, perPiece * pieces);
  curtains.clear();
  assert.equal(curtains.count(), 0);
  assert.equal(scene.children.length, 0);
});

void test('the flame noise never takes the sine of a large number, so world-space coordinates stay clean', (): void => {
  const world: World = shapeArena([]);
  const scene: Scene = new Scene();
  const curtains: FireCurtains = createFireCurtains(scene);
  lay(world, 'firewall_segment');
  curtains.update(0.1, world);
  assert.doesNotMatch(wallMesh(scene).material.fragmentShader, /sin\(/);
  assert.doesNotMatch(wallMesh(scene).material.vertexShader, /sin\(/);
  curtains.clear();
});
