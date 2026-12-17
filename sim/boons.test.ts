import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../test/support.ts';
import { activeBoons, boonLegendaryWeight, boonStatMods, boonTouches } from './boons.ts';
import { characterSheet } from './character-sheet.ts';
import { loadContent } from './content/content.ts';
import { boonProblems, playerBoons } from './content/parse-boons.ts';
import { xpFurther } from './content/parse-xp.ts';
import { contentProblems } from './content/parse.ts';
import type { Content, PlayerBoonDef, PointGrant, QuestDef, ZoneDef, ZoneExit } from './content/types.ts';
import { buildOf } from './item-verdict.ts';
import { rollLeaned } from './items.ts';
import { ladderFigures } from './ladder.ts';
import { createRng } from './rng.ts';
import { readSave, toSave } from './save.ts';
import { heroPoints } from './tree-stack.ts';
import { stepBosses } from './world/boss.ts';
import { refreshPlayer } from './world/character.ts';
import { createWorld } from './world/create.ts';
import { restoreDuelGear, wearDuelKit } from './world/duel-gear.ts';
import { giveTickets, makeItem, sourceZone, takeClaims } from './world/ledger.ts';
import type { ItemSource } from './world/ledger.ts';
import { grantPoints } from './world/learning.ts';
import { stepQuests } from './world/quests.ts';
import { setFlags } from './world/story.ts';
import type { MonsterState, World } from './world/types.ts';
import { findExit, travelThrough } from './world/zones.ts';

const base: Content = loadContent();

const WICK_BOON: PlayerBoonDef = {
  id: 'wick_harbour',
  name: "Wick's Harbour Flame",
  when: [{ type: 'flag', flag: 'act4_wick_harbour', is: 'done', not: false }],
  statMods: [
    { stat: 'stormResist', op: 'add', value: 0.1 },
    { stat: 'frostResist', op: 'add', value: 0.1 },
  ],
  legendaryWeight: 1,
};

const REEVE_BOON: PlayerBoonDef = {
  id: 'reeve_margin',
  name: "Reeve's First Margin",
  when: [{ type: 'flag', flag: 'act4_reeve_margin', is: 'done', not: false }],
  statMods: [],
  legendaryWeight: 1.25,
};

const LIFE_BOON: PlayerBoonDef = {
  id: 'keeper_vigour',
  name: "Keeper's Vigour",
  when: [{ type: 'flag', flag: 'keeper_defeated', is: 'defeated', not: false }],
  statMods: [{ stat: 'maxLife', op: 'add', value: 40 }],
  legendaryWeight: 1,
};

function withBoons(boons: readonly PlayerBoonDef[]): Content {
  return { ...base, player: { ...base.player, boons } };
}

void test('boon and further-xp parsers validate constraints and contentProblems checks boon flags and unique ids', (): void => {
  const parsed = playerBoons([
    { id: 'wick_harbour', name: "Wick's Harbour Flame", when: [{ type: 'flag', flag: 'act4_wick_harbour', is: 'done' }], statMods: [{ stat: 'stormResist', op: 'add', value: 0.1 }] },
    { id: 'reeve_margin', name: "Reeve's First Margin", when: [{ type: 'flag', flag: 'act4_reeve_margin', is: 'done' }], legendaryWeight: 1.25 },
  ], 'player.boons');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0]?.legendaryWeight, 1);
  assert.equal(parsed[1]?.legendaryWeight, 1.25);

  assert.throws((): unknown => playerBoons([{ id: 'empty', name: 'Empty', when: [], statMods: [{ stat: 'maxLife', op: 'add', value: 10 }] }], 'player.boons'));
  assert.throws((): unknown => playerBoons([{ id: 'lvl', name: 'Lvl', when: [{ type: 'level', atLeast: 60 }], statMods: [{ stat: 'maxLife', op: 'add', value: 10 }] }], 'player.boons'));
  assert.throws((): unknown => playerBoons([{ id: 'low', name: 'Low', when: [{ type: 'flag', flag: 'x' }], legendaryWeight: 0.8 }], 'player.boons'));
  assert.throws((): unknown => playerBoons([{ id: 'noop', name: 'Noop', when: [{ type: 'flag', flag: 'x' }] }], 'player.boons'));

  assert.throws((): unknown => xpFurther({ from: 9, growth: 1.25 }, { from: 9, growth: 1.17 }, 'player.xp.further'));
  assert.throws((): unknown => xpFurther({ from: 8, growth: 1.25 }, { from: 9, growth: 1.17 }, 'player.xp.further'));
  assert.throws((): unknown => xpFurther({ from: 60.5, growth: 1.25 }, { from: 9, growth: 1.17 }, 'player.xp.further'));
  assert.deepEqual(xpFurther({ from: 59, growth: 1.27 }, { from: 9, growth: 1.17 }, 'player.xp.further'), { from: 59, growth: 1.27 });

  const duped: Content = withBoons([LIFE_BOON, { ...LIFE_BOON }]);
  assert.ok(boonProblems(duped, new Set<string>(['keeper_defeated'])).some((problem: string): boolean => problem.includes('duplicate boon')));
  const unknownBoon: PlayerBoonDef = { ...WICK_BOON, id: 'unknown_flag_boon', when: [{ type: 'flag', flag: 'no_such_boon_flag', is: 'done', not: false }] };
  assert.ok(contentProblems(withBoons([unknownBoon])).some((problem: string): boolean => problem.includes('no_such_boon_flag')));
  assert.deepEqual(contentProblems(withBoons([WICK_BOON, REEVE_BOON, LIFE_BOON])), []);
});

