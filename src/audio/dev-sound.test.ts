import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audibleAssetBase, soundAllowed } from './dev-sound.ts';

void test('a production build plays sound unless muted at launch', (): void => {
  assert.equal(soundAllowed(false, ''), true);
  assert.equal(audibleAssetBase('https://example.com', false, '?quality=desktop&mute=1'), null);
  assert.equal(soundAllowed(false, '?sound=0'), true);
});

void test('a dev build is silent unless the page asks for sound=1', (): void => {
  assert.equal(soundAllowed(true, ''), false);
  assert.equal(soundAllowed(true, '?watch=1'), false);
  assert.equal(soundAllowed(true, '?sound=0'), false);
  assert.equal(soundAllowed(true, '?sound=true'), false);
  assert.equal(soundAllowed(true, '?sound=1'), true);
  assert.equal(soundAllowed(true, '?watch=1&sound=1'), true);
});

void test('a silent dev build hands the audio system no asset base', (): void => {
  assert.equal(audibleAssetBase('http://localhost:5210/', true, ''), null);
  assert.equal(audibleAssetBase('http://localhost:5210/', true, '?sound=1'), 'http://localhost:5210/');
  assert.equal(audibleAssetBase('http://localhost:5210/', false, ''), 'http://localhost:5210/');
});
