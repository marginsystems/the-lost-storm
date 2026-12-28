import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HIT_BURST } from './hit-burst.ts';
import { contactFlash, type Contact, type Mote, motesOf } from './hit-matter.ts';

const PLATE: Contact = { x: 3, z: 2, dirX: -0.8, dirZ: 0.6, weight: 1, crit: true, girth: 0.46, material: 'armour', tint: 0xd6ecff };

function glints(at: Contact, roll: number): Mote[] {
  return motesOf(at, 1, (): number => roll).filter((mote: Mote): boolean => mote.kind === 'streak' && mote.cover === 0);
}

void test('steel glints start on the struck plate and carry along the blow even on a critical', (): void => {
  for (const at of [PLATE, { ...PLATE, girth: 0, dirX: 1, dirZ: 0, crit: false, weight: 0 }]) {
    const origin = contactFlash(at);
    for (const roll of [0, 0.25, 0.5, 0.75, 1]) {
      let forward: number = 0;
      let returning: number = 0;
      for (const mote of glints(at, roll)) {
        assert.ok(Math.hypot(mote.x - origin.x, mote.z - origin.z) < 0.1);
        assert.ok(Math.abs(mote.y - origin.y) < 0.14);
        const speed = Math.hypot(mote.vx, mote.vz);
        const along = (mote.vx * at.dirX + mote.vz * at.dirZ) / speed;
        assert.ok(mote.stretch > HIT_BURST.chipStretch);
        assert.ok(2 * (mote.size + Math.hypot(speed, mote.vy) * mote.stretch) < 0.7);
        if (along > 0) {
          forward += 1;
          assert.ok(along > 0.8);
          assert.ok(mote.life <= 0.22);
        } else {
          returning += 1;
          const travel = speed * (1 - Math.exp(-mote.drag * mote.life)) / mote.drag;
          assert.ok(travel < 0.5 && mote.life <= 0.12);
        }
      }
      assert.ok(forward > returning);
      assert.equal(returning > 0, at.girth !== 0);
    }
  }
});

void test('a return blow leaves a brief glint at the hero and keeps the contact flash', (): void => {
  const flesh: Contact = { ...PLATE, material: 'flesh', girth: 0, crit: false, weight: 0 };
  const sparks = glints(flesh, 1);
  assert.ok(sparks.length > 0);
  for (const mote of sparks) {
    assert.ok(mote.glow > 0 && mote.glow < contactFlash(flesh).glow);
    assert.ok(2 * (mote.size + Math.hypot(mote.vx, mote.vy, mote.vz) * mote.stretch) < 0.5);
    assert.ok(mote.life < 0.25);
  }
});
