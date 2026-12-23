import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../test/support.ts';
import { TOWN_CONTENT } from '../test/town-support.ts';
import { stepWorld } from './world/step.ts';
import { loadContent } from './content/content.ts';
import type { HintDef, HintsDef } from './content/hints.ts';
import { loadHints } from './content/hints.ts';
import type { Content, QuestDef } from './content/types.ts';
import type { HintChange, HintInput, HintState } from './hints.ts';
import { createHintState, HINTS, rememberedSeen, seedVeteran, stepHints, stillTeaches } from './hints.ts';
import { startQuests } from './world/quests.ts';
import type { ItemInstance, MomentState, MonsterState, World, WorldEvent } from './world/types.ts';
import { forceStrike } from './world/moments.ts';

const content: Content = loadContent();
const defs: HintsDef = loadHints(content);
const IDLE: HintInput = { events: [], open: new Set(), enabled: true };

function fresh(): World {
  const world: World = worldIn(content, content.world.start, 1);
  startQuests(world);
  world.monsters = [];
  return world;
}

function shown(changes: readonly HintChange[]): string | null {
  const change: HintChange | undefined = changes.find((entry: HintChange): boolean => entry.type === 'show');
  return change?.hint.id ?? null;
}

function earlyIds(): string[] {
  return defs.hints.filter((hint: HintDef): boolean => hint.forNewPlayers).map((hint: HintDef): string => hint.id);
}

void test('a fresh game shows the move hint first and removes it once the player has moved', (): void => {
  const world: World = fresh();
  const state: HintState = createHintState([]);
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'move');
  assert.deepEqual(stepHints(defs, world, state, IDLE), []);
  world.player.pos = { x: world.player.pos.x + 5, z: world.player.pos.z };
  const changes: HintChange[] = stepHints(defs, world, state, IDLE);
  assert.equal(changes[0]?.type, 'hide');
  assert.ok(state.seen.has('move'));
  assert.equal(state.active, null);
});

void test('the next hint is the person to talk to, and talking completes it', (): void => {
  const errand: QuestDef = { id: 'errand', name: 'An Errand', requires: [], when: [], objectives: [{ id: 'ask', type: 'talk', npc: 'keeper', talk: null, text: 'Ask', waiting: '', when: [], sets: {}, gift: null }] };
  const world: World = worldIn({ ...TOWN_CONTENT, quests: new Map<string, QuestDef>([[errand.id, errand]]) }, 'hub', 1);
  startQuests(world);
  world.monsters = [];
  const state: HintState = createHintState(['move']);
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'talk');
  const talked: WorldEvent = { type: 'dialogue_line', npcId: 1, npc: 'x', talk: 't', line: must([...content.lines.values()][0], 'a line'), index: 0, last: true };
  const done: HintChange[] = stepHints(defs, world, state, { ...IDLE, events: [talked] });
  assert.equal(done[0]?.type, 'hide');
});

void test('a hint shows at most once', (): void => {
  const world: World = fresh();
  const state: HintState = createHintState(defs.hints.map((hint: HintDef): string => hint.id));
  assert.deepEqual(stepHints(defs, world, state, IDLE), []);
});

void test('hints wait for the ones they come after', (): void => {
  const world: World = fresh();
  const state: HintState = createHintState(['move', 'talk']);
  world.player.skillPoints = 0;
  const first: string | null = shown(stepHints(defs, world, state, IDLE));
  assert.notEqual(first, 'equip');
  assert.notEqual(first, 'inventory');
});

void test('a skill point shows the tree hint and spending it completes it', (): void => {
  const world: World = fresh();
  const state: HintState = createHintState(earlyIds());
  world.player.skillPoints = 1;
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'skill_point');
  world.player.skillPoints = 0;
  assert.equal(stepHints(defs, world, state, IDLE)[0]?.type, 'hide');
});

void test('turning hints off hides the active one without marking it seen', (): void => {
  const world: World = fresh();
  const state: HintState = createHintState([]);
  stepHints(defs, world, state, IDLE);
  const off: HintInput = { ...IDLE, enabled: false };
  const changes: HintChange[] = stepHints(defs, world, state, off);
  assert.deepEqual(changes.map((change: HintChange): boolean => change.type === 'hide' && !change.done), [true]);
  assert.equal(state.seen.size, 0);
  assert.deepEqual(stepHints(defs, world, state, off), []);
});

void test('a save that has already played skips the first-minute hints', (): void => {
  const world: World = fresh();
  world.player.level = 4;
  const state: HintState = createHintState([]);
  seedVeteran(defs, state, world);
  world.player.skillPoints = 0;
  assert.equal(shown(stepHints(defs, world, state, IDLE)), null);
});

