import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { impactFlash } from './body-recoil.ts';

void test('flashes separate a glancing hit, a guard and a committed strike even if the monster has little life left', (): void => {
  const skill = must(loadContent().skills.get('cleave'), 'cleave');
  const tap = { amount: 80, dealt: 2, skill, crit: false, killed: false };
  const glance: number = impactFlash(tap, 100, false);
  assert.ok(impactFlash(tap, 100, true) < glance);
  assert.ok(glance < impactFlash({ ...tap, dealt: 30 }, 100, false));
  assert.ok(glance < impactFlash({ ...tap, staggered: true }, 100, false));
  assert.equal(impactFlash({ ...tap, crit: true }, 100, false), 1);
  assert.equal(impactFlash({ ...tap, killed: true }, 100, true), 1);
});
