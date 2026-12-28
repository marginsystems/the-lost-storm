import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { arena, ARENA_CENTRE, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { createEffects } from './effects.ts';
import { GROUND_LIGHT, GROUND_LIGHT_FRAGMENT } from './ground-light.ts';
import { createIsoCamera } from './iso-camera.ts';
import type { ParticleSystem } from './particles.ts';

const content = loadContent();
const quiet: ParticleSystem = { burst(): void {}, setDensity(): void {}, update(): void {}, clear(): void {} };

function showsLaunchFan(owner: string, palm: Vector3 | null, echo: boolean): boolean {
  const world = arena(11, content);
  const caster = place(world, owner, ARENA_CENTRE);
  const scene = new Scene();
  const camera = createIsoCamera(new PerspectiveCamera(), { width: 1720, height: 1000 }, (): boolean => false);
  const effects = createEffects(scene, quiet, camera, (): void => {}, (): boolean => false, undefined, undefined, (): Vector3 | null => palm);
  const skill = must(content.skills.get('keeper_bind'), 'binding hand');
  const direction = { x: 1, z: 0 };
  effects.handle([{ type: 'skill_start', actorId: caster.id, skill, direction, windup: skill.windup, recovery: skill.recovery }], world);
  effects.handle([{ type: 'skill_impact', team: 'monster', actorId: caster.id, skill, direction, origin: caster.pos, hits: 0, echo }], world);
  effects.update(0.12, world);
  const visible: boolean = must(scene.getObjectByName('SpellTrails'), 'spell trails').visible;
  effects.clear();
  return visible;
}

void test('only a clock hand released from the animated palm suppresses the generic launch fan', (): void => {
  const palm = new Vector3(ARENA_CENTRE.x + 1, 2.3, ARENA_CENTRE.z);
  assert.equal(showsLaunchFan('timekeeper_gatekeeper', palm, false), false);
  assert.equal(showsLaunchFan('timekeeper_gatekeeper', null, false), true);
  assert.equal(showsLaunchFan('timekeeper_gatekeeper', palm, true), true);
  assert.equal(showsLaunchFan('timekeeper_rank', palm, false), true);
});

void test('short clock subdivisions stay visible below the longer hour marks', (): void => {
  const minor: number = GROUND_LIGHT.clock.minor;
  assert.ok(minor > 0 && minor < 0.5);
  assert.ok(GROUND_LIGHT_FRAGMENT.includes(`graduation *= mix(${minor.toFixed(4)}, 1.0, major);`));
});
