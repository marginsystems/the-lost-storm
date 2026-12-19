import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn, zoneOf } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { RunCondition } from '../content/run-table-types.ts';
import type { Content, MonsterDef, ZoneDef } from '../content/types.ts';
import type { Fields } from '../content/read.ts';
import { isFields } from '../content/read.ts';
import { readSave, toSave } from '../save.ts';
import type { SaveData } from '../save.ts';
import { kill } from './combat.ts';
import { createWorld } from './create.ts';
import { respawnPlayer } from './death.ts';
import { clearValue, pinPrices, reachedLevels, runPrice, setOut, setupProblem } from './run-table.ts';
import { levelKinds } from './run-picks.ts';
import type { RunPin, RunSetup } from './run-types.ts';
import { dangerOf, depthLevel, emptyRun, rewardOf, runReward } from './run-state.ts';
import type { MonsterState, World, WorldEvent } from './types.ts';
import { goThrough, openPortal, portalEndHere } from './portal.ts';
import { enterZone } from './zones.ts';

const content: Content = loadContent();
const CAVE: string = 'under_hall';
const DEEPER: string = 'under_hall_2';
const ACT2: string = 'storm_eye';
const ACT3: string = 'holding_vault';
const ACT4: string = 'dam_of_hours';

function pin(condition: string, pick: string | null = null): RunPin {
  return { condition, pick };
}

function atTable(gold: number, seed: number = 4, level: number = content.runTable.minLevel): World {
  const world: World = worldIn(content, content.world.town, seed);
  world.player.level = level;
  world.player.waypoints.push(CAVE, DEEPER, ACT2, ACT3, ACT4);
  world.player.visited.push(CAVE, DEEPER, ACT2, ACT3, ACT4);
  world.player.gold = gold;
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { x: 0, z: 0 } };
  return world;
}

function kindOf(zone: string): string {
  return must(levelKinds(content, zoneOf(content, zone))[0], 'a kind').id;
}

function living(world: World): MonsterState[] {
  return world.monsters.filter((monster: MonsterState): boolean => monster.alive);
}

function ofType(events: readonly WorldEvent[], type: WorldEvent['type']): WorldEvent[] {
  return events.filter((event: WorldEvent): boolean => event.type === type);
}

void test('the run table covers all four acts, starts at level 60, and excludes boss arenas', (): void => {
  assert.equal(content.runTable.minLevel, 60);
  assert.equal(content.runTable.depths.baseLevel, 60);
  assert.ok(content.runTable.conditions.length >= 5);
  for (const id of content.runTable.levels) assert.ok(content.zones.has(id), id);
  assert.ok(content.runTable.levels.includes(ACT2));
  assert.ok(content.runTable.levels.includes(ACT3));
  for (const id of ['open_crossing', 'torn_hearth', 'first_margin', ACT4]) assert.ok(content.runTable.levels.includes(id), id);
  assert.ok(!content.runTable.levels.includes('ledger_court'));
  assert.ok(!content.runTable.levels.includes('the_first_book'));
});

void test('only levels whose waypoint the character holds can be shaped', (): void => {
  const world: World = worldIn(content, content.world.town, 1);
  assert.deepEqual(reachedLevels(world), []);
  world.player.waypoints.push(DEEPER, 'hall_of_time');
  assert.deepEqual(reachedLevels(world).map((zone: ZoneDef): string => zone.id), [DEEPER]);
});

void test('the kinds a level offers are told apart by name, so no two picks read the same', (): void => {
  for (const level of content.runTable.levels) {
    const names: string[] = levelKinds(content, zoneOf(content, level)).map((kind: MonsterDef): string => kind.name);
    assert.equal(new Set<string>(names).size, names.length, level);
  }
});

void test('characters below level 60 cannot launch a descent', (): void => {
  const young: World = atTable(100000, 4, 46);
  const setup: RunSetup = { zone: CAVE, depth: 1, pins: [] };
  assert.equal(setupProblem(young, setup), 'level_low');
  setOut(young, setup);
  assert.equal(young.zone.id, content.world.town);
  assert.ok(young.events.some((event: WorldEvent): boolean => event.type === 'notice' && event.reason === 'run_level'));
});

