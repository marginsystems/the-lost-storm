import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Group } from 'three';
import { offset, run, shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import type { AreaState, World } from '../../sim/world/types.ts';
import { AURA_GLINT_FRAGMENT, AURA_GLINT_VERTEX, AURA_RIBBON_FRAGMENT, AURA_RIBBON_VERTEX, AURA_RIBBONS, auraSurge, createAuraRibbons, isCasterAura, ribbonGeometry } from './aura-ribbons.ts';

function castArea(skill: string): AreaState {
  const world: World = shapeArena([skill]);
  run(world, 0.8, [{ type: 'skill', slot: 0, aim: offset(1, 0), targetId: null }]);
  return must(world.areas[0], skill);
}

void test('aura ribbon shaders pass the GLSL safety checks', (): void => {
  assert.deepEqual(unsafeGlsl(AURA_RIBBON_VERTEX), []);
  assert.deepEqual(unsafeGlsl(AURA_RIBBON_FRAGMENT), []);
  assert.deepEqual(unsafeGlsl(AURA_GLINT_VERTEX), []);
  assert.deepEqual(unsafeGlsl(AURA_GLINT_FRAGMENT), []);
});

void test('every aura worn around the caster is drawn as ribbons, and ground fire is not', (): void => {
  for (const skill of ['held_breath', 'hearth_aura', 'static_field', 'umbra']) assert.equal(isCasterAura(castArea(skill)), true, skill);
  assert.equal(isCasterAura(castArea('banked_fire')), false);
});

void test('the ribbons are thin strips, one per ribbon, with no ground disc', (): void => {
  const geometry = ribbonGeometry((): number => 0.5);
  const strip = geometry.getAttribute('strip');
  assert.equal(strip.count, AURA_RIBBONS.ribbons * (AURA_RIBBONS.segments + 1) * 2);
  assert.equal(must(geometry.getIndex(), 'index').count, AURA_RIBBONS.ribbons * AURA_RIBBONS.segments * 6);
  geometry.dispose();
});

void test('the aura surges when cast and settles to a quieter glow while it stands', (): void => {
  assert.ok(auraSurge(0) > auraSurge(1));
  assert.ok(auraSurge(1) > auraSurge(10));
  assert.ok(Math.abs(auraSurge(30) - AURA_RIBBONS.sustain) < 1e-6);
});

void test('the aura eases in, follows the hero, surges again on a refresh, and fades out', (): void => {
  const parent: Group = new Group();
  const aura = createAuraRibbons(new Color('#ffbe5c'), (): number => 0.5);
  parent.add(aura.group);
  aura.moveTo(4, -2);
  aura.update(1 / 60, 0.02);
  assert.ok(aura.strength > 0 && aura.strength < 0.2);
  for (let frame: number = 0; frame < 240; frame += 1) aura.update(1 / 60, frame / 60);
  assert.ok(aura.strength > 0.95);
  aura.renew();
  aura.moveTo(9, 3);
  aura.update(1 / 60, 5);
  assert.equal(aura.group.children.length, 2);
  aura.setTarget(0);
  for (let frame: number = 0; frame < 240; frame += 1) aura.update(1 / 60, 6 + frame / 60);
  assert.equal(aura.strength, 0);
  aura.dispose();
  assert.equal(parent.children.length, 0);
});