void test('a save that has finished a quest skips the first-minute hints even at level one', (): void => {
  const world: World = fresh();
  world.player.quests = { out_of_the_mist: 1 };
  const state: HintState = createHintState([]);
  seedVeteran(defs, state, world);
  assert.ok(defs.hints.filter((hint): boolean => hint.forNewPlayers).every((hint): boolean => state.seen.has(hint.id)));
});

void test('the first time life falls to half with a drink in the life flask, the flask is taught', (): void => {
  const world: World = fresh();
  const state: HintState = createHintState(allBut('low_life'));
  world.player.life = world.player.maxLife * 0.6;
  assert.equal(shown(stepHints(defs, world, state, IDLE)), null);
  world.player.life = world.player.maxLife * 0.5;
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'low_life');
});

void test('the flask hint waits while the life flask has no drink in it', (): void => {
  const world: World = fresh();
  const state: HintState = createHintState(allBut('low_life'));
  for (const flask of world.player.flasks) if (flask.def.resource === 'life') flask.charges = flask.def.chargesPerUse - 1;
  world.player.life = 1;
  assert.equal(shown(stepHints(defs, world, state, IDLE)), null);
});

void test('drinking from the life flask puts the flask hint away for good, and rising life or a mana drink does not', (): void => {
  const world: World = fresh();
  const state: HintState = createHintState(allBut('low_life'));
  world.player.life = 1;
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'low_life');
  world.player.life = world.player.maxLife;
  assert.deepEqual(stepHints(defs, world, state, IDLE), []);
  const mana: WorldEvent = { type: 'flask_used', slot: 1, flask: 'mana_flask', resource: 'mana', pos: { x: 0, z: 0 } };
  assert.deepEqual(stepHints(defs, world, state, { ...IDLE, events: [mana] }), []);
  assert.equal(state.seen.has('low_life'), false);
  const drink: WorldEvent = { type: 'flask_used', slot: 0, flask: 'life_flask', resource: 'life', pos: { x: 0, z: 0 } };
  const changes: HintChange[] = stepHints(defs, world, state, { ...IDLE, events: [drink] });
  assert.deepEqual(changes.map((change: HintChange): string => change.type), ['hide']);
  assert.ok(state.seen.has('low_life'));
  world.player.life = 1;
  assert.equal(shown(stepHints(defs, world, state, IDLE)), null);
});

function placeInBag(world: World, base: string): void {
  const free: number = world.player.inventory.indexOf(null);
  world.player.inventory[free] = { uid: 900 + free, base, rarity: 'common', level: 1, affixes: [], ledger: null };
}

function allBut(...ids: string[]): string[] {
  return defs.hints.map((hint: HintDef): string => hint.id).filter((id: string): boolean => !ids.includes(id));
}

void test('the equip hint waits until the bag holds something to wear', (): void => {
  const world: World = fresh();
  world.player.skillPoints = 0;
  world.player.inventory.fill(null);
  const state: HintState = createHintState(allBut('equip'));
  placeInBag(world, 'worn_journal');
  assert.equal(shown(stepHints(defs, world, state, IDLE)), null);
  world.player.inventory[1] = { uid: 4040, base: 'gale_charm', rarity: 'rare', level: 3, affixes: [], ledger: null, unidentified: true };
  assert.equal(shown(stepHints(defs, world, state, IDLE)), null);
  placeInBag(world, 'rusted_blade');
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'equip');
});

void test('dying puts the active hint aside and keeps it for later', (): void => {
  const world: World = fresh();
  world.player.skillPoints = 0;
  world.player.inventory.fill(null);
  placeInBag(world, 'rusted_blade');
  const state: HintState = createHintState(allBut('equip'));
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'equip');
  world.player.alive = false;
  const aside: HintChange[] = stepHints(defs, world, state, IDLE);
  assert.deepEqual(aside.map((change: HintChange): string => change.type), ['hide']);
  assert.equal(state.seen.has('equip'), false);
  assert.equal(shown(stepHints(defs, world, state, IDLE)), null);
  world.player.alive = true;
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'equip');
});

void test('swapping the worn weapon for one from the bag completes the equip hint', (): void => {
  const world: World = fresh();
  world.player.skillPoints = 0;
  world.player.inventory.fill(null);
  assert.notEqual(world.player.equipped.weapon, null);
  placeInBag(world, 'rusted_blade');
  const state: HintState = createHintState(allBut('equip'));
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'equip');
  stepWorld(world, [{ type: 'equip', inventoryIndex: world.player.inventory.findIndex((item: ItemInstance | null): boolean => item !== null) }], 0.05);
  const done: HintChange[] = stepHints(defs, world, state, IDLE);
  assert.deepEqual(done.map((change: HintChange): string => change.type), ['hide']);
  assert.ok(state.seen.has('equip'));
});

