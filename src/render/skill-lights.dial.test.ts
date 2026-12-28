import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { arena, place } from '../../test/arena-support.ts';
import { clearSkillLights, SKILL_LIGHT_UNIFORMS, SKILL_LIGHTS, syncSkillLights } from './skill-lights.ts';

const colorOf = (hex: string): Color => new Color(hex);

void test('the lit dial follows the Reckoner and loses its bounce as the boss goes out of view or falls', (): void => {
  const world = arena(167, loadContent());
  const boss = place(world, 'timekeeper_gatekeeper', { ...world.player.pos });
  const { uSkillLightCol, uSkillLightPos } = SKILL_LIGHT_UNIFORMS;
  const { reach, fade, gain } = SKILL_LIGHTS.dial;
  assert.equal(syncSkillLights(world, colorOf, 0), 0);
  assert.equal(syncSkillLights(world, colorOf, 1), 1);
  assert.equal(uSkillLightCol.value[0]?.w, gain);
  boss.pos = { x: world.player.pos.x + reach - fade / 2, z: world.player.pos.z };
  assert.equal(syncSkillLights(world, colorOf, 1), 1);
  assert.equal(uSkillLightPos.value[0]?.x, boss.pos.x);
  assert.equal(uSkillLightCol.value[0].w, gain / 2);
  boss.pos = { x: world.player.pos.x + reach, z: world.player.pos.z };
  assert.equal(syncSkillLights(world, colorOf), 0);
  boss.pos = { ...world.player.pos };
  const cast = { x: 1, y: 2, z: 3, color: '#ffffff', radius: 4, strength: 5 };
  assert.equal(syncSkillLights(world, colorOf, 1, [cast]), 1);
  assert.equal(uSkillLightCol.value[0].w, cast.strength);
  boss.alive = false;
  assert.equal(syncSkillLights(world, colorOf), 0);
  clearSkillLights();
});
