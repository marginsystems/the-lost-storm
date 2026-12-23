import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Mote } from './hit-matter.ts';
import type { ShotLanding } from './shot-dust.ts';
import { landingMotes, looseMotes, SHOT_DUST } from './shot-dust.ts';

const middle = (): number => 0.5;
const AHEAD = { x: 0, z: 1 } as const;
const WALL: ShotLanding = { body: 'quarrel', landing: 'wall', x: 4, up: 1.1, z: 9, direction: AHEAD };

function chips(motes: readonly Mote[]): Mote[] {
  return motes.filter((mote: Mote): boolean => mote.kind === 'streak');
}

void test('a bolt leaves the bow with a snap and a breath of air along its own way, at the height of the bow', (): void => {
  const motes: Mote[] = looseMotes({ x: 2, z: 3 }, AHEAD, 1, middle);
  assert.equal(motes[0]?.kind, 'flash');
  for (const mote of motes) {
    assert.ok(mote.vz > 0 && Math.abs(mote.vx) < 1e-9);
    assert.ok(mote.z > 3 && Math.abs(mote.y - SHOT_DUST.height) < 0.4);
  }
});

void test('a wall throws its chips back at the shooter from where it was struck, and the floor throws them on', (): void => {
  const wall: Mote[] = chips(landingMotes(WALL, 1, middle));
  assert.ok(wall.length > 6);
  for (const chip of wall) assert.ok(chip.vz < 0 && chip.z < 9 && Math.abs(chip.y - 1.1) < 0.4);
  for (const chip of chips(landingMotes({ ...WALL, landing: 'floor' }, 1, middle))) assert.ok(chip.vz > 0 && chip.y < 0.5);
});

void test('a thrown rock breaks into more pieces than a bolt knocks loose, and a slow device gets fewer', (): void => {
  const bolt: number = landingMotes({ ...WALL, body: 'thorn' }, 1, middle).length;
  assert.ok(landingMotes({ ...WALL, body: 'stone' }, 1, middle).length > bolt);
  assert.ok(landingMotes({ ...WALL, body: 'thorn' }, 0.5, middle).length < bolt);
});
