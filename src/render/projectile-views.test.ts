import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import type { ProjectileDelivery } from '../../sim/content/types.ts';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import type { ShotPose } from './projectile-views.ts';
import { bowRise, PROJECTILE_VIEWS, shotGirth, shotGlow, shotPose, tailTone } from './projectile-views.ts';

function flightOf(id: string): ProjectileDelivery {
  const delivery = must(loadContent().skills.get(id), id).delivery;
  assert.ok(delivery.type === 'projectile');
  return delivery;
}

const THROWN: ProjectileDelivery = flightOf('thrower_stone');

function riseAt(flown: number): number {
  return bowRise('quarrel', THROWN, THROWN.range - flown);
}

function poseAt(share: number, solid: boolean, lobbed: boolean): ShotPose {
  return shotPose(THROWN, THROWN.range * (1 - share), solid, lobbed);
}

void test('a bright shot is drawn full size and full glow, a dim one slimmer and dimmer', (): void => {
  assert.equal(shotGirth(1), 1);
  assert.equal(shotGirth(3), 1);
  assert.equal(shotGirth(0), PROJECTILE_VIEWS.slimFrom);
  assert.equal(shotGlow(2), 1);
  assert.equal(shotGlow(0), PROJECTILE_VIEWS.dimFrom);
});

void test('a shot grows out of the hand and its tail never reaches back past where it left', (): void => {
  assert.equal(poseAt(0, true, false).size, PROJECTILE_VIEWS.gatherFrom);
  assert.ok(Math.abs(poseAt(0.5, true, false).size - 1) < 1e-9);
  assert.equal(poseAt(0, true, true).size, 1);
  for (const share of [0, 0.02, 0.05, 0.1]) assert.ok(poseAt(share, false, false).tail <= THROWN.range * share + PROJECTILE_VIEWS.tailMin + 1e-9);
});

void test('a crossbow bolt leaves at the height of the bow and eases down to its own line, and nothing else is lifted', (): void => {
  assert.equal(riseAt(0), PROJECTILE_VIEWS.bowRise);
  assert.ok(PROJECTILE_VIEWS.height + riseAt(0) > 1.45);
  assert.ok(riseAt(1) < riseAt(0) && riseAt(2) < riseAt(1));
  assert.equal(riseAt(PROJECTILE_VIEWS.bowSettle), 0);
  assert.equal(bowRise('stone', THROWN, THROWN.range), 0);
});

void test('the tail is longest at full speed and draws in as the shot slows down', (): void => {
  assert.ok(poseAt(0.5, false, false).tail > poseAt(0.99, false, false).tail);
});

void test('a thrown rock rises on its way and comes down to the floor at the end, and a spell fades out in the air', (): void => {
  assert.ok(poseAt(0.5, true, true).drop < 0);
  const landing: number = PROJECTILE_VIEWS.height - PROJECTILE_VIEWS.fallTo;
  assert.ok(Math.abs(poseAt(1, true, true).drop - landing) < 1e-9);
  assert.equal(poseAt(1, false, false).drop, 0);
  assert.ok(poseAt(1, false, false).show < 0.5);
  assert.ok(Math.abs(poseAt(1, true, true).show - 1) < 1e-9);
});

void test('a spell keeps its own hue, fire burns down to red, and a mist-bound shot takes the colours of the mist', (): void => {
  const violet: Color = new Color(0.5, 0.25, 1);
  const own = tailTone('comet', violet, null, 1);
  assert.ok(own.color.b > own.color.r && own.color.r > own.color.g);
  assert.ok(own.hot.g > own.color.g && own.cool.b < own.color.b);
  const fire = tailTone('ember', new Color(1, 0.4, 0.1), null, 1);
  assert.ok(fire.cool.r > fire.cool.g * 5);
  const tint = { core: new Color(0.1, 0.2, 0.3), glow: new Color(0.3, 0.2, 0.1) };
  const bound = tailTone('stone', violet, tint, 1);
  assert.ok(bound.hot.equals(tint.core) && bound.color.equals(tint.glow));
});
