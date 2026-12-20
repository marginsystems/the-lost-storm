import { allocateNode, refundNode, heldForm } from './world/character.ts';
import { everySkill } from './skill-book.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { made, played, roundTrip } from '../test/save-support.ts';
import { cast, dummy, offset, run, shapeArena, shapeSkill } from '../test/shape-support.ts';
import { must } from '../test/support.ts';
import { COMPANY_MAX_XP, companyHit, companyStats, rewardCompany } from './company.ts';
import { readSave, toSave } from './save.ts';
import { applyHit, offenceOf } from './world/combat.ts';
import { createWorld } from './world/create.ts';
import { callMinions } from './world/minions.ts';
import { handleCommand } from './world/player.ts';
import { stripLedger } from './world/purse.ts';
import type { World, WorldEvent } from './world/types.ts';
import { enterZone } from './world/zones.ts';

void test('Echo gear moves, swaps, survives save and never overwrites a full bag', (): void => {
  const world: World = played();
  const hero = world.player;
  const ash = must(hero.company[0], 'Ash');
  const item = must(hero.inventory[0], 'chest');
  const equip = (uid: number): void => handleCommand(world, hero, { type: 'company_gear', member: 0, action: 'wear', uid });
  equip(item.uid);
  assert.equal(hero.inventory[0], null);
  assert.equal(ash.gear.chest, item);
  assert.ok(companyStats(world.content, ash).damage > 0);
  const second = made('drowned_leathers', 'common', 18);
  hero.inventory[0] = second;
  equip(second.uid);
  assert.equal(hero.inventory[0], item);
  ash.xp = 92;
  ash.damage = 395;
  ash.kills = 3;
  const save = roundTrip(world);
  for (const container of [{ stash: [second] }, { stash: [...save.stash, second] }, { satchel: [...save.satchel, second] }]) {
    const duplicate = must(readSave(world.content, { ...save, ...container }), 'duplicate');
    assert.equal(duplicate.company[0]?.gear.chest, null);
  }
  const restored: World = createWorld(world.content, { seed: 21, save });
  assert.deepEqual(restored.player.company, hero.company);
  assert.equal(companyStats(world.content, ash).level, 2);
  const take = (): void => handleCommand(world, hero, { type: 'company_gear', member: 0, action: 'return', uid: second.uid });
  hero.inventory.fill(item);
  take();
  assert.equal(ash.gear.chest, second);
  hero.inventory[1] = null;
  take();
  assert.equal(hero.inventory[1], second);
  assert.equal(ash.gear.chest, null);
  assert.deepEqual(save.company[0]?.gear.chest, second);
  ash.gear.chest = { ...second, ledger: 'itm_AAAAAAAAAAAAAAAAAAAAAA' };
  assert.equal(stripLedger(world, ['itm_AAAAAAAAAAAAAAAAAAAAAA']), true);
  assert.equal(ash.gear.chest, null);
});

void test('older saves start four independent Echoes and corrupt saves cannot clone an item', (): void => {
  const world: World = played();
  const save = toSave(world);
  const legacy = must(readSave(world.content, { ...save, company: undefined }), 'old save');
  assert.deepEqual(legacy.company.map((member): string => member.id), ['ash', 'pip', 'vesper', 'rook']);
  const edited = must(readSave(world.content, { ...save, company: [{ id: 'pip', xp: 999999, kills: -5, gear: { chest: save.inventory[0] } }] }), 'edited');
  assert.equal(edited.company[1]?.gear.chest, null);
  assert.equal(edited.company[1].kills, 0);
  assert.equal(edited.company[1].xp, COMPANY_MAX_XP);
  assert.equal(edited.company[0]?.xp, 0);
});

void test('contribution survives expiry, finisher adds a quarter, solo credit caps at the full award', (): void => {
  const world: World = shapeArena(['echo_company']);
  const ash = must(world.player.company[0], 'ash');
  const pip = must(world.player.company[1], 'pip');
  const enemy = dummy(world, offset(3, 0));
  enemy.maxLife = 100;
  enemy.life = 80;
  companyHit(enemy, ash, 20);
  enemy.life = 0;
  companyHit(enemy, pip, 80);
  rewardCompany(enemy, world.player, 100);
  assert.equal(ash.xp, 20);
  assert.equal(pip.xp, 100);
  assert.equal(pip.kills, 1);
  const next = dummy(world, offset(3, 0));
  next.maxLife = 100;
  next.life = 0;
  companyHit(next, ash, 10);
  rewardCompany(next, world.player, 100);
  assert.equal(ash.xp, 55);
  assert.equal(world.player.company[2]?.xp, 0);
});

void test('real Echo attacks record damage and cap overkill at remaining life', (): void => {
  const world: World = shapeArena(['echo_company']);
  const enemy = dummy(world, offset(3, 0));
  cast(world, 0, enemy.pos);
  run(world, 2);
  const dealt: number = world.player.company.reduce((sum: number, member): number => sum + member.damage, 0);
  assert.ok(dealt > 0);
  assert.equal(dealt, enemy.maxLife - enemy.life);
  const ash = must(world.player.company[0], 'ash');
  const before: number = ash.damage;
  enemy.life = 1;
  enemy.maxLife = 1;
  applyHit(world, { ...offenceOf(world.player), companion: ash }, enemy, shapeSkill('shade_strike'), offset(1, 0));
  assert.equal(ash.damage, before + 1);
  assert.equal(ash.kills, 1);
  assert.ok(ash.xp > 0);
});

