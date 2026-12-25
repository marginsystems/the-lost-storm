import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Bone, BufferAttribute, BufferGeometry, Matrix4, MeshStandardMaterial, Skeleton, SkinnedMesh } from 'three';
import { castBodyShadows, type CasterFit, createCasterFit, WAKING } from './caster-fit.ts';
import { type CasterCache, casterGeometry, type CasterPiece, createCasterCache, createShadowCaster } from './shadow-caster.ts';

const MOST_STEPS: number = 60;

function strip(vertices: number): CasterPiece {
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from({ length: vertices * 3 }, (_value: unknown, at: number): number => at), 3));
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(vertices * 4), 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array(vertices * 4).fill(0.25), 4));
  return { geometry, bindMatrix: new Matrix4(), ranges: null };
}

interface Stand {
  readonly caster: SkinnedMesh;
  readonly cache: CasterCache;
  readonly fit: CasterFit;
}

function stand(cache: CasterCache = createCasterCache()): Stand {
  const anchor: SkinnedMesh = new SkinnedMesh(strip(3).geometry, new MeshStandardMaterial());
  anchor.bind(new Skeleton([new Bone()]), new Matrix4());
  const caster: SkinnedMesh = createShadowCaster(anchor);
  const fit: CasterFit = createCasterFit({ caster, cache, anchorBind: new Matrix4(), unshape: (): void => undefined, reshape: (): void => undefined });
  return { caster, cache, fit };
}

function frames(fit: CasterFit): void {
  for (let step: number = 0; step < MOST_STEPS; step += 1) fit.step();
}

afterEach((): void => castBodyShadows(true));

void test('with shadows off no shadow shape is made and the empty caster is not drawn', (): void => {
  castBodyShadows(false);
  const { caster, cache, fit } = stand();
  fit.want('bare', [strip(3)]);
  fit.want('dressed', [strip(9)]);
  frames(fit);
  assert.equal(cache.size, 0);
  assert.equal(caster.visible, false);
});

void test('turning shadows on gives a body the shape of the clothes it wears by then', (): void => {
  castBodyShadows(false);
  const { caster, cache, fit } = stand();
  fit.want('bare', [strip(3)]);
  fit.want('dressed', [strip(9)]);
  frames(fit);
  castBodyShadows(true);
  frames(fit);
  assert.equal(caster.visible, true);
  assert.equal(cache.has('bare'), false);
  assert.deepEqual(caster.geometry.getAttribute('position').array, casterGeometry([strip(9)], new Matrix4()).getAttribute('position').array);
});

void test('a body that changed clothes with shadows off and changed back keeps the shape it had', (): void => {
  const { caster, fit } = stand();
  fit.want('bare', [strip(3)]);
  frames(fit);
  const before: BufferGeometry = caster.geometry;
  castBodyShadows(false);
  fit.want('dressed', [strip(9)]);
  fit.want('bare', [strip(3)]);
  castBodyShadows(true);
  frames(fit);
  assert.equal(caster.geometry, before);
  assert.equal(caster.visible, true);
});

void test('a body that is gone before shadows are turned on makes nothing', (): void => {
  castBodyShadows(false);
  const { cache, fit } = stand();
  fit.want('bare', [strip(3)]);
  fit.dispose();
  castBodyShadows(true);
  frames(fit);
  assert.equal(cache.size, 0);
});

void test('when shadows are turned on bodies are shaped one after another, and those dressed alike share the shape', (): void => {
  castBodyShadows(false);
  const cache: CasterCache = createCasterCache();
  const first: Stand = stand(cache);
  const alike: Stand = stand(cache);
  const other: Stand = stand(cache);
  first.fit.want('plate', [strip(9)]);
  alike.fit.want('plate', [strip(9)]);
  other.fit.want('robe', [strip(6)]);
  castBodyShadows(true);
  const bodies: readonly Stand[] = [first, alike, other];
  while (!first.caster.visible) {
    for (const body of bodies) body.fit.step();
    assert.equal(other.caster.visible, false);
  }
  for (let step: number = 0; step < MOST_STEPS; step += 1) for (const body of bodies) body.fit.step();
  assert.equal(alike.caster.geometry, first.caster.geometry);
  assert.equal(other.caster.visible, true);
  assert.equal(cache.size, 2);
});

void test('a body that is no longer drawn in the middle of its turn does not keep the others without a shadow', (): void => {
  castBodyShadows(false);
  const away: Stand = stand();
  const here: Stand = stand();
  away.fit.want('plate', [strip(9)]);
  here.fit.want('robe', [strip(6)]);
  castBodyShadows(true);
  away.fit.step();
  for (let step: number = 0; step < WAKING.patience + MOST_STEPS; step += 1) here.fit.step();
  assert.equal(here.caster.visible, true);
  away.fit.dispose();
});

void test('a shape in the middle of being made waits while shadows are off, lets the others have their turn, and is finished later', (): void => {
  const half: Stand = stand();
  half.fit.want('bare', [strip(3)]);
  half.fit.step();
  const bare: BufferGeometry = half.caster.geometry;
  half.fit.want('plate', [strip(20_001)]);
  half.fit.step();
  castBodyShadows(false);
  frames(half.fit);
  frames(half.fit);
  assert.equal(half.caster.geometry, bare);
  castBodyShadows(true);
  while (half.caster.geometry === bare) half.fit.step();
  assert.deepEqual(half.caster.geometry.getAttribute('position').array, casterGeometry([strip(20_001)], new Matrix4()).getAttribute('position').array);
});
