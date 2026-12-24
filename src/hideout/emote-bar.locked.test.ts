import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gestureOf } from '../../sim/content/gestures.ts';
import { emoteAvailability, perkHintLabel } from './emote-bar.ts';

void test('call_storm is shown as locked for lower tiers when online support is available and hidden offline', (): void => {
  assert.deepEqual(emoteAvailability('call_storm', undefined, null, true), { kind: 'locked', tier: 'stormkeeper' });
  assert.deepEqual(emoteAvailability('call_storm', undefined, 'wayfarer', true), { kind: 'locked', tier: 'stormkeeper' });
  assert.deepEqual(emoteAvailability('call_storm', undefined, 'stormkeeper', true), { kind: 'open' });
  assert.deepEqual(emoteAvailability('call_storm', undefined, 'warden', true), { kind: 'open' });
  assert.deepEqual(emoteAvailability('call_storm', undefined, null, false), { kind: 'hidden' });
  assert.deepEqual(emoteAvailability('call_storm', undefined, 'wayfarer', false), { kind: 'hidden' });
});

void test('a body without the storm clip hides call_storm even when support is available', (): void => {
  const clip: string | undefined = gestureOf('call_storm')?.clip;
  assert.ok(clip !== undefined);
  assert.deepEqual(emoteAvailability('call_storm', [clip], null, true), { kind: 'locked', tier: 'stormkeeper' });
  assert.deepEqual(emoteAvailability('call_storm', ['Yes'], null, true), { kind: 'hidden' });
  assert.deepEqual(emoteAvailability('high_wave', undefined, null, false), { kind: 'open' });
  assert.deepEqual(emoteAvailability('no_such_emote', undefined, 'warden', true), { kind: 'hidden' });
});

void test('perkHintLabel names the required supporter tier cleanly', (): void => {
  assert.equal(perkHintLabel('wayfarer'), 'Wayfarer perk');
  assert.equal(perkHintLabel('stormkeeper'), 'Stormkeeper perk');
  assert.equal(perkHintLabel('warden'), 'Warden Patron perk');
});