void test('refresh retains all actors, target, windup and timers, and only restores lifetime', (): void => {
  const world: World = shapeArena(['echo_company']);
  const skill = shapeSkill('echo_company');
  if (skill.delivery.type !== 'summon') throw new Error('expected summon');
  cast(world, 0, offset(1, 0));
  run(world, 3);
  const original = [...world.minions];
  const ash = must(original[0], 'ash');
  ash.strikeLeft = 0.1;
  ash.cooldown = 0.6;
  ash.targetId = 88;
  const age: number = ash.age;
  world.events = [];
  callMinions(world, offenceOf(world.player), skill, skill.delivery, world.player.pos);
  assert.equal(world.minions.length, 4);
  for (const [index, fighter] of world.minions.entries()) {
    assert.equal(fighter, original[index]);
    assert.equal(fighter.timeLeft, skill.delivery.lifetime);
  }
  assert.equal(ash.strikeLeft, 0.1);
  assert.equal(ash.cooldown, 0.6);
  assert.equal(ash.targetId, 88);
  assert.equal(ash.age, age);
  assert.ok(!world.events.some((event: WorldEvent): boolean => event.type === 'minion_rise' || event.type === 'minion_fade'));
  run(world, 16);
  assert.equal(world.minions.length, 0);
});

void test('the company stays for one Hideout visit only', (): void => {
  const world: World = shapeArena(['echo_company']);
  const zone = world.zone;
  world.zone = must(world.content.zones.get('hideout'), 'hideout');
  cast(world, 0, offset(1, 0));
  run(world, 35);
  assert.equal(world.minions.length, 4);
  enterZone(world, zone, { type: 'start' });
  assert.equal(world.minions.length, 0);
});

const WIND: readonly string[] = ['wind_ghost_wave', 'windborne', 'wind_call_shades'];
const ECHO: readonly string[] = ['echo_forkline', 'first_echo'];

void test('either unlock preserves its allocation and old hotkey without free points or a duplicate', (): void => {
  const world: World = played();
  const save = toSave(world);
  for (const allocated of [WIND, ECHO, [...WIND, ...ECHO]]) {
    const learned: string[] = allocated.includes('wind_call_shades') ? ['call_shades'] : ['echo_company'];
    if (allocated.length === WIND.length + ECHO.length) learned.push('echo_company');
    const migrated = must(readSave(world.content, { ...save, level: 20, allocated, learned, bar: ['cleave', null, null, ...learned], skillPoints: 2 }), 'old bar');
    assert.deepEqual(migrated.allocated, allocated);
    assert.equal(migrated.skillPoints, 2);
    assert.equal(migrated.bar[3], 'echo_company');
    assert.equal(migrated.bar[4], null);
    assert.equal(migrated.learned.filter((id: string): boolean => id === 'echo_company').length, 1);
    assert.ok(!migrated.learned.includes('call_shades'));
  }
  assert.equal(everySkill(world.content).filter((entry): boolean => entry.skill === 'echo_company').length, 1);
  assert.ok(!world.content.skills.has('call_shades'));
});

void test('both nodes share a single company until the last unlock is refunded', (): void => {
  const source: World = played();
  const save = must(readSave(source.content, { ...toSave(source), allocated: [...ECHO, ...WIND], learned: ['call_shades', 'echo_company'], bar: ['cleave', 'call_shades', 'echo_company'], level: 20 }), 'shared unlock');
  const world: World = createWorld(source.content, { seed: 4, save });
  const hero = world.player;
  hero.gold = 100000;
  assert.ok(hero.allocated.includes('wind_call_shades'));
  assert.ok(hero.allocated.includes('first_echo'));
  const slot: number = hero.bar.indexOf('echo_company');
  assert.ok(slot >= 0);
  assert.equal(hero.bar.lastIndexOf('echo_company'), slot);
  const strike = shapeSkill('shade_strike');
  const boosted = heldForm(world.content, hero, strike);
  refundNode(world, 'wind_call_shades');
  assert.ok(!hero.allocated.includes('wind_call_shades'));
  assert.ok(boosted.damage.weaponPercent > heldForm(world.content, hero, strike).damage.weaponPercent);
  assert.equal(hero.bar[slot], 'echo_company');
  refundNode(world, 'first_echo');
  assert.ok(!hero.learned.includes('echo_company'));
  assert.equal(hero.bar[slot], null);
});

void test('Shadow Call and Host of Shades summon exactly four equipped members in combat', (): void => {
  const world: World = shapeArena([]);
  const hero = world.player;
  hero.allocated = [];
  hero.skillPoints = 10;
  for (const id of [...WIND, 'wind_shade_wake', 'wind_shade_host']) allocateNode(world, id);
  const slot: number = hero.bar.indexOf('echo_company');
  assert.ok(slot >= 0);
  const skill = must(hero.skills[slot], 'company');
  if (skill.delivery.type !== 'summon') throw new Error('expected summon');
  assert.equal(skill.delivery.count, 4);
  assert.ok(skill.delivery.lifetime >= 19.5);
  const ash = must(hero.company[0], 'ash');
  ash.gear.chest = made('drowned_leathers', 'rare', 505);
  assert.ok(companyStats(world.content, ash).damage > 0);
  dummy(world, offset(3, 0));
  cast(world, slot, offset(3, 0));
  run(world, 3);
  assert.deepEqual(world.minions.map((fighter): number => fighter.member), [0, 1, 2, 3]);
  assert.ok(ash.damage > 0);
});
