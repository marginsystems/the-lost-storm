import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { loadHints } from '../../sim/content/hints.ts';
import type { HintDef } from '../../sim/content/hints.ts';
import type { World } from '../../sim/world/types.ts';
import { worldIn } from '../../test/support.ts';
import { actionTable, resolveKeys } from '../settings/bindings.ts';
import type { Movement, Overrides, ResolvedKeys, SlotDefault } from '../settings/bindings.ts';
import { hintGlyph, hintWords } from './hint-glyph.ts';

const SLOTS: readonly SlotDefault[] = [
  { name: 'Skill 1', bindings: ['mouse_left'] },
  { name: 'Skill 2', bindings: ['mouse_right'] },
  { name: 'Skill 3', bindings: ['KeyQ'] },
];

function keysFor(movement: Movement = 'click', overrides: Overrides = {}): ResolvedKeys {
  return resolveKeys(actionTable(SLOTS, { flasks: 2, ladder: false }, movement), overrides);
}

const world: World = worldIn(loadContent(), 'hall_of_time', 1);

void test('a pointing hint draws the mouse on a desk and a finger on a phone', (): void => {
  assert.deepEqual(hintGlyph({ type: 'point' }, keysFor(), world, false), { kind: 'mouse', side: 'left', name: 'Click' });
  assert.deepEqual(hintGlyph({ type: 'point' }, keysFor(), world, true), { kind: 'tap', name: 'Tap' });
});

void test('a skill bound to the right mouse button draws that button, and one on a key draws the key', (): void => {
  assert.deepEqual(hintGlyph({ type: 'press', key: 'slot_2' }, keysFor(), world, false), { kind: 'mouse', side: 'right', name: 'RMB' });
  assert.deepEqual(hintGlyph({ type: 'press', key: 'slot_3' }, keysFor(), world, false), { kind: 'keys', caps: ['Q'], held: false, name: 'Q' });
});

void test('a changed key is the one that is drawn', (): void => {
  assert.deepEqual(hintGlyph({ type: 'press', key: 'inventory' }, keysFor('click', { inventory: ['KeyB'] }), world, false), { kind: 'keys', caps: ['B'], held: false, name: 'B' });
});

void test('walking draws the mouse, or the four keys when the keys move the hero', (): void => {
  assert.deepEqual(hintGlyph({ type: 'walk' }, keysFor('click'), world, false), { kind: 'mouse', side: 'left', name: 'Click' });
  assert.deepEqual(hintGlyph({ type: 'walk' }, keysFor('keys'), world, false), { kind: 'keys', caps: ['W', 'A', 'S', 'D'], held: false, name: 'W A S D' });
});

void test('the first lesson says to point only when the mouse moves the hero', (): void => {
  const move: HintDef | undefined = loadHints(world.content).hints.find((hint: HintDef): boolean => hint.input.type === 'walk');
  assert.ok(move !== undefined);
  assert.equal(hintWords(move, hintGlyph(move.input, keysFor('click'), world, false)), move.text);
  assert.equal(hintWords(move, hintGlyph(move.input, keysFor('keys'), world, false)), 'Walk');
});

void test('a held key says so, and a phone shows the button to touch', (): void => {
  const held = hintGlyph({ type: 'hold', key: 'names' }, keysFor(), world, false);
  assert.ok(held.kind === 'keys' && held.held);
  assert.equal(hintGlyph({ type: 'hold', key: 'names' }, keysFor(), world, true).kind, 'button');
});

void test('a hint with nothing to press draws nothing', (): void => {
  assert.deepEqual(hintGlyph({ type: 'none' }, keysFor(), world, false), { kind: 'none' });
});
