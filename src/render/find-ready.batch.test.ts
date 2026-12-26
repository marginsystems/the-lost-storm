import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Mesh, type Object3D, PerspectiveCamera, PointLight, Scene } from 'three';
import { findCompiler, type FindStage } from './find-ready.ts';
import { WARM_UP } from './warm-up.ts';

void test('simultaneous drops share the shader linking limit, including a duplicate model', async (): Promise<void> => {
  const seen: Object3D[] = [];
  let queued: number = 0;
  let peak: number = 0;
  const stage: FindStage = {
    scene: new Scene(),
    camera: new PerspectiveCamera(),
    linking: (): number => queued,
    compileAsync(target: Object3D): Promise<void> {
      seen.push(...target.children);
      queued += 1;
      peak = Math.max(peak, queued);
      return Promise.resolve();
    },
    initTexture(): void {},
    strips: (): null => null,
  };
  const { compile, flush } = findCompiler(stage, {
    now: (): number => 0,
    next(): Promise<void> {
      queued = 0;
      return Promise.resolve();
    },
  });
  const first: Mesh = new Mesh();
  const rest: Mesh[] = Array.from({ length: WARM_UP.linksAtOnce * 2 }, (): Mesh => new Mesh());
  const drops: Promise<void>[] = [compile(first), ...rest.map(compile), compile(first)];
  flush();
  await Promise.all(drops);
  assert.equal(peak, WARM_UP.linksAtOnce);
  assert.deepEqual(seen, [first, ...rest]);
  const again: Promise<void> = compile(first);
  flush();
  await again;
  assert.equal(seen.at(-1), first);
  assert.equal(seen.length, rest.length + 2);
  queued = 0;
  const earlier: Promise<void>[] = rest.slice(0, WARM_UP.linksAtOnce).map(compile);
  flush();
  assert.equal(queued, WARM_UP.linksAtOnce);
  const later: Promise<void> = compile(first);
  flush();
  await Promise.all([...earlier, later]);
  assert.equal(peak, WARM_UP.linksAtOnce, 'a later drop respects work still linking from the previous batch');
  assert.equal(seen.at(-1), first);
});

void test('an item with its own light cannot alter the shaders prepared for other drops', async (): Promise<void> => {
  const batches: Object3D[][] = [];
  const { compile, flush } = findCompiler({
    scene: new Scene(),
    camera: new PerspectiveCamera(),
    compileAsync(target: Object3D): Promise<void> {
      batches.push([...target.children]);
      return Promise.resolve();
    },
    initTexture(): void {},
    strips: (): null => null,
  });
  const lit: Group = new Group().add(new PointLight());
  const plain: Mesh = new Mesh();
  const other: Mesh = new Mesh();
  const drops: Promise<void>[] = [compile(plain), compile(lit), compile(other)];
  flush();
  await Promise.all(drops);
  assert.deepEqual(batches, [[lit], [plain, other]]);
});
