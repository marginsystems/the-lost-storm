import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone } from 'three';
import { shapeSkill } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { createBodyRecoil, heroImpact, type Blow, type BodyRecoil } from './body-recoil.ts';

void test('the hero braces through a swing and only bends for a blow that got through', (): void => {
  const attack = { amount: 100, dealt: 6, crit: false, direction: { x: 3, z: 4 }, skill: shapeSkill('test_heave') };
  const blow: Blow = must(heroImpact(attack, 100, false), 'incoming');
  const braced: Blow = must(heroImpact(attack, 100, true), 'braced');
  assert.ok(Math.abs(blow.x - 0.6) < 1e-6 && Math.abs(blow.z - 0.8) < 1e-6);
  assert.ok(braced.strength > 0 && braced.strength < blow.strength);
  assert.equal(heroImpact({ ...attack, dealt: 0 }, 100, false), null);
  assert.equal(heroImpact({ ...attack, direction: { x: 0, z: 0 } }, 100, false), null);
  const tug: Blow = must(heroImpact({ ...attack, skill: { ...attack.skill, knockback: -2 } }, 100, false), 'pull');
  assert.ok(tug.x < 0 && tug.z < 0);
});

void test('lateral blows twist with their direction on repeated hits, relative to the body heading', (): void => {
  const chest: Bone = new Bone();
  const hips: Bone = new Bone();
  hips.add(chest);
  const recoil: BodyRecoil = createBodyRecoil({ chest: [chest], arms: [], head: undefined });
  for (const yaw of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
    hips.rotation.y = yaw;
    for (const side of [1, 1, -1, -1]) {
      recoil.strike({ x: side * Math.cos(yaw), z: -side * Math.sin(yaw), strength: 1 });
      recoil.apply(yaw);
      assert.ok(chest.quaternion.y * side > 0.05);
      recoil.restore();
      recoil.reset();
    }
  }
});

void test('a braced sword impact opens the shoulders after contact without dragging the root off its mark', (): void => {
  const chest: Bone = new Bone();
  const hips: Bone = new Bone();
  hips.add(chest);
  const recoil: BodyRecoil = createBodyRecoil({ chest: [chest], arms: [], head: undefined });
  const control: BodyRecoil = createBodyRecoil({ chest: [], arms: [], head: undefined });
  const blow: Blow = { x: 1, z: 0, strength: 0.16 };
  recoil.strike({ ...blow, deflection: 0.5 });
  control.strike(blow);
  recoil.apply();
  const initial: number = chest.quaternion.y;
  for (let frame: number = 1; frame <= 60; frame++) {
    control.step(1 / 60);
    recoil.step(1 / 60);
    recoil.apply();
    assert.equal(recoil.roll(0), control.roll(0));
    if (frame === 4) assert.ok(chest.quaternion.y > initial + 0.06);
  }
  assert.equal(chest.quaternion.y, 0);
  recoil.strike({ ...blow, deflection: 0.5 });
  recoil.step(1 / 60);
  recoil.reset();
  recoil.apply();
  assert.equal(chest.quaternion.y, 0);
});
