import assert from 'node:assert/strict';
import { test } from 'node:test';
import { modelFile, originalOf, PHONE_COPIED, PHONE_MODELS, phoneCopyOf } from './phone-models.ts';
import { modelFile as offlineFile } from './phone-models-offline.ts';
import { QUALITY_TIERS } from './quality.ts';

const MAN: string = 'models/characters/man.glb';
const LANTERN: string = 'models/cave/lantern.glb';

void test('a phone asks for the small copy of a heavy model and a computer for the original', (): void => {
  assert.equal(modelFile(MAN, QUALITY_TIERS.mobile.maxModelTextureSize), 'models/phone/characters/man.glb');
  assert.equal(modelFile(MAN, QUALITY_TIERS.desktop.maxModelTextureSize), MAN);
});

void test('a tier that shows larger pictures than a copy holds loads the original', (): void => {
  assert.equal(modelFile(MAN, PHONE_MODELS.longestEdge), phoneCopyOf(MAN));
  assert.equal(modelFile(MAN, PHONE_MODELS.longestEdge * 2), MAN);
});

void test('a model without a copy is loaded as it is', (): void => {
  assert.equal(PHONE_COPIED.includes(LANTERN), false);
  assert.equal(modelFile(LANTERN, PHONE_MODELS.longestEdge), LANTERN);
});

void test('a copy knows its original, and any other path is its own', (): void => {
  for (const path of PHONE_COPIED) assert.equal(originalOf(phoneCopyOf(path)), path);
  assert.equal(originalOf(LANTERN), LANTERN);
});

void test('the page that opens from a folder carries no copies and never asks for one', (): void => {
  for (const path of PHONE_COPIED) assert.equal(offlineFile(path), path);
});
