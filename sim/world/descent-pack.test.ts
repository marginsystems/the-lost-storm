import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { MonsterDef, PackMember, ZoneDef, ZonePack } from '../content/types.ts';
import { createRng } from '../rng.ts';
import type { PackKind } from './descent-pack.ts';
import { DESCENT_PACK, groundKinds, heftOf, mixedMembers, mixPacks } from './descent-pack.ts';
import { buildDescent, descentCrowd } from './descent-path.ts';
import { levelMonsters } from './run-picks.ts';

const content = loadContent();
const kinds: readonly PackKind[] = [
  { id: 'heavy', together: 3, weight: 2, heft: DESCENT_PACK.heft * 2 },
  { id: 'runner', together: 4, weight: 9, heft: DESCENT_PACK.heft / 2 },
  { id: 'caster', together: 2, weight: 4, heft: DESCENT_PACK.heft },
];
const SPREAD: number = 2;
const ALIKE: number = 4;

function named(id: string): MonsterDef {
  return { ...must([...content.monsters.values()][0], 'a monster'), id };
}

function pack(members: readonly PackMember[]): ZonePack {
  return { ...must(must(content.zones.get('under_hall'), 'ground').packs[0], 'pack'), members };
}

function member(monster: string, count: number): PackMember {
  return { monster, count, mods: [] };
}

function kindsOn(host: ZoneDef): readonly PackKind[] {
  const { monsters, companions } = descentCrowd(content, host, levelMonsters(content, host));
  return groundKinds(host, monsters, content.skills, companions);
}

function size(members: readonly PackMember[]): number {
  return members.reduce((sum: number, entry: PackMember): number => sum + entry.count, 0);
}

function heft(members: readonly PackMember[], of: readonly PackKind[]): number {
  return members.reduce((sum: number, entry: PackMember): number => sum + entry.count * must(of.find((kind: PackKind): boolean => kind.id === entry.monster), entry.monster).heft, 0);
}

void test('a kind stands together in the Descent as often as it ever does on its own ground, and one that shoots or pulls weighs more', (): void => {
  const host = { packs: [pack([member('heavy', 1), member('runner', 3)]), pack([member('runner', 4)]), pack([member('heavy', 1)])] };
  const own: number = named('heavy').life;
  const thrower: MonsterDef = { ...named('stranger'), skill: 'squall_bolts' };
  const hauler: MonsterDef = { ...named('hauler'), skill: 'seam_draw' };
  assert.equal(heftOf(named('heavy'), undefined), own);
  assert.deepEqual(groundKinds(host, [named('heavy'), named('runner'), thrower, hauler], content.skills), [
    { id: 'heavy', together: 1, weight: 2, heft: own },
    { id: 'runner', together: 4, weight: 7, heft: own },
    { id: 'stranger', together: 1, weight: 0, heft: own * DESCENT_PACK.shooter },
    { id: 'hauler', together: 1, weight: 0, heft: own * DESCENT_PACK.puller },
  ]);
});

void test('a pack keeps its lead and its budget, so a heavy lead stands with fewer beside it', (): void => {
  for (let seed: number = 1; seed <= 40; seed += 1) {
    for (const lead of ['heavy', 'runner', 'caster']) {
      const members = mixedMembers(createRng(seed), kinds, lead, 4);
      assert.equal(members[0]?.monster, lead);
      assert.ok(size(members) >= DESCENT_PACK.least && size(members) <= DESCENT_PACK.most);
      assert.ok(Math.abs(heft(members, kinds) - 4 * DESCENT_PACK.heft) <= DESCENT_PACK.heft * 1.5, `${lead} ${heft(members, kinds)}`);
      assert.equal(new Set(members.map((entry: PackMember): string => entry.monster)).size, members.length);
      for (const entry of members) assert.ok(entry.count <= must(kinds.find((kind: PackKind): boolean => kind.id === entry.monster), entry.monster).together);
    }
  }
});

