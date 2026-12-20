import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARENA_CONTENT } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import type { MinionDef } from './minion-types.ts';
import { minion, minionProblems, summonDelivery } from './parse-minions.ts';
import type { Content, SkillDef } from './types.ts';

const SHADE: Readonly<Record<string, unknown>> = { id: 'wisp', name: 'Wisp', rise: 0.4, fade: 0.6, speed: 6, radius: 0.4, sight: 10, leash: 14, reach: 1.5, attack: 'shade_strike', attackEvery: 1, windup: 0.2, pilot: 'hunt', look: { color: '#8060e0', mix: 0.8, opacity: 0.7, scale: 0.9, strike: 'attack' } };

function withMinion(def: MinionDef): Content {
  return { ...ARENA_CONTENT, minions: new Map<string, MinionDef>([...ARENA_CONTENT.minions, [def.id, def]]) };
}

void test('a minion reads its look, takes its caller\'s shape when it names no rig, and must see as far as it reaches', (): void => {
  const read: MinionDef = minion(SHADE, 'm');
  assert.equal(read.look.rig, null);
  assert.equal(read.pilot, 'hunt');
  assert.throws(() => minion({ ...SHADE, sight: 1 }, 'm'), /see at least as far/);
  assert.throws(() => minion({ ...SHADE, pilot: 'wander' }, 'm'), /pilot/);
});

void test('a summon calls a whole number of minions and keeps at most its limit', (): void => {
  assert.deepEqual(summonDelivery({ minion: 'wisp', count: 2, lifetime: 6, spread: 1.5, limit: 4 }, 's'), { type: 'summon', minion: 'wisp', count: 2, lifetime: 6, spread: 1.5, limit: 4 });
  assert.throws(() => summonDelivery({ minion: 'wisp', count: 1.5, lifetime: 6, spread: 1.5, limit: 4 }, 's'), /whole number/);
  assert.throws(() => summonDelivery({ minion: 'wisp', count: 3, lifetime: 6, spread: 1.5, limit: 2 }, 's'), /limit/);
});

void test('the shipped minions check out, and a minion with an unknown or summoning attack, or a missing minion, is reported', (): void => {
  assert.deepEqual(minionProblems(ARENA_CONTENT), []);
  assert.ok(minionProblems(withMinion(minion({ ...SHADE, attack: 'nothing' }, 'm'))).includes('minion wisp attacks with unknown skill nothing'));
  assert.ok(minionProblems(withMinion(minion({ ...SHADE, attack: 'echo_company' }, 'm'))).includes('minion wisp attacks with echo_company, which calls minions itself'));
  const call: SkillDef = must(ARENA_CONTENT.skills.get('echo_company'), 'echo_company');
  if (call.delivery.type !== 'summon') throw new Error('echo_company calls no minions');
  const lost: SkillDef = { ...call, id: 'lost_call', delivery: { ...call.delivery, minion: 'nobody' } };
  const content: Content = { ...ARENA_CONTENT, skills: new Map<string, SkillDef>([...ARENA_CONTENT.skills, [lost.id, lost]]) };
  assert.ok(minionProblems(content).includes('skill lost_call calls unknown minion nobody'));
});
