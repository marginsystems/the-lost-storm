import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, NumberKeyframeTrack } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigDef } from '../../sim/content/types.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import { must } from '../../test/support.ts';
import { weightJog } from './weight-jog.ts';

void test('the mage plants both feet on time in her regular and crossbow runs without retiming attacks', (): void => {
  const content: Content = loadContent();
  const mage: RigDef = must(content.rigs.get(MAGE_RIG), 'mage');
  const times: number[] = Array.from({ length: 33 }, (_, index: number): number => index / 32);
  const track: NumberKeyframeTrack = new NumberKeyframeTrack('foot.position[z]', times, times);
  for (const name of ['combat_run_01', 'mage_crossbow_carry_run']) {
    const original: AnimationClip = new AnimationClip(name, 1, [track]);
    const weighted: AnimationClip = weightJog(mage, original);
    const keys: Float32Array = must(weighted.tracks[0], 'retimed track').times;
    assert.deepEqual(Array.from(track.times), times);
    assert.equal(keys[0], 0);
    assert.equal(keys[16], 0.5);
    assert.equal(keys[32], 1);
    assert.ok(keys.every((time: number, index: number): boolean => index === 0 || time > must(keys[index - 1], 'earlier key')));
    assert.ok(must(keys[2], 'right') < must(keys[18], 'left') - 0.5);
    assert.ok(must(keys[18], 'left') < must(times[18], 'source'));
  }
  const attack: AnimationClip = new AnimationClip('attack', 1, [track]);
  assert.equal(weightJog(mage, attack), attack);
});
