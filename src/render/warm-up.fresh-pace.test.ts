import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three';
import type { BringsNew, DrawnPrograms } from '../three-kit/drawn-programs.ts';
import { FRESH_PACE } from './fresh-pace.ts';
import type { FramePacer } from './paced-work.ts';
import type { ShaderCompiler } from './warm-up.ts';
import { warmUpWithin } from './warm-up.ts';

const PIECES: number = 60;

function piece(): Mesh {
  return new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3)), new MeshStandardMaterial());
}

async function materialsPerFrame(waitFor: (brought: number) => number, drawnWith?: DrawnPrograms): Promise<readonly number[]> {
  const scene: Scene = new Scene();
  scene.add(...Array.from({ length: PIECES }, piece));
  const frames: number[] = [0];
  let now: number = 0;
  const compiler: ShaderCompiler = {
    compileAsync: (target: Object3D): Promise<Object3D> => Promise.resolve(target),
    drawOnce: (target: Object3D): void => {
      frames[frames.length - 1] = (frames.at(-1) ?? 0) + target.children.length;
    },
    initTexture: (): void => undefined,
    strips: (): null => null,
    ...(drawnWith === undefined ? {} : { drawnWith }),
  };
  const pacer: FramePacer = {
    now: (): number => now,
    next: (): Promise<void> => {
      now += waitFor(frames.at(-1) ?? 0);
      frames.push(0);
      return Promise.resolve();
    },
  };
  await warmUpWithin(compiler, scene, new PerspectiveCamera(), [], { after: (): (() => void) => (): void => undefined }, 1, null, pacer, pacer, (): number => 1000);
  return frames.filter((brought: number): boolean => brought > 0);
}

void test('on a first visit, when each new shader stalls the graphics card, the loading screen soon gives it one a frame', async (): Promise<void> => {
  const frames: readonly number[] = await materialsPerFrame((brought: number): number => brought * 55);
  assert.ok(Math.max(...frames) <= FRESH_PACE.first, frames.join(' '));
  assert.ok(frames.slice(-20).every((brought: number): boolean => brought === 1), frames.join(' '));
  assert.equal(frames.reduce((sum: number, brought: number): number => sum + brought, 0), PIECES);
});

void test('when the graphics card already has the shaders, the loading screen gives it many a frame', async (): Promise<void> => {
  const frames: readonly number[] = await materialsPerFrame((): number => 16);
  assert.ok(Math.max(...frames) > FRESH_PACE.first * 2, frames.join(' '));
  assert.ok(frames.length < 10, frames.join(' '));
  assert.equal(frames.reduce((sum: number, brought: number): number => sum + brought, 0), PIECES);
});

void test('while shaders nobody has drawn with yet are among them, a graphics card that answers fast is still never handed them all at once', async (): Promise<void> => {
  const frames: readonly number[] = await materialsPerFrame((): number => 16, { newcomers: (): BringsNew => (): boolean => true, drew: (): void => undefined });
  assert.ok(Math.max(...frames) <= FRESH_PACE.mostNew, frames.join(' '));
  assert.equal(frames.reduce((sum: number, brought: number): number => sum + brought, 0), PIECES);
});

void test('materials the card has drawn before go through at full speed even then', async (): Promise<void> => {
  const frames: readonly number[] = await materialsPerFrame((): number => 16, { newcomers: (): BringsNew => (): boolean => false, drew: (): void => undefined });
  assert.ok(frames.length <= 4, frames.join(' '));
  assert.equal(frames.reduce((sum: number, brought: number): number => sum + brought, 0), PIECES);
});
