import assert from 'node:assert/strict';
import { test } from 'node:test';
import { played, roundTrip } from '../../test/save-support.ts';
import { must } from '../../test/support.ts';
import { learnTactics, personalScore, readEchoMemory, type EchoMemory, type Tactics } from './echo-memory.ts';

function choice(near: number, flank: number): Tactics {
  return { near, flank, reach: 0, guard: 0, focus: 0 };
}

void test('hidden weights learn when flanking works only at a particular distance', (): void => {
  const actions = [choice(1, 1), choice(-1, 1), choice(-1, -1), choice(1, -1)];
  const first = learnTactics(undefined, 'blade', choice(1, 1), 1);
  let memory = first;
  for (let epoch = 0; epoch < 250; epoch += 1) {
    for (const action of actions) memory = learnTactics(memory, 'blade', action, action.near * action.flank);
  }
  assert.notEqual(memory.network?.weights[2], first.network?.weights[2]);
  for (const action of actions) {
    const score = personalScore(memory, 'blade', action);
    assert.ok(score * action.near * action.flank > 0.05, String(score));
    assert.ok(Math.abs(score) < 0.35);
  }
});

void test('four private networks resume the same updates after a character save', (): void => {
  const world = played();
  const trained = world.player.company.map((member, index: number): EchoMemory => {
    const action = choice(index % 2 === 0 ? 1 : -1, index < 2 ? 1 : -1);
    for (let i = 0; i < 24; i += 1) member.memory = learnTactics(member.memory, 'crossbow', action, 1);
    return must(member.memory, 'trained');
  });
  const restored = roundTrip(world).company;
  assert.equal(new Set(restored.map((member): string => JSON.stringify(member.memory?.network))).size, 4);
  for (const [index, previous] of trained.entries()) {
    const memory = must(restored[index]?.memory, 'restored memory');
    assert.deepEqual(memory, previous);
    assert.notEqual(memory.network?.weights, previous.network?.weights);
    assert.notDeepEqual(memory.network, memory.checkpoint?.network);
    const resume = (state: EchoMemory): EchoMemory => learnTactics(state, 'staff', choice(-1, 1), -1);
    assert.deepEqual(resume(memory), resume(previous));
  }
});

void test('invalid neural weights fall back to known tactics without dropping the lesson count', (): void => {
  const memory = learnTactics(undefined, 'staff', choice(1, 1), 1);
  const net = must(memory.network, 'network');
  const invalid: unknown[][] = [[], [...net.weights, 0]];
  for (const value of [Infinity, 10, NaN, null]) invalid.push([value, ...net.weights.slice(1)]);
  for (const weights of invalid) {
    const loaded = must(readEchoMemory({ ...memory, network: { ...net, weights } }), 'fallback');
    assert.equal(loaded.network, undefined);
    assert.equal(loaded.lessons, 1);
    assert.deepEqual(loaded.shared, memory.shared);
    assert.ok(learnTactics(loaded, 'staff', choice(1, 1), 1).network);
  }
});
