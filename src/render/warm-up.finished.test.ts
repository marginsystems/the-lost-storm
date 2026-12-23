import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three';
import type { FramePacer } from './paced-work.ts';
import type { ShaderCompiler } from './warm-up.ts';
import { warmUpWithin } from './warm-up.ts';

const PIECES: number = 20;
const STEP_MS: number = 80;
const FRAME_MS: number = 16;

void test('a material counts once the graphics card has finished it, so the share never runs ahead and then stands still', async (): Promise<void> => {
  let now: number = 0;
  let busyUntil: number = 0;
  let last: number = 0;
  const done: number[] = [];
  const waitUntil = (at: number): Promise<void> => {
    now = Math.max(now + FRAME_MS, at);
    return Promise.resolve();
  };
  const compiler: ShaderCompiler = {
    compileAsync: (target: Object3D): Promise<Object3D> => Promise.resolve(target),
    drawOnce: (target: Object3D): void => {
      for (let child: number = 0; child < target.children.length; child += 1) {
        busyUntil = Math.max(now, busyUntil) + STEP_MS;
        done.push(busyUntil);
      }
    },
    initTexture: (): void => undefined,
    strips: (): null => null,
  };
  const pacer: FramePacer = {
    now: (): number => now,
    next: (): Promise<void> => {
      last = busyUntil;
      return waitUntil(busyUntil);
    },
    nextBehind: async (): Promise<boolean> => {
      const before: number = last;
      last = busyUntil;
      await waitUntil(before);
      return true;
    },
  };
  const scene: Scene = new Scene();
  scene.add(...Array.from({ length: PIECES }, (): Mesh => new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3)), new MeshStandardMaterial())));
  const shares: number[] = [];
  await warmUpWithin(compiler, scene, new PerspectiveCamera(), [], { after: (): (() => void) => (): void => undefined }, 1, null, pacer, pacer, undefined, (share: number, total: number): void => {
    shares.push(share / total);
    const finished: number = done.filter((end: number): boolean => end <= now).length;
    assert.ok(share / total <= finished / PIECES + 1e-9, `${share / total} with ${finished} of ${PIECES} finished`);
  });
  assert.equal(shares.at(-1), 1);
  assert.equal(done.length, PIECES);
  assert.ok(new Set<number>(shares).size > PIECES / 2, shares.join(' '));
});
