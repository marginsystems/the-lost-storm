import assert from 'node:assert/strict';
import { test } from 'node:test';
import ids from '../../data/sound-ids.json' with { type: 'json' };
import groups from '../../data/soundstage.json' with { type: 'json' };
import { channelFor, peakCurve } from './soundstage.ts';

void test('mix groups use unique shipped sounds and keep interface cues dry', (): void => {
  const assigned: string[] = Object.values(groups).flat();
  assert.equal(assigned.length, new Set(assigned).size);
  for (const sound of assigned) assert.ok(ids.includes(sound), sound);
  for (const [group, sounds] of Object.entries(groups)) {
    for (const sound of sounds) assert.equal(channelFor(sound), group);
  }
  assert.equal(channelFor('sword_slash'), 'steel');
  assert.equal(channelFor('ground_boom'), 'weight');
  assert.equal(channelFor('wolf_snarl'), 'creature');
  assert.equal(channelFor('storm_bolt_hit'), 'magic');
  assert.equal(channelFor('ui_panel'), 'dry');
  assert.equal(channelFor('new_sound'), 'world');
});

void test('the output curve preserves silence, dynamics and polarity and rounds loud sums', (): void => {
  assert.equal(peakCurve(0), 0);
  assert.equal(peakCurve(0.6), 0.6);
  let previous: number = 0;
  for (let i: number = 1; i <= 1000; i += 1) {
    const sample: number = i / 1000;
    const value: number = peakCurve(sample);
    assert.ok(value > previous && value <= sample && value < 0.96);
    assert.equal(peakCurve(-sample), -value);
    previous = value;
  }
});
