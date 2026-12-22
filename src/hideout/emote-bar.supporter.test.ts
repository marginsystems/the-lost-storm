import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gestureOf } from '../../sim/content/gestures.ts';
import { HIDEOUT_EMOTES, offersEmote } from './emote-bar.ts';

void test('the storm call is offered from Stormkeeper up, and every other emote to everyone', (): void => {
  for (const emote of HIDEOUT_EMOTES) {
    const open: boolean = emote.id !== 'call_storm';
    assert.equal(offersEmote(emote.id, undefined, null), open, emote.id);
    assert.equal(offersEmote(emote.id, undefined, 'wayfarer'), open, emote.id);
    assert.equal(offersEmote(emote.id, undefined, 'stormkeeper'), true, emote.id);
    assert.equal(offersEmote(emote.id, undefined, 'warden'), true, emote.id);
  }
});

void test('a body without the clip is not offered the emote', (): void => {
  const clip: string | undefined = gestureOf('call_storm')?.clip;
  assert.ok(clip !== undefined);
  assert.equal(offersEmote('call_storm', [clip], 'warden'), true);
  assert.equal(offersEmote('call_storm', ['Yes'], 'warden'), false);
  assert.equal(offersEmote('no_such_emote', undefined, 'warden'), false);
});
