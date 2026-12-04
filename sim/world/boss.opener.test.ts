import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OUTPOST_CONTENT, OUTPOST_ZONE } from '../../test/road-support.ts';
import { armed, must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { BossDef, BossPhase, Content, MonsterDef, SkillDef, ZoneDef, ZonePack } from '../content/types.ts';
import { applyHit, offenceOf } from './combat.ts';
import { nearestWalkable } from '../nav/grid.ts';
import { openerOf, stepBosses } from './boss.ts';
import { spawnMonster } from './spawn.ts';
import { stepWorld } from './step.ts';
import type { MonsterState, Offence, World, WorldEvent } from './types.ts';

const ROOM: string = 'proving_ground';
const DT: number = 1 / 30;

function room(monster: string): Content {
  const packs: ZonePack[] = [{ x: 28, z: 14, members: [{ monster, count: 1, mods: [] }], when: [] }];
  const zone: ZoneDef = { ...OUTPOST_ZONE, id: ROOM, level: 2, surge: null, packs, exits: [], waypoint: null, moments: null };
  return { ...OUTPOST_CONTENT, zones: new Map<string, ZoneDef>([...OUTPOST_CONTENT.zones, [zone.id, zone]]) };
}

function bossOf(world: World): MonsterState {
  return must(world.monsters.find((monster: MonsterState): boolean => monster.def.boss !== null), 'boss');
}

function wound(world: World, boss: MonsterState, toFraction: number): void {
  boss.life = Math.floor(boss.maxLife * toFraction) + 1;
  const offence: Offence = { ...offenceOf(world.player), damageMin: 1, damageMax: 1, damagePercent: 0, critChance: 0 };
  const poke: SkillDef = { ...must(world.content.skills.get('cleave'), 'cleave'), damage: { type: 'physical', weaponPercent: 0, flatMin: 2, flatMax: 2 }, knockback: 0, stagger: 0 };
  world.events = [];
  applyHit(world, offence, boss, poke, { x: 0, z: -1 });
  stepBosses(world);
}

void test('a boss crossing into a phase with an opener casts the opener next', (): void => {
  const world: World = armed(worldIn(room('first_to_stop'), ROOM, 11));
  const boss: MonsterState = bossOf(world);
  boss.spawnTime = 0;
  boss.aggro = true;
  boss.action = null;
  wound(world, boss, 0.6);
  assert.equal(boss.phase, 1);
  assert.equal(boss.nextSkill?.id, 'first_everything_stops');
  world.player.stats.maxLife = 100000;
  world.player.maxLife = 100000;
  world.player.life = 100000;
  world.player.pos = { x: boss.pos.x, z: boss.pos.z + 4 };
  const events: WorldEvent[] = [];
  for (let step: number = 0; step < 150; step += 1) events.push(...stepWorld(world, [], DT));
  assert.ok(events.some((event: WorldEvent): boolean => event.type === 'damage' && event.targetId === world.player.id && event.skill.id === 'first_everything_stops'));
});

void test('a boss that fights to a measure casts its opener when a phase begins, and its measure still starts from the first step', (): void => {
  for (const id of ['threshold_custodian', 'ledger_keeper']) {
    const world: World = armed(worldIn(room(id), ROOM, 13));
    const boss: MonsterState = bossOf(world);
    const block: BossDef = must(boss.def.boss, id);
    const entered: BossPhase = must(block.phases[1], `${id} second phase`);
    boss.spawnTime = 0;
    boss.aggro = true;
    boss.action = null;
    wound(world, boss, entered.below - 0.02);
    assert.equal(boss.phase, 1, id);
    assert.equal(boss.nextSkill?.id, entered.opener, id);
    world.player.stats.maxLife = 100000;
    world.player.maxLife = 100000;
    world.player.life = 100000;
    world.player.pos = must(nearestWalkable(world.grid, { x: boss.pos.x, z: boss.pos.z + 1.5 }, 3), 'room beside the boss');
    const started: string[] = [];
    for (let step: number = 0; step < 300 && started.length === 0; step += 1) {
      for (const event of stepWorld(world, [], DT)) if (event.type === 'skill_start' && event.actorId === boss.id) started.push(event.skill.id);
    }
    assert.deepEqual(started, [must(entered.opener, `${id} opener`)], id);
    assert.equal(boss.measureStep, 0, `${id} skipped a step of its measure`);
  }
});

void test('a hit that crosses several phases queues the opener of the latest phase it entered that has one', (): void => {
  const world: World = armed(worldIn(room('first_to_stop'), ROOM, 14));
  const base: BossPhase = must(must(must(world.content.monsters.get('first_to_stop'), 'first_to_stop').boss, 'boss').phases[1], 'phase');
  const earlier: BossPhase = { ...base, opener: 'first_everything_stops' };
  const later: BossPhase = { ...base, opener: null };
  assert.equal(openerOf(world, [earlier, later])?.id, 'first_everything_stops');
  assert.equal(openerOf(world, [later, { ...base, opener: 'first_step' }])?.id, 'first_step');
  assert.equal(openerOf(world, [later]), null);
});

void test('a boss that could raise a fallen ally still opens its new phase with the opener first', (): void => {
  const world: World = armed(worldIn(room('the_loom'), ROOM, 15));
  const boss: MonsterState = bossOf(world);
  const block: BossDef = must(boss.def.boss, 'the_loom');
  const entered: BossPhase = must(block.phases[1], 'second phase');
  boss.spawnTime = 0;
  boss.aggro = true;
  boss.action = null;
  const ally: MonsterState = spawnMonster(world, must(world.content.monsters.get('mended'), 'mended'), boss.packId, boss.pos, { summonerId: null, scatter: 1, revived: false, level: boss.level });
  const offence: Offence = { ...offenceOf(world.player), damageMin: 1, damageMax: 1, damagePercent: 0, critChance: 0 };
  const blow: SkillDef = { ...must(world.content.skills.get('cleave'), 'cleave'), damage: { type: 'physical', weaponPercent: 0, flatMin: 100000, flatMax: 100000 }, knockback: 0, stagger: 0 };
  applyHit(world, offence, ally, blow, { x: 0, z: -1 });
  assert.equal(ally.alive, false);
  wound(world, boss, entered.below - 0.02);
  assert.equal(boss.nextSkill?.id, entered.opener);
  world.player.stats.maxLife = 100000;
  world.player.maxLife = 100000;
  world.player.life = 100000;
  world.player.pos = must(nearestWalkable(world.grid, { x: boss.pos.x, z: boss.pos.z + 4 }, 3), 'room beside the boss');
  let first: string | null = null;
  for (let step: number = 0; step < 300 && first === null; step += 1) {
    for (const event of stepWorld(world, [], DT)) if (first === null && event.type === 'skill_start' && event.actorId === boss.id) first = event.skill.id;
  }
  assert.equal(first, entered.opener);
});

void test('the opener takes most of a hero\'s life whatever their armour, and a roll through it takes none', (): void => {
  const world: World = armed(worldIn(room('first_to_stop'), ROOM, 12));
  const boss: MonsterState = bossOf(world);
  const opener: SkillDef = must(world.content.skills.get('first_everything_stops'), 'opener');
  const offence: Offence = { ...offenceOf(boss), damageMin: 0, damageMax: 0, damagePercent: 0, critChance: 0 };
  world.player.stats.armour = 1_000_000;
  world.player.life = world.player.maxLife;
  applyHit(world, offence, world.player, opener, { x: 0, z: 1 });
  const taken: number = world.player.maxLife - world.player.life;
  assert.ok(taken >= world.player.maxLife * 0.85 - 1, `took ${taken} of ${world.player.maxLife}`);
  assert.ok(world.player.alive);
  world.player.life = world.player.maxLife;
  world.player.invulnerable = 1;
  applyHit(world, offence, world.player, opener, { x: 0, z: 1 });
  assert.equal(world.player.life, world.player.maxLife);
});

void test('every boss opens each later phase with a long, telegraphed slam that takes most of a hero\'s life, and no boss can be knocked back', (): void => {
  const shipped: Content = loadContent();
  const bosses: readonly MonsterDef[] = [...shipped.monsters.values()].filter((monster: MonsterDef): boolean => monster.boss !== null);
  assert.ok(bosses.length > 0);
  for (const def of bosses) {
    const boss: BossDef = must(def.boss, def.id);
    assert.equal(boss.poise.knockback, 0, `${def.id} knockback`);
    for (const phase of boss.phases.slice(1)) {
      const opener: SkillDef = must(shipped.skills.get(must((phase satisfies BossPhase).opener, `${def.id} opener below ${phase.below}`)), `${def.id} opener skill`);
      assert.ok(opener.lifeStrike >= 0.5, `${opener.id} life strike`);
      assert.ok(opener.windup >= 2, `${opener.id} wind-up`);
      assert.equal(opener.delivery.type, 'nova', opener.id);
    }
  }
});
