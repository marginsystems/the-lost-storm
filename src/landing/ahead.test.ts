import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Ahead, AheadHurry } from './ahead.ts';
import { createAhead, gatePicture } from './ahead.ts';

function watched(thrifty: boolean): { readonly ahead: Ahead; readonly asked: AheadHurry[] } {
  const asked: AheadHurry[] = [];
  return { ahead: createAhead((hurry: AheadHurry): void => void asked.push(hurry), thrifty), asked };
}

void test('the gate is fetched once, quietly when the page has settled', (): void => {
  const { ahead, asked } = watched(false);
  ahead.settled();
  ahead.reached();
  ahead.settled();
  assert.deepEqual(asked, ['low']);
});

void test('a hand on the play button fetches it at once', (): void => {
  const { ahead, asked } = watched(false);
  ahead.reached();
  ahead.settled();
  assert.deepEqual(asked, ['high']);
});

void test('a visitor who saves data pays for it only when they reach for the play button', (): void => {
  const { ahead, asked } = watched(true);
  ahead.settled();
  assert.deepEqual(asked, []);
  ahead.reached();
  assert.deepEqual(asked, ['high']);
});

void test('a phone gets the tall picture and a desktop the wide one', (): void => {
  assert.match(gatePicture(390, 844), /\/tall\.webp$/);
  assert.match(gatePicture(1720, 967), /\/wide\.webp$/);
});
