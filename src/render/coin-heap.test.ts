import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { Color, Matrix4, MeshDepthMaterial, ShaderLib, Vector3 } from 'three';
import { COINS, coinSlots } from './coin-fall.ts';
import type { CoinHeap, CoinPile } from './coin-heap.ts';
import { COIN_LOOK, createCoinHeap, shineCoins } from './coin-heap.ts';

const NOWHERE: Vector3 = new Vector3();

function heightOf(heap: CoinHeap, index: number): number {
  const matrix: Matrix4 = new Matrix4();
  heap.mesh.getMatrixAt(index, matrix);
  return new Vector3().setFromMatrixPosition(matrix).y;
}

void test('every pile on the floor is drawn by one mesh, and a pile picked up leaves at once', (): void => {
  const heap: CoinHeap = createCoinHeap();
  assert.equal(heap.mesh.visible, false);
  const first: CoinPile = heap.add(coinSlots(1, 6));
  const second: CoinPile = heap.add(coinSlots(2, 9));
  first.place(2, 0, 0, 1, 0, 1);
  second.place(2, 0, 0, 3, 0, 1);
  heap.update(0, NOWHERE);
  assert.equal(heap.mesh.count, 15);
  assert.equal(heap.mesh.visible, true);
  first.release();
  heap.update(0, NOWHERE);
  assert.equal(heap.mesh.count, 9);
});

void test('coins fly while they are young, and a settled pile stops sending its places to the card', (): void => {
  const heap: CoinHeap = createCoinHeap();
  const pile: CoinPile = heap.add(coinSlots(5, 5));
  pile.place(0.25, 0, 0, 2, 0, 0);
  heap.update(0, NOWHERE);
  assert.ok(heightOf(heap, 0) > 0.4);
  pile.place(COINS.rest, 0, 0, 2, 0, 0);
  heap.update(0, NOWHERE);
  assert.ok(heightOf(heap, 0) < 0.2);
  const version: number = heap.mesh.instanceMatrix.version;
  for (let frame: number = 0; frame < 20; frame += 1) {
    pile.place(COINS.rest + frame / 60, 0, 0, 2, 0, 0);
    heap.update(0, NOWHERE);
  }
  assert.equal(heap.mesh.instanceMatrix.version, version);
});

void test('more gold than the mesh can hold leaves out whole piles and never writes past the end', (): void => {
  const heap: CoinHeap = createCoinHeap();
  for (let index: number = 0; index < 30; index += 1) heap.add(coinSlots(index, 15)).place(2, 0, 0, index, 0, 0);
  heap.update(0, NOWHERE);
  assert.ok(heap.mesh.count <= COIN_LOOK.capacity);
  assert.equal(heap.mesh.count % 15, 0);
});

void test('the stand-in draws the same programs, shadow included, so the first gold compiles nothing', (): void => {
  const heap: CoinHeap = createCoinHeap();
  const stand = heap.standIn();
  assert.equal(stand.material, heap.mesh.material);
  assert.equal(stand.geometry, heap.mesh.geometry);
  assert.ok(stand.customDepthMaterial instanceof MeshDepthMaterial);
  assert.equal(stand.customDepthMaterial, heap.mesh.customDepthMaterial);
  assert.equal(heap.standIn(), stand);
});

void test('the shine is written into the standard shader where the normal and the eye are known', (): void => {
  const uniforms: Record<string, IUniform> = {};
  const shader = { fragmentShader: ShaderLib.standard.fragmentShader, vertexShader: ShaderLib.standard.vertexShader, uniforms };
  shineCoins(shader, { value: new Color('#ffffff') });
  assert.ok(shader.fragmentShader.includes('totalEmissiveRadiance += uCoinShine'));
  assert.ok(shader.fragmentShader.indexOf('#include <normal_fragment_maps>') < shader.fragmentShader.indexOf('uCoinShine *'));
  assert.ok(shader.fragmentShader.includes('varying vec3 vViewPosition') || shader.fragmentShader.includes('vViewPosition'));
  assert.ok('uCoinShine' in uniforms);
  assert.ok(shader.vertexShader.includes('vCoin = position;'));
  assert.ok(shader.fragmentShader.indexOf('coinGroove') < shader.fragmentShader.indexOf('coinSky'));
});
