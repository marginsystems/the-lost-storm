import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prop } from './parse-props.ts';

const BED: Readonly<Record<string, unknown>> = { id: 'bed', model: 'models/bed.glb', scale: 1, blockRadius: 0, solid: false, shadow: false, light: null, groundPatch: true };

void test('a ground patch is read, and a prop that does not name one has none', () => {
  assert.equal(prop(BED, 'props.bed').groundPatch, true);
  assert.equal(prop({ ...BED, groundPatch: undefined }, 'props.bed').groundPatch, undefined);
});

void test('a ground patch that blocks, casts a shadow or carries a tint is refused', () => {
  for (const wrong of [{ solid: null }, { blockRadius: 1 }, { shadow: true }, { tint: '#ffffff' }, { occluder: true }, { float: true }]) assert.throws(() => prop({ ...BED, ...wrong }, 'props.bed'), /groundPatch|props\.bed/);
});
