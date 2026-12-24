import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderMaterial } from 'three';
import type { Embers } from './embers.ts';
import { createEmbers, EMBERS } from './embers.ts';

const SMALLEST_POINT_LIMIT: number = 255;

function material(embers: Embers): ShaderMaterial {
  const made: unknown = embers.points?.material;
  assert.ok(made instanceof ShaderMaterial);
  return made;
}

void test('an ember is measured against the picture it is drawn into, so a sharp screen shows it as large as a plain one', (): void => {
  const embers: Embers = createEmbers(1, (): number => 0.5);
  embers.fit(968);
  assert.equal(material(embers).uniforms['uHalfHeight']?.value, 484);
  embers.fit(1936);
  assert.equal(material(embers).uniforms['uHalfHeight']?.value, 968);
  assert.match(material(embers).vertexShader, /float focal = projectionMatrix\[1\]\[1\] \* uHalfHeight;/);
  embers.dispose();
});

void test('an ember is drawn along its flight and never as a round dot', (): void => {
  const embers: Embers = createEmbers(1, (): number => 0.5);
  assert.match(material(embers).fragmentShader, /clamp\(along, -vHalf, vHalf\)/);
  assert.match(material(embers).fragmentShader, /vCore \* mix\(0\.\d+, 1\.0, smoothstep/);
  embers.dispose();
});

void test('an ember right in front of the camera stays small enough for every graphics card to draw', (): void => {
  const widest: number = EMBERS.longest + 2 * EMBERS.mostCore * EMBERS.halo;
  assert.ok(widest <= SMALLEST_POINT_LIMIT, `${widest} pixels`);
});

void test('a zone with no embers can still be fitted to the picture', (): void => {
  const none: Embers = createEmbers(0);
  none.fit(1080);
  assert.equal(none.points, null);
});
