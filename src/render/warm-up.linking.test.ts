import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three';
import type { Linking } from '../three-kit/link-ready.ts';
import type { FramePacer } from './paced-work.ts';
import type { ShaderCompiler } from './warm-up.ts';
import { WARM_UP, warmUp } from './warm-up.ts';

const LINKS = { perMesh: 2, meshes: 8 } as const;
const MESHES_AT_ONCE: number = Math.ceil(WARM_UP.linksAtOnce / LINKS.perMesh);

interface Bench {
  readonly compiler: ShaderCompiler;
  readonly pacer: FramePacer;
  readonly startedPerFrame: number[];
  readonly queuedAtStart: number[];
  readonly queuedAtFirstUse: number[];
  readonly queued: () => number;
  readonly longestQueue: () => number;
}

function mesh(): Mesh {
  return new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3)), new MeshStandardMaterial());
}

function crowd(): Scene {
  const scene: Scene = new Scene();
  scene.add(...Array.from({ length: LINKS.meshes }, mesh));
  return scene;
}

function bench(reports: boolean): Bench {
  let queued: number = 0;
  let longest: number = 0;
  let frame: number = 0;
  const startedPerFrame: number[] = [];
  const queuedAtStart: number[] = [];
  const queuedAtFirstUse: number[] = [];
  let unused: number = 0;
  const linking: Linking = (): number => queued;
  const linkOne = (): void => {
    queued = Math.max(0, queued - 1);
  };
  const linked = async (): Promise<void> => {
    if (queued === 0) return;
    await new Promise<void>((resolve: () => void): void => void setImmediate(resolve));
    linkOne();
    await linked();
  };
  return {
    startedPerFrame,
    queuedAtStart,
    queuedAtFirstUse,
    queued: linking,
    longestQueue: (): number => longest,
    pacer: {
      now: (): number => 0,
      next: (): Promise<void> => {
        linkOne();
        frame += 1;
        return Promise.resolve();
      },
    },
    compiler: {
      linking: reports ? null : linking,
      async compileAsync(target: Object3D): Promise<Object3D> {
        if (startedPerFrame[frame] === undefined) queuedAtStart.push(queued);
        startedPerFrame[frame] = (startedPerFrame[frame] ?? 0) + 1;
        queued += LINKS.perMesh;
        unused += 1;
        longest = Math.max(longest, queued);
        if (!reports) await linked();
        return target;
      },
      primeNext(): boolean {
        if (unused === 0 || reports) return false;
        queuedAtFirstUse.push(queued);
        unused = 0;
        return true;
      },
      drawOnce(): void {},
      initTexture(): void {},
      strips: (): null => null,
    },
  };
}

void test('a browser that links in line is given a portion of the meshes, and the next portion only when that one is linked and has been used for the first time', async (): Promise<void> => {
  const run: Bench = bench(false);
  await warmUp(run.compiler, crowd(), new PerspectiveCamera(), [], null, run.pacer);
  assert.equal(run.startedPerFrame.reduce((sum: number, count: number): number => sum + count, 0), LINKS.meshes);
  assert.equal(Math.max(...run.startedPerFrame.filter((count: number): boolean => count > 0)), MESHES_AT_ONCE);
  assert.equal(run.longestQueue(), MESHES_AT_ONCE * LINKS.perMesh);
  assert.deepEqual(run.queuedAtStart, [0, 0, 0]);
  assert.deepEqual(run.queuedAtFirstUse, [0, 0, 0]);
  assert.equal(run.queued(), 0);
});

void test('a browser that links side by side is still given every mesh at once', async (): Promise<void> => {
  const run: Bench = bench(true);
  await warmUp(run.compiler, crowd(), new PerspectiveCamera(), [], null, run.pacer);
  assert.equal(Math.max(...run.startedPerFrame.filter((count: number): boolean => count > 0)), LINKS.meshes);
});