void test('one pin costs about a tenth of what a clear at depth level is worth, and later pins cost more', (): void => {
  const zone: ZoneDef = zoneOf(content, CAVE);
  const value: number = clearValue(content, zone, 1);
  const [one] = pinPrices(content, zone, [pin('marked')], 1);
  assert.ok(Math.abs(must(one, 'price') - value * 0.1) <= content.runTable.pricing.round, `${one} against ${value}`);
  const three: number[] = pinPrices(content, zone, [pin('marked'), pin('crowded'), pin('swift')], 1);
  assert.ok(must(three[1], 'second') > must(three[0], 'first'));
  assert.ok(must(three[2], 'third') > must(three[1], 'second'));
  assert.equal(runPrice(content, zone, [pin('swift'), pin('crowded'), pin('marked')], 1), runPrice(content, zone, [pin('marked'), pin('crowded'), pin('swift')], 1));
  assert.ok(runPrice(content, zone, [pin('marked')], 3) >= must(one, 'depth 1 price'));
});

void test('rewards and danger add up over the pins instead of multiplying', (): void => {
  const marked: RunCondition = must(content.runTable.conditions.find((entry: RunCondition): boolean => entry.id === 'marked'), 'marked');
  const hardened: RunCondition = must(content.runTable.conditions.find((entry: RunCondition): boolean => entry.id === 'hardened'), 'hardened');
  const both = rewardOf(content, [pin('marked'), pin('hardened')]);
  assert.ok(Math.abs(both.xp - (marked.reward.xp + hardened.reward.xp)) < 1e-9);
  assert.ok(Math.abs(both.gold - (marked.reward.gold + hardened.reward.gold)) < 1e-9);
  assert.ok(Math.abs(dangerOf(content, [pin('marked'), pin('hardened')], 1) - (marked.danger + hardened.danger)) < 1e-9);
  assert.ok(dangerOf(content, [], 3) > dangerOf(content, [], 1));
});

void test('setting out scales monsters to depth level, activates the run even with zero pins, and holds the setup', (): void => {
  const plain: World = atTable(5000, 4);
  const plainSetup: RunSetup = { zone: CAVE, depth: 1, pins: [] };
  setOut(plain, plainSetup);
  assert.equal(plain.zone.id, CAVE);
  assert.deepEqual(plain.run.active, plainSetup);
  assert.ok(plain.monsters.length > 0);
  for (const monster of plain.monsters) assert.equal(monster.level, depthLevel(content.runTable.depths, 1));

  const world: World = atTable(50000, 4);
  world.run.bestDepth = 2;
  world.run.clears = 2;
  const setup: RunSetup = { zone: CAVE, depth: 3, pins: [pin('marked'), pin('one_kind', kindOf(CAVE))] };
  const price: number = runPrice(content, zoneOf(content, CAVE), setup.pins, setup.depth);
  setOut(world, setup);
  assert.equal(world.zone.id, CAVE);
  assert.equal(world.player.gold, 50000 - price);
  assert.deepEqual(world.run.active, setup);
  assert.deepEqual(world.run.last, setup);
  assert.equal(world.service, null);
  assert.ok(ofType(world.events, 'run_set').length === 1);
  const kind: string = kindOf(CAVE);
  for (const monster of world.monsters) {
    assert.equal(monster.level, depthLevel(content.runTable.depths, 3));
    if (monster.def.boss === null) assert.ok(monster.def.id === kind || monster.def.rank !== null, monster.def.id);
  }
});

void test('a setup it cannot pay for, or that breaks the rules or depth unlock, changes nothing', (): void => {
  const poor: World = atTable(10);
  const setup: RunSetup = { zone: CAVE, depth: 1, pins: [pin('marked'), pin('crowded'), pin('swift')] };
  assert.equal(setupProblem(poor, setup), 'gold');
  setOut(poor, setup);
  assert.equal(poor.zone.id, content.world.town);
  assert.equal(poor.player.gold, 10);
  assert.equal(poor.run.active, null);
  assert.ok(poor.events.some((event: WorldEvent): boolean => event.type === 'notice' && event.reason === 'no_gold'));
  const rich: World = atTable(100000);
  assert.equal(setupProblem(rich, { zone: CAVE, depth: 2, pins: [] }), 'depth');
  assert.equal(setupProblem(rich, { zone: CAVE, depth: 0, pins: [] }), 'depth');
  assert.equal(setupProblem(rich, { zone: CAVE, depth: 1, pins: [pin('marked'), pin('marked')] }), 'pins');
  assert.equal(setupProblem(rich, { zone: CAVE, depth: 1, pins: [pin('crowded'), pin('hardened')] }), 'pins');
  assert.equal(setupProblem(rich, { zone: CAVE, depth: 1, pins: [pin('hardened'), pin('swift'), pin('crowded')] }), 'pins');
  assert.equal(setupProblem(rich, { zone: CAVE, depth: 1, pins: [pin('marked'), pin('crowded'), pin('swift'), pin('hulking')] }), 'pins');
  assert.equal(setupProblem(rich, { zone: CAVE, depth: 1, pins: [pin('one_kind', null)] }), 'pick');
  assert.equal(setupProblem(rich, { zone: CAVE, depth: 1, pins: [pin('one_kind', 'timekeeper_gatekeeper')] }), 'pick');
  assert.equal(setupProblem(rich, { zone: CAVE, depth: 1, pins: [pin('marked', kindOf(CAVE))] }), 'pick');
  assert.equal(setupProblem(rich, { zone: 'lava_depths', depth: 1, pins: [] }), 'level');
  rich.service = null;
  assert.equal(setupProblem(rich, { zone: CAVE, depth: 1, pins: [] }), 'away');
});