void test('the inventory hint waits for something to wear, not for any pickup', (): void => {
  const world: World = fresh();
  world.player.skillPoints = 0;
  world.player.inventory.fill(null);
  const state: HintState = createHintState(allBut('inventory', 'equip'));
  placeInBag(world, 'worn_journal');
  assert.equal(shown(stepHints(defs, world, state, IDLE)), null);
  placeInBag(world, 'rusted_blade');
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'inventory');
});

void test('a tip the player leaves alone steps aside after a short while and does not come back', (): void => {
  const world: World = fresh();
  const state: HintState = createHintState(['move', 'talk']);
  placeInBag(world, 'rusted_blade');
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'inventory');
  world.time += HINTS.maxShowSeconds;
  const aside: HintChange[] = stepHints(defs, world, state, IDLE);
  assert.deepEqual(aside.map((change: HintChange): boolean => change.type === 'hide' && change.done), [true]);
  assert.ok(state.seen.has('inventory'));
  assert.notEqual(shown(stepHints(defs, world, state, IDLE)), 'inventory');
});

void test('time spent in a conversation does not count toward a hint stepping aside', (): void => {
  const world: World = fresh();
  const state: HintState = createHintState([]);
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'move');
  const npc = must(content.npcs.values().next().value, 'an npc');
  world.dialogue = { npcId: 0, npc, talk: must(npc.talks[0], 'a talk'), replay: false, index: 0, furthest: 0 };
  world.time += HINTS.maxShowSeconds * 2;
  assert.deepEqual(stepHints(defs, world, state, IDLE), []);
  world.dialogue = null;
  world.time += HINTS.maxShowSeconds / 2;
  assert.deepEqual(stepHints(defs, world, state, IDLE), []);
  assert.equal(state.active, 'move');
});

void test('the first time the hero stands in an awake moment a quiet line says leaving ends it, and it goes when the moment is over', (): void => {
  const world: World = fresh();
  const state: HintState = createHintState(defs.hints.filter((hint: HintDef): boolean => hint.id !== 'moment_edge').map((hint: HintDef): string => hint.id));
  const moment: MomentState = must(forceStrike(world, { ...world.player.pos }, 'campfire'), 'a moment');
  assert.notEqual(shown(stepHints(defs, world, state, IDLE)), 'moment_edge');
  moment.phase = 'awake';
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'moment_edge');
  moment.phase = 'fading';
  const changes: HintChange[] = stepHints(defs, world, state, IDLE);
  assert.ok(changes.some((change: HintChange): boolean => change.type === 'hide' && change.done));
  moment.phase = 'awake';
  assert.notEqual(shown(stepHints(defs, world, state, IDLE)), 'moment_edge');
});

void test('a peaceful moment holding a chest says to click the chest instead of saying leaving ends it', (): void => {
  const world: World = fresh();
  const state: HintState = createHintState(defs.hints.filter((hint: HintDef): boolean => hint.id !== 'moment_edge' && hint.id !== 'moment_chest').map((hint: HintDef): string => hint.id));
  const moment: MomentState = must(forceStrike(world, { ...world.player.pos }, 'children_at_play'), 'a moment');
  moment.phase = 'awake';
  moment.chest = 'closed';
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'moment_chest');
  moment.chest = 'opening';
  moment.phase = 'fading';
  const changes: HintChange[] = stepHints(defs, world, state, IDLE);
  assert.ok(changes.some((change: HintChange): boolean => change.type === 'hide' && change.done));
  assert.equal(state.active, null);
});

void test('the roll hint shows once an enemy is awake and close, and the first roll puts it away for good', (): void => {
  const world: World = worldIn(content, 'hall_of_time', 1);
  const foe: MonsterState = must(world.monsters[0], 'a Hall monster');
  foe.aggro = true;
  foe.pos = { x: world.player.pos.x + 3, z: world.player.pos.z };
  const state: HintState = createHintState(earlyIds().filter((id: string): boolean => id !== 'roll'));
  const roll = must(content.skills.get('dodge_roll'), 'the roll');
  world.player.learned.push(roll.id);
  world.player.bar[5] = roll.id;
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'roll');
  const swing: WorldEvent = { type: 'skill_start', actorId: world.player.id + 1, skill: roll, direction: { x: 0, z: 1 }, windup: 0, recovery: 0 };
  assert.deepEqual(stepHints(defs, world, state, { ...IDLE, events: [swing] }), []);
  const rolled: WorldEvent = { ...swing, actorId: world.player.id };
  assert.equal(stepHints(defs, world, state, { ...IDLE, events: [rolled] })[0]?.type, 'hide');
  assert.ok(state.seen.has('roll'));
  assert.equal(shown(stepHints(defs, world, state, IDLE)), null);
});

