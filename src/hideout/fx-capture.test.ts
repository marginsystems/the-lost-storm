import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillDef } from '../../sim/content/types.ts';
import { chosenVariant } from '../../sim/stats.ts';
import { startSkill, stepAction } from '../../sim/world/skills.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import { captureHideoutFx, createFxCaptureState } from './fx-capture.ts';

const CONTENT: Content = loadContent();

function skill(id: string): SkillDef {
  const found: SkillDef | undefined = CONTENT.skills.get(id);
  assert.ok(found !== undefined, id);
  return found;
}

function hideoutWorld(): World {
  const world: World = createWorld(CONTENT, { seed: 5, save: null });
  const zone = CONTENT.zones.get('hideout');
  assert.ok(zone !== undefined);
  world.zone = zone;
  return world;
}

void test('captureHideoutFx stays silent outside Hideout and ignores non-player actors', (): void => {
  const world: World = createWorld(CONTENT, { seed: 1, save: null });
  const state = createFxCaptureState();
  const cleave: SkillDef = skill('cleave');
  const outside = captureHideoutFx(world, [{ type: 'skill_start', actorId: world.player.id, skill: cleave, direction: { x: 1, z: 0 }, windup: 0.2, recovery: 0.2 }], state);
  assert.deepEqual(outside, []);

  const town: World = hideoutWorld();
  const otherActor = captureHideoutFx(town, [{ type: 'skill_start', actorId: town.player.id + 99, skill: cleave, direction: { x: 1, z: 0 }, windup: 0.2, recovery: 0.2 }], state);
  assert.deepEqual(otherActor, []);
});

void test('captureHideoutFx translates local Hideout combat, movement, flask, level_up and portal events', (): void => {
  const world: World = hideoutWorld();
  const state = createFxCaptureState();
  const cleave: SkillDef = skill('cleave');
  const comboB: SkillDef = { ...cleave, animation: 'attack_b' };
  const stormBolt: SkillDef = skill('storm_bolt');
  const fireBurst: SkillDef = skill('fire_burst');
  const emberSwift: SkillDef = skill('ember_swift');
  const mistStep: SkillDef = skill('mist_step');

  const events: readonly WorldEvent[] = [
    { type: 'skill_start', actorId: world.player.id, skill: comboB, direction: { x: 1, z: 0 }, windup: 0.2, recovery: 0.3 },
    { type: 'skill_impact', actorId: world.player.id, team: 'player', skill: cleave, origin: { x: 10, z: 12 }, direction: { x: 1, z: 0 }, hits: 0, echo: true },
    { type: 'blink', actorId: world.player.id, skill: mistStep, from: { x: 10, z: 12 }, to: { x: 16, z: 12 } },
    {
      type: 'projectile_spawn',
      projectile: {
        id: 1,
        ownerId: world.player.id,
        from: { x: 16, z: 12 },
        team: 'player',
        faction: null,
        skill: stormBolt,
        damageMin: 1,
        damageMax: 2,
        damagePercent: 100,
        critChance: 0,
        critMultiplier: 1.5,
        pos: { x: 16, z: 12 },
        direction: { x: 0, z: 1 },
        distanceLeft: 19,
        pierceLeft: 0,
        hitIds: [],
        echo: false,
      },
    },
    {
      type: 'area',
      stage: 'start',
      hits: 0,
      area: {
        id: 2,
        ownerId: world.player.id,
        from: { x: 16, z: 12 },
        pos: { x: 18, z: 12 },
        toward: { x: 1, z: 0 },
        reach: 0,
        skill: fireBurst,
        offence: { sourceId: world.player.id, team: 'player', faction: null, damageMin: 1, damageMax: 2, damagePercent: 100, critChance: 0, critMultiplier: 1.5 },
        timeLeft: 1.3,
        pulseLeft: 0.5,
        pulses: 0,
      },
    },
    { type: 'flask_used', slot: 0, flask: 'life_1', resource: 'life', pos: { x: 16, z: 12 } },
    { type: 'level_up', hero: world.player.id, level: 2 },
    { type: 'portal', stage: 'arrived', zone: 'hideout', pos: { x: 20, z: 22 } },
    { type: 'skill_start', actorId: world.player.id, skill: emberSwift, direction: { x: 1, z: 0 }, windup: 0, recovery: 0 },
  ];

  const captured = captureHideoutFx(world, events, state);
  assert.deepEqual(
    captured.map((entry): string => entry.kind),
    ['skill_start', 'skill_impact', 'blink', 'projectile', 'area', 'flask', 'level_up', 'portal', 'skill_start', 'action_end'],
  );
  const first = captured[0];
  assert.ok(first !== undefined && first.kind === 'skill_start');
  assert.equal(first.anim, 'attack_b');
  const ended = captured.at(-1);
  assert.deepEqual(ended, { kind: 'action_end', reason: 'travel', skill: 'ember_swift' });
});

void test('a Worn Crossbow keeps Cleave on the bar and sends Quarrel for the entire shot', (): void => {
  const world = hideoutWorld();
  const weapon = CONTENT.itemBases.get('worn_crossbow');
  assert.ok(weapon);
  const shot = chosenVariant(CONTENT, skill('cleave'), [], [], weapon.variants);
  const player = world.player;
  player.facing = 0;
  player.pos = { ...world.zone.playerStart };
  startSkill(world, player, shot, { x: 0, z: 1 });
  assert.equal(player.action?.skill.id, 'cleave');
  stepAction(world, player, shot.windup + 0.1);
  const frames = captureHideoutFx(world, world.events, createFxCaptureState());
  assert.deepEqual(frames.map((frame) => [frame.kind, 'skill' in frame ? frame.skill : null]), [
    ['skill_start', 'quarrel'],
    ['projectile', 'quarrel'],
    ['skill_impact', 'quarrel'],
  ]);
});