void test('a family pin fills every pack with a mix of that family across acts', (): void => {
  const family: ReadonlySet<string> = new Set<string>(['spider', 'weaver', 'crawler']);
  const world: World = atTable(100000, 6);
  setOut(world, { zone: CAVE, depth: 1, pins: [pin('one_family', 'many_legs')] });
  const plain: MonsterState[] = world.monsters.filter((monster: MonsterState): boolean => monster.def.boss === null && monster.def.rank === null);
  assert.ok(plain.length > 0);
  for (const monster of plain) assert.ok(family.has(monster.def.id), monster.def.id);
  assert.ok(new Set<string>(plain.map((monster: MonsterState): string => monster.def.id)).size >= 2);
  const eye: World = atTable(100000, 7);
  assert.equal(setupProblem(eye, { zone: ACT2, depth: 1, pins: [pin('one_family', 'storm_kin')] }), null);
  assert.equal(setupProblem(eye, { zone: ACT4, depth: 1, pins: [pin('one_family', 'the_uncounted'), pin('favoured')] }), null);
  setOut(eye, { zone: ACT4, depth: 1, pins: [pin('one_family', 'the_uncounted')] });
  const uncounted: ReadonlySet<string> = new Set<string>(['uncounted_drifter', 'shore_reaver', 'seam_weaver', 'tide_breaker', 'margin_warden', 'count_censor']);
  const act4Plain: MonsterState[] = eye.monsters.filter((monster: MonsterState): boolean => monster.def.boss === null && monster.def.rank === null);
  assert.ok(act4Plain.length > 0);
  for (const monster of act4Plain) assert.ok(uncounted.has(monster.def.id), monster.def.id);
});

void test('a family pin needs a family that lives on the level and does not stack with one kind', (): void => {
  const world: World = atTable(100000);
  assert.equal(setupProblem(world, { zone: CAVE, depth: 1, pins: [pin('one_family', 'dark_wings')] }), 'pick');
  assert.equal(setupProblem(world, { zone: DEEPER, depth: 1, pins: [pin('one_family', 'dark_wings')] }), null);
  assert.equal(setupProblem(world, { zone: CAVE, depth: 1, pins: [pin('one_family', null)] }), 'pick');
  assert.equal(setupProblem(world, { zone: CAVE, depth: 1, pins: [pin('one_family', 'many_legs'), pin('one_kind', kindOf(CAVE))] }), 'pins');
});

void test('at level 60 descent, all elemental and combat pins open even on Act I caves, and conflicting modifiers stay apart', (): void => {
  const world: World = atTable(100000);
  for (const id of ['brutal', 'smouldering', 'stormlit', 'rimebound', 'warded']) {
    assert.equal(setupProblem(world, { zone: CAVE, depth: 1, pins: [pin(id)] }), null, id);
  }
  assert.equal(setupProblem(world, { zone: DEEPER, depth: 1, pins: [pin('stormlit'), pin('rimebound')] }), 'pins');
  assert.equal(setupProblem(world, { zone: DEEPER, depth: 1, pins: [pin('swift'), pin('brutal')] }), 'pins');
  assert.equal(setupProblem(world, { zone: DEEPER, depth: 1, pins: [pin('warded'), pin('mending')] }), 'pins');
  assert.equal(setupProblem(world, { zone: DEEPER, depth: 1, pins: [pin('stormlit'), pin('brutal')] }), null);
});

