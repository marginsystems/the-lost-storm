import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillDef } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import { previewAction, rehearse, rehearsalHero, REHEARSAL, type Rehearsal, stillTime } from './skill-rehearsal.ts';

const content: Content = loadContent();
const world: World = createWorld(content, { seed: 71, save: null });
const step: number = 1 / 60;

function skill(id: string): SkillDef {
  return must(content.skills.get(id), id);
}

void test('reduced motion shows a frame after the windup and within the first cycle', (): void => {
  for (const def of content.skills.values()) {
    const plan: Rehearsal = rehearse(def);
    const at: number = stillTime(plan);
    assert.ok(at >= plan.windup && at < plan.cycle, def.id);
    if (plan.spins) assert.ok(at < plan.release, def.id);
  }
});

void test('Millwheel previews build momentum through several full turns, release and rest without spending anything', (): void => {
  const snapshot: string = JSON.stringify(world.player);
  const hero: PlayerState = rehearsalHero(world.player);
  const plan: Rehearsal = rehearse(skill('cleave_millwheel'));
  assert.equal(plan.spins, true);
  const phases: Set<string> = new Set<string>();
  let turn: number = 0;
  let power: number = 0;
  for (let elapsed: number = -REHEARSAL.start; elapsed < plan.cycle; elapsed += step) {
    hero.action = previewAction(plan, hero, elapsed, 1, step);
    if (hero.action !== null) {
      phases.add(hero.action.phase);
      assert.ok(hero.action.turned >= turn);
      turn = hero.action.turned;
    }
    power = Math.max(power, hero.momentum.value);
  }
  assert.deepEqual([...phases], ['windup', 'channel', 'recovery']);
  assert.ok(turn > Math.PI * 4);
  assert.ok(power > 0);
  assert.equal(hero.action, null);
  assert.equal(JSON.stringify(world.player), snapshot);
});

void test('travel previews keep the same footing and facing between return trips', (): void => {
  const hero: PlayerState = rehearsalHero(world.player);
  for (const id of ['dodge_roll_riptide', 'dodge_roll_slip', 'ember_swift']) {
    const plan: Rehearsal = rehearse(skill(id));
    assert.equal(plan.moves, true);
    previewAction(plan, hero, plan.cycle, 1, step);
    const end: number = hero.pos.x;
    const face: number = hero.facing;
    assert.ok(end > 0);
    previewAction(plan, hero, -REHEARSAL.start, -1, step);
    assert.equal(hero.pos.x, end);
    assert.equal(hero.facing, face);
  }
});

void test('windups take the charge into account and echo casts get time for the second shot', (): void => {
  const charge: Rehearsal = rehearse(skill('thunderhead'));
  assert.ok(charge.windup > charge.skill.windup);
  const echo: Rehearsal = rehearse(skill('storm_bolt_echo'));
  assert.ok(echo.cycle >= echo.windup + echo.skill.echo + REHEARSAL.rest);
});
