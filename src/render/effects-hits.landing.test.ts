import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Mesh, type Object3D, PerspectiveCamera, PointLight, Scene, ShaderMaterial } from 'three';
import type { SkillDef } from '../../sim/content/types.ts';
import { ARENA_CENTRE, place } from '../../test/arena-support.ts';
import { shapeArena, shapeSkill } from '../../test/shape-support.ts';
import { KIT } from './effect-kit.ts';
import { createEffects } from './effects.ts';
import { strikeSpot } from './fight-light.ts';
import { GROUND_LIGHT } from './ground-light.ts';
import { createIsoCamera } from './iso-camera.ts';
import type { ParticleSystem } from './particles.ts';
import { clearRainSteps, RAIN_STEPS, WAKE } from './rain-steps.ts';
import { SHOCKWAVE } from './shockwave.ts';

const quiet: ParticleSystem = { burst(): void {}, setDensity(): void {}, update(): void {}, clear(): void {} };

interface Landing {
  readonly wakes: number;
  readonly contacts: number;
  readonly waves: number;
  readonly flashes: number;
  readonly marks: number;
}

function landing(skill: SkillDef, wet: number): Landing {
  assert.ok(skill.delivery.type === 'nova');
  const { radius } = skill.delivery;
  const world = shapeArena([]);
  const boss = place(world, 'timekeeper_gatekeeper', ARENA_CENTRE);
  world.zone = { ...world.zone, kind: 'wild', terrain: null, floors: { '.': 'cobble' }, weather: { ...world.zone.weather, wet } };
  const scene = new Scene();
  const camera = createIsoCamera(new PerspectiveCamera(), { width: 1920, height: 1080 }, (): boolean => false);
  let contacts: number = 0;
  const tip = (actor: number): null => {
    assert.equal(actor, boss.id);
    contacts += 1;
    return null;
  };
  const effects = createEffects(scene, quiet, camera, (): void => {}, (): boolean => false, undefined, undefined, undefined, tip);
  clearRainSteps();
  try {
    effects.handle([{ type: 'skill_impact', actorId: boss.id, team: 'monster', skill, origin: ARENA_CENTRE, direction: { x: 0, z: 1 }, hits: 0, echo: false }], world);
    effects.update(KIT.flashRise, world);
    const shown = scene.children.filter((child: Object3D): boolean => child.visible);
    const strikeZ: number = ARENA_CENTRE.z + strikeSpot(skill).ahead;
    const atStrike = (child: Object3D): boolean => child.position.x === ARENA_CENTRE.x && child.position.z === strikeZ;
    return {
      wakes: RAIN_STEPS.filter(({ w }): boolean => w === WAKE.impact).length,
      contacts,
      waves: shown.filter((child: Object3D): boolean => child.renderOrder === GROUND_LIGHT.order && child instanceof Mesh && child.material instanceof ShaderMaterial && child.material.uniforms['uRadius']?.value === radius).length,
      flashes: shown.filter((child: Object3D): boolean => child instanceof PointLight && child.intensity === SHOCKWAVE.waveLight * skill.vfx.light).length,
      marks: shown.filter((child: Object3D): boolean => atStrike(child) && child instanceof Mesh && child.material instanceof ShaderMaterial && child.material.uniforms['uShape'] !== undefined).length,
    };
  } finally {
    effects.clear();
    clearRainSteps();
  }
}

void test('the Reckoner parts a puddle with two wakes and keeps the nova, blade contact and flash', (): void => {
  const step = shapeSkill('reckoner_step');
  assert.deepEqual(landing(step, 1), { wakes: 2, contacts: 1, waves: 1, flashes: 1, marks: 0 });
  assert.deepEqual(landing(step, 0), { wakes: 0, contacts: 0, waves: 1, flashes: 1, marks: 0 });
});

void test('a leap with a ground punch still cracks the paving beneath the spray', (): void => {
  const step = shapeSkill('reckoner_step');
  assert.ok(step.delivery.type === 'nova');
  const punch: SkillDef = { ...step, delivery: { ...step.delivery, radius: 2 }, vfx: { ...step.vfx, punch: { dust: 14, kick: 4 } } };
  assert.equal(landing(punch, 0).marks, 1);
  assert.deepEqual(landing(punch, 1), { wakes: 2, contacts: 1, waves: 1, flashes: 1, marks: 1 });
});