void test('a modifier pin puts its modifier on every plain monster of the level', (): void => {
  const world: World = atTable(100000, 5);
  setOut(world, { zone: DEEPER, depth: 1, pins: [pin('stormlit')] });
  const plain: MonsterState[] = world.monsters.filter((monster: MonsterState): boolean => monster.def.boss === null);
  assert.ok(plain.length > 0);
  for (const monster of plain) assert.ok(monster.def.mods.includes('stormlit'), monster.def.id);
});

void test('each condition and higher depth changes pack size, traits, and monster toughness', (): void => {
  const seed: number = 11;
  const plain: World = atTable(100000, seed);
  setOut(plain, { zone: CAVE, depth: 1, pins: [] });
  const homes: string[] = plain.zone.packs.map((pack): string => `${pack.x},${pack.z}`);
  const crowded: World = atTable(100000, seed);
  setOut(crowded, { zone: CAVE, depth: 1, pins: [pin('crowded')] });
  assert.deepEqual(crowded.zone.packs.map((pack): string => `${pack.x},${pack.z}`), homes);
  assert.ok(crowded.monsters.length > plain.monsters.length * 1.25, `${crowded.monsters.length} against ${plain.monsters.length}`);
  const deep: World = atTable(100000, seed);
  deep.run.bestDepth = 4;
  deep.run.clears = 4;
  setOut(deep, { zone: CAVE, depth: 5, pins: [] });
  const plainLife: number = plain.monsters.reduce((sum: number, monster: MonsterState): number => sum + monster.maxLife, 0) / plain.monsters.length;
  const deepLife: number = deep.monsters.reduce((sum: number, monster: MonsterState): number => sum + monster.maxLife, 0) / deep.monsters.length;
  assert.ok(deepLife > plainLife * 1.5, `${deepLife} vs ${plainLife}`);
});

function aboveNormal(monster: MonsterState): boolean {
  const plain: string | undefined = content.packRanks.ranks[0]?.id;
  return monster.def.rank !== null && monster.def.rank.id !== plain;
}

void test('marked packs are ranked far more often', (): void => {
  let plain: number = 0;
  let marked: number = 0;
  for (let seed: number = 1; seed <= 4; seed += 1) {
    const one: World = atTable(100000, seed);
    setOut(one, { zone: CAVE, depth: 1, pins: [] });
    plain += one.monsters.filter(aboveNormal).length;
    const two: World = atTable(100000, seed);
    setOut(two, { zone: CAVE, depth: 1, pins: [pin('marked')] });
    marked += two.monsters.filter(aboveNormal).length;
  }
  assert.ok(marked > plain * 1.3, `${marked} against ${plain}`);
});

void test('the same seed and setup make the same level', (): void => {
  const setup: RunSetup = { zone: CAVE, depth: 1, pins: [pin('crowded'), pin('marked'), pin('volatile')] };
  const one: World = atTable(100000, 9);
  const two: World = atTable(100000, 9);
  setOut(one, setup);
  setOut(two, setup);
  assert.deepEqual(one.monsters.map((monster: MonsterState): string => `${monster.def.name}@${monster.pos.x.toFixed(3)}`), two.monsters.map((monster: MonsterState): string => `${monster.def.name}@${monster.pos.x.toFixed(3)}`));
});

void test('kills in a shaped run pay more experience than a plain depth 1 run', (): void => {
  const plain: World = atTable(100000, 5);
  setOut(plain, { zone: CAVE, depth: 1, pins: [] });
  const shaped: World = atTable(100000, 5);
  setOut(shaped, { zone: CAVE, depth: 1, pins: [pin('mending')] });
  const def: MonsterDef = must(content.monsters.get(kindOf(CAVE)), 'kind');
  assert.ok(runReward(shaped).xp > runReward(plain).xp);
  const victim = (world: World): MonsterState => must(living(world).find((monster: MonsterState): boolean => monster.def.rank === null && monster.def.id === def.id), 'victim');
  const gainOf = (world: World): number => {
    const xp: number = world.player.xp;
    world.player.level = 58;
    kill(world, victim(world), { x: 1, z: 0 });
    return world.player.xp - xp;
  };
  assert.ok(gainOf(shaped) > gainOf(plain));
});

