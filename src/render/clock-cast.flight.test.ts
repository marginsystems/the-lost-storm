import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Scene, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { SKILLS } from '../../sim/world/skills.ts';
import type { ProjectileState } from '../../sim/world/types.ts';
import { arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { createClockCasts } from './clock-cast.ts';
import { createEffectKit, KIT_BUDGETS } from './effect-kit.ts';
import { createGhostWaves } from './ghost-wave.ts';
import type { ParticleSystem } from './particles.ts';
import { createProjectileViews, PROJECTILE_VIEWS } from './projectile-views.ts';
import { HAND_JEWEL } from './quarter-hand.ts';

const content = loadContent();
const quiet: ParticleSystem = { burst(): void {}, setDensity(): void {}, update(): void {}, clear(): void {} };

void test('the glint and its bounce follow the visible hand from the palm to the floor and leave with it', (): void => {
  const world = arena(25, content);
  const boss = place(world, 'timekeeper_gatekeeper', { x: 12, z: 15 });
  const skill = must(content.skills.get('keeper_bind'), 'binding hand');
  assert.equal(skill.delivery.type, 'projectile');
  const { range } = skill.delivery;
  const shot: ProjectileState = {
    id: 210, ownerId: boss.id, team: 'monster', faction: null, skill, direction: { x: 1, z: 0 }, from: { ...boss.pos },
    pos: { x: boss.pos.x + SKILLS.projectileOrigin, z: boss.pos.z }, distanceLeft: range,
    damageMin: 1, damageMax: 2, damagePercent: 1, critChance: 0, critMultiplier: 1, pierceLeft: 0, hitIds: [], echo: false,
  };
  const scene = new Scene();
  const palm = new Vector3(13.2, 2.45, 15.3);
  const castPalm = (): Vector3 => palm;
  let reduced: boolean = false;
  const still = (): boolean => reduced;
  const clock = createClockCasts(scene, castPalm, still);
  const views = createProjectileViews({
    scene, castPalm, still, kit: createEffectKit(scene, quiet, (): void => {}, () => KIT_BUDGETS.desktop),
    waves: createGhostWaves({ parent: scene, spray: (): void => {} }),
    spray: (): void => {}, ring: (): void => {}, flashLight: (): void => {},
    colorOf: (hex: string): Color => new Color(hex), tintOf: (): null => null, landed: (): void => {},
  });
  world.projectiles = [shot];
  views.spawn(shot, world);
  const hand = must(scene.children.at(-1), 'hand');
  const position = new Vector3();
  for (const distance of [0, 0.7, 1.5, 3, range]) {
    shot.distanceLeft = range - distance;
    shot.pos.x = boss.pos.x + SKILLS.projectileOrigin + distance;
    views.update(1 / 60, world);
    const lights = clock.update(world, views.handLights);
    assert.equal(lights.length, 1);
    const light = must(lights[0], 'light');
    const jewel = hand.localToWorld(position.set(0, 0, HAND_JEWEL));
    assert.ok(jewel.distanceTo(new Vector3(light.x, light.y, light.z)) < 1e-6);
    assert.ok(light.tail !== undefined && light.tail.dx < 0 && light.tail.dz === 0);
    assert.equal(light.strength > 0, distance < range);
    if (distance === 0) assert.equal(light.y, palm.y);
    if (distance === 3) {
      assert.equal(light.y, PROJECTILE_VIEWS.height);
      assert.ok(hand.rotation.z > 0);
      reduced = true;
      views.update(1 / 60, world);
      assert.equal(hand.rotation.z, 0);
      assert.equal(views.handLights.length, 1);
    }
  }
  world.projectiles = [];
  views.end({ type: 'projectile_end', id: shot.id, pos: shot.pos, hit: false, skill }, world);
  views.update(1 / 60, world);
  assert.equal(clock.update(world, views.handLights).length, 0);
  views.clear();
  clock.clear();
});
