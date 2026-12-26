import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BufferGeometry } from 'three';
import { BoxGeometry, CylinderGeometry, MeshStandardMaterial, ShaderLib } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { climbingGlow } from './marker-awaken.ts';
import type { ShaderText } from './place-carving.ts';
import { CARVED_GLOW, layCarving, PLACE_CARVING } from './place-carving.ts';

type Row = readonly [along: number, across: number, halfLong: number, halfShort: number];

function rows(geometry: BufferGeometry, up: number): Row[] {
  const carving = geometry.getAttribute('carving');
  const normal = geometry.getAttribute('normal');
  const found: Row[] = [];
  for (let at: number = 0; at < carving.count; at += 1) if (normal.getY(at) > up) found.push([carving.getX(at), carving.getY(at), carving.getZ(at), carving.getW(at)]);
  return found;
}

function near(value: number, wanted: number): boolean {
  return Math.abs(value - wanted) < 1e-5;
}

void test('a strip carries its place along its long side, whichever way it lies', (): void => {
  for (const strip of [new BoxGeometry(0.42, 0.02, 0.08), new BoxGeometry(0.08, 0.02, 0.42), new BoxGeometry(0.42, 0.02, 0.08).toNonIndexed()]) {
    layCarving(strip, 1);
    const top: readonly Row[] = rows(strip, 0.9);
    assert.ok(top.length >= 4);
    for (const [along, across, halfLong, halfShort] of top) {
      assert.ok(near(halfLong, 0.21) && near(halfShort, 0.04));
      assert.ok(near(Math.abs(along), 0.21) && near(Math.abs(across), 0.04));
    }
  }
});

void test('a strip that lies turned in the model is measured along itself', (): void => {
  const strip: BufferGeometry = new BoxGeometry(0.42, 0.02, 0.08).rotateY(0.6);
  layCarving(strip, 1);
  for (const [, , halfLong, halfShort] of rows(strip, 0.9)) assert.ok(near(halfLong, 0.21) && near(halfShort, 0.04));
});

void test('two inlays of one mesh are carved apart and get their own letters', (): void => {
  const both: BufferGeometry = mergeGeometries([new BoxGeometry(0.42, 0.02, 0.08), new BoxGeometry(0.42, 0.02, 0.08).translate(3, 0, 1)]);
  layCarving(both, 1);
  for (const [along] of rows(both, 0.9)) assert.ok(near(Math.abs(along), 0.21));
  const seeds = both.getAttribute('carvingSeed');
  assert.notEqual(seeds.getX(0), seeds.getX(seeds.count - 1));
});

void test('sizes are in metres, also for a model that is stored in small units', (): void => {
  const strip: BufferGeometry = new BoxGeometry(42, 2, 8);
  layCarving(strip, 0.01);
  for (const [, , halfLong] of rows(strip, 0.9)) assert.ok(near(halfLong, 0.21));
});

void test('a round stud has no flat side to write on and glows as a whole', (): void => {
  const stud: BufferGeometry = new CylinderGeometry(0.05, 0.05, 0.02, 8);
  layCarving(stud, 1);
  for (const row of rows(stud, 0.9)) assert.deepEqual(row, [0, 0, 0, 0]);
});

void test('a second gate of the same model does not carve it again', (): void => {
  const strip: BufferGeometry = new BoxGeometry(0.42, 0.02, 0.08);
  layCarving(strip, 1);
  const kept = strip.getAttribute('carving');
  layCarving(strip, 1);
  assert.equal(strip.getAttribute('carving'), kept);
});

void test('the carving is written into the standard shader where three.js still has its marks', (): void => {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  climbingGlow(material, { uClimb: { value: 1 }, uClimbFeather: { value: 1 } }, CARVED_GLOW);
  assert.equal(material.customProgramCacheKey(), `marker-climb|${PLACE_CARVING.key}`);
  const shader: ShaderText = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
  CARVED_GLOW.apply(shader);
  assert.ok(shader.vertexShader.includes('vCarving = carving;'));
  const made: number = shader.fragmentShader.indexOf('vec2 carvedHere = carvedLight(');
  const used: number = shader.fragmentShader.indexOf('totalEmissiveRadiance *= carvedHere.x;');
  assert.ok(made > 0 && used > made);
  assert.deepEqual(unsafeGlsl(shader.fragmentShader), []);
});

void test('the plain climbing light has a separate shader cache key', (): void => {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  climbingGlow(material, { uClimb: { value: 1 }, uClimbFeather: { value: 1 } }, null);
  assert.equal(material.customProgramCacheKey(), 'marker-climb');
});
