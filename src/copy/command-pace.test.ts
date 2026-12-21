import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CommandPace } from './command-pace.ts';
import { COMMAND_PACE, createCommandPace } from './command-pace.ts';

void test('a repeat waits its turn, and starts over at once after a restart', (): void => {
  const pace: CommandPace = createCommandPace();
  assert.ok(pace.due('walk', 0));
  pace.sent('walk', 0);
  assert.ok(!pace.due('walk', COMMAND_PACE.repeatMs - 1));
  assert.ok(pace.due('walk', COMMAND_PACE.repeatMs));
  pace.sent('walk', COMMAND_PACE.repeatMs);
  pace.restart();
  assert.ok(pace.due('walk', COMMAND_PACE.repeatMs));
});

void test('walking gives way to a steered skill, which keeps its own pace', (): void => {
  const pace: CommandPace = createCommandPace();
  pace.sent('steer', 0);
  pace.sent('walk', 0);
  assert.ok(pace.due('steer', COMMAND_PACE.repeatMs));
  pace.sent('steer', COMMAND_PACE.repeatMs);
  assert.ok(!pace.due('walk', COMMAND_PACE.repeatMs * 2));
  assert.ok(pace.due('walk', COMMAND_PACE.crowdedMs));
});

void test('repeats slow down while presses use up the second, and recover after it', (): void => {
  const pace: CommandPace = createCommandPace();
  for (let press: number = 0; press < COMMAND_PACE.busyPresses; press += 1) pace.sent(null, 0);
  pace.sent('walk', 0);
  assert.ok(!pace.due('walk', COMMAND_PACE.repeatMs));
  assert.ok(pace.due('walk', COMMAND_PACE.crowdedMs));
  pace.sent('walk', COMMAND_PACE.windowMs - COMMAND_PACE.repeatMs);
  assert.ok(pace.due('walk', COMMAND_PACE.windowMs));
});
