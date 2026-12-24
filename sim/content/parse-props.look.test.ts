import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prop } from './parse-props.ts';
import type { PropDef } from './prop-types.ts';

const STONE: Readonly<Record<string, unknown>> = { id: 'stone', model: 'models/stone.glb', scale: 1, blockRadius: 0, light: null };

void test('a prop may say how bright its stone is and how deep its foot breaks up', (): void => {
  const def: PropDef = prop({ ...STONE, gain: 4.5, sink: 2.6 }, 'props.stone');
  assert.equal(def.gain, 4.5);
  assert.equal(def.sink, 2.6);
});

void test('a prop that says neither carries neither', (): void => {
  const def: PropDef = prop(STONE, 'props.stone');
  assert.equal('gain' in def, false);
  assert.equal('sink' in def, false);
});

void test('a gain or a depth of zero, below zero or in words is refused', (): void => {
  for (const wrong of [0, -1, 'deep', null]) {
    assert.throws((): unknown => prop({ ...STONE, gain: wrong }, 'props.stone'), /gain/);
    assert.throws((): unknown => prop({ ...STONE, sink: wrong }, 'props.stone'), /sink/);
  }
});
