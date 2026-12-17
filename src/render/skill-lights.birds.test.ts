import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { Color, ShaderLib } from 'three';
import { offset, run, shapeArena } from '../../test/shape-support.ts';
import { faceAt } from '../../test/facing-support.ts';
import { must } from '../../test/support.ts';
import { refreshPlayer } from '../../sim/world/character.ts';
import type { ProjectileState, World } from '../../sim/world/types.ts';
import type { SkillBounceLight, SkillLightEmbers } from './skill-lights.ts';
import { birdLight, clearSkillLights, collectSkillLights, createSkillLightEmbers, SKILL_LIGHT_SHADE, SKILL_LIGHT_UNIFORMS, SKILL_LIGHTS, syncSkillLights } from './skill-lights.ts';
import { patchZoneLightShader } from './zone-light-bake.ts';

function gone(): boolean {
  return false;
}

function flockWorld(seconds: number): World {
  const world: World = shapeArena([]);
  world.player.bar = ['flashover'];
  refreshPlayer(world);
  world.player.mana = world.player.stats.maxMana;
  const aim = offset(-12, 0);
  faceAt(world.player, aim);
  run(world, seconds, [{ type: 'skill', slot: 0, aim, targetId: null }]);
  return world;
}

function firstBird(world: World): ProjectileState {
  return must(world.projectiles.find((shot: ProjectileState): boolean => shot.skill.id === 'flashover'), 'a Flashover bird');
}

void test('a Flashover bird lights a wake that trails back along its flight and dims toward the tail', (): void => {
  const world: World = flockWorld(0.35);
  const shot: ProjectileState = firstBird(world);
  const light: SkillBounceLight = birdLight(shot, world.time);
  const tail = must(light.tail, 'bird wake');
  const length: number = Math.hypot(tail.dx, tail.dz);
  assert.ok(length > 0 && length <= SKILL_LIGHTS.birdWake + 1e-6);
  assert.ok(Math.abs(tail.dx / length + shot.direction.x) < 1e-6 && Math.abs(tail.dz / length + shot.direction.z) < 1e-6);
  assert.equal(tail.share, SKILL_LIGHTS.birdWakeShare);
  assert.ok(light.strength > 0);
});

void test('a bird lights at full from the hand and eases out as its flight runs out', (): void => {
  const world: World = flockWorld(0.35);
  const shot: ProjectileState = firstBird(world);
  const steady: number = birdLight(shot, 0).strength;
  const launched: number = birdLight({ ...shot, pos: { x: shot.from.x + shot.direction.x * 0.1, z: shot.from.z + shot.direction.z * 0.1 } }, 0).strength;
  const spent: number = birdLight({ ...shot, distanceLeft: 0.1 }, 0).strength;
  assert.ok(Math.abs(launched - steady) < 1e-9);
  assert.ok(spent < steady * 0.2);
});

void test('a bird light flickers over time within its depth', (): void => {
  const world: World = flockWorld(0.35);
  const shot: ProjectileState = firstBird(world);
  const base: number = SKILL_LIGHTS.birdGain * shot.skill.vfx.light;
  const samples: number[] = Array.from({ length: 40 }, (_: unknown, index: number): number => birdLight({ ...shot, distanceLeft: 10 }, index * 0.013).strength);
  assert.ok(Math.max(...samples) - Math.min(...samples) > base * 0.05);
  for (const value of samples) assert.ok(value >= base * (1 - SKILL_LIGHTS.birdFlickerDepth) - 1e-6 && value <= base * (1 + SKILL_LIGHTS.birdFlickerDepth) + 1e-6);
});

void test('a bird that is gone leaves an ember glow that fades out within its time', (): void => {
  const embers: SkillLightEmbers = createSkillLightEmbers();
  const light: SkillBounceLight = { x: 3, y: 1, z: 4, radius: SKILL_LIGHTS.birdRadius, color: '#ffae42', strength: 3 };
  embers.observe(1, [{ id: 7, light }], gone);
  assert.equal(embers.lights(1).length, 0);
  embers.observe(1.02, [], gone);
  const fresh: SkillBounceLight = must(embers.lights(1.02)[0], 'ember');
  assert.equal(fresh.x, 3);
  assert.equal(fresh.radius, SKILL_LIGHTS.birdRadius * SKILL_LIGHTS.emberRadiusShare);
  assert.equal(fresh.tail, undefined);
  const later: SkillBounceLight = must(embers.lights(1.02 + SKILL_LIGHTS.emberSeconds * 0.6)[0], 'fading ember');
  assert.ok(later.strength < fresh.strength);
  embers.observe(1.03 + SKILL_LIGHTS.emberSeconds, [], gone);
  assert.equal(embers.lights(1.03 + SKILL_LIGHTS.emberSeconds).length, 0);
  embers.observe(2, [{ id: 8, light }], gone);
  embers.observe(0.5, [], gone);
  assert.equal(embers.lights(0.5).length, 0);
});

void test('a bird still flying but left out of the lit budget leaves no ember', (): void => {
  const embers: SkillLightEmbers = createSkillLightEmbers();
  const light: SkillBounceLight = { x: 3, y: 1, z: 4, radius: SKILL_LIGHTS.birdRadius, color: '#ffae42', strength: 3 };
  embers.observe(1, [{ id: 7, light }], (): boolean => true);
  embers.observe(1.02, [], (): boolean => true);
  assert.equal(embers.lights(1.02).length, 0);
});

void test('embers only take slots the live lights left free', (): void => {
  const world: World = flockWorld(0.35);
  const embers: SkillLightEmbers = createSkillLightEmbers();
  const live: number = collectSkillLights(world, SKILL_LIGHTS.slots, embers).length;
  assert.ok(live > 0);
  world.projectiles.length = 0;
  const after: SkillBounceLight[] = collectSkillLights(world, SKILL_LIGHTS.slots, embers);
  assert.equal(after.length, live);
  assert.equal(collectSkillLights(world, 1, embers).length, 1);
});

void test('syncing a flock writes each bird wake into the axis uniform', (): void => {
  const world: World = flockWorld(0.35);
  const count: number = syncSkillLights(world, (hex: string): Color => new Color(hex));
  assert.ok(count > 0);
  const axes = SKILL_LIGHT_UNIFORMS.uSkillLightAxis.value.slice(0, count);
  assert.ok(axes.some((axis): boolean => Math.hypot(axis.x, axis.z) > 0 && axis.w === SKILL_LIGHTS.birdWakeShare));
  clearSkillLights();
  assert.equal(SKILL_LIGHT_UNIFORMS.uSkillLightCount.value, 0);
});

void test('the skill light reads the baked shade the zone light declares before it', (): void => {
  const shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, IUniform> } = {
    vertexShader: ShaderLib.physical.vertexShader,
    fragmentShader: ShaderLib.physical.fragmentShader,
    uniforms: {},
  };
  patchZoneLightShader(shader);
  const declared: number = shader.fragmentShader.indexOf(`float ${SKILL_LIGHT_SHADE} = 1.0;`);
  const read: number = shader.fragmentShader.indexOf(`mix( 1.0, ${SKILL_LIGHT_SHADE},`);
  assert.ok(declared >= 0 && read > declared);
  assert.ok(shader.fragmentShader.includes('uSkillLightAxis'));
  assert.equal(shader.uniforms['uSkillLightAxis'], SKILL_LIGHT_UNIFORMS.uSkillLightAxis);
});
