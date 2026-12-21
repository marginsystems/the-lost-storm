import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { DUEL_KIT } from '../rl/kit.ts';
import { depthLevel } from './run-state.ts';
import { readyBenchHero } from './bench-hero.ts';
import { stepWorld } from './step.ts';
import { refreshPlayer } from './character.ts';
import { pickTarget } from './target.ts';
import { kill } from './combat.ts';
import { setOut } from './run-table.ts';
import type { Command, MonsterState, World, WorldEvent } from './types.ts';

const content: Content = loadContent();
const CAVE: string = 'under_hall';


function descentWorld(seed: number = 6, bestDepth: number = 0): World {
  const world: World = worldIn(content, content.world.town, seed);
  world.player.level = content.runTable.minLevel;
  world.player.gold = 100000;
  world.player.waypoints.push(CAVE, 'storm_eye');
  world.player.visited.push(CAVE, 'storm_eye');
  world.run.bestDepth = bestDepth;
  world.run.clears = bestDepth;
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
  return world;
}

function setup(seed: number, depth: number = 1): World {
  const world: World = descentWorld(seed, depth - 1);
  setOut(world, { zone: CAVE, depth, pins: [] });
  assert.notEqual(world.runTrial, null);
  const trial = must(world.runTrial, 'trial');
  assert.equal(trial.depth, depth);
  assert.ok(trial.goal > 0);
  assert.equal(trial.wardenId, null);

  world.events = [];
  const initial: readonly MonsterState[] = world.monsters.slice();
  for (const monster of initial) {
    if (world.runTrial?.wardenId !== null) break;
    if (!monster.alive) continue;
    kill(world, monster, { x: 1, z: 0 });
  }

  assert.notEqual(trial.wardenId, null);
  const wardenEvent = world.events.find((event: WorldEvent): boolean => event.type === 'descent_warden');
  assert.notEqual(wardenEvent, undefined);
  const warden: MonsterState = must(world.monsters.find((monster: MonsterState): boolean => monster.id === trial.wardenId), 'warden');
  assert.equal(warden.alive, true);
  assert.equal(warden.aggro, true);
  assert.equal(warden.level, depthLevel(content.runTable.depths, depth));
  const rank = must(warden.def.rank, 'warden rank');
  assert.equal(rank.id, 'rare');
  assert.equal(rank.leader, true);

  world.monsters = [warden];
  world.player.pos = { x: warden.pos.x + 1.4, z: warden.pos.z };
  warden.spawnTime = 0;
  return world;
}

void test('each Under Hall Warden finishes attacks through sustained fast Millwheel and only flinches on a break', (): void => {
  const seen = new Set<string>();
  for (const seed of [1, 3, 6]) {
    const world = setup(seed);
    const player = world.player;
    const warden = must(world.monsters[0], 'warden');
    seen.add(warden.def.id);
    assert.equal(pickTarget(world.monsters, null, null, 0, world.runTrial?.wardenId)?.kind, 'boss');
    const skill = 'cleave_millwheel';
    player.learned.push(skill);
    player.bar = [skill, null, null, null, null, 'dodge_roll'];
    refreshPlayer(world);
    player.stats = { ...player.stats, attackSpeed: 2 };
    player.maxLife = player.life = warden.maxLife = warden.life = 10000000;
    let strikes = 0;
    let attacks = 0;
    let hits = 0;
    let breaks = 0;
    let reactions = 0;
    for (let step = 0; step < 600; step += 1) {
      player.life = player.maxLife;
      player.mana = player.stats.maxMana;
      const commands: Command[] = [{ type: 'hold', slot: 0, down: true }, { type: 'steer', aim: { ...player.pos } }];
      if (player.action === null) commands.push({ type: 'skill', slot: 0, aim: { ...warden.pos }, targetId: warden.id });
      for (const event of stepWorld(world, commands, 1 / 30)) {
        if (event.type === 'skill_impact' && event.actorId === warden.id) attacks += 1;
        if (event.type === 'damage' && event.targetId === player.id) hits += 1;
        if (event.type === 'damage' && event.targetId === warden.id && event.skill.id === skill) {
          strikes += 1;
          if (event.staggered === true) reactions += 1;
        }
        if (event.type === 'stun' && event.monsterId === warden.id) breaks += 1;
      }
    }
    const report = JSON.stringify({ seed, attacks, hits, strikes, breaks, reactions });
    assert.ok(player.alive && warden.alive, report);
    assert.ok(attacks >= 3 && hits >= 2 && strikes >= 60, report);
    assert.ok(breaks >= 1 && breaks <= 2, report);
    assert.equal(reactions, breaks, report);
  }
  assert.equal(seen.size, 3);
});

void test('standing still at depth 32 under sustained Millwheel faces real Warden pressure without refills', (context: TestContext): void => {
  const skill = 'cleave_millwheel';
  for (const seed of [1, 3, 6]) {
    for (const level of [71, 80]) {
      const world = setup(seed, 32);
      const player = world.player;
      const warden = must(world.monsters[0], 'warden');
      for (const piece of DUEL_KIT.armour) {
        player.equipped[piece.slot] = { uid: world.nextItemUid++, base: piece.base, rarity: DUEL_KIT.rarity, level, affixes: [], ledger: null };
      }
      assert.deepEqual(readyBenchHero(world, { seed, level, weapon: 'the_millwheel', bar: [skill] }), []);
      const start = { ...player.pos };
      let strikes = 0;
      let hits = 0;
      let ticks = 0;
      let leastMana = player.mana;
      while (ticks < 900 && player.alive && warden.alive) {
        const commands: Command[] = [{ type: 'hold', slot: 0, down: true }, { type: 'steer', aim: start }];
        if (player.action === null) commands.push({ type: 'skill', slot: 0, aim: { ...warden.pos }, targetId: warden.id });
        for (const event of stepWorld(world, commands, 1 / 30)) {
          if (event.type !== 'damage') continue;
          if (event.targetId === player.id) hits++;
          if (event.targetId === warden.id && event.skill.id === skill) strikes++;
        }
        leastMana = Math.min(leastMana, player.mana);
        ticks++;
      }
      context.diagnostic(JSON.stringify({ seed, level, strikes, hits, ticks, leastMana, life: player.life, maxLife: player.maxLife, mana: player.stats.maxMana }));
      assert.ok(strikes >= 5 && hits >= 2);
      assert.ok(leastMana <= player.stats.maxMana * 0.96);
      assert.ok(player.life < player.maxLife * 0.5);
    }
  }
});
