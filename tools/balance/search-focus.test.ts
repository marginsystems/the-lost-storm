import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { createRng } from '../../sim/rng.ts';
import { must } from '../../test/support.ts';
import { referencePanel, search } from './evolve.ts';
import { founder } from './search-build.ts';
import type { Candidate } from './search-build.ts';
import { primaryForm, readFocus } from './search-focus.ts';

const content = loadContent();
const level: number = 20;

function family(): Candidate[] {
  const rng = createRng(17);
  const members: Candidate[] = [];
  for (let i: number = 0; i < 40 && members.length < 4; i += 1) {
    const next = founder(content, rng, level, 'warden_arbalest');
    if (primaryForm(content, level, next) === 'quarrel') members.push(next);
  }
  assert.equal(members.length, 4);
  return members;
}

void test('a focused run retains its archived primary through mutation without filtering its controls', async (): Promise<void> => {
  const founders = family();
  const primary = must(primaryForm(content, level, must(founders[0], 'parent')), 'primary');
  const focus = readFocus(content, level, JSON.parse(JSON.stringify({ primary, founders })));
  const report = await search(content, { level, seed: 17, rounds: 1, width: founders.length, focus });
  assert.deepEqual(report.history.slice(0, founders.length).map((entry): Candidate => entry.candidate), founders);
  assert.ok(report.history.length > founders.length);
  for (const entry of report.history) assert.equal(primaryForm(content, level, entry.candidate), primary);
  assert.deepEqual(report.controls.map((control): Candidate => control.candidate), referencePanel(content, level));
});

void test('a wrong form, repeated founder or altered gear cannot silently change the focused population', async (): Promise<void> => {
  const founders = family();
  const first = must(founders[0], 'first');
  const primary = must(primaryForm(content, level, first), 'primary');
  const settings = { level, seed: 17, rounds: 1, width: founders.length };
  await assert.rejects(search(content, { ...settings, focus: { founders, primary: 'ghost_wave' } }), /does not use/u);
  await assert.rejects(search(content, { ...settings, focus: { founders: [first, ...founders.slice(0, 3)], primary } }), /repeats/u);
  await assert.rejects(search(content, { ...settings, focus: { founders: [first], primary } }), /width/u);
  const weapon = must(first.gear.weapon, 'weapon');
  const duplicate = { ...first, build: { ...first.build, name: 'Copy' }, gear: { ...first.gear, weapon: { ...weapon, uid: 765, affixes: weapon.affixes.toReversed() } } };
  const repeated = readFocus(content, level, { founders: [duplicate, ...founders.slice(0, 3)], primary });
  await assert.rejects(search(content, { ...settings, focus: repeated }), /repeats/u);
  assert.throws((): void => { readFocus(content, level, { founders: [{ ...first, build: { ...first.build, skills: [] } }], primary }); }, /skill bar/u);
  const forged = weapon.affixes.map((line) => ({ ...line, value: line.value + 0.0001 }));
  for (const changed of [{ ...weapon, unidentified: true }, { ...weapon, affixes: forged }]) {
    assert.throws((): void => { readFocus(content, level, { founders: [{ ...first, gear: { ...first.gear, weapon: changed } }], primary }); }, /invalid gear/u);
  }
  assert.throws((): void => { readFocus(content, level, { founders: [{ ...first, gear: { ...first.gear, hands: null } }], primary }); }, /invalid gear/u);
});
