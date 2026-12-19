import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import { gestureClips } from '../../sim/content/gestures.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import { must } from '../../test/support.ts';
import { LOBBY_CLIPS } from './lobby-emotes.ts';

void test('the lobby previews are distinct gestures available on the mage rig', (): void => {
  const mage = must(loadContent().rigs.get(MAGE_RIG), 'mage');
  const gestures = must(mage.gestureSet, 'mage gestures');
  assert.equal(new Set(LOBBY_CLIPS).size, 3);
  for (const clip of LOBBY_CLIPS) {
    assert.ok(gestures.clips.includes(clip));
    assert.ok(gestureClips().includes(clip));
  }
});
