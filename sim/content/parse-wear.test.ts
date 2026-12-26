import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { wearLayers } from '../wear.ts';
import { RAW_CONTENT } from './content.ts';
import { contentProblems, parseContent } from './parse.ts';
import { items } from './read.ts';
import type { Content, WearableDef } from './types.ts';

const PANEL = { frame: 'man', model: 'models/wear/{frame}/guard.glb', pieces: ['Guard'] } as const;

function coatWith(overlay: unknown, frames: readonly string[] = ['man', 'woman']): Content {
  const coat = { id: 'test_coat', model: 'models/wear/{frame}/coat.glb', pieces: ['Body', 'Cap'], region: 'chest', tint: '#ffffff', hides: [], overlay, frames };
  return parseContent({ ...RAW_CONTENT, wearables: [...items(RAW_CONTENT.wearables, 'wearables'), coat] });
}

void test('an added guard without replacements keeps the coat intact and resolves its frame', (): void => {
  const coat: WearableDef = must(coatWith(PANEL).wearables.get('test_coat'), 'coat');
  assert.deepEqual(wearLayers(coat, 'man'), [
    { model: 'models/wear/man/coat.glb', pieces: ['Body', 'Cap'] },
    { model: 'models/wear/man/guard.glb', pieces: ['Guard'] },
  ]);
  assert.deepEqual(wearLayers(coat, 'woman'), [{ model: 'models/wear/woman/coat.glb', pieces: ['Body', 'Cap'] }]);
});

void test('a guard in the same file as the coat joins its selection without duplicating the load', (): void => {
  const coat: WearableDef = must(coatWith({ ...PANEL, model: 'models/wear/man/coat.glb', replaces: ['Cap'] }).wearables.get('test_coat'), 'coat');
  assert.deepEqual(wearLayers(coat, 'man'), [{ model: 'models/wear/man/coat.glb', pieces: ['Body', 'Guard'] }]);
});

void test('overlays must name real frames the underlying garment fits', (): void => {
  assert.ok(contentProblems(coatWith({ ...PANEL, frame: 'missing' })).includes('wearable test_coat has an overlay for unavailable frame missing'));
  assert.ok(contentProblems(coatWith(PANEL, ['woman'])).includes('wearable test_coat has an overlay for unavailable frame man'));
});

void test('an overlay selects named pieces once and cannot erase the entire garment', (): void => {
  for (const pieces of [[], [' '], ['Guard', 'Guard']]) assert.throws((): Content => coatWith({ ...PANEL, pieces }), /overlay\.pieces/);
  for (const replaces of [['Missing'], ['Cap', 'Cap'], ['Body', 'Cap']]) assert.throws((): Content => coatWith({ ...PANEL, replaces }), /overlay\.replaces/);
  assert.throws((): Content => coatWith({ ...PANEL, model: '' }), /overlay\.model/);
});
