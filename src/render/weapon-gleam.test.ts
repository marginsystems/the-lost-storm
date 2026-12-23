import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import type { WeaponGleam } from './weapon-gleam.ts';
import { createWeaponGleam, flareShare, gleamTime, sweepShare, WEAPON_GLEAM } from './weapon-gleam.ts';

function inHand(): { readonly hand: Group; readonly holder: Group } {
  const hand: Group = new Group();
  const holder: Group = new Group();
  hand.position.set(2, 1, 0);
  hand.add(holder);
  return { hand, holder };
}

void test('the light runs from the hilt to the tip, then the tip flares and goes out', (): void => {
  assert.equal(sweepShare(WEAPON_GLEAM.wait), 0);
  assert.equal(sweepShare(WEAPON_GLEAM.wait + WEAPON_GLEAM.sweep), 1);
  assert.equal(flareShare(WEAPON_GLEAM.flareAt), 0);
  assert.equal(flareShare(WEAPON_GLEAM.flareAt + WEAPON_GLEAM.flareRise), 1);
  assert.equal(flareShare(gleamTime()), 0);
});

void test('the gleam follows the weapon in the moving hand and ends by itself', (): void => {
  const { hand, holder } = inHand();
  const gleam: WeaponGleam = createWeaponGleam();
  gleam.start({ holder, size: 1, tip: new Vector3(0, 1, 0), hilt: new Vector3(0, 0.2, 0) });
  gleam.step(WEAPON_GLEAM.wait / 2);
  assert.equal(gleam.mesh.visible, false);
  hand.position.x = 5;
  gleam.step(WEAPON_GLEAM.wait);
  assert.equal(gleam.mesh.visible, true);
  assert.deepEqual(must(gleam.mesh.material.uniforms['uTip'], 'tip').value, new Vector3(5, 2, 0));
  gleam.step(gleamTime());
  assert.equal(gleam.mesh.visible, false);
});

void test('a weapon put away takes its gleam with it', (): void => {
  const { holder } = inHand();
  const gleam: WeaponGleam = createWeaponGleam();
  gleam.start({ holder, size: 1, tip: new Vector3(0, 1, 0), hilt: new Vector3(0, 0.2, 0) });
  gleam.step(WEAPON_GLEAM.flareAt);
  assert.equal(gleam.mesh.visible, true);
  holder.removeFromParent();
  gleam.step(1 / 60);
  assert.equal(gleam.mesh.visible, false);
});