void test('setFlags applies permanent boons live, preserves them across save load, and suppresses them in standard-gear duels', (): void => {
  const content: Content = withBoons([WICK_BOON, REEVE_BOON, LIFE_BOON]);
  const world: World = worldIn(content, content.world.town, 3);
  const stormBefore: number = world.player.stats.stormResist;
  const frostBefore: number = world.player.stats.frostResist;
  const lifeBefore: number = world.player.stats.maxLife;
  assert.equal(boonTouches(content, ['act4_wick_harbour']), true);
  assert.equal(boonTouches(content, ['unrelated']), false);

  world.events = [];
  setFlags(world, { act4_wick_harbour: 'done', act4_reeve_margin: 'done', keeper_defeated: 'defeated' });
  assert.ok(Math.abs(world.player.stats.stormResist - (stormBefore + 0.1)) < 1e-9);
  assert.ok(Math.abs(world.player.stats.frostResist - (frostBefore + 0.1)) < 1e-9);
  assert.equal(world.player.stats.maxLife, lifeBefore + 40);
  assert.equal(boonLegendaryWeight(content, world.player.flags), 1.25);
  assert.equal(activeBoons(content, world.player.flags).length, 3);
  assert.equal(boonStatMods(content, world.player.flags).length, 3);
  assert.ok(world.events.some((event): boolean => event.type === 'character_changed'));

  const saved = must(readSave(content, JSON.parse(JSON.stringify(toSave(world)))), 'round-tripped save');
  const reloaded: World = createWorld(content, { seed: 3, save: saved });
  assert.ok(Math.abs(reloaded.player.stats.stormResist - (stormBefore + 0.1)) < 1e-9);
  assert.equal(reloaded.player.stats.maxLife, lifeBefore + 40);

  const baseline: World = worldIn(content, content.world.town, 3);
  wearDuelKit(baseline);
  wearDuelKit(world);
  assert.equal(world.player.stats.stormResist, baseline.player.stats.stormResist);
  assert.equal(world.player.stats.maxLife, baseline.player.stats.maxLife);
  restoreDuelGear(world);
  assert.ok(Math.abs(world.player.stats.stormResist - (stormBefore + 0.1)) < 1e-9);
  assert.equal(world.player.stats.maxLife, lifeBefore + 40);
});

