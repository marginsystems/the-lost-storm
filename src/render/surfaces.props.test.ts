import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Material } from 'three';
import { MeshStandardMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, PropDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { lookOf } from './prop-surface.ts';
import type { PropDressing } from './surfaces.ts';
import { dressedProp, dressingFor } from './surfaces.ts';

const content: Content = loadContent();
const ZONE: PropDressing = { wet: 0.6, ground: 0 };

function worn(source: MeshStandardMaterial, dressing: PropDressing): MeshStandardMaterial {
  const made: Material = dressedProp(content, {}, source, dressing);
  if (!(made instanceof MeshStandardMaterial)) throw new Error('no standard material');
  return made;
}

void test('a prop with no gain and no sink wears the dressing of its zone as it is', (): void => {
  assert.equal(dressingFor(ZONE, undefined), ZONE);
  assert.equal(dressingFor(ZONE, {}), ZONE);
  assert.equal(dressingFor(ZONE, must(content.props.get('cave_rock_chunk_a'), 'cave_rock_chunk_a')), ZONE);
});

void test('the gain of a prop comes on top of the gain of its place, and its sink reaches the shader look', (): void => {
  assert.deepEqual(dressingFor({ ...ZONE, gain: 2 }, { gain: 1.5 }), { ...ZONE, gain: 3 });
  const source: MeshStandardMaterial = new MeshStandardMaterial();
  const near: PropDef = must(content.props.get('cave_stalagmite_near'), 'cave_stalagmite_near');
  const dressed: MeshStandardMaterial = worn(source, dressingFor(ZONE, near));
  assert.equal(must(lookOf(dressed), 'look').sink, near.sink);
  assert.equal(dressed.color.r, source.color.r * must(near.gain, 'gain'));
  assert.notEqual(dressed, worn(source, ZONE));
  assert.equal(lookOf(worn(source, ZONE))?.sink, undefined);
});

void test('two depths make two materials, and one depth is shared', (): void => {
  const source: MeshStandardMaterial = new MeshStandardMaterial();
  assert.equal(worn(source, dressingFor(ZONE, { sink: 1 })), worn(source, dressingFor(ZONE, { sink: 1 })));
  assert.notEqual(worn(source, dressingFor(ZONE, { sink: 1 })), worn(source, dressingFor(ZONE, { sink: 2 })));
});
