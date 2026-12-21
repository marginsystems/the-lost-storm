import assert from 'node:assert/strict';
import { test } from 'node:test';
import { channel } from './channel.ts';

void test('Millwheel sustains a pack for five to eight seconds at either speed without bypassing attack recovery', (): void => {
  const slow = channel('cleave_millwheel', 12, 1, 0);
  const fast = channel('cleave_millwheel', 12, 1.5, 2);
  for (const sample of [slow, fast]) {
    assert.equal(sample.end, 'dry');
    assert.ok(sample.seconds >= 5 && sample.seconds <= 8, JSON.stringify(sample));
    assert.equal(sample.violation, 0);
    assert.ok(sample.healing > 0);
  }
  assert.ok(fast.hits > slow.hits);
  assert.ok(Math.abs(fast.seconds - slow.seconds) < 0.5);
});
