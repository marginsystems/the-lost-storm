import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARENA_CENTRE, ARENA_CONTENT, arena, place } from '../../test/arena-support.ts';
import { must } from '../../test/support.ts';
import { isWalkable, lineOfSight, lineWalkable, withBodies } from '../nav/grid.ts';
import { beginMonsterFrame, endMonsterFrame, hasBoss, monsterById, noiseMightReach } from './monster-index.ts';
import { roomAhead } from './queue.ts';
import { stepProjectiles } from './skills.ts';
import { spawnMonster } from './spawn.ts';
import type { MonsterState, ProjectileState, World } from './types.ts';

void test('monsterById and hasBoss reflect mid-tick spawns and array replacements', (): void => {
  const world: World = arena(11, ARENA_CONTENT);
  const first: MonsterState = place(world, 'test_shambler', ARENA_CENTRE);
  assert.equal(monsterById(world, first.id), first);
  assert.equal(hasBoss(world), false);
  const shamblerDef = must(ARENA_CONTENT.monsters.get('test_shambler'), 'shambler');
  const origin = { summonerId: null, scatter: 0, revived: false, level: 1 } as const;
  const second: MonsterState = spawnMonster(world, shamblerDef, 99, { x: ARENA_CENTRE.x + 2, z: ARENA_CENTRE.z }, origin);
  assert.equal(monsterById(world, second.id), second);
  const bossEntry = [...ARENA_CONTENT.monsters.values()].find((def): boolean => def.boss !== null);
  assert.ok(bossEntry !== undefined);
  const boss: MonsterState = spawnMonster(world, bossEntry, 100, { x: ARENA_CENTRE.x + 4, z: ARENA_CENTRE.z }, origin);
  assert.equal(monsterById(world, boss.id), boss);
  assert.equal(hasBoss(world), true);
  world.monsters = [first];
  assert.equal(monsterById(world, boss.id), undefined);
  assert.equal(hasBoss(world), false);
});

void test('roomAhead with MonsterFrame and stopBelow matches unindexed scan and noiseMightReach tracks event bounds', (): void => {
  const world: World = arena(13, ARENA_CONTENT);
  const mover: MonsterState = place(world, 'test_shambler', { x: ARENA_CENTRE.x, z: ARENA_CENTRE.z });
  const blocker: MonsterState = place(world, 'test_shambler', { x: ARENA_CENTRE.x, z: ARENA_CENTRE.z + 1.4 });
  const corpse: MonsterState = place(world, 'test_shambler', { x: ARENA_CENTRE.x, z: ARENA_CENTRE.z + 0.6 });
  corpse.alive = false;
  const plain: number = roomAhead(world, mover, 0);
  const frame = beginMonsterFrame(world);
  try {
    assert.equal(roomAhead(world, mover, 0, 1), plain);
    assert.equal(roomAhead(world, mover, 0, 1) < 1, plain < 1);
    blocker.pos.z += 5;
    assert.equal(roomAhead(world, mover, 0, 1) < 1, false);
    assert.equal(noiseMightReach(world, frame, { x: ARENA_CENTRE.x, z: ARENA_CENTRE.z }, 5), false);
    world.events.push({ type: 'death', actorId: corpse.id, team: 'monster', pos: { x: ARENA_CENTRE.x + 20, z: ARENA_CENTRE.z }, direction: { x: 0, z: 1 } });
    assert.equal(noiseMightReach(world, frame, { x: ARENA_CENTRE.x, z: ARENA_CENTRE.z }, 5), false);
    assert.equal(noiseMightReach(world, frame, { x: ARENA_CENTRE.x + 17, z: ARENA_CENTRE.z }, 5), true);
  } finally {
    endMonsterFrame(world);
  }
});

void test('shared projectile hitIds arrays stay synchronized across volley bolts past the Set threshold', (): void => {
  const world: World = arena(17, ARENA_CONTENT);
  const skill = must(ARENA_CONTENT.skills.get('millrace'), 'millrace');
  const sharedHits: number[] = [1001, 1002, 1003, 1004, 1005, 1006, 1007, 1008];
  const target: MonsterState = place(world, 'test_shambler', { x: ARENA_CENTRE.x + 1.2, z: ARENA_CENTRE.z });
  target.life = 10000;
  target.maxLife = 10000;
  const makeShot = (id: number): ProjectileState => ({
    id,
    ownerId: world.player.id,
    from: { x: ARENA_CENTRE.x, z: ARENA_CENTRE.z },
    team: 'player',
    faction: null,
    skill,
    pos: { x: ARENA_CENTRE.x, z: ARENA_CENTRE.z },
    direction: { x: 1, z: 0 },
    distanceLeft: 6,
    pierceLeft: 20,
    hitIds: sharedHits,
    echo: false,
    damageMin: 20,
    damageMax: 20,
    damagePercent: 0,
    critChance: 0,
    critMultiplier: 1.5,
  });
  world.projectiles.push(makeShot(500), makeShot(501));
  stepProjectiles(world, 0.2);
  const hitsOnTarget: number = world.events.filter((event): boolean => event.type === 'damage' && event.targetId === target.id).length;
  assert.equal(hitsOnTarget, 1);
  assert.equal(sharedHits.includes(target.id), true);
});

void test('dense nearTable and closure-free line checks match withBodies dynamic blockers', (): void => {
  const world: World = arena(19, ARENA_CONTENT);
  const center = { x: ARENA_CENTRE.x, z: ARENA_CENTRE.z };
  const across = { x: ARENA_CENTRE.x + 4, z: ARENA_CENTRE.z };
  assert.equal(isWalkable(world.grid, center.x, center.z), true);
  assert.equal(lineWalkable(world.grid, center, across), true);
  assert.equal(lineOfSight(world.grid, center, across), true);
  const blocked = withBodies(world.grid, [{ kind: 'capsule', from: { x: ARENA_CENTRE.x + 2, z: ARENA_CENTRE.z - 1 }, to: { x: ARENA_CENTRE.x + 2, z: ARENA_CENTRE.z + 1 }, radius: 0.7 }]);
  assert.equal(isWalkable(blocked, ARENA_CENTRE.x + 2, ARENA_CENTRE.z), false);
  assert.equal(lineWalkable(blocked, center, across), false);
  assert.equal(lineOfSight(blocked, center, across), false);
});
