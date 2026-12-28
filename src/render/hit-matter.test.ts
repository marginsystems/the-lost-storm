import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BODY_MATERIALS } from '../../sim/content/monster-types.ts';
import type { BodyMaterial } from '../../sim/content/types.ts';
import type { Contact, Mote } from './hit-matter.ts';
import { HIT_MATTER, motesOf } from './hit-matter.ts';

const HALF = (): number => 0.5;

function hit(material: BodyMaterial, change: Partial<Contact> = {}): Mote[] {
  return motesOf({ x: 4, z: 7, dirX: 0, dirZ: 1, material, weight: 0, crit: false, tint: 0xd6ecff, ...change }, 1, HALF);
}

function rolls(): () => number {
  let at: number = 0;
  return (): number => {
    at = (at + 0.618034) % 1;
    return at;
  };
}

function sparks(material: BodyMaterial): number {
  return hit(material).filter((mote: Mote): boolean => mote.kind === 'streak' && mote.cover === 0).length;
}

function fastest(motes: readonly Mote[]): number {
  return Math.max(...motes.map((mote: Mote): number => Math.hypot(mote.vx, mote.vz)));
}

void test('the flash and both showers start together on steel even on a large armoured target', (): void => {
  const contact = { x: 4.3, y: 0.88, z: 7.6 };
  const motes = hit('armour', { contact, girth: 0.7 });
  assert.ok(motes.length > 2);
  for (const mote of motes) assert.deepEqual([mote.x, mote.y, mote.z], [contact.x, contact.y, contact.z]);
});

void test('every kind of body answers a hit with one flash and matter of its own colour', (): void => {
  const looks: Set<string> = new Set<string>();
  for (const material of BODY_MATERIALS) {
    const motes: Mote[] = hit(material);
    assert.equal(motes.filter((mote: Mote): boolean => mote.kind === 'flash').length, 1, material);
    const matter: Mote[] = motes.filter((mote: Mote): boolean => mote.cover > 0);
    assert.ok(matter.length > 0, `${material} sheds nothing solid`);
    looks.add(matter.map((mote: Mote): string => mote.color.toString(16)).join());
  }
  assert.equal(looks.size, BODY_MATERIALS.length);
});

void test('the steel impact leaves room to see the blade between the sparks', (): void => {
  const plate = hit('armour')[0];
  const body = hit('flesh')[0];
  assert.ok(plate !== undefined && body !== undefined);
  assert.ok(plate.size > 0 && plate.size < body.size);
  assert.ok(plate.glow > 0 && plate.glow < body.glow);
  assert.equal(plate.life, body.life);
});

void test('armour throws the most sparks', (): void => {
  for (const material of BODY_MATERIALS) if (material !== 'armour') assert.ok(sparks('armour') > sparks(material) * 2, material);
});

void test('a heavy hit sheds more, faster, and flashes bigger than a light one, and a critical hit more again', (): void => {
  for (const material of BODY_MATERIALS) {
    const light: Mote[] = hit(material);
    const heavy: Mote[] = hit(material, { weight: 1 });
    const crit: Mote[] = hit(material, { weight: 1, crit: true });
    assert.ok(heavy.length > light.length && crit.length > heavy.length, material);
    assert.ok(fastest(heavy) > fastest(light), material);
    assert.ok((heavy[0]?.size ?? 0) > (light[0]?.size ?? 0) * 1.4, material);
    assert.ok((crit[0]?.size ?? 0) > (heavy[0]?.size ?? 0), material);
  }
});

void test('matter flies the way the blow went, from the struck side of the body', (): void => {
  for (const mote of motesOf({ x: 0, z: 0, dirX: 1, dirZ: 0, material: 'bone', weight: 0.5, crit: false, tint: 0xffffff }, 1, rolls())) {
    if (mote.kind === 'flash') continue;
    assert.ok(mote.vx > 0, `${mote.vx}`);
    assert.ok(mote.x < 0, `${mote.x}`);
    assert.ok(Math.abs(mote.y - HIT_MATTER.height) <= HIT_MATTER.jitter * 2 + 1e-6);
  }
});

void test('a hit is gone in half a second and its flash in a few frames', (): void => {
  for (const material of BODY_MATERIALS) {
    for (const mote of motesOf({ x: 0, z: 0, dirX: 0, dirZ: 1, material, weight: 1, crit: true, tint: 0xffffff }, 1, rolls())) {
      assert.ok(mote.life <= (mote.kind === 'flash' ? 0.16 : 0.5), `${material} ${mote.kind} ${mote.life}`);
    }
  }
});
