import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group } from 'three';
import { createFireEmbers, EMBER_FLIGHT, FIRE_EMBERS } from './fire-embers.ts';

const ORANGE: Color = new Color(0xff7a1a);

void test('saturated fireEmbers skips spray work in O(1) and shifts fullUntil across clock rewind', (): void => {
  let rolls: number = 0;
  const embers = createFireEmbers(
    new Group(),
    (): number => 1,
    (): number => {
      rolls += 1;
      return 0.5;
    },
  );
  const longLife = { ...EMBER_FLIGHT, life: { min: FIRE_EMBERS.rewindAfter + 5, max: FIRE_EMBERS.rewindAfter + 5 } };
  for (let i: number = 0; i < 20; i += 1) embers.spray(0, 0, 0, ORANGE, 40, longLife);
  assert.equal(embers.flying, FIRE_EMBERS.most.desktop);

  const beforeRolls: number = rolls;
  embers.spray(0, 0, 0, ORANGE, 40, longLife);
  assert.equal(rolls, beforeRolls);

  embers.update(FIRE_EMBERS.rewindAfter + 1);
  const afterRewindRolls: number = rolls;
  embers.spray(0, 0, 0, ORANGE, 40, longLife);
  assert.equal(rolls, afterRewindRolls);

  embers.update(5);
  assert.equal(embers.flying, 0);
  embers.spray(0, 0, 0, ORANGE, 4, EMBER_FLIGHT);
  assert.equal(embers.flying, 4);
});
