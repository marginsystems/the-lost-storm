import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, DataTexture, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, type Object3D } from 'three';
import type { FramePacer } from './paced-work.ts';
import { drawCost, resetWarmupCaches, warmUpWithin, type ShaderCompiler } from './warm-up.ts';

void test('a restored context pays the full geometry cost and repeats the covered warm pass for unchanged objects', async (): Promise<void> => {
  const map: DataTexture = new DataTexture(new Uint8Array(4), 1, 1);
  map.needsUpdate = true;
  const mesh: Mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map }));
  const scene: Scene = new Scene().add(mesh);
  const camera: PerspectiveCamera = new PerspectiveCamera();
  const pacer: FramePacer = { now: (): number => 0, next: (): Promise<void> => Promise.resolve() };
  const work: string[] = [];
  const compiler: ShaderCompiler = {
    compileAsync(target: Object3D): Promise<Object3D> {
      work.push('compile');
      return Promise.resolve(target);
    },
    drawOnce: (): void => void work.push('draw'),
    initTexture: (): void => void work.push('upload'),
    strips: (): null => null,
  };
  const warm = (): Promise<void> => warmUpWithin(compiler, scene, camera, [], { after: (): (() => void) => (): void => undefined }, 1, null, pacer);
  const cost: number = drawCost(mesh);
  await warm();
  assert.ok(drawCost(mesh) < cost);
  assert.deepEqual(work.toSorted(), ['compile', 'draw', 'upload']);
  work.length = 0;
  await warm();
  assert.equal(work.length, 0);
  resetWarmupCaches();
  assert.equal(drawCost(mesh), cost);
  await warm();
  assert.deepEqual(work.toSorted(), ['compile', 'draw', 'upload']);
});
