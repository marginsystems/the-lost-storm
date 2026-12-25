import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GroundItem, ItemInstance, WorldEvent } from '../sim/world/types.ts';
import { createDropCues, type DropCues } from './drop-cues.ts';

type DropEvent = Extract<WorldEvent, { type: 'drop' }>;

interface Bench {
  readonly cues: DropCues;
  readonly hidden: Set<number>;
  readonly ground: GroundItem[];
}

function bench(...drops: readonly DropEvent[]): Bench {
  const hidden: Set<number> = new Set<number>();
  const ground: GroundItem[] = drops.map((event: DropEvent): GroundItem => event.ground);
  return { cues: createDropCues((lying: GroundItem): boolean => hidden.has(lying.id), (): readonly GroundItem[] => ground), hidden, ground };
}

function drop(id: number): DropEvent {
  const item: ItemInstance = { uid: id, base: 'saltworn_shirt', rarity: 'common', level: 1, affixes: [], ledger: null };
  return { type: 'drop', ground: { id, pos: { x: 1, z: 0 }, from: { x: 0, z: 0 }, content: { kind: 'item', item }, find: null, age: 0, kept: false } };
}

const CHANGED: WorldEvent = { type: 'character_changed' };

void test('the sound of a drop waits until the item leaves the body, and everything else is heard at once', (): void => {
  const shirt: DropEvent = drop(1);
  const { cues, hidden } = bench(shirt);
  hidden.add(1);
  assert.deepEqual(cues.heard([shirt, CHANGED]), [CHANGED]);
  assert.deepEqual(cues.heard([]), []);
  hidden.delete(1);
  assert.deepEqual(cues.heard([CHANGED]), [shirt, CHANGED]);
  assert.deepEqual(cues.heard([]), []);
});

void test('in a slow moment or behind the pause menu the sound never runs ahead of an item that is still hidden', (): void => {
  const shirt: DropEvent = drop(1);
  const { cues, hidden } = bench(shirt);
  hidden.add(1);
  cues.heard([shirt]);
  const early: readonly WorldEvent[] = Array.from({ length: 600 }).flatMap((): readonly WorldEvent[] => cues.heard([]));
  assert.deepEqual(early, []);
  hidden.delete(1);
  assert.deepEqual(cues.heard([]), [shirt]);
});

void test('a drop that is in sight from its first frame is heard in that frame', (): void => {
  const coins: DropEvent = drop(2);
  const { cues } = bench(coins);
  assert.deepEqual(cues.heard([coins]), [coins]);
});

void test('a drop that is gone before it came in sight stays silent, taken up at once, a little later or left behind on the way to another area', (): void => {
  const [shirt, boots]: readonly [DropEvent, DropEvent] = [drop(1), drop(2)];
  const { cues, hidden, ground } = bench(shirt, boots);
  hidden.add(1).add(2);
  assert.deepEqual(cues.heard([shirt, boots]), []);
  ground.shift();
  assert.deepEqual(cues.heard([]), []);
  hidden.delete(1);
  hidden.delete(2);
  assert.deepEqual(cues.heard([]), [boots]);
  ground.length = 0;
  assert.deepEqual(cues.heard([shirt, CHANGED]), [CHANGED]);
});

void test('what still waits is forgotten when the scene starts anew', (): void => {
  const shirt: DropEvent = drop(1);
  const { cues, hidden } = bench(shirt);
  hidden.add(1);
  cues.heard([shirt]);
  cues.clear();
  hidden.delete(1);
  assert.deepEqual(cues.heard([]), []);
});
