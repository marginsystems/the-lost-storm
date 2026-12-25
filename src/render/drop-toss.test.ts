import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, type Object3D } from 'three';
import type { GroundItem, ItemInstance } from '../../sim/world/types.ts';
import { createDropTosses, DROP_TOSS, type DropTosses, ownAge, waitsToFly } from './drop-toss.ts';
import { TOSS } from './loot-toss.ts';

const STEP: number = 1 / 60;

interface Lying extends GroundItem {
  age: number;
}

function item(id: number, age: number = 0, find: string | null = null): Lying {
  const made: ItemInstance = { uid: id, base: 'saltworn_shirt', rarity: 'common', level: 1, affixes: [], ledger: null };
  return { id, pos: { x: 1, z: 0 }, from: { x: 0, z: 0 }, content: { kind: 'item', item: made }, find, age, kept: false };
}

function coins(id: number): Lying {
  return { id, pos: { x: 1, z: 0 }, from: { x: 0, z: 0 }, content: { kind: 'gold', amount: 5 }, find: null, age: 0, kept: false };
}

const never = (): boolean => false;
const always = (): boolean => true;

async function settled(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

void test('a drop stays in the body until its model can be drawn, then flies its whole arc', (): void => {
  const tosses: DropTosses = createDropTosses(null);
  const shirt: Lying = item(1);
  for (let frame: number = 0; frame < 20; frame += 1) {
    assert.equal(tosses.out(shirt, never), false);
    assert.equal(tosses.age(shirt), 0);
    shirt.age += STEP;
  }
  assert.equal(tosses.out(shirt, always), true);
  assert.equal(tosses.age(shirt), 0);
  shirt.age += STEP;
  assert.equal(tosses.out(shirt, never), true);
  assert.ok(Math.abs(tosses.age(shirt) - STEP) < 1e-9);
});

void test('an item thrown back at the hero with a full bag flies at once, however long it once waited', (): void => {
  const tosses: DropTosses = createDropTosses(null);
  const shirt: Lying = item(1);
  tosses.out(shirt, never);
  shirt.age = 0.5;
  assert.equal(tosses.out(shirt, always), true);
  shirt.age = 4;
  assert.equal(tosses.out(shirt, always), true);
  assert.equal(tosses.age(shirt), 3.5);
  shirt.age = 0;
  assert.equal(tosses.out(shirt, always), true);
  assert.equal(tosses.age(shirt), 0);
  shirt.age = STEP;
  assert.equal(tosses.out(shirt, always), true);
  assert.equal(tosses.age(shirt), STEP);
});

void test('a drop is unseen from the kill until it leaves the body, and what already lies there is seen', (): void => {
  const tosses: DropTosses = createDropTosses(null);
  const shirt: Lying = item(1);
  assert.deepEqual([shirt, coins(2), item(3, 40)].map(tosses.unseen), [true, false, false]);
  tosses.out(shirt, never);
  assert.equal(tosses.unseen(shirt), true);
  shirt.age = STEP;
  tosses.out(shirt, always);
  assert.equal(tosses.unseen(shirt), false);
});

void test('the frame of the drop does no work on the model', (): void => {
  const tosses: DropTosses = createDropTosses(null);
  let asked: number = 0;
  const ready = (): boolean => {
    asked += 1;
    return true;
  };
  const shirt: Lying = item(1);
  assert.equal(tosses.out(shirt, ready), false);
  assert.equal(asked, 0);
  assert.equal(tosses.out(shirt, ready), true);
  assert.equal(asked, 1);
});

void test('a drop whose model never gets ready is shown all the same after a moment', (): void => {
  const tosses: DropTosses = createDropTosses(null);
  const shirt: Lying = item(1);
  assert.equal(tosses.out(shirt, never), false);
  shirt.age = DROP_TOSS.longestHold - STEP;
  assert.equal(tosses.out(shirt, never), false);
  shirt.age = DROP_TOSS.longestHold;
  assert.equal(tosses.out(shirt, never), true);
  assert.equal(tosses.age(shirt), 0);
});

void test('a drop that left the body without its model stays bare until the model can be drawn, and never for good', (): void => {
  const tosses: DropTosses = createDropTosses(null);
  const [shirt, boots]: readonly [Lying, Lying] = [item(1), item(2)];
  const at = (age: number, ready: () => boolean): readonly boolean[] => {
    shirt.age = age;
    boots.age = age;
    tosses.out(shirt, ready);
    tosses.out(boots, never);
    return [tosses.bare(shirt), tosses.bare(boots)];
  };
  assert.deepEqual(at(0, never), [true, true]);
  assert.deepEqual(at(DROP_TOSS.longestHold, never), [true, true]);
  assert.deepEqual([tosses.unseen(shirt), tosses.unseen(boots)], [false, false]);
  assert.deepEqual(at(2, always), [false, true]);
  assert.deepEqual(at(DROP_TOSS.longestBare, never), [false, false]);
  const old: Lying = item(3, 40);
  tosses.out(old, never);
  assert.equal(tosses.bare(old), false);
});

void test('coins, story finds and what already lies on the ground never wait', (): void => {
  assert.deepEqual([coins(1), item(2, 0, 'blade'), item(3, TOSS.flight), item(4)].map(waitsToFly), [false, false, false, true]);
  const tosses: DropTosses = createDropTosses(null);
  const old: Lying = item(3, 40);
  assert.equal(tosses.out(old, never), true);
  assert.equal(tosses.age(old), ownAge(old));
});

void test('a model is prepared once, and a preparation that fails holds nothing back', async (): Promise<void> => {
  const compiled: Object3D[] = [];
  const ends: (() => void)[] = [];
  const tosses: DropTosses = createDropTosses((model: Object3D): Promise<void> => {
    compiled.push(model);
    return new Promise<void>((resolve: () => void, reject: (reason: Error) => void): void => {
      ends.push(compiled.length === 1 ? resolve : (): void => reject(new Error('lost')));
    });
  });
  const [shirt, boots]: readonly [Group, Group] = [new Group(), new Group()];
  assert.deepEqual([tosses.prepared(shirt), tosses.prepared(shirt), tosses.prepared(boots)], [false, false, false]);
  assert.deepEqual(compiled, [shirt, boots]);
  ends[0]?.();
  await settled();
  assert.deepEqual([tosses.prepared(shirt), tosses.prepared(boots)], [true, false]);
  ends[1]?.();
  await settled();
  assert.equal(tosses.prepared(boots), true);
  tosses.forgetPrepared();
  assert.equal(tosses.prepared(shirt), false);
  assert.equal(compiled.length, 3);
});

void test('a drop that was picked up is forgotten', (): void => {
  const tosses: DropTosses = createDropTosses(null);
  const shirt: Lying = item(1);
  tosses.out(shirt, never);
  tosses.keep(new Set<number>([1]));
  assert.equal(tosses.age(shirt), 0);
  tosses.keep(new Set<number>());
  shirt.age = 3;
  assert.equal(tosses.age(shirt), 3);
});
