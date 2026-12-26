import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tailor, type Thread } from './traveller-tailoring.ts';

function sample(height: number): Thread {
  const p: Thread = { r: 30, g: 66, b: 35, rough: 1, metal: 0, relief: 0 };
  tailor(p, 'Traveller_Body', 100, height, 70, 0.25, 0.5);
  return p;
}

void test('the storm coat keeps woven panels dielectric and gives its raised piping a distinct finish', (): void => {
  const welt: Thread = sample(1372);
  const cloth: Thread = sample(1391);
  assert.equal(cloth.metal, 0);
  assert.ok(welt.metal > cloth.metal);
  assert.ok(welt.rough < cloth.rough);
  assert.ok(welt.r > cloth.r && cloth.b > cloth.r);
  assert.ok(welt.relief > cloth.relief);
});
