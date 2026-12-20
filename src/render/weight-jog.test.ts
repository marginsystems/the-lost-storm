import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, NumberKeyframeTrack } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { weightJog } from './weight-jog.ts';

void test('a jog gives more time to contact and less to flight, keeping both steps in sync with the sound spacing', (): void => {
  const content: Content = loadContent();
  const def: RigDef = must(content.rigs.get(content.player.hero.rig), 'runner');
  const track: NumberKeyframeTrack = new NumberKeyframeTrack('hips.position[y]', [0, 1 / 6, 0.5, 2 / 3, 1], [1, 2, 3, 4, 5]);
  const source: AnimationClip = new AnimationClip('Jog_Fwd_Loop', 1, [track]);
  const jog: AnimationClip = weightJog(def, source);
  const keys: Float32Array = must(jog.tracks[0], 'weighted track').times;
  assert.equal(keys[0], 0);
  assert.equal(keys[2], 0.5);
  assert.equal(keys[4], 1);
  assert.ok(must(keys[1], 'support') > 0.175);
  assert.ok(Math.abs(must(keys[3], 'second support') - must(keys[1], 'first support') - 0.5) < 1e-6);
  assert.ok(must(track.times[1], 'original contact') < 0.17);
  assert.equal(weightJog({ ...def, gaits: [] }, source), source);
  const gait = must(def.gaits[1], 'run');
  assert.ok(Math.abs(gait.groundSpeed * (28 / 30) / 2 - must(gait.stride, 'footfall')) < 1e-6);
});
