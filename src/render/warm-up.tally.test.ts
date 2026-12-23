import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { BufferAttribute, BufferGeometry, DataTexture, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three';
import type { Timers } from '../backend/backend.ts';
import type { FramePacer } from './paced-work.ts';
import type { ShaderCompiler } from './warm-up.ts';
import { WARM_UP, warmUpWithin } from './warm-up.ts';

const COMPILER: ShaderCompiler = {
  compileAsync: (target: Object3D): Promise<Object3D> => Promise.resolve(target),
  drawOnce: (): void => undefined,
  initTexture: (): void => undefined,
  strips: (): null => null,
};
const PIECES: number = 12;
const TIMERS: Timers = { after: (): (() => void) => (): void => undefined };
const PACER: FramePacer = { now: (): number => 0, next: (): Promise<void> => Promise.resolve() };

function scene(): Scene {
  const made: Scene = new Scene();
  for (let index: number = 0; index < PIECES; index += 1) {
    const map: DataTexture = new DataTexture(new Uint8Array(4), 1, 1);
    made.add(new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3)), new MeshStandardMaterial({ map })));
  }
  return made;
}

async function sharesOf(later: Promise<void> | null, compiler: ShaderCompiler = COMPILER): Promise<readonly number[]> {
  const shares: number[] = [];
  await warmUpWithin(compiler, scene(), new PerspectiveCamera(), [], TIMERS, 1, later, PACER, PACER, undefined, (done: number, total: number): void => void shares.push(done / total));
  return shares;
}

void test('the warm-up counts every texture and the first draw of every new material, and ends at the whole', async (): Promise<void> => {
  const shares: readonly number[] = await sharesOf(null);
  assert.ok(shares.length > PIECES, String(shares.length));
  assert.equal(shares.at(-1), 1);
  for (let at: number = 1; at < shares.length; at += 1) assert.ok((shares[at] ?? 0) >= (shares[at - 1] ?? 0), shares.join(' '));
  assert.ok(shares.some((share: number): boolean => share > 0.2 && share < 0.8), shares.join(' '));
});

void test('a second pass over late models keeps a share of its own instead of starting over', async (): Promise<void> => {
  const shares: readonly number[] = await sharesOf(Promise.resolve());
  assert.ok(shares.includes(WARM_UP.firstPassShare), shares.join(' '));
  assert.equal(shares.at(-1), 1);
  assert.ok(Math.min(...shares.slice(shares.indexOf(WARM_UP.firstPassShare))) >= WARM_UP.firstPassShare, shares.join(' '));
});

void test('a pass that breaks off is never counted as whole', async (context: TestContext): Promise<void> => {
  context.mock.method(console, 'warn', (): void => undefined);
  const broken: ShaderCompiler = {
    ...COMPILER,
    drawOnce: (): void => {
      throw new Error('the context is gone');
    },
  };
  const shares: readonly number[] = await sharesOf(null, broken);
  assert.ok(shares.length > 0);
  assert.ok(Math.max(...shares) < 1, shares.join(' '));
});
