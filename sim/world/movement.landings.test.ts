import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARENA_CENTRE, arena, place } from '../../test/arena-support.ts';
import { distance } from '../math.ts';
import type { Vec2 } from '../math.ts';
import { stepWorld } from './step.ts';
import type { MonsterState, World } from './types.ts';

for (const kind of ['slagback', 'slagback_elder']) {
  void test(`${kind} jumps stay continuous through a crowded landing and spread out after impact`, (): void => {
    const world: World = arena(9);
    const pack: MonsterState[] = Array.from({ length: 4 }, (_: unknown, i: number): MonsterState => {
      const angle: number = i * Math.PI / 2;
      return place(world, kind, { x: ARENA_CENTRE.x + 4 + Math.cos(angle) * 0.8, z: ARENA_CENTRE.z + Math.sin(angle) * 2 });
    });
    for (const monster of pack) monster.summonTimer = 10;
    const impacts = new Set<number>();
    const dt: number = 1 / 60;
    let widest: number = 0;
    for (let tick: number = 0; tick < 180; tick += 1) {
      world.player.pos = { ...ARENA_CENTRE };
      world.player.life = world.player.maxLife;
      const before = new Map<MonsterState, Vec2>();
      for (const monster of pack) before.set(monster, { ...monster.pos });
      for (const event of stepWorld(world, [], dt)) {
        if (event.type === 'skill_impact' && event.skill.leap !== null && event.hits > 0) impacts.add(event.actorId);
      }
      for (const [monster, pos] of before) widest = Math.max(widest, distance(pos, monster.pos));
    }
    assert.ok(widest <= 11 * dt, `moved ${widest} in one frame`);
    assert.equal(impacts.size, pack.length);
    for (const a of pack) {
      for (const b of pack) {
        if (a !== b) assert.ok(distance(a.pos, b.pos) > a.radius + b.radius - 0.1);
      }
    }
  });
}