void test('quest objective completion, boss first kill, and zone exit flags each refresh boon stats immediately', (): void => {
  const exitBoon: PlayerBoonDef = {
    id: 'hall_exit_boon',
    name: 'Threshold Stride',
    when: [{ type: 'flag', flag: 'exit_boon_flag', is: 'yes', not: false }],
    statMods: [{ stat: 'maxMana', op: 'add', value: 25 }],
    legendaryWeight: 1,
  };
  const questBoon: PlayerBoonDef = {
    id: 'quest_boon',
    name: 'Oath Kept',
    when: [{ type: 'flag', flag: 'quest_boon_flag', is: 'done', not: false }],
    statMods: [{ stat: 'armour', op: 'add', value: 50 }],
    legendaryWeight: 1,
  };
  const testQuest: QuestDef = {
    id: 'test_boon_quest',
    name: 'Test Boon Quest',
    requires: [],
    when: [],
    objectives: [{ id: 'reach_spot', type: 'reach', zone: 'hall_of_time', x: 0, z: 0, radius: 999, text: 'Stand here.', waiting: '', when: [], sets: { quest_boon_flag: 'done' }, gift: null }],
  };
  const hall: ZoneDef = must(base.zones.get('hall_of_time'), 'hall_of_time');
  const gateExit: ZoneExit = must(hall.exits.find((exit: ZoneExit): boolean => exit.to === 'keepers_gate'), 'exit to keepers_gate');
  const flaggedHall: ZoneDef = {
    ...hall,
    exits: hall.exits.map((exit: ZoneExit): ZoneExit => (exit.id === gateExit.id ? { ...exit, requires: [], sets: { ...exit.sets, exit_boon_flag: 'yes' } } : exit)),
  };
  const quests: Map<string, QuestDef> = new Map(base.quests);
  quests.set(testQuest.id, testQuest);
  const zones: Map<string, ZoneDef> = new Map(base.zones);
  zones.set(hall.id, flaggedHall);
  const content: Content = { ...withBoons([LIFE_BOON, exitBoon, questBoon]), quests, zones };

  const questWorld: World = worldIn(content, 'hall_of_time', 2);
  questWorld.player.quests[testQuest.id] = 0;
  const armourBefore: number = questWorld.player.stats.armour;
  stepQuests(questWorld);
  assert.equal(questWorld.player.flags['quest_boon_flag'], 'done');
  assert.equal(questWorld.player.stats.armour, armourBefore + 50);

  const exitWorld: World = worldIn(content, 'hall_of_time', 2);
  const manaBefore: number = exitWorld.player.stats.maxMana;
  travelThrough(exitWorld, must(findExit(exitWorld.zone, gateExit.id), 'exit'));
  assert.equal(exitWorld.player.flags['exit_boon_flag'], 'yes');
  assert.equal(exitWorld.player.stats.maxMana, manaBefore + 25);

  const bossWorld: World = worldIn(content, 'keepers_gate', 2);
  bossWorld.player.level = content.player.xp.maxLevel;
  refreshPlayer(bossWorld);
  const lifeBefore: number = bossWorld.player.stats.maxLife;
  const keeper: MonsterState = must(bossWorld.monsters.find((monster: MonsterState): boolean => monster.def.boss !== null), 'boss');
  keeper.credited = [bossWorld.player.id];
  keeper.alive = false;
  bossWorld.events = [{ type: 'death', actorId: keeper.id, team: 'monster', pos: keeper.pos, direction: { x: 1, z: 0 } }];
  stepBosses(bossWorld);
  assert.equal(bossWorld.player.flags['keeper_defeated'], 'defeated');
  assert.equal(bossWorld.player.stats.maxLife, lifeBefore + 40);
});

void test('characterSheet, ladderFigures, and item-verdict buildOf reflect active boons and suppress them when flags are null', (): void => {
  const content: Content = withBoons([WICK_BOON, REEVE_BOON, LIFE_BOON]);
  const world: World = worldIn(content, content.world.town, 5);
  const plainSheet = characterSheet(content, world.player);
  const plainLadder = ladderFigures(content, toSave(world));
  const plainBuild = buildOf(content, world.player, world.player.equipped);

  setFlags(world, { act4_wick_harbour: 'done', act4_reeve_margin: 'done', keeper_defeated: 'defeated' });
  const sheet = characterSheet(content, world.player);
  assert.ok(Math.abs(sheet.figures.stormResist.total - (plainSheet.figures.stormResist.total + 0.1)) < 1e-9);
  assert.equal(sheet.figures.maxLife.total, plainSheet.figures.maxLife.total + 40);
  assert.ok(sheet.bonuses.some((bonus): boolean => bonus.text.includes("Wick's Harbour Flame")));
  assert.ok(sheet.bonuses.some((bonus): boolean => bonus.text.includes("Reeve's First Margin") && bonus.text.includes('+25% Legendary drops')));

  const suppressed = characterSheet(content, world.player, undefined, null);
  assert.equal(suppressed.figures.stormResist.total, plainSheet.figures.stormResist.total);
  assert.equal(suppressed.bonuses.some((bonus): boolean => bonus.text.includes("Wick's Harbour Flame")), false);

  const ladder = ladderFigures(content, toSave(world));
  assert.equal(ladder.life, plainLadder.life + 40);

  const build = buildOf(content, world.player, world.player.equipped);
  assert.ok(Math.abs(build.stats.stormResist - (plainBuild.stats.stormResist + 0.1)) < 1e-9);
});

