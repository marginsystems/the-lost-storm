import assert from 'node:assert/strict';
import { test } from 'node:test';
import { faceAt } from '../../test/facing-support.ts';
import { must } from '../../test/support.ts';
import { run, shapeArena } from '../../test/shape-support.ts';
import { loadContent } from '../content/content.ts';
import type { AreaKindle } from '../content/shape-types.ts';
import type { Content, SkillDef } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { refreshPlayer } from './character.ts';
import type { ProjectileState } from './delivery-types.ts';
import { stepWorld } from './step.ts';
import type { World, WorldEvent } from './types.ts';

const content: Content = loadContent();
const DT: number = 1 / 60;
const FIREWALL: SkillDef = must(content.skills.get('firewall'), 'firewall');
const PIECE: SkillDef = must(content.skills.get(must(FIREWALL.trail ?? undefined, 'trail').skill), 'wall piece');
const KINDLE: AreaKindle = must(PIECE.delivery.type === 'area' ? PIECE.delivery.kindle : undefined, 'kindle');

function caster(skills: readonly string[]): World {
  const world: World = shapeArena([]);
  for (const id of skills) world.player.learned.push(id);
  world.player.bar = [...skills, ...Array.from({ length: 6 - skills.length }, (): null => null)];
  refreshPlayer(world);
  world.player.mana = world.player.stats.maxMana;
  faceAt(world.player, ahead(world, 4, 0));
  return world;
}

function ahead(world: World, forward: number, side: number): Vec2 {
  return { x: world.player.pos.x + forward, z: world.player.pos.z + side };
}

function press(world: World, slot: number, aim: Vec2, seconds: number): WorldEvent[] {
  world.player.mana = world.player.stats.maxMana;
  for (const id of Object.keys(world.player.cooldowns)) world.player.cooldowns[id] = 0;
  return [...stepWorld(world, [{ type: 'skill', slot, aim, targetId: null }], DT), ...run(world, seconds)];
}

function bursts(events: readonly WorldEvent[]): Vec2[] {
  return events.flatMap((event: WorldEvent): Vec2[] => (event.type === 'skill_impact' && event.skill.id === KINDLE.burst ? [event.origin] : []));
}

void test('a Firewall piece kindles what crosses it', (): void => {
  assert.ok(PIECE.delivery.type === 'area' && PIECE.delivery.blocks);
  assert.ok(KINDLE.damagePercent > 0);
});

void test('a projectile you send through your wall burns hotter and the wall erupts where it crossed', (): void => {
  const world: World = caster(['firewall', 'flashover']);
  const wallAt: Vec2 = ahead(world, 4, 0);
  press(world, 0, wallAt, 0.3);
  const events: WorldEvent[] = [];
  const seen: ProjectileState[] = [];
  events.push(...stepWorld(world, [{ type: 'skill', slot: 1, aim: ahead(world, 10, 0), targetId: null }], DT));
  for (let step: number = 0; step < 90; step += 1) {
    events.push(...stepWorld(world, [], DT));
    for (const shot of world.projectiles) if ((shot.kindledBy ?? []).length > 0 && !seen.includes(shot)) seen.push(shot);
  }
  assert.ok(seen.length > 0, 'a projectile crossed the wall');
  for (const shot of seen) {
    assert.equal(must(shot.kindledBy, 'kindled').length, 1);
    assert.ok(shot.damagePercent >= KINDLE.damagePercent - 1e-9, `${shot.damagePercent}`);
  }
  const middle: Vec2 | undefined = bursts(events).find((at: Vec2): boolean => Math.abs(at.x - wallAt.x) < 0.2 && Math.abs(at.z - wallAt.z) < 0.4);
  assert.ok(middle !== undefined, 'the straight shot erupted the wall where it crossed');
});

void test('a slam that lands on your wall makes it erupt, one that lands away does not', (): void => {
  const on: World = caster(['firewall', 'bellows']);
  press(on, 0, ahead(on, 5, 0), 0.3);
  assert.ok(bursts(press(on, 1, ahead(on, 5, 0), 0.4)).length > 0);
  const away: World = caster(['firewall', 'bellows']);
  press(away, 0, ahead(away, 0, -6), 0.3);
  assert.equal(bursts(press(away, 1, ahead(away, 0, 6), 0.4)).length, 0);
});

void test('a projectile kindles once however many walls it flies through', (): void => {
  const world: World = caster(['firewall', 'flashover']);
  press(world, 0, ahead(world, 3, 0), 0.3);
  press(world, 0, ahead(world, 5, 0), 0.3);
  press(world, 0, ahead(world, 7, 0), 0.3);
  const events: WorldEvent[] = [];
  let hottest: number = 0;
  events.push(...stepWorld(world, [{ type: 'skill', slot: 1, aim: ahead(world, 12, 0), targetId: null }], DT));
  for (let step: number = 0; step < 90; step += 1) {
    events.push(...stepWorld(world, [], DT));
    for (const shot of world.projectiles) hottest = Math.max(hottest, shot.damagePercent);
  }
  assert.ok(hottest > 0);
  assert.ok(hottest < (1 + KINDLE.damagePercent) * 1.5 - 1, `${hottest}`);
});

void test('a slam over a whole wall erupts it in a few places, not under every piece', (): void => {
  const world: World = caster(['firewall', 'bellows']);
  press(world, 0, ahead(world, 5, 0), 0.3);
  const erupted: Vec2[] = bursts(press(world, 1, ahead(world, 5, 0), 0.4));
  assert.ok(erupted.length > 0 && erupted.length <= 3, `${erupted.length}`);
});
