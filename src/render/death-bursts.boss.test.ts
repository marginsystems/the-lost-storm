import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import type { MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import { arena, place } from '../../test/arena-support.ts';
import { createDeathBursts, FALL } from './death-bursts.ts';

interface Drawn {
  readonly rings: readonly { readonly radius: number; readonly color: string; readonly duration: number }[];
  readonly light: number;
  readonly shake: number;
}

function drawnFor(kind: string): Drawn {
  const world: World = arena(3);
  const monster: MonsterState = place(world, kind, { x: 14, z: 14 });
  const rings: { radius: number; color: string; duration: number }[] = [];
  let light: number = 0;
  let shake: number = 0;
  const death: WorldEvent = { type: 'death', actorId: monster.id, team: 'monster', pos: { ...monster.pos }, direction: { x: 1, z: 0 } };
  createDeathBursts({
    spray: (): void => undefined,
    ring: (_x: number, _z: number, radius: number, color: Color, duration: number): void => void rings.push({ radius, color: `#${color.getHexString()}`, duration }),
    flashLight: (_x: number, _y: number, _z: number, _color: Color, intensity: number): void => {
      light = Math.max(light, intensity);
    },
    colorOf: (hex: string): Color => new Color(hex),
    trauma: (amount: number): void => {
      shake += amount;
    },
    scatter: (): void => undefined,
    density: (): number => 1,
    bone: new Color(),
  }).handle([death], world);
  return { rings, light, shake };
}

void test('a boss leaves a wide wave and a strong light in the colour of the body, and shakes the ground once', (): void => {
  const drawn: Drawn = drawnFor('timekeeper_gatekeeper');
  assert.deepEqual(drawn.rings.at(-1), { radius: FALL.bossRing, color: '#d8b46a', duration: FALL.bossRingTime });
  assert.equal(drawn.light, FALL.bossLight);
  assert.equal(drawn.shake, FALL.bossShake);
});

void test('an ordinary soldier falls as before', (): void => {
  const drawn: Drawn = drawnFor('timekeeper_rank');
  assert.equal(drawn.rings.length, 1);
  assert.equal(drawn.light, 0);
  assert.equal(drawn.shake, 0);
});
