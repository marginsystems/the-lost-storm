import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Mesh, Scene, ShaderMaterial, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { facingOf } from '../../sim/math.ts';
import { SKILLS, startSkill } from '../../sim/world/skills.ts';
import type { ProjectileState } from '../../sim/world/types.ts';
import { arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { createClockCasts } from './clock-cast.ts';
import { createEffectKit, KIT_BUDGETS } from './effect-kit.ts';
import { createGhostWaves } from './ghost-wave.ts';
import type { ParticleSystem } from './particles.ts';
import { createProjectileViews, PROJECTILE_VIEWS } from './projectile-views.ts';
import { createTelegraphs } from './telegraphs.ts';

const direction = { x: 0, z: 1 };
const content = loadContent();
const skill = must(content.skills.get('keeper_bind'), 'binding hour');

void test('a brass hand gathers against the live palm and releases or cancels without leaving a light', (): void => {
  const world = arena(17, content);
  const boss = place(world, 'timekeeper_gatekeeper', { x: 12, z: 15 });
  const scene = new Scene();
  const palm = new Vector3(12.15, 2.12, 15.9);
  const casts = createClockCasts(scene, (): Vector3 => palm, (): boolean => false);
  const start = { type: 'skill_start', actorId: boss.id, skill, direction, windup: skill.windup, recovery: skill.recovery } as const;
  boss.facing = facingOf(direction);
  startSkill(world, boss, skill, direction);
  assert.ok(casts.start(boss, start));
  const action = must(boss.action, 'windup');
  action.timeLeft = action.windup * 0.6;
  const early = must(casts.update(world)[0], 'charge');
  const held = must(scene.children[0], 'clock hand');
  assert.ok(held.position.equals(palm));
  const size = must(held.children[0], 'needle').scale.x;
  palm.y += 0.51;
  action.timeLeft = action.windup * 0.04;
  const late = must(casts.update(world)[0], 'light');
  assert.equal(late.y, palm.y);
  assert.ok(held.position.equals(palm) && late.strength > early.strength);
  assert.ok(must(held.children[0], 'needle').scale.x > size);
  const release = casts.release({ type: 'skill_impact', actorId: boss.id, team: 'monster', skill, origin: boss.pos, direction, hits: 0, echo: false });
  assert.ok(release !== null && release.equals(palm));
  assert.equal(casts.update(world).length, 0);
  assert.equal(scene.children.length, 0);
  assert.ok(casts.start(boss, start));
  boss.action = null;
  assert.equal(casts.update(world).length, 0);
  assert.equal(scene.children.length, 0);
});

void test('the released hand follows its launch pose once, then meets the authoritative shot on its flight path', (): void => {
  const world = arena(22, content);
  const boss = place(world, 'timekeeper_gatekeeper', { x: 12, z: 15 });
  const scene = new Scene();
  const palm = new Vector3(12.2, 2.45, 16.2);
  const quiet: ParticleSystem = { burst(): void {}, setDensity(): void {}, update(): void {}, clear(): void {} };
  const views = createProjectileViews({
    scene, castPalm: (): Vector3 => palm,
    kit: createEffectKit(scene, quiet, (): void => {}, () => KIT_BUDGETS.desktop),
    waves: createGhostWaves({ parent: scene, spray: (): void => {} }),
    spray: (): void => {}, ring: (): void => {}, flashLight: (): void => {},
    colorOf: (hex: string): Color => new Color(hex), tintOf: (): null => null,
    landed: (): void => {}, still: (): boolean => false,
  });
  const delivery = skill.delivery;
  assert.equal(delivery.type, 'projectile');
  const shot: ProjectileState = {
    id: 77, ownerId: boss.id, team: 'monster', faction: null, skill, direction, from: { ...boss.pos },
    pos: { x: boss.pos.x, z: boss.pos.z + SKILLS.projectileOrigin }, distanceLeft: delivery.range,
    damageMin: 1, damageMax: 2, damagePercent: 1, critChance: 0, critMultiplier: 1, pierceLeft: 0, hitIds: [], echo: false,
  };
  world.projectiles = [shot];
  views.spawn(shot, world);
  const hand = must(scene.children.at(-1), 'projectile');
  palm.y = 1.26;
  views.update(1 / 60, world);
  assert.ok(Math.abs(hand.position.y - 2.45) < 1e-6);
  assert.ok(hand.scale.x < 1);
  assert.equal(shot.pos.x, boss.pos.x);
  shot.distanceLeft -= 1;
  shot.pos.z += 1;
  views.update(1 / 60, world);
  assert.ok(hand.position.y > PROJECTILE_VIEWS.height && hand.position.y < 2.45);
  shot.distanceLeft -= 3;
  shot.pos.z += 3;
  views.update(1 / 60, world);
  assert.ok(hand.position.equals(new Vector3(shot.pos.x, PROJECTILE_VIEWS.height, shot.pos.z)));
  assert.equal(hand.scale.x, 1);
  views.clear();
});

void test('clock marks advance across the fixed and fully visible boss threat without changing ordinary shots', (): void => {
  const world = arena(13, content);
  const boss = place(world, 'timekeeper_gatekeeper', { x: 13, z: 15 });
  const rank = place(world, 'timekeeper_rank', { x: 17, z: 15 });
  const scene = new Scene();
  const tells = createTelegraphs(scene);
  assert.equal(skill.delivery.type, 'projectile');
  for (const actor of [boss, rank]) {
    actor.facing = facingOf(direction);
    startSkill(world, actor, skill, direction);
    const action = must(actor.action, 'windup');
    tells.start(actor.id, 'actor', actor.pos, direction, skill, action.windup, new Color(), 0, world);
    const lane = must(scene.children[0], 'lane').children[0];
    assert.ok(lane instanceof Mesh && lane.material instanceof ShaderMaterial);
    for (const value of [0.25, 0.5, 0.75]) {
      action.timeLeft = action.windup * (1 - value);
      tells.update(0.1, world);
      assert.equal(lane.material.uniforms['uFront']?.value, 1);
      assert.equal(lane.material.uniforms['uClock']?.value, actor === boss ? value : -1);
      assert.equal(lane.material.uniforms['uRadius']?.value, skill.delivery.radius + (actor === boss ? world.player.radius : 0));
    }
    tells.clear();
  }
});
