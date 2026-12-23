import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content, SkillDef } from '../content/types.ts';

const content: Content = loadContent();

function skill(id: string): SkillDef {
  return must(content.skills.get(id), id);
}

function seconds(def: SkillDef): number {
  return def.windup + def.recovery;
}

function cleaveRate(): number {
  const cleave: SkillDef = skill('cleave');
  const steps = must(cleave.combo, 'combo').steps;
  const hits: number = cleave.damage.weaponPercent * steps.reduce((sum: number, step): number => sum + step.damageScale, 1);
  return hits / steps.reduce((sum: number, step): number => sum + step.windup + step.recovery, seconds(cleave));
}

void test('a full Thunderhead charge deals more than Cleave does in the same time, and a tap deals less than a full charge would in its own', (): void => {
  const thunderhead: SkillDef = skill('thunderhead');
  const press = must(thunderhead.press, 'press');
  assert.ok(press.type === 'charge');
  const tap: number = thunderhead.damage.weaponPercent;
  const full: number = tap * press.damageScale;
  const held: number = seconds(thunderhead) + press.max;
  assert.ok(full > cleaveRate() * held * 1.25, `${full} against ${cleaveRate() * held}`);
  assert.ok(full / held > tap / seconds(thunderhead));
});

void test('Undertow, Breaker and Thunder Leap each deal more than Cleave does while they are cast', (): void => {
  for (const id of ['downdraught', 'downdraught_updraught', 'thunderhead_leap']) {
    const def: SkillDef = skill(id);
    assert.ok(def.damage.weaponPercent > cleaveRate() * seconds(def), id);
  }
});
