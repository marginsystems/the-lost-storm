import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Group } from 'three';
import { Color, Mesh, ShaderMaterial } from 'three';
import { SURF, surfFront, surfStrength, surfWave } from './surf.ts';

interface Laid {
  readonly mesh: Mesh | Group;
  readonly tick: (t: number) => void;
}

function uniformOf(laid: Laid, name: string): number {
  assert.ok(laid.mesh instanceof Mesh && laid.mesh.material instanceof ShaderMaterial);
  return Number(laid.mesh.material.uniforms[name]?.value);
}

void test('a breaking wave is a thin foam crest with its swell and a dark trough behind it, and the floor inside it stays clear', (): void => {
  const laid: Laid[] = [];
  surfWave((mesh: Mesh | Group, _duration: number, tick: (t: number) => void): void => void laid.push({ mesh, tick }), 0, 0, 9.75, new Color(1, 1, 1), new Color(0.3, 0.6, 0.8), 0.6);
  assert.equal(laid.length, 3);
  for (const front of laid) {
    assert.equal(uniformOf(front, 'uFill'), 0);
    assert.ok(uniformOf(front, 'uWidth') < 1.2);
  }
  for (const front of laid) front.tick(0.5);
  const reach: number[] = laid.map((front: Laid): number => uniformOf(front, 'uFront'));
  assert.ok((reach[0] ?? 0) < (reach[1] ?? 0) && (reach[1] ?? 0) < (reach[2] ?? 0));
  assert.equal(uniformOf(laid[0] ?? { mesh: new Mesh(), tick: (): void => {} }, 'uShade'), 1);
  for (const at of [0, 1]) {
    for (const front of laid) front.tick(at);
    for (const front of laid) assert.ok(uniformOf(front, 'uStrength') < 1e-6);
  }
});

void test('the crest runs out fast and slows as it reaches its edge', (): void => {
  assert.ok(surfFront(0) > 0);
  assert.equal(surfFront(1), 1);
  assert.ok(surfFront(0.3) - surfFront(0.2) > surfFront(0.9) - surfFront(0.8));
});

void test('a small wave breaks softly and only a wide one breaks at full strength', (): void => {
  assert.equal(surfStrength(0.5), SURF.smallest);
  assert.ok(surfStrength(4) < 1);
  assert.equal(surfStrength(9.75), 1);
});
