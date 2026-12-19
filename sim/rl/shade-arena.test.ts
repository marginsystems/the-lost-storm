import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import type { WorldEvent } from '../world/types.ts';
import type { ShadeAgent, ShadeArena } from './shade-arena.ts';
import { callSkills, createShadeArena, lifeBefore, SHADE_ARENA, shadeAgents, shadeReward, stepShadeArena } from './shade-arena.ts';
import { SHADE_OBS } from './shade-contract.ts';

const CONTENT: Content = loadContent();

function played(arena: ShadeArena, choose: (agent: ShadeAgent) => number): void {
  while (arena.outcome === 'running') {
    const choices: Map<number, number> = new Map<number, number>(shadeAgents(arena).map((agent: ShadeAgent): [number, number] => [agent.minionId, choose(agent)]));
    stepShadeArena(arena, choices);
  }
}

void test('the hero calls shades and fights waves until the arena ends, and the tally counts what the shades did', (): void => {
  const arena: ShadeArena = createShadeArena(CONTENT, 11);
  assert.ok(callSkills(CONTENT).includes(arena.call));
  let seen: number = 0;
  played(arena, (agent: ShadeAgent): number => {
    seen += 1;
    assert.equal(agent.obs.length, SHADE_OBS);
    return 1;
  });
  assert.notEqual(arena.outcome, 'running');
  assert.ok(seen > 0);
  assert.ok(arena.tally.called > 0);
  assert.ok(arena.tally.damage > 0);
  assert.ok(arena.world.time - arena.start <= SHADE_ARENA.timeLimit + 1);
});

void test('the same seed plays the same arena', (): void => {
  const one: ShadeArena = createShadeArena(CONTENT, 5);
  const other: ShadeArena = createShadeArena(CONTENT, 5);
  played(one, (): number => 1);
  played(other, (): number => 1);
  assert.deepEqual(one.tally, other.tally);
});

void test('shade damage pays by the share of the foe it takes, a kill pays more, and the hero hurt or dead costs, never past the life that was there', (): void => {
  const arena: ShadeArena = createShadeArena(CONTENT, 2);
  const foe = arena.world.monsters[0];
  assert.ok(foe !== undefined);
  arena.world.minions = [{ id: 999, def: [...CONTENT.minions.values()][0] ?? assert.fail('no minion'), ownerId: arena.world.player.id, calledBy: 'call', attack: CONTENT.skills.get('shade_strike') ?? assert.fail('no strike'), member: 0, recalledAt: null, slot: 0, lifetime: 9, pos: { x: 0, z: 0 }, facing: 0, moving: false, age: 1, timeLeft: 5, cooldown: 0, strikeLeft: 0, targetId: foe.id }];
  const life: number = arena.lives.get(foe.id) ?? assert.fail('no life');
  const strike = arena.world.minions[0]?.attack ?? assert.fail('no attack');
  const hit = (amount: number, killed: boolean, targetId: number, targetTeam: 'player' | 'monster'): WorldEvent => ({ type: 'damage', targetId, sourceId: arena.world.player.id, targetTeam, amount, crit: false, killed, pos: foe.pos, direction: { x: 1, z: 0 }, skill: strike, burn: false, shoveGraced: false });
  const full: Map<number, number> = lifeBefore(arena.world);
  const hero: number = arena.world.player.maxLife;
  assert.ok(Math.abs(shadeReward(arena, [hit(life / 2, false, foe.id, 'monster')], full) - SHADE_ARENA.reward.damage / 2) < 1e-9);
  const halfLeft: Map<number, number> = new Map<number, number>([...full, [foe.id, life / 2]]);
  assert.ok(Math.abs(shadeReward(arena, [hit(life * 3, true, foe.id, 'monster')], halfLeft) - (SHADE_ARENA.reward.damage / 2 + SHADE_ARENA.reward.kill)) < 1e-9);
  assert.ok(Math.abs(shadeReward(arena, [hit(hero / 4, false, arena.world.player.id, 'player')], full) + SHADE_ARENA.reward.heroHurt / 4) < 1e-9);
  const lowHero: Map<number, number> = new Map<number, number>([...full, [arena.world.player.id, hero / 10]]);
  assert.ok(Math.abs(shadeReward(arena, [hit(hero, false, arena.world.player.id, 'player')], lowHero) + SHADE_ARENA.reward.heroHurt / 10) < 1e-9);
  assert.equal(shadeReward(arena, [{ type: 'death', actorId: arena.world.player.id, team: 'player', pos: foe.pos, direction: { x: 1, z: 0 } }], full), -SHADE_ARENA.reward.heroDeath);
  assert.equal(arena.tally.kills, 1);
  assert.equal(arena.tally.heroDeaths, 1);
});
