import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { VoidGlimpse } from '../../sim/content/story-types.ts';
import type { Content, PropDef } from '../../sim/content/types.ts';
import { WAKE_ARCH } from '../opening/wake-reveal.ts';
import type { RuinFoot, RuinTide, SeaRuins, TideRuins } from './ruin-tide.ts';
import { createRuinTide, createSeaRuins, footOf, RUIN_TIDE, ruinFeet, tideAt } from './ruin-tide.ts';
import type { ShorePlace } from './shore-place.ts';

const FLOOR: number = 2;
const PLACE: ShorePlace = { at: { x: 0, z: 0 }, facing: { x: 0, z: 1 } };

function near(found: number, wanted: number, slack: number = 1e-6): void {
  assert.ok(Math.abs(found - wanted) <= slack, `${found} is not ${wanted}`);
}

function wakingRuins(z: number): TideRuins {
  const group: Group = new Group();
  group.position.set(1, FLOOR, z);
  group.scale.setScalar(WAKE_ARCH.scale);
  return { group, uniforms: { uVeilShow: { value: RUIN_TIDE.shownFull }, uVeilSolid: { value: 1 }, uVeilTide: { value: 0 } } };
}

void test('a long outline becomes a line down its middle, as thick as the outline is deep', (): void => {
  const foot: RuinFoot = footOf([{ x: -2, z: 0.5 }, { x: 2, z: 0.5 }, { x: 2, z: 1.5 }, { x: -2, z: 1.5 }]);
  near(foot.radius, 0.5);
  near(Math.abs(foot.from.x), 1.5);
  near(foot.from.z, 1);
  near(foot.to.z, 1);
  near(foot.from.x + foot.to.x, 0);
});

void test('the sea breaks around the waking ruins that stand out of it, and not around the blocks it covers', (): void => {
  const content: Content = loadContent();
  const glimpse: VoidGlimpse | undefined = content.zones.get('between')?.void?.glimpses[0];
  assert.ok(glimpse !== undefined);
  const feet: RuinFoot[] = ruinFeet(content, glimpse, WAKE_ARCH.scale);
  assert.ok(feet.length >= 3 && feet.length <= RUIN_TIDE.most, `${feet.length}`);
  const legs: number = feet.filter((foot: RuinFoot): boolean => Math.abs(foot.from.z) < 0.3 && foot.radius < 0.4).length;
  assert.equal(legs, 2);
  const loose: PropDef | undefined = content.props.get('castle_loose_blocks');
  assert.ok(loose !== undefined && loose.height * WAKE_ARCH.scale < RUIN_TIDE.sink + RUIN_TIDE.clear);
});

void test('the tide comes with the sea, never on dry land and never out where the mist is', (): void => {
  assert.equal(tideAt(-9, 0), 0);
  assert.equal(tideAt(-9, 1), 1);
  assert.equal(tideAt(1, 1), 0);
  assert.equal(tideAt(-30, 1), 0);
  let last: number = 0;
  for (let share: number = 0; share <= 1; share += 0.05) {
    const now: number = tideAt(-9, share);
    assert.ok(now >= last && now - last < 0.1);
    last = now;
  }
});

void test('the ruins settle into the water as it arrives and stand on their floor without it', (): void => {
  const sea: SeaRuins = createSeaRuins();
  const tide: RuinTide = createRuinTide([{ from: { x: -1, z: 0 }, to: { x: 1, z: 0 }, radius: 0.5 }], sea, FLOOR);
  const ruins: TideRuins = wakingRuins(-9);
  tide.step(ruins, null, 0);
  near(ruins.group.position.y, FLOOR);
  assert.equal(sea.shown.value, 0);
  tide.step(ruins, PLACE, 1);
  near(ruins.group.position.y, FLOOR - RUIN_TIDE.sink);
  near(ruins.uniforms.uVeilTide.value, 1);
  near(sea.shown.value, 1);
  near(sea.at.value[0]?.x ?? 0, 1);
  near(sea.at.value[0]?.y ?? 0, -9);
  near(Math.abs(sea.at.value[0]?.z ?? 0), WAKE_ARCH.scale);
  near(sea.wide.value[0] ?? 0, 0.5 * WAKE_ARCH.scale);
});

void test('the foam goes with the ruins as they fade, and a ruin seen in a gust is left alone', (): void => {
  const sea: SeaRuins = createSeaRuins();
  const tide: RuinTide = createRuinTide([{ from: { x: 0, z: 0 }, to: { x: 0, z: 0 }, radius: 0.5 }], sea, FLOOR);
  const ruins: TideRuins = wakingRuins(-9);
  ruins.uniforms.uVeilShow.value = RUIN_TIDE.shownFull / 2;
  tide.step(ruins, PLACE, 1);
  near(sea.shown.value, 0.5);
  ruins.uniforms.uVeilSolid.value = 0;
  tide.step(ruins, PLACE, 1);
  assert.equal(sea.shown.value, 0);
  near(ruins.group.position.y, FLOOR);
});
