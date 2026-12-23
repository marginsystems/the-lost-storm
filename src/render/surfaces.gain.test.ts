import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Material } from 'three';
import { Color, MeshStandardMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { dressedProp } from './surfaces.ts';
import type { PropDressing } from './surfaces.ts';

const content: Content = loadContent();
const PLAIN: PropDressing = { wet: 0.6, ground: 0 };
const GAIN: number = 1.7;

function worn(source: MeshStandardMaterial, dressing: PropDressing): MeshStandardMaterial {
  const made: Material = dressedProp(content, {}, source, dressing);
  if (!(made instanceof MeshStandardMaterial)) throw new Error('no standard material');
  return made;
}

void test('a dressing with a gain brightens a prop without touching the look other props share', (): void => {
  const source: MeshStandardMaterial = new MeshStandardMaterial({ color: new Color(0.2, 0.3, 0.4) });
  const plain: MeshStandardMaterial = worn(source, PLAIN);
  const bright: MeshStandardMaterial = worn(source, { ...PLAIN, gain: GAIN });
  assert.notEqual(plain, bright);
  assert.deepEqual(plain.color.toArray(), source.color.toArray());
  assert.deepEqual(bright.color.toArray(), source.color.clone().multiplyScalar(GAIN).toArray());
});

void test('two props with the same gain share one material, and a gain of one is the plain look', (): void => {
  const source: MeshStandardMaterial = new MeshStandardMaterial();
  assert.equal(worn(source, { ...PLAIN, gain: GAIN }), worn(source, { ...PLAIN, gain: GAIN }));
  assert.equal(worn(source, { ...PLAIN, gain: 1 }), worn(source, PLAIN));
});