void test('the attack hint leaves when no monster is near and comes back with one, without counting as seen', (): void => {
  const world: World = worldIn(content, 'hall_of_time', 1);
  startQuests(world);
  const monster: MonsterState = must(world.monsters[0], 'a monster in the Hall');
  world.monsters = [monster];
  world.player.skillPoints = 0;
  const state: HintState = createHintState(allBut('attack'));
  monster.pos = { x: world.player.pos.x + 2, z: world.player.pos.z };
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'attack');
  monster.pos = { x: world.player.pos.x + 400, z: world.player.pos.z };
  const gone: HintChange[] = stepHints(defs, world, state, IDLE);
  assert.deepEqual(gone.map((change: HintChange): string => change.type), ['hide']);
  assert.equal(state.seen.has('attack'), false);
  assert.equal(shown(stepHints(defs, world, state, IDLE)), null);
  monster.pos = { x: world.player.pos.x + 2, z: world.player.pos.z };
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'attack');
});

void test('a hint still teaches its trigger until it has been seen, and never while hints are off', (): void => {
  const taught: HintDef = must(defs.hints.find((hint: HintDef): boolean => hint.trigger.type === 'skill_point'), 'skill point hint');
  assert.equal(stillTeaches(defs, createHintState([]), 'skill_point', true), true);
  assert.equal(stillTeaches(defs, createHintState([taught.id]), 'skill_point', true), false);
  assert.equal(stillTeaches(defs, createHintState([]), 'skill_point', false), false);
});

function upgradeWorld(): World {
  const world: World = worldIn(content, 'hall_of_time', 1);
  startQuests(world);
  world.player.skillPoints = 0;
  const first = must(must(content.flasks[0], 'life').tiers[0], 'first tier');
  world.player.level = first.level;
  world.player.gold = first.price;
  return world;
}

void test('an upgrade the hero can afford is told once in a quiet moment, waits while a monster is on the hero, and does not come back', (): void => {
  const world: World = upgradeWorld();
  const monster: MonsterState = must(world.monsters[0], 'a monster in the Hall');
  world.monsters = [monster];
  monster.aggro = true;
  monster.pos = { x: world.player.pos.x + 3, z: world.player.pos.z };
  const state: HintState = createHintState(allBut('flask_upgrade'));
  assert.equal(shown(stepHints(defs, world, state, IDLE)), null);
  monster.aggro = false;
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'flask_upgrade');
  monster.aggro = true;
  assert.deepEqual(stepHints(defs, world, state, IDLE), []);
  world.time += HINTS.maxShowSeconds + 1;
  assert.deepEqual(stepHints(defs, world, state, IDLE).map((change: HintChange): string => change.type), ['hide']);
  assert.equal(state.seen.has('flask_upgrade'), true);
  monster.aggro = false;
  assert.equal(shown(stepHints(defs, world, state, IDLE)), null);
});

void test('the upgrade line waits for the gold and the level, and buying puts it away', (): void => {
  const world: World = upgradeWorld();
  world.monsters = [];
  const state: HintState = createHintState(allBut('flask_upgrade'));
  world.player.gold = 0;
  assert.equal(shown(stepHints(defs, world, state, IDLE)), null);
  world.player.gold = 1e6;
  world.player.level = 1;
  assert.equal(shown(stepHints(defs, world, state, IDLE)), null);
  world.player.level = 30;
  assert.equal(shown(stepHints(defs, world, state, IDLE)), 'flask_upgrade');
  const done: HintChange[] = stepHints(defs, world, state, { ...IDLE, events: [{ type: 'flask_upgraded', flask: 'life_flask', tier: 1 }] });
  assert.deepEqual(done.map((change: HintChange): string => change.type), ['hide']);
  assert.equal(state.seen.has('flask_upgrade'), true);
});

void test('the upgrade line is kept for this session only: it is never remembered across sessions', (): void => {
  const hint: HintDef = must(defs.hints.find((entry: HintDef): boolean => entry.id === 'flask_upgrade'), 'flask_upgrade');
  assert.equal(hint.perSession, true);
  assert.deepEqual(rememberedSeen(defs, ['move', 'flask_upgrade', 'loot']), ['move', 'loot']);
  assert.ok(defs.hints.filter((entry: HintDef): boolean => entry.id !== 'flask_upgrade').every((entry: HintDef): boolean => !entry.perSession));
});
