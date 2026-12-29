import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderLib } from 'three';
import { patchRainShader, RAIN_COAT, type RainBed } from './rain-coat.ts';
import { PUDDLES } from './rain-steps.ts';
import { GLOW_CLOCK, patchPaving } from './surface-glow.ts';

function fragment(kind: RainBed): string {
  const shader = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader, uniforms: {} };
  if (kind === 'tile') patchPaving(shader, 0.55, true);
  patchRainShader(shader, kind, 0.55, GLOW_CLOCK);
  return shader.fragmentShader;
}

void test('tile rims retain the stone grit and one roughness map read without differentiating the grain or landscape normals twice', (): void => {
  const source: string = fragment('tile');
  const order: number[] = [
    '#include <roughnessmap_fragment>',
    'float rainRimRough = roughnessFactor;',
    'vec3 grainAcross = dFdx( normal );',
    'float landDetail =',
    'rainRimRough *= rainTextureRough;',
    'roughnessFactor *= rainTextureRough;',
    `fwidth( rainBasin + ${RAIN_COAT.grit} * ( 1.0 - rainRimRough ) )`,
    `float rainDepthHere = rainBasin + ${RAIN_COAT.grit} * ( 1.0 - roughnessFactor );`,
    `rainDepthHere += ${RAIN_COAT.crack} * groundCrack;`,
  ].map((word: string): number => source.indexOf(word));
  assert.ok(order.every((at: number): boolean => at > 0));
  assert.deepEqual(order, order.toSorted((a: number, b: number): number => a - b));
  assert.equal(source.split('texture2D( aoMap, vAoMapUv ).g').length, 2);
});

void test('layered floors filter only basin depth and keep the filtered stone and cracks in the water mask', (): void => {
  for (const kind of ['layers', 'lake'] as const) {
    const source: string = fragment(kind);
    assert.ok(source.includes('float rainBasin = rainDepth( rainPoint.xz, rainWet );'));
    assert.ok(source.includes(`float rainRim = ${PUDDLES.edge} + fwidth( rainBasin );`));
    assert.ok(source.includes(`float rainDepthHere = rainBasin + ${RAIN_COAT.grit} * ( 1.0 - roughnessFactor );`));
    assert.ok(source.includes(`rainDepthHere += ${RAIN_COAT.crack} * floorWater.y;`));
    assert.doesNotMatch(source, /rainRimRough|fwidth\( rainDepthHere/);
  }
  assert.doesNotMatch(fragment('film'), /rainBasin|rainRim|rainDepthHere/);
});

void test('a stride added to either hashed axis reaches the original neighboring cell even across zero and unsigned wrap', (): void => {
  const source: string = fragment('tile');
  assert.ok(source.includes(`const uvec2 rainStride = uvec2( ${PUDDLES.hashX}u, ${PUDDLES.hashZ}u );`));
  assert.ok(source.includes('uvec2 nextCell = cell + rainStride;'));
  assert.ok(source.includes('rainHash( nextCell.x ^ cell.y )'));
  assert.ok(source.includes('rainHash( cell.x ^ nextCell.y )'));
  assert.ok(source.includes('rainHash( nextCell.x ^ nextCell.y )'));
  for (const stride of [PUDDLES.hashX, PUDDLES.hashZ]) {
    for (const at of [-8192, -3, -1, 0, 1, 71, 8192]) {
      assert.equal((Math.imul(at, stride) + stride) >>> 0, Math.imul(at + 1, stride) >>> 0);
    }
  }
});
