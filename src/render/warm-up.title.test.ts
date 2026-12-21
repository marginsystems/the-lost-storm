import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three';
import type { Object3D } from 'three';
import type { FramePacer } from './paced-work.ts';
import { warmOnTitle, warmUp } from './warm-up.ts';
import type { ShaderCompiler } from './warm-up.ts';

void test('leaving the title stops speculative shader reads and leaves the zone free to finish warming', async (): Promise<void> => {
  const scene: Scene = new Scene();
  const camera: PerspectiveCamera = new PerspectiveCamera();
  scene.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
  const events: string[] = [];
  let onTitle: boolean = true;
  let remaining: number = 2;
  const compiler: ShaderCompiler = {
    compileAsync: (target: Object3D): Promise<Object3D> => {
      events.push('compile');
      return Promise.resolve(target);
    },
    drawOnce: (): void => {
      events.push('draw');
    },
    initTexture: (): void => undefined,
    strips: (): null => null,
    primeNext: (): boolean => {
      if (remaining === 0) return false;
      remaining -= 1;
      events.push('prime');
      return true;
    },
  };
  const pacer: FramePacer = {
    now: (): number => 0,
    next: (): Promise<void> => {
      onTitle = false;
      return Promise.resolve();
    },
  };
  const visible = (): boolean => onTitle;
  await warmOnTitle(compiler, scene, camera, [], pacer, visible);
  assert.deepEqual(events, ['compile', 'prime']);
  await warmOnTitle(compiler, scene, camera, [new Mesh()], pacer, visible);
  assert.deepEqual(events, ['compile', 'prime']);
  await warmUp(compiler, scene, camera, [], null, pacer);
  assert.deepEqual(events, ['compile', 'prime', 'prime', 'draw']);
});

void test('entering play between offscreen draws cancels the remaining batches', async (): Promise<void> => {
  const scene: Scene = new Scene();
  const camera: PerspectiveCamera = new PerspectiveCamera();
  const geometry: BoxGeometry = new BoxGeometry();
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  for (let i: number = 0; i < 80; i += 1) scene.add(new Mesh(geometry, material));
  let draws: number = 0;
  const compiler: ShaderCompiler = {
    compileAsync: (target: Object3D): Promise<Object3D> => Promise.resolve(target),
    drawOnce: (): void => {
      draws += 1;
    },
    initTexture: (): void => undefined,
    strips: (): null => null,
  };
  const pacer: FramePacer = { now: (): number => 0, next: (): Promise<void> => Promise.resolve() };
  await warmOnTitle(compiler, scene, camera, [], pacer, (): boolean => draws === 0);
  assert.deepEqual([draws], [1]);
  await warmUp(compiler, scene, camera, [], null, pacer);
  assert.ok(draws > 1);
});
