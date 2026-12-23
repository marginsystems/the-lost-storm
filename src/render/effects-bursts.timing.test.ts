import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { dummy, offset, shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import type { EffectBurstKit } from './effects-bursts.ts';
import { EFFECT_BURSTS, FLASK_BURST, handleEchoBurst, handleHazardBurst, handleReviveBurst, handleWorldBurst } from './effects-bursts.ts';
import type { BurstOptions } from './particles.ts';
import type { Telegraphs } from './telegraphs.ts';

interface Recorded {
  readonly gathers: number[];
  readonly fronts: number[];
  readonly rings: { readonly radius: number; readonly duration: number }[];
  readonly sprays: number[];
  readonly bursts: number[];
  readonly flashes: number[];
  readonly traumas: number[];
  readonly cancelled: number[];
}

function makeKit(): { readonly kit: EffectBurstKit; readonly recorded: Recorded } {
  const recorded: Recorded = { gathers: [], fronts: [], rings: [], sprays: [], bursts: [], flashes: [], traumas: [], cancelled: [] };
  const telegraphs: Telegraphs = {
    start(): void {
      return;
    },
    field(): void {
      return;
    },
    fieldLook(): undefined {
      return undefined;
    },
    cancel(): void {
      return;
    },
    update(): void {
      return;
    },
    clear(): void {
      return;
    },
    active: 0,
  };
  const kit: EffectBurstKit = {
    gather(_x: number, _z: number, _color: Color, duration: number): void {
      recorded.gathers.push(duration);
    },
    front(_x: number, _z: number, radius: number): void {
      recorded.fronts.push(radius);
    },
    ring(_x: number, _z: number, radius: number, _color: Color, duration: number): void {
      recorded.rings.push({ radius, duration });
    },
    spray(_x: number, _y: number, _z: number, _color: Color, count: number, _overrides: Partial<BurstOptions>): void {
      recorded.sprays.push(count);
    },
    burst(_x: number, _z: number, radius: number): void {
      recorded.bursts.push(radius);
    },
    flashLight(_x: number, _y: number, _z: number, _color: Color, intensity: number): void {
      recorded.flashes.push(intensity);
    },
    colorOf: (hex: string): Color => new Color(hex),
    cancelOwned(owner: number): void {
      recorded.cancelled.push(owner);
    },
    trauma(amount: number): void {
      recorded.traumas.push(amount);
    },
    markMomentous(): void {
      return;
    },
    telegraphs,
  };
  return { kit, recorded };
}

void test('a flask draws its light in to whoever drinks and never lays a coloured spot that reads as a warning', (): void => {
  const world: World = shapeArena([]);
  const { kit, recorded } = makeKit();
  handleWorldBurst(kit, { type: 'flask_used', slot: 0, flask: 'life_flask', resource: 'life', pos: { ...world.player.pos } }, world);
  assert.deepEqual(recorded.rings, []);
  assert.deepEqual(recorded.gathers, [FLASK_BURST.drawTime]);
  assert.deepEqual(recorded.sprays, [FLASK_BURST.count]);
});

void test('a new level throws arms of light out along the floor and never a ring, and only your own level moves your camera', (): void => {
  const world: World = shapeArena([]);
  const { kit, recorded } = makeKit();
  handleWorldBurst(kit, { type: 'level_up', hero: world.player.id, level: 2 }, world);
  assert.deepEqual(recorded.rings, []);
  assert.deepEqual(recorded.fronts, [EFFECT_BURSTS.levelReach]);
  assert.deepEqual(recorded.flashes, [EFFECT_BURSTS.levelLight]);
  assert.deepEqual(recorded.traumas, [EFFECT_BURSTS.levelShake]);
  const friend = { ...world.player, id: world.player.id + 100 };
  handleWorldBurst(kit, { type: 'level_up', hero: friend.id, level: 2 }, { ...world, heroes: [world.player, friend] });
  assert.equal(recorded.fronts.length, 2);
  assert.equal(recorded.traumas.length, 1);
});

void test('a checkpoint, a new phase and the fall of a boss send broken arms of light out, never a closed ring, and the fall is the widest', (): void => {
  const world: World = shapeArena([]);
  const boss: MonsterState = dummy(world, offset(3, 0));
  const { kit, recorded } = makeKit();
  handleWorldBurst(kit, { type: 'checkpoint', hero: world.player.id, checkpoint: 'gate', pos: { ...world.player.pos } }, world);
  handleWorldBurst(kit, { type: 'boss_phase', monsterId: boss.id, phase: 1 }, world);
  handleWorldBurst(kit, { type: 'boss_defeated', monsterId: boss.id, monster: boss.def.id, heroes: [world.player.id], firstFor: [], yielded: false }, world);
  assert.deepEqual(recorded.rings, []);
  assert.deepEqual(recorded.fronts, [EFFECT_BURSTS.checkpointReach, EFFECT_BURSTS.phaseReach, ...EFFECT_BURSTS.defeatReaches]);
  assert.equal(Math.max(...recorded.fronts), EFFECT_BURSTS.defeatReaches[0]);
});

void test('handleEchoBurst draws an after-image ring, sparks, and light flash for replayed blows', (): void => {
  const world: World = shapeArena([]);
  const replay = must(world.content.skills.get('keeper_replay'), 'keeper_replay');
  const { kit, recorded } = makeKit();
  handleEchoBurst(kit, {
    type: 'skill_impact',
    actorId: 10,
    team: 'monster',
    skill: replay,
    origin: { x: 4, z: 2 },
    direction: { x: 0, z: 1 },
    hits: 0,
    echo: true,
  });
  assert.equal(recorded.rings.length, 1);
  assert.equal(recorded.rings[0]?.duration, EFFECT_BURSTS.echoRingTime);
  assert.deepEqual(recorded.sprays, [EFFECT_BURSTS.echoSparks]);
  assert.deepEqual(recorded.flashes, [EFFECT_BURSTS.echoLight]);
});

void test('an echo that is a shot brings its own release and adds no burst at the caster', (): void => {
  const world: World = shapeArena([]);
  const { kit, recorded } = makeKit();
  handleEchoBurst(kit, {
    type: 'skill_impact',
    actorId: world.player.id,
    team: 'player',
    skill: must(world.content.skills.get('ghost_wave'), 'ghost_wave'),
    origin: { x: 4, z: 2 },
    direction: { x: 0, z: 1 },
    hits: 0,
    echo: true,
  });
  assert.deepEqual([recorded.rings.length, recorded.sprays.length, recorded.flashes.length], [0, 0, 0]);
});

void test('handleReviveBurst draws a visible stitch burst on the raised monster and a thread from the mender', (): void => {
  const world: World = shapeArena([]);
  const mender: MonsterState = dummy(world, offset(2, 0));
  const raised: MonsterState = { ...dummy(world, offset(6, 0)), id: mender.id + 50 };
  world.monsters = [mender, raised];
  const { kit, recorded } = makeKit();
  handleReviveBurst(kit, { type: 'revive', monsterId: raised.id, corpseId: 99, by: mender.id }, world);
  assert.equal(recorded.rings.length, 1);
  assert.equal(recorded.rings[0]?.radius, EFFECT_BURSTS.reviveRing);
  assert.equal(recorded.flashes.length, 1);
  assert.equal(recorded.sprays.length, 1 + EFFECT_BURSTS.reviveThreadSteps);
  assert.equal(recorded.sprays[0], EFFECT_BURSTS.reviveSparks);
});

void test('ending a slowing field emits a soft dissipation cue instead of a damaging shockwave', (): void => {
  const world: World = shapeArena([]);
  const fieldSkill = [...world.content.skills.values()].find((skill): boolean => skill.delivery.type === 'field');
  assert.ok(fieldSkill !== undefined);
  const { kit, recorded } = makeKit();
  handleHazardBurst(kit, {
    type: 'hazard',
    burst: true,
    hits: 0,
    hazard: {
      id: 77,
      ownerId: 10,
      from: { x: 3, z: 5 },
      team: 'monster',
      faction: 'still',
      pos: { x: 3, z: 5 },
      radius: 3.5,
      skill: fieldSkill,
      delay: 4,
      damageMin: 1,
      damageMax: 1,
      damagePercent: 1,
      critChance: 0,
      critMultiplier: 1.5,
      timeLeft: 0,
    },
  });
  assert.deepEqual(recorded.cancelled, [77]);
  assert.equal(recorded.bursts.length, 0);
  assert.equal(recorded.traumas.length, 0);
  assert.equal(recorded.rings.length, 1);
  assert.equal(recorded.rings[0]?.duration, EFFECT_BURSTS.fieldEndRingTime);
  assert.deepEqual(recorded.sprays, [EFFECT_BURSTS.fieldEndSparks]);
});