void test('a pack of one kind too heavy for the budget still finds a companion', (): void => {
  const giants: readonly PackKind[] = [{ id: 'giant', together: 1, weight: 1, heft: DESCENT_PACK.heft * 9 }, { id: 'runner', together: 4, weight: 1, heft: 1 }];
  assert.equal(size(mixedMembers(createRng(1), giants, 'giant', 3)), 1 + DESCENT_PACK.escort);
});

function burden(members: readonly PackMember[], of: readonly PackKind[]): number {
  const heaviest: number = Math.max(...members.map((entry: PackMember): number => must(of.find((kind: PackKind): boolean => kind.id === entry.monster), entry.monster).heft));
  return heft(members, of) + heaviest * DESCENT_PACK.crest;
}

function spread(burdens: readonly number[]): number {
  return Math.max(...burdens) / Math.min(...burdens);
}

void test('a lone giant finds a companion even among kinds its ground never places', (): void => {
  const strangers: readonly PackKind[] = [{ id: 'giant', together: 1, weight: 1, heft: DESCENT_PACK.heft }, { id: 'runner', together: 4, weight: 0, heft: DESCENT_PACK.heft / 4 }];
  assert.deepEqual(mixedMembers(createRng(1), strangers, 'giant', 4).map((entry: PackMember): string => entry.monster), ['giant', 'runner']);
});

void test('the packs of the 24 grounds weigh far more alike than packs of one kind would, so the ground drawn does not decide a run', (): void => {
  const grounds = content.runTable.levels.map((id: string): { readonly mixed: number; readonly alike: number } => {
    const host: ZoneDef = must(content.zones.get(id), id);
    const known: readonly PackKind[] = kindsOn(host);
    const packs: readonly ZonePack[] = [1, 2, 3, 4, 5, 6].flatMap((seed: number): readonly ZonePack[] => buildDescent(content, host, { zone: id, depth: 60, pins: [], route: { layout: 2, seed, choices: [] } }).packs);
    const mean = (members: (pack: ZonePack) => readonly PackMember[]): number => packs.reduce((sum: number, stood: ZonePack): number => sum + burden(members(stood), known), 0) / packs.length;
    return { mixed: mean((stood: ZonePack): readonly PackMember[] => stood.members), alike: mean((stood: ZonePack): readonly PackMember[] => [member(must(stood.members[0], 'a lead').monster, ALIKE)]) };
  });
  assert.ok(spread(grounds.map((ground): number => ground.mixed)) < SPREAD, grounds.map((ground): string => ground.mixed.toFixed(0)).join(' '));
  assert.ok(spread(grounds.map((ground): number => ground.alike)) > SPREAD * 1.5, grounds.map((ground): string => ground.alike.toFixed(0)).join(' '));
});

void test('the same seed mixes the same packs, and the places of the packs never move', (): void => {
  const host = { packs: [pack([member('heavy', 1), member('runner', 4)])] };
  const enemies = [named('heavy'), named('runner')];
  const packs = [pack([member('heavy', 4)]), pack([member('runner', 3)])];
  const mixed = mixPacks(host, enemies, packs, content.skills, 12);
  assert.deepEqual(mixed, mixPacks(host, enemies, packs, content.skills, 12));
  assert.deepEqual(mixed.map((entry: ZonePack): readonly number[] => [entry.x, entry.z]), packs.map((entry: ZonePack): readonly number[] => [entry.x, entry.z]));
});

void test('no Descent floor stands more of one kind in a pack than its ground does', (): void => {
  for (const id of content.runTable.levels) {
    const host: ZoneDef = must(content.zones.get(id), id);
    const limits = new Map(kindsOn(host).map((kind: PackKind): readonly [string, number] => [kind.id, kind.together]));
    for (const seed of [3, 41]) {
      const floor = buildDescent(content, host, { zone: id, depth: 60, pins: [], route: { layout: 2, seed, choices: [] } });
      for (const stood of floor.packs) {
        for (const entry of stood.members) assert.ok(entry.count <= must(limits.get(entry.monster), entry.monster), `${id} ${entry.monster} ${entry.count}`);
      }
    }
  }
});
