import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, Scene } from 'three';
import { layOnGround } from './ground-decal.ts';
import { hiddenDecals, safeToRebuild } from './next-look-objects.ts';

interface Bench {
  readonly scene: Scene;
  readonly wall: Mesh;
  readonly flame: Mesh;
  readonly waiting: Mesh;
  readonly twin: Mesh;
  readonly loose: Mesh;
}

function bench(): Bench {
  const scene: Scene = new Scene();
  const shape: BoxGeometry = new BoxGeometry();
  const burning: MeshBasicMaterial = new MeshBasicMaterial();
  const wall: Mesh = new Mesh(shape, new MeshStandardMaterial());
  const flame: Mesh = new Mesh(shape, burning);
  const waiting: Mesh = new Mesh(shape, new MeshBasicMaterial());
  const twin: Mesh = new Mesh(shape, burning);
  const loose: Mesh = new Mesh(shape, new MeshBasicMaterial());
  waiting.visible = false;
  twin.visible = false;
  scene.add(wall, flame, waiting, twin);
  return { scene, wall, flame, waiting, twin, loose };
}

void test('a hidden effect that ignores light is prepared, because its shader still follows the shadows', (): void => {
  const { scene, wall, flame, waiting, loose } = bench();
  assert.deepEqual(safeToRebuild(scene, [wall, flame, waiting, loose], false), [wall, waiting, loose]);
});

void test('a hidden effect that shares its material with one on screen is left alone', (): void => {
  const { scene, twin } = bench();
  assert.deepEqual(safeToRebuild(scene, [twin], false), []);
});

void test('only the ground marks that are hidden are listed', (): void => {
  const { scene, flame, waiting } = bench();
  layOnGround(flame);
  layOnGround(waiting);
  assert.deepEqual(hiddenDecals(scene), [waiting]);
});

void test('before the switch, lit things that are out of sight wait, and hidden effects do not', (): void => {
  const { scene, wall, waiting } = bench();
  const away: Mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  away.visible = false;
  scene.add(away);
  assert.deepEqual(safeToRebuild(scene, [wall, away, waiting], true), [wall, waiting]);
  assert.deepEqual(safeToRebuild(scene, [wall, away, waiting], false), [wall, away, waiting]);
});
