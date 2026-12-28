import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ContentError } from '../../sim/content/read.ts';
import { CLIP_FOOTWORK, readFootwork, rollLanding } from './clip-footwork.ts';

void test('the clip profile selects a landing or a gathering step independently of the action key', (): void => {
  const profiles = readFootwork({ leap: 'dive', tumble: 'tuck', return: 'gather' });
  assert.ok(rollLanding(profiles.get('leap')));
  assert.ok(rollLanding(profiles.get('tumble')));
  assert.ok(!rollLanding(profiles.get('return')));
  assert.ok(!rollLanding(profiles.get('slide')));
  assert.throws((): unknown => readFootwork({ leap: 'unknown' }), ContentError);
  assert.equal(CLIP_FOOTWORK.get('Sword_Combo_A'), 'gather');
  assert.equal(CLIP_FOOTWORK.get('Sword_Combo_B'), 'gather');
  assert.equal(CLIP_FOOTWORK.get('Sword_Combo_C'), undefined);
});
