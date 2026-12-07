import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_APPEARANCE, readAppearance } from './appearance.ts';
import { MAGE_LOOKS, mageLook, stepMageLook, type MageLookId } from './mage-looks.ts';

void test('the Mage lineup wraps in both directions and uses a stable default', (): void => {
  assert.equal(mageLook().id, 'ember');
  assert.equal(stepMageLook(undefined, -1), 'obsidian');
  assert.equal(stepMageLook('obsidian', 1), 'ember');
  let current: MageLookId = MAGE_LOOKS[0].id;
  const visited: string[] = [current];
  for (const look of MAGE_LOOKS.slice(1)) {
    current = stepMageLook(current, 1);
    assert.equal(current, look.id);
    visited.push(current);
  }
  assert.equal(new Set(visited).size, MAGE_LOOKS.length);
  assert.equal(stepMageLook(current, 1), 'ember');
});

void test('saved Mage looks are validated and motion remains an explicit opt in', (): void => {
  assert.deepEqual(readAppearance(DEFAULT_APPEARANCE, 'woman'), DEFAULT_APPEARANCE);
  assert.deepEqual(readAppearance({ ...DEFAULT_APPEARANCE, mageLook: 'ember' }, 'woman'), {
    ...DEFAULT_APPEARANCE, mageLook: 'ember',
  });
  assert.deepEqual(readAppearance({ ...DEFAULT_APPEARANCE, mageMotion: true }, 'woman'), DEFAULT_APPEARANCE);
  assert.deepEqual(readAppearance({ ...DEFAULT_APPEARANCE, mageLook: 'tideglass', mageMotion: true }, 'woman'), {
    ...DEFAULT_APPEARANCE, mageLook: 'tideglass', mageMotion: true,
  });
  assert.deepEqual(readAppearance({ ...DEFAULT_APPEARANCE, mageLook: 'unknown', mageMotion: 'true' }, 'woman'), DEFAULT_APPEARANCE);
  assert.deepEqual(readAppearance({ ...DEFAULT_APPEARANCE, mageLook: 'tideglass', mageMotion: true }, 'man'), DEFAULT_APPEARANCE);
});
