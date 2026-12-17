import assert from 'node:assert/strict';
import { test } from 'node:test';
import { faceAt } from '../../test/facing-support.ts';
import { must } from '../../test/support.ts';
import { run, shapeArena } from '../../test/shape-support.ts';
import { loadContent } from '../content/content.ts';
import type { SkillTrail } from '../content/combat-types.ts';
import type { Content, SkillDef } from '../content/types.ts';
import { distance } from '../math.ts';
import type { Vec2 } from '../math.ts';
import { placeArea } from './areas.ts';
import { refreshPlayer } from './character.ts';
import { offenceOf } from './combat.ts';
import { piecesPerWall } from './laid-wall.ts';
import { stepWorld } from './step.ts';
import type { AreaState, World } from './types.ts';

const content: Content = loadContent();
const DT: number = 1 / 60;
const FIREWALL: SkillDef = must(content.skills.get('firewall'), 'firewall');
const TRAIL: SkillTrail = must(FIREWALL.trail ?? undefined, 'firewall trail');

function caster(): World {
  const world: World = shapeArena([]);
  world.player.learned.push('firewall');
  world.player.bar = ['firewall', null, null, null, null, null];
  refreshPlayer(world);
  world.player.mana = world.player.stats.maxMana;
  faceAt(world.player, ahead(world, 4, 0));
  return world;
}

function ahead(world: World, forward: number, side: number): Vec2 {
  return { x: world.player.pos.x + forward, z: world.player.pos.z + side };
}

function tap(world: World, aim: Vec2): void {
  world.player.mana = world.player.stats.maxMana;
  world.player.cooldowns['firewall'] = 0;
  stepWorld(world, [{ type: 'skill', slot: 0, aim, targetId: null }], DT);
  run(world, 0.3);
}

function pieces(world: World): AreaState[] {
  return world.areas.filter((area: AreaState): boolean => area.skill.id === TRAIL.skill && area.ownerId === world.player.id && area.timeLeft > 0);
}

function walls(world: World): AreaState[] {
  return pieces(world).filter((area: AreaState): boolean => area.laidBy === FIREWALL.id);
}

function ends(area: AreaState): readonly Vec2[] {
  return [area.pos, { x: area.pos.x + area.toward.x * area.reach, z: area.pos.z + area.toward.z * area.reach }];
}

void test('Firewall is one press that lays its wall across the aim, not a held stroke', (): void => {
  assert.equal(FIREWALL.press, null);
  assert.equal(TRAIL.from, 'across');
  const segment: SkillDef = must(content.skills.get(TRAIL.skill), TRAIL.skill);
  assert.ok(segment.delivery.type === 'area' && segment.delivery.blocks);
});

void test('one tap raises a straight wall of the full span centred on the aim, square to it', (): void => {
  const world: World = caster();
  const aim: Vec2 = ahead(world, 4, 0);
  tap(world, aim);
  const laid: AreaState[] = pieces(world);
  assert.equal(laid.length, piecesPerWall(TRAIL));
  const total: number = laid.reduce((sum: number, area: AreaState): number => sum + area.reach, 0);
  assert.ok(Math.abs(total - TRAIL.span) < 1e-6, `${total}`);
  for (const area of laid) {
    assert.ok(Math.abs(area.toward.x) < 1e-6, `${area.toward.x}`);
    for (const end of ends(area)) assert.ok(Math.abs(end.x - aim.x) < 0.1, `${end.x} vs ${aim.x}`);
  }
  const spread: number[] = laid.flatMap((area: AreaState): number[] => ends(area).map((end: Vec2): number => end.z - aim.z));
  assert.ok(Math.abs(Math.min(...spread) + TRAIL.span / 2) < 1e-6 && Math.abs(Math.max(...spread) - TRAIL.span / 2) < 1e-6, spread.join(','));
});

void test('an aim past the reach or past solid ground raises the wall at the last clear spot before it', (): void => {
  const world: World = caster();
  tap(world, ahead(world, 60, 0));
  const laid: AreaState[] = pieces(world);
  assert.ok(laid.length > 0);
  for (const area of laid) {
    const out: number = area.pos.x - world.player.pos.x;
    assert.ok(out > 0.5 && out <= TRAIL.range + 1e-6, `${out}`);
  }
});

void test('the caster is free again almost at once', (): void => {
  const world: World = caster();
  stepWorld(world, [{ type: 'skill', slot: 0, aim: ahead(world, 4, 0), targetId: null }], DT);
  run(world, FIREWALL.windup + FIREWALL.recovery + 0.05);
  assert.equal(world.player.action, null);
});

void test('a fourth wall puts out the oldest, so three stand at once', (): void => {
  const world: World = caster();
  const first: Vec2 = ahead(world, 2, 0);
  tap(world, first);
  tap(world, ahead(world, 4, 0));
  tap(world, ahead(world, 6, 0));
  assert.equal(walls(world).length, 3 * piecesPerWall(TRAIL));
  tap(world, ahead(world, 8, 0));
  const standing: AreaState[] = walls(world);
  assert.equal(standing.length, 3 * piecesPerWall(TRAIL));
  assert.ok(standing.every((area: AreaState): boolean => distance(area.pos, first) > 1), 'the first wall is gone');
});

void test('a wall goes up within a moment of the press even while running the other way', (): void => {
  const world: World = caster();
  stepWorld(world, [{ type: 'move', held: true, dest: ahead(world, -12, -6) }], DT);
  run(world, 0.4);
  const aim: Vec2 = ahead(world, 5, 3);
  stepWorld(world, [{ type: 'skill', slot: 0, aim, targetId: null }], DT);
  let steps: number = 1;
  while (pieces(world).length === 0 && steps < 60) {
    stepWorld(world, [], DT);
    steps += 1;
  }
  assert.ok(pieces(world).length > 0);
  assert.ok(steps * DT <= FIREWALL.windup + 0.25, `${steps * DT} s`);
});

void test('a Firewall press never puts out the wall Ember Swift left behind', (): void => {
  const world: World = caster();
  const piece: SkillDef = must(content.skills.get(TRAIL.skill), TRAIL.skill);
  for (let index: number = 0; index < 10; index += 1) placeArea(world, offenceOf(world.player), piece, ahead(world, -2 - index, -6), { x: -1, z: 0 }, 1);
  const flown: AreaState[] = pieces(world);
  for (let wall: number = 0; wall < 4; wall += 1) tap(world, ahead(world, 2 + wall * 2, 0));
  for (const area of flown) assert.ok(area.timeLeft > 0);
});
