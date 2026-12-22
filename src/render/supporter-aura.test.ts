import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { createSupporterAuras, SUPPORTER_AURA } from './supporter-aura.ts';
import type { AuraBearer, SupporterAuras } from './supporter-aura.ts';

const STEP: number = 1 / 30;

function bearer(id: string, x: number): AuraBearer {
  return { id, x, y: 0, z: 0 };
}

function crowd(name: string): readonly AuraBearer[] {
  return Array.from({ length: SUPPORTER_AURA.most }, (_: unknown, at: number): AuraBearer => bearer(`${name}${String(at)}`, at));
}

function run(auras: SupporterAuras, seconds: number, bearers: readonly AuraBearer[], still: boolean = false): void {
  for (let time: number = 0; time < seconds; time += STEP) auras.update(STEP, bearers, still);
}

void test('an aura fades away after its bearer leaves instead of vanishing in one frame', (): void => {
  const parent: Group = new Group();
  const auras: SupporterAuras = createSupporterAuras(parent, (): number => 0.5);
  run(auras, 1, [bearer('wren', 2)]);
  assert.equal(auras.count(), 1);
  auras.update(STEP, [], false);
  assert.equal(auras.count(), 1);
  run(auras, 4, []);
  assert.equal(auras.count(), 0);
  assert.equal(parent.children.length, 0);
});

void test('a full Hideout shows no more auras than the limit', (): void => {
  const auras: SupporterAuras = createSupporterAuras(new Group(), (): number => 0.5);
  run(auras, 0.1, Array.from({ length: SUPPORTER_AURA.most + 6 }, (_: unknown, at: number): AuraBearer => bearer(`p${String(at)}`, at)));
  assert.equal(auras.count(), SUPPORTER_AURA.most);
});

void test('auras still fading count against the limit, and newcomers take the places they free', (): void => {
  const auras: SupporterAuras = createSupporterAuras(new Group(), (): number => 0.5);
  run(auras, 1, crowd('first'));
  auras.update(STEP, crowd('second'), false);
  assert.equal(auras.count(), SUPPORTER_AURA.most);
  run(auras, 4, crowd('second'));
  assert.equal(auras.count(), SUPPORTER_AURA.most);
  auras.update(STEP, crowd('first'), false);
  assert.equal(auras.count(), SUPPORTER_AURA.most);
});

void test('reduced motion throws no lightning around the body', (): void => {
  const parent: Group = new Group();
  const auras: SupporterAuras = createSupporterAuras(parent, (): number => 0.5);
  let most: number = 0;
  for (let time: number = 0; time < 6; time += STEP) {
    auras.update(STEP, [bearer('wren', 0)], true);
    most = Math.max(most, parent.children.length);
  }
  assert.equal(most, 2);
});

void test('with full motion an arc comes and goes, and clearing leaves the scene empty', (): void => {
  const parent: Group = new Group();
  const auras: SupporterAuras = createSupporterAuras(parent, (): number => 0.5);
  const counts: Set<number> = new Set<number>();
  for (let time: number = 0; time < 6; time += STEP) {
    auras.update(STEP, [bearer('wren', 0)], false);
    counts.add(parent.children.length);
  }
  assert.deepEqual([...counts].toSorted((one: number, other: number): number => one - other), [2, 3]);
  auras.clear();
  assert.equal(parent.children.length, 0);
});
