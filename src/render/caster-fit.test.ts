import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, BufferAttribute, BufferGeometry, Matrix4, MeshStandardMaterial, Skeleton, SkinnedMesh } from 'three';
import type { CasterFit } from './caster-fit.ts';
import { createCasterFit } from './caster-fit.ts';
import type { CasterCache, CasterPiece } from './shadow-caster.ts';
import { casterGeometry, createCasterCache, createShadowCaster } from './shadow-caster.ts';

const MOST_STEPS: number = 200;

function strip(vertices: number, x: number): CasterPiece {
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from({ length: vertices * 3 }, (_value: unknown, at: number): number => x + Math.floor(at / 6)), 3));
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(vertices * 4), 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array(vertices * 4).fill(0.25), 4));
  return { geometry, bindMatrix: new Matrix4(), ranges: null };
}

interface Stand {
  readonly caster: SkinnedMesh;
  readonly cache: CasterCache;
  readonly fit: CasterFit;
  readonly calls: string[];
}

function stand(): Stand {
  const anchor: SkinnedMesh = new SkinnedMesh(strip(3, 0).geometry, new MeshStandardMaterial());
  anchor.bind(new Skeleton([new Bone()]), new Matrix4());
  const caster: SkinnedMesh = createShadowCaster(anchor);
  const cache: CasterCache = createCasterCache();
  const calls: string[] = [];
  const fit: CasterFit = createCasterFit({ caster, cache, anchorBind: new Matrix4(), unshape: (): number => calls.push('unshape'), reshape: (): number => calls.push('reshape') });
  return { caster, cache, fit, calls };
}

function stepsUntilChanged(fit: CasterFit, caster: SkinnedMesh): number {
  const before: BufferGeometry = caster.geometry;
  for (let step: number = 1; step <= MOST_STEPS; step += 1) {
    fit.step();
    if (caster.geometry !== before) return step;
  }
  throw new Error('the caster never changed');
}

function same(made: BufferGeometry, wanted: BufferGeometry): void {
  for (const name of ['position', 'skinIndex', 'skinWeight']) assert.deepEqual(made.getAttribute(name).array, wanted.getAttribute(name).array);
  assert.deepEqual(made.index?.array, wanted.index?.array);
}

void test('a body that is not in play yet gets its shadow shape at once', (): void => {
  const { caster, fit, calls } = stand();
  fit.want('bare', [strip(3, 0)]);
  same(caster.geometry, casterGeometry([strip(3, 0)], new Matrix4()));
  assert.deepEqual(calls, ['unshape', 'reshape']);
});

void test('a body in play keeps its old shadow while the new one is made over several steps, and ends with the same shape', (): void => {
  const { caster, fit } = stand();
  fit.want('bare', [strip(3, 0)]);
  fit.step();
  const old: BufferGeometry = caster.geometry;
  fit.want('dressed', [strip(20_000, 0), strip(9_000, 5)]);
  assert.equal(caster.geometry, old);
  assert.ok(stepsUntilChanged(fit, caster) > 6);
  same(caster.geometry, casterGeometry([strip(20_000, 0), strip(9_000, 5)], new Matrix4()));
});

void test('a second change of clothes drops the shape still being made, and going back to the old clothes keeps the old shape', (): void => {
  const { caster, cache, fit } = stand();
  fit.want('bare', [strip(3, 0)]);
  fit.step();
  const old: BufferGeometry = caster.geometry;
  fit.want('robe', [strip(20_000, 0)]);
  fit.step();
  fit.want('plate', [strip(9_000, 5)]);
  stepsUntilChanged(fit, caster);
  same(caster.geometry, casterGeometry([strip(9_000, 5)], new Matrix4()));
  assert.equal(cache.has('robe'), false);
  fit.want('robe', [strip(20_000, 0)]);
  fit.want('bare', [strip(3, 0)]);
  assert.equal(caster.geometry, old);
  fit.want('robe', [strip(20_000, 0)]);
  fit.want('bare', [strip(3, 0)]);
  for (let step: number = 0; step < MOST_STEPS; step += 1) fit.step();
  assert.equal(caster.geometry, old);
});

void test('a shape another body already has is used at once, and letting go leaves it to the others', (): void => {
  const { caster, cache, fit } = stand();
  const shared: BufferGeometry = cache.take('plate', (): BufferGeometry => casterGeometry([strip(9_000, 5)], new Matrix4()));
  fit.step();
  fit.want('plate', []);
  assert.equal(caster.geometry, shared);
  fit.dispose();
  assert.equal(cache.has('plate'), true);
});
