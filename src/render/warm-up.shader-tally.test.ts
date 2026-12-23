import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three';
import type { Timers } from '../backend/backend.ts';
import type { FramePacer } from './paced-work.ts';
import type { ShadersLeft } from './shader-share.ts';
import type { ShaderCompiler } from './warm-up.ts';
import { WARM_SHARE } from './warm-share.ts';
import { warmUpWithin } from './warm-up.ts';

const SHADERS: number = 24;
const TIMERS: Timers = { after: (): (() => void) => (): void => undefined };

function turn(): Promise<void> {
  return new Promise<void>((resolve: () => void): void => void setImmediate(resolve));
}

const PACER: FramePacer = { now: (): number => 0, next: turn };

function meshes(count: number): Scene {
  const scene: Scene = new Scene();
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  for (let index: number = 0; index < count; index += 1) scene.add(new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3)), material));
  return scene;
}

void test('while the graphics card builds the shaders the share grows with each one, even when every object waits for the last', async (): Promise<void> => {
  let compiling: number = SHADERS;
  const build = async (): Promise<void> => {
    if (compiling === 0) return;
    await turn();
    compiling -= 1;
    await build();
  };
  let building: Promise<void> | null = null;
  const compiler: ShaderCompiler = {
    compileAsync: async (target: Object3D): Promise<Object3D> => {
      building ??= build();
      await building;
      return target;
    },
    drawOnce: (): void => undefined,
    initTexture: (): void => undefined,
    strips: (): null => null,
    shadersLeft: (): ShadersLeft => ({ compiling, unused: 0 }),
  };
  const shares: number[] = [];
  await warmUpWithin(compiler, meshes(3), new PerspectiveCamera(), [], TIMERS, 1, null, PACER, PACER, undefined, (done: number, total: number): void => void shares.push(done / total));
  const built: readonly number[] = shares.filter((share: number): boolean => share > 0 && share < WARM_SHARE.shaders);
  assert.ok(new Set<number>(built).size >= 4, shares.join(' '));
  for (let at: number = 1; at < shares.length; at += 1) assert.ok((shares[at] ?? 0) >= (shares[at - 1] ?? 0), shares.join(' '));
  assert.ok(Math.abs((shares.at(-1) ?? 0) - 1) < 1e-9, shares.join(' '));
});