void test('legendary-weight boon applies across leaned and unleaned zones, records MintClaim, and skips start/trader', (): void => {
  const content: Content = withBoons([REEVE_BOON]);
  const unleaned: ItemSource = { kind: 'monster', monster: 'unfinished_brute', zone: 'hall_of_time' };
  const leaned: ItemSource = { kind: 'monster', monster: 'unfinished_brute', zone: 'ledger_court' };

  const world: World = worldIn(content, 'hall_of_time', 11);
  world.ledger.waiting = [];
  giveTickets(world, [{ id: 1, seed: 5001 }, { id: 2, seed: 5002 }]);
  const beforeItem = must(makeItem(world, 20, null, null, unleaned), 'before boon');
  const [beforeClaim] = takeClaims(world);
  assert.equal(beforeClaim?.legendary, undefined);

  setFlags(world, { act4_reeve_margin: 'done' });
  const boostedItem = must(makeItem(world, 20, null, null, unleaned), 'with boon');
  const [boostedClaim] = takeClaims(world);
  assert.equal(boostedClaim?.legendary, 1.25);
  const replayed = must(rollLeaned(content, createRng(5002), boostedItem.uid, 20, { base: null, rarity: null, floor: null, zone: sourceZone(unleaned) }, 1, 1.25), 'replay');
  assert.deepEqual({ base: boostedItem.base, rarity: boostedItem.rarity, affixes: boostedItem.affixes }, { base: replayed.base, rarity: replayed.rarity, affixes: replayed.affixes });

  giveTickets(world, [{ id: 3, seed: 5003 }]);
  const startItem = must(makeItem(world, 1, 'rusted_blade', 'common', { kind: 'start', base: 'rusted_blade' }), 'start');
  const [startClaim] = takeClaims(world);
  assert.equal(startClaim?.legendary, undefined);
  assert.equal(startItem.base, 'rusted_blade');

  giveTickets(world, [{ id: 4, seed: 5004 }]);
  makeItem(world, 20, 'rusted_blade', 'magic', { kind: 'trader', base: 'rusted_blade', rarity: 'magic' });
  const [traderClaim] = takeClaims(world);
  assert.equal(traderClaim?.legendary, undefined);

  world.ledger.tickets = [];
  const delayed = must(makeItem(world, 4, 'rusted_blade', 'common', unleaned), 'delayed plain drop');
  giveTickets(world, [{ id: 5, seed: 5005 }]);
  const delayedClaim = must(takeClaims(world)[0], 'delayed claim');
  assert.equal(delayedClaim.uid, delayed.uid);
  assert.equal(delayedClaim.legendary, undefined);
  const delayedReplay = must(rollLeaned(content, createRng(5005), delayed.uid, 4, { base: 'rusted_blade', rarity: 'common', floor: null, zone: sourceZone(unleaned) }, 1, 1), 'delayed replay');
  assert.deepEqual({ base: delayed.base, rarity: delayed.rarity, affixes: delayed.affixes }, { base: delayedReplay.base, rarity: delayedReplay.rarity, affixes: delayedReplay.affixes });

  let foundBoostedDiff: boolean = false;
  for (let seed: number = 1; seed <= 800; seed += 1) {
    const plain = rollLeaned(content, createRng(seed), seed, 20, { base: null, rarity: null, floor: null, zone: leaned.zone }, 1, 1);
    const boon = rollLeaned(content, createRng(seed), seed, 20, { base: null, rarity: null, floor: null, zone: leaned.zone }, 1, 1.25);
    if (plain?.rarity !== boon?.rarity) {
      foundBoostedDiff = true;
      break;
    }
  }
  assert.ok(foundBoostedDiff);
  assert.ok(beforeItem.uid > 0);
});

void test('heroPoints filters level-gated point grants so Lv 61+ grants do not inflate earlier budgets', (): void => {
  const withoutActFourGrant: Content = { ...base, chart: { ...base.chart, grants: base.chart.grants.filter((grant: PointGrant): boolean => grant.id !== 'act4_thread_seam') } };
  assert.equal(heroPoints(base, 30), heroPoints(withoutActFourGrant, 30));
  assert.equal(heroPoints(base, 50), heroPoints(withoutActFourGrant, 50));
  assert.equal(heroPoints(base, 60), heroPoints(withoutActFourGrant, 60));
  assert.equal(heroPoints(base, 61), heroPoints(withoutActFourGrant, 61) + 2);
  assert.equal(heroPoints(base, 70), heroPoints(withoutActFourGrant, 70) + 2);

  const world: World = worldIn(base, base.world.town, 4);
  world.player.level = 60;
  world.player.flags['act4_thread_seam'] = 'done';
  const before: number = world.player.skillPoints;
  grantPoints(world);
  assert.equal(world.player.skillPoints, before);
  world.player.level = 61;
  grantPoints(world);
  assert.equal(world.player.skillPoints, before + 2);
  grantPoints(world);
  assert.equal(world.player.skillPoints, before + 2);
});