void test('a run lasts through death and the thread home, and ends on walking out', (): void => {
  const world: World = atTable(100000, 6);
  setOut(world, { zone: CAVE, depth: 1, pins: [pin('swift')] });
  world.player.alive = false;
  world.player.death = { killer: 'x', skill: 'y', elapsed: 99, xpLost: 0 };
  respawnPlayer(world, 'checkpoint');
  assert.equal(world.player.alive, true);
  assert.equal(world.zone.id, CAVE);
  assert.notEqual(world.run.active, null);
  openPortal(world, 2);
  goThrough(world, must(portalEndHere(world), 'thread end'));
  assert.equal(world.zone.id, content.world.town);
  assert.notEqual(world.run.active, null);
  goThrough(world, must(portalEndHere(world), 'home end'));
  assert.equal(world.zone.id, CAVE);
  assert.notEqual(world.run.active, null);
  world.player.alive = false;
  world.player.death = { killer: 'x', skill: 'y', elapsed: 99, xpLost: 0 };
  respawnPlayer(world, 'town');
  assert.equal(world.zone.id, content.world.town);
  assert.notEqual(world.run.active, null);
  enterZone(world, zoneOf(content, CAVE), { type: 'waypoint' });
  assert.notEqual(world.run.active, null);
  const walker: World = atTable(100000, 6);
  setOut(walker, { zone: CAVE, depth: 1, pins: [pin('swift')] });
  openPortal(walker, 2);
  enterZone(walker, zoneOf(content, content.world.town), { type: 'start' });
  assert.equal(walker.run.active, null);
  world.events = [];
  enterZone(world, zoneOf(content, DEEPER), { type: 'waypoint' });
  assert.equal(world.run.active, null);
  assert.deepEqual(ofType(world.events, 'run_ended'), [{ type: 'run_ended', zone: CAVE, depth: 1, end: 'left', unlockedDepth: null, marksGained: 0 }]);
  assert.notEqual(world.run.last, null);
});

void test('run state, depth progress, and temper survive reload, and older saves normalize cleanly', (): void => {
  const world: World = atTable(100000, 8);
  world.run.bestDepth = 3;
  world.run.clears = 4;
  world.run.temper = { edge: 3, ward: 2, pace: 1, fortune: 0 };
  const setup: RunSetup = { zone: CAVE, depth: 2, pins: [pin('one_kind', kindOf(CAVE)), pin('hardened')] };
  setOut(world, setup);
  const save: SaveData = must(readSave(content, JSON.parse(JSON.stringify(toSave(world)))), 'save');
  assert.deepEqual(save.run, { elapsed: 0, active: setup, last: setup, bestDepth: 3, clears: 4, temper: { edge: 3, ward: 2, pace: 1, fortune: 0 } });
  const again: World = createWorld(content, { seed: 8, save });
  assert.deepEqual(again.run.active, setup);
  assert.notEqual(again.runTrial, null);
  assert.ok(again.monsters.filter((monster: MonsterState): boolean => monster.def.boss === null && monster.def.rank === null).every((monster: MonsterState): boolean => monster.def.id === kindOf(CAVE)));
  const raw: unknown = JSON.parse(JSON.stringify(toSave(world)));
  assert.ok(isFields(raw));
  const { run: _gone, ...older } = raw;
  assert.deepEqual(must(readSave(content, older), 'old save').run, emptyRun());
  const legacyRun: Fields = { ...older, run: { active: { zone: CAVE, pins: [{ condition: 'marked', pick: null }] }, last: null } };
  assert.deepEqual(must(readSave(content, legacyRun), 'legacy save').run, { ...emptyRun(), elapsed: 0, active: { zone: CAVE, depth: 1, pins: [pin('marked')] }, last: null });
  const odd: Fields = { ...older, run: { active: { zone: CAVE, depth: 99, pins: [{ condition: 'gone' }, { condition: 'marked', pick: 'x' }, { condition: 'swift' }, { condition: 'swift' }, { condition: 'one_family', pick: 'nope' }] }, last: 'nonsense', bestDepth: 1, clears: 1, temper: { edge: 10, ward: 10, pace: 0, fortune: 0 } } };
  const cleaned = must(readSave(content, odd), 'odd save').run;
  assert.deepEqual(cleaned.active, { zone: CAVE, depth: 2, pins: [pin('marked'), pin('swift')] });
  assert.equal(cleaned.last, null);
  assert.equal(cleaned.temper.edge + cleaned.temper.ward + cleaned.temper.pace + cleaned.temper.fortune, 2);
});
