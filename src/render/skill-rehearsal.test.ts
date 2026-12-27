import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { rehearse, REHEARSAL, type Rehearsal, stillTime } from './skill-rehearsal.ts';

const content: Content = loadContent();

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

void test('rehearsals account for attack speed, charge time, dash distance and delayed echoes', (): void => {
  const charge: Rehearsal = rehearse(skill('thunderhead'));
  assert.ok(charge.windup > charge.skill.windup);
  const echo: Rehearsal = rehearse(skill('storm_bolt_echo'));
  assert.ok(echo.cycle >= echo.windup + echo.skill.echo + REHEARSAL.rest);
  const spin: SkillDef = skill('cleave_millwheel');
  assert.equal(rehearse(spin, 2).windup, spin.windup / 2);
  const dash: SkillDef = skill('dodge_roll');
  assert.ok(dash.delivery.type === 'dash');
  assert.equal(rehearse(dash).span, dash.delivery.distance);
});
