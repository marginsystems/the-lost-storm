import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import type { HitBurst } from './hit-burst.ts';
import { createHitBurst, heightInAir, HIT_BURST, hitBurstKeeper, landsAfter } from './hit-burst.ts';
import type { Contact, Mote } from './hit-matter.ts';
import { motesOf } from './hit-matter.ts';

const HIT: Contact = { x: 2, z: 3, dirX: 0, dirZ: 1, material: 'flesh', weight: 0, crit: false, tint: 0xffffff };

function burst(): HitBurst {
  return createHitBurst(new Group(), (): number => 0.5);
}

function longLived(mote: Mote): Mote {
  return { ...mote, life: 2 };
}

void test('nothing is drawn until something is hit, and nothing after it has settled', (): void => {
  const hits: HitBurst = burst();
  assert.equal(hits.mesh.visible, false);
  hits.strike(HIT, 1);
  assert.equal(hits.mesh.visible, true);
  hits.update(0.1);
  assert.equal(hits.mesh.visible, true);
  hits.update(0.6);
  assert.equal(hits.mesh.visible, false);
});

void test('a crowd of hits stays inside one draw of a fixed size', (): void => {
  const hits: HitBurst = burst();
  for (let index: number = 0; index < 100; index += 1) hits.strike({ ...HIT, weight: 1, crit: true }, 1);
  assert.equal(hits.mesh.geometry.instanceCount, HIT_BURST.capacity);
  hits.update(1);
  assert.equal(hits.mesh.visible, false);
});

void test('a crowd of hits never takes a piece out of the air before it has landed', (): void => {
  const hits: HitBurst = burst();
  const heavy: Contact = { ...HIT, material: 'armour', weight: 1, crit: true };
  const born = hits.mesh.geometry.getAttribute('iLook');
  const from = hits.mesh.geometry.getAttribute('iFrom');
  hits.strike(heavy, 1);
  const first: readonly number[] = Array.from({ length: HIT_BURST.capacity }, (_: unknown, index: number): number => index).filter((index: number): boolean => born.getY(index) > 0);
  assert.ok(first.length > 20 && first.length < HIT_BURST.capacity / 4);
  hits.update(0.02);
  for (let index: number = 0; index < 100; index += 1) hits.strike({ ...heavy, x: 50 }, 1);
  for (const index of first) assert.ok(from.getX(index) < 10, `piece ${index} was taken`);
  hits.update(1);
  hits.strike({ ...heavy, x: 90 }, 1);
  assert.ok(Array.from({ length: HIT_BURST.capacity }, (_: unknown, index: number): number => from.getX(index)).some((x: number): boolean => x > 80));
});

void test('a thrown piece knows when it touches the floor, so its bounce starts there and not from a fall that never ends', (): void => {
  const landing: Mote[] = [0.1, 0.5, 0.9].flatMap((roll: number): Mote[] => motesOf({ ...HIT, material: 'armour', weight: 1 }, 1, (): number => roll)).filter((mote: Mote): boolean => mote.kind === 'streak').map(longLived);
  assert.ok(landing.length > 10);
  for (const mote of landing) {
    const lands: number = landsAfter(mote);
    assert.ok(lands > 0 && lands < mote.life);
    assert.ok(Math.abs(heightInAir(mote, lands) - HIT_BURST.floorGap) < 1e-3, `it is at ${heightInAir(mote, lands)} m when it lands`);
  }
  const brief: Mote | undefined = landing[0];
  assert.ok(brief !== undefined);
  assert.equal(landsAfter({ ...brief, y: 5, life: 0.1 }), 0.1);
  assert.ok(landsAfter({ ...brief, y: 0, vy: 0 }) < 1e-3);
});

void test('every piece carries its own landing moment to the shader', (): void => {
  const hits: HitBurst = burst();
  hits.strike({ ...HIT, material: 'armour', weight: 1 }, 1);
  const speed = hits.mesh.geometry.getAttribute('iVelocity');
  const look = hits.mesh.geometry.getAttribute('iLook');
  for (let index: number = 0; index < HIT_BURST.capacity; index += 1) assert.ok(speed.getW(index) <= look.getY(index));
  assert.ok(Array.from({ length: HIT_BURST.capacity }, (_: unknown, index: number): number => speed.getW(index)).some((lands: number): boolean => lands > 0));
});

void test('clearing the air takes every mote with it', (): void => {
  const hits: HitBurst = burst();
  hits.strike(HIT, 1);
  hits.update(0.05);
  hits.clear();
  assert.equal(hits.mesh.visible, false);
  assert.equal(hits.mesh.material.uniforms['uTime']?.value, 0);
  const life = hits.mesh.geometry.getAttribute('iLook');
  for (let index: number = 0; index < HIT_BURST.capacity; index += 1) assert.equal(life.getY(index), 0);
});

void test('the clock starts over only while nothing is in the air', (): void => {
  const hits: HitBurst = burst();
  hits.strike(HIT, 1);
  hits.update(HIT_BURST.rewindAfter + 1);
  assert.equal(hits.mesh.material.uniforms['uTime']?.value, 0);
});

void test('the warm-up keeper shares the shader of the real one', (): void => {
  const keeper = hitBurstKeeper();
  assert.ok(!Array.isArray(keeper.material));
  assert.equal(keeper.material.customProgramCacheKey(), burst().mesh.material.customProgramCacheKey());
});
