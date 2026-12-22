import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three';
import type { FrameBudget, FramePacer } from './paced-work.ts';
import type { ShaderCompiler } from './warm-up.ts';
import { WARM_UP, warmUpWithin } from './warm-up.ts';

const SLICE: number = WARM_UP.drawCostPerFrame / WARM_UP.drawFixedCost;
const DRAW_MS: number = 2;
const TIMERS: { readonly after: () => () => void } = { after: (): (() => void) => (): void => undefined };

interface Run {
  readonly drawsPerFrame: readonly number[];
  readonly primesPerFrame: readonly number[];
  readonly drawn: readonly Object3D[];
}

function geometryOf(bytes: number): BufferGeometry {
  return new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(bytes / Float32Array.BYTES_PER_ELEMENT), 3));
}

function meshes(count: number, geometry: () => BufferGeometry): Mesh[] {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  return Array.from({ length: count }, (): Mesh => new Mesh(geometry(), material));
}

function busy(frames: readonly number[]): number[] {
  return frames.filter((made: number): boolean => made > 0);
}

async function warmed(pieces: readonly Mesh[], budget: FrameBudget | undefined, programs: number = 0): Promise<Run> {
  const scene: Scene = new Scene();
  scene.add(...pieces);
  const drawn: Object3D[] = [];
  const draws: number[] = [0];
  const primes: number[] = [0];
  let now: number = 0;
  let unprimed: number = programs;
  const count = (frames: number[]): void => {
    frames[frames.length - 1] = (frames.at(-1) ?? 0) + 1;
    now += DRAW_MS;
  };
  const compiler: ShaderCompiler = {
    compileAsync: (target: Object3D): Promise<Object3D> => Promise.resolve(target),
    drawOnce: (target: Object3D): void => {
      drawn.push(...target.children);
      count(draws);
    },
    initTexture: (): void => undefined,
    strips: (): null => null,
    primeNext: (): boolean => {
      if (unprimed === 0) return false;
      unprimed -= 1;
      count(primes);
      return true;
    },
  };
  const pacer: FramePacer = {
    now: (): number => now,
    next: (): Promise<void> => {
      draws.push(0);
      primes.push(0);
      return Promise.resolve();
    },
  };
  await warmUpWithin(compiler, scene, new PerspectiveCamera(), [], TIMERS, 1, null, pacer, pacer, budget);
  return { drawsPerFrame: busy(draws), primesPerFrame: busy(primes), drawn };
}

void test('a warm-up behind the loading screen fills each frame with draws up to its time, and still draws every mesh once', async (): Promise<void> => {
  const shared: BufferGeometry = geometryOf(36);
  const pieces: Mesh[] = meshes(SLICE * 5, (): BufferGeometry => shared);
  const run: Run = await warmed(pieces, (): number => DRAW_MS * 3);
  assert.equal(run.drawn.length, pieces.length);
  assert.equal(new Set<Object3D>(run.drawn).size, pieces.length);
  assert.ok(run.drawsPerFrame.length < 5);
  assert.equal(Math.max(...run.drawsPerFrame), 3);
});

void test('a warm-up the player can see past draws one slice a frame and uses one new program a frame', async (): Promise<void> => {
  const shared: BufferGeometry = geometryOf(36);
  const run: Run = await warmed(meshes(SLICE * 4, (): BufferGeometry => shared), undefined, 4);
  assert.ok(run.drawsPerFrame.length >= 4);
  assert.equal(Math.max(...run.drawsPerFrame), 1);
  assert.deepEqual(run.primesPerFrame, [1, 1, 1, 1]);
});

void test('geometry still to be sent to the graphics card is never more than one slice of bytes a frame, however much time is left', async (): Promise<void> => {
  const half: number = Math.floor((WARM_UP.drawCostPerFrame * 0.6) / 36) * 36;
  const run: Run = await warmed(meshes(4, (): BufferGeometry => geometryOf(half)), (): number => DRAW_MS * 100);
  assert.deepEqual(run.drawsPerFrame, [1, 1, 1, 1]);
});

void test('a warm-up behind the loading screen uses several new programs a frame, up to its time', async (): Promise<void> => {
  const run: Run = await warmed(meshes(1, (): BufferGeometry => geometryOf(36)), (): number => DRAW_MS * 3, 7);
  assert.deepEqual(run.primesPerFrame, [3, 3, 1]);
});

void test('the time a frame may take is asked for again every frame, so a graphics card that falls behind gets one draw at a time', async (): Promise<void> => {
  const shared: BufferGeometry = geometryOf(36);
  const allowed: number[] = [DRAW_MS * 3, 0, 0];
  const run: Run = await warmed(meshes(SLICE * 6, (): BufferGeometry => shared), (): number => allowed.shift() ?? DRAW_MS * 3);
  assert.equal(run.drawn.length, SLICE * 6);
  assert.ok(run.drawsPerFrame.filter((draws: number): boolean => draws === 1).length >= 1);
});
