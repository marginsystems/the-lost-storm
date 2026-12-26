import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coastSpin, createSpinPace, releaseYaw, type SpinPace, type SpinRelease } from './spin-pace.ts';
import { spinStyleFrom, SPIN_STYLES } from './spin-style.ts';
import { sweepTime } from './spin-clips.ts';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';

const LAP: number = Math.PI * 2;
const BASE: number = LAP / 0.32;

function travel(hz: number, speed: number, share: number): number {
  const pace: SpinPace = createSpinPace(spinStyleFrom(''));
  let last: number = 0;
  for (let i: number = 1; i <= hz * 2; i += 1) {
    const angle: number = (Math.floor(i * 20 / hz) * speed / 20) % LAP;
    const next: number = pace.step(1 / hz, angle, speed, share);
    assert.ok(next > last && next - last <= LAP * 2.55 / hz + 1e-8);
    last = next;
  }
  assert.equal(pace.step(0, 0, speed, share), last);
  pace.clear();
  assert.ok(pace.step(1 / hz, 0, speed, share) < LAP / hz);
  return last;
}

void test('a held turn stays continuous between batched updates, respects momentum and limits peak speed', (): void => {
  const target: number = travel(60, BASE, 0);
  assert.ok(target > LAP * 3.8 && target < LAP * 4);
  for (const hz of [30, 60, 120, 144]) {
    assert.ok(Math.abs(travel(hz, BASE, 0) - target) < 1e-8);
    const wound: number = travel(hz, BASE * 1.06, 1);
    assert.ok(wound > target);
    assert.ok(travel(hz, BASE * 4, 1) > wound);
  }
  const other: SpinPace = createSpinPace(SPIN_STYLES.now);
  other.step(0, LAP - 0.2, 0, 0);
  assert.ok(Math.abs(other.step(0.02, 0.1, 0, 0) - 0.3) < 1e-8);
});

void test('letting go at rest coasts forwards into the simulation heading across the wrap', (): void => {
  for (const facing of [-3, -0.3, 0.2, 0.2999, 0.3, 0.3001, 1.7, 3.1]) {
    const release: SpinRelease = coastSpin(0.3, facing);
    let previous: number = release.start;
    let speed: number = LAP * 2;
    for (let i: number = 0; i < 70; i += 1) {
      const next: number = releaseYaw(release, 1 / 60);
      const rate: number = (next - previous) * 60;
      assert.ok(rate >= -1e-9 && rate <= speed + 1e-9);
      speed = rate;
      previous = next;
    }
    assert.ok(Math.abs(Math.cos(previous - facing) - 1) < 1e-9);
  }
});

void test('each playable rig has an authored spin or a moving contact window on its own sweep', (): void => {
  const content = loadContent();
  const clips = must(spinStyleFrom('').clips, 'upright clips');
  for (const hero of content.player.heroes) {
    const rig = must(content.rigs.get(hero.rig), 'rig');
    const actions = rig.clips.actions;
    if (actions[clips.start] !== undefined && actions[clips.loop] !== undefined && actions[clips.end] !== undefined) continue;
    assert.ok(actions['sweep'] !== undefined);
    const impact: number = must(clips.sweepFraction, 'sweep contact') * 1.25;
    const low: number = sweepTime(impact, 1.25, 0);
    const high: number = sweepTime(impact, 1.25, LAP);
    assert.ok(low > 0.45 && high < 0.6 && high - low > 0.1);
    assert.equal(sweepTime(impact, 1.25, LAP * 2), low);
  }
});
