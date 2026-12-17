import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { BoxGeometry, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three';
import type { FramePacer } from './paced-work.ts';
import type { ShaderCompiler } from './warm-up.ts';
import { warmUp } from './warm-up.ts';

void test('once its compiles finish the warm-up uses each new program for the first time, one a frame, before it draws anything', async (): Promise<void> => {
  const scene: Scene = new Scene();
  scene.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
  const events: string[] = [];
  let unprimed: number = 3;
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
      if (unprimed === 0) return false;
      unprimed -= 1;
      events.push('prime');
      return true;
    },
  };
  const pacer: FramePacer = {
    now: (): number => 0,
    next: (): Promise<void> => {
      events.push('frame');
      return Promise.resolve();
    },
  };
  await warmUp(compiler, scene, new PerspectiveCamera(), [], null, pacer);
  const primes: number[] = events.flatMap((event: string, index: number): number[] => (event === 'prime' ? [index] : []));
  assert.equal(primes.length, 3);
  assert.ok(events.lastIndexOf('compile') < (primes[0] ?? -1));
  assert.ok((primes[2] ?? Infinity) < events.indexOf('draw'));
  for (const [at, index] of primes.entries()) if (at > 0) assert.ok(events.slice(primes[at - 1] ?? 0, index).includes('frame'));
});
