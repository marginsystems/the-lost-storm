import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import type { MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import { createCombatFeel } from './effects-feel.ts';
import type { Moment, MomentWeight } from './time-moment.ts';
import { BOSS_MOMENT, MOMENT, momentScale, NO_MOMENT, startMoment } from './time-moment.ts';

const HALF_FRAME: number = 1 / 120;
const START: number = 10;

function slowed(weight: MomentWeight): number {
  const moment: Moment = startMoment(NO_MOMENT, START, weight);
  let lost: number = 0;
  let previous: number = 1;
  for (let now: number = START; now < START + 2; now += HALF_FRAME) {
    const scale: number = momentScale(moment, now);
    assert.ok(scale > 0 && Math.abs(scale - previous) < 0.35, `${weight}: ${previous} to ${scale}`);
    lost += (1 - scale) * HALF_FRAME;
    previous = scale;
  }
  assert.equal(previous, 1);
  return lost;
}

void test('the slow moment of a boss holds at least twice as long as that of a pack leader, and both ease in and out', (): void => {
  assert.ok(slowed('boss') > slowed('kill') * 2);
  assert.ok(BOSS_MOMENT.dip + BOSS_MOMENT.hold + BOSS_MOMENT.back < 1);
});

void test('a boss who falls right after a pack leader still gets the long moment, and it never starts twice', (): void => {
  const leader: Moment = startMoment(NO_MOMENT, START);
  const length: number = MOMENT.dip + MOMENT.hold + MOMENT.back;
  for (let gap: number = 0; gap <= length * 2; gap += HALF_FRAME) {
    const now: number = START + gap;
    const boss: Moment = startMoment(leader, now, 'boss');
    assert.deepEqual([boss.at, boss.weight], [now, 'boss']);
    assert.equal(momentScale(boss, now), momentScale(leader, now));
    assert.equal(momentScale(boss, now + BOSS_MOMENT.dip), BOSS_MOMENT.low);
    assert.equal(startMoment(boss, now + 1, 'boss'), boss);
    assert.equal(startMoment(boss, now + 1), boss);
  }
});

void test('the killing blow on a boss asks for the long moment, whatever else fell in the same frame', (): void => {
  const world: World = arena(3);
  const boss: MonsterState = place(world, 'timekeeper_gatekeeper', { x: 14, z: 14 });
  const feel = createCombatFeel({ punch: (): void => undefined });
  const blow: Extract<WorldEvent, { type: 'damage' }> = { type: 'damage', targetId: boss.id, sourceId: world.player.id, targetTeam: 'monster', amount: 10, crit: false, killed: true, pos: { ...boss.pos }, direction: { x: 1, z: 0 }, skill: must(world.content.skills.get('cleave'), 'cleave'), burn: false, shoveGraced: false };
  feel.note(blow, world);
  feel.mark();
  assert.equal(feel.take(), 'boss');
  assert.equal(feel.take(), null);
});
