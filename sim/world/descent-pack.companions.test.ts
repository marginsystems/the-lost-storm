import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { PLAYER_SIDE } from '../content/combat-types.ts';
import { loadContent } from '../content/content.ts';
import type { RunCompanions } from '../content/run-table-types.ts';
import type { MonsterDef, PackMember, ZoneDef, ZonePack } from '../content/types.ts';
import { createRng } from '../rng.ts';
import type { PackKind } from './descent-pack.ts';
import { DESCENT_PACK, groundKinds, heftOf, leadOf, mixedMembers, shieldOf } from './descent-pack.ts';
import { buildDescent, descentCrowd } from './descent-path.ts';
import { regardOf } from './factions.ts';
import { levelMonsters } from './run-picks.ts';

const content = loadContent();
const DAM: string = 'dam_of_hours';
const SEEDS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const HEAVIEST_SHARE: number = 1.9;
const PAIR: number = 2;

function monster(id: string): MonsterDef {
  return must(content.monsters.get(id), id);
}

function ground(id: string): ZoneDef {
  return must(content.zones.get(id), id);
}

function floorPacks(id: string): readonly ZonePack[] {
  return SEEDS.flatMap((seed: number): readonly ZonePack[] => buildDescent(content, ground(id), { zone: id, depth: 70, pins: [], route: { layout: 2, seed, choices: [] } }).packs);
}

function bodies(pack: ZonePack): number {
  return pack.members.reduce((sum: number, member: PackMember): number => sum + member.count, 0);
}

function toKill(pack: ZonePack): number {
  const lives: readonly number[] = pack.members.map((member: PackMember): number => monster(member.monster).life * shieldOf(monster(member.monster).guard));
  return pack.members.reduce((sum: number, member: PackMember, index: number): number => sum + member.count * (lives[index] ?? 0), 0) + Math.max(...lives) * DESCENT_PACK.crest;
}

function meanToKill(id: string): number {
  const packs: readonly ZonePack[] = floorPacks(id);
  return packs.reduce((sum: number, pack: ZonePack): number => sum + toKill(pack), 0) / packs.length;
}

void test('a shield weighs more the less it lets through, and no shield weighs nothing', (): void => {
  const guard = must(monster('margin_warden').guard, 'a guard');
  assert.equal(shieldOf(null), 1);
  assert.equal(shieldOf({ ...guard, damageTaken: 1 }), 1);
  assert.ok(shieldOf({ ...guard, damageTaken: 0.2 }) > shieldOf({ ...guard, damageTaken: 0.55 }));
  assert.equal(heftOf(monster('margin_warden'), undefined), monster('margin_warden').life * shieldOf(guard));
});

void test('a kind too heavy for a pack leaves the lead to one that fits, and leads again when the pack is big enough', (): void => {
  const kinds: readonly PackKind[] = [
    { id: 'wall', together: 2, weight: 9, heft: DESCENT_PACK.heft * 4.5 },
    { id: 'runner', together: 4, weight: 1, heft: DESCENT_PACK.heft / 2 },
  ];
  assert.equal(leadOf(createRng(1), kinds, 'wall', 4), 'runner');
  assert.equal(leadOf(createRng(1), kinds, 'wall', 5), 'wall');
  assert.equal(leadOf(createRng(1), kinds, 'runner', 3), 'runner');
  assert.equal(leadOf(createRng(1), kinds.slice(0, 1), 'wall', 3), 'wall');
});

void test('a heavy lead with nothing left to spend walks with an escort of light bodies', (): void => {
  const kinds: readonly PackKind[] = [
    { id: 'wall', together: 1, weight: 9, heft: DESCENT_PACK.heft * 4 },
    { id: 'lancer', together: 2, weight: 9, heft: DESCENT_PACK.heft * 2 },
    { id: 'runner', together: 4, weight: 1, heft: DESCENT_PACK.heft / 2 },
  ];
  for (const seed of SEEDS) {
    assert.deepEqual(mixedMembers(createRng(seed), kinds, 'wall', 4).map((member: PackMember): readonly [string, number] => [member.monster, member.count]), [['wall', 1], ['runner', DESCENT_PACK.escort]]);
  }
});

void test('an escort is always two bodies, and a kind too heavy for that is never one', (): void => {
  const wall: PackKind = { id: 'wall', together: 1, weight: 9, heft: DESCENT_PACK.heft * 4 };
  const light: PackKind = { id: 'runner', together: 4, weight: 1, heft: DESCENT_PACK.light };
  const heavier: PackKind = { id: 'drifter', together: 4, weight: 99, heft: DESCENT_PACK.light + 1 };
  for (const seed of SEEDS) {
    assert.deepEqual(mixedMembers(createRng(seed), [wall, light, heavier], 'wall', 4).map((member: PackMember): readonly [string, number] => [member.monster, member.count]), [['wall', 1], ['runner', DESCENT_PACK.escort]]);
  }
});

void test('companions join their ground with the numbers the table gives them, and leave the other grounds alone', (): void => {
  for (const entry of must(content.runTable.companions, 'companions')) {
    const host: ZoneDef = ground(entry.ground);
    const own: readonly MonsterDef[] = levelMonsters(content, host);
    const crowd = descentCrowd(content, host, own);
    const kinds: readonly PackKind[] = groundKinds(host, crowd.monsters, content.skills, crowd.companions);
    for (const companion of entry.monsters) {
      assert.ok(!own.some((enemy: MonsterDef): boolean => enemy.id === companion.monster), `${companion.monster} already walks on ${entry.ground}`);
      assert.equal(regardOf(content, PLAYER_SIDE, monster(companion.monster).faction), 'hostile');
      const kind: PackKind = must(kinds.find((known: PackKind): boolean => known.id === companion.monster), companion.monster);
      assert.deepEqual([kind.together, kind.weight], [companion.together, companion.weight]);
    }
  }
  const listed: ReadonlySet<string> = new Set<string>(must(content.runTable.companions, 'companions').map((entry: RunCompanions): string => entry.ground));
  const other: ZoneDef = ground(must(content.runTable.levels.find((id: string): boolean => !listed.has(id)), 'a ground without companions'));
  assert.deepEqual(descentCrowd(content, other, levelMonsters(content, other)), { monsters: levelMonsters(content, other), companions: [] });
});

void test('the Dam of Hours keeps every kind of its own, stands in more than pairs and weighs no more than its neighbours', (): void => {
  const packs: readonly ZonePack[] = floorPacks(DAM);
  const seen: ReadonlySet<string> = new Set<string>(packs.flatMap((pack: ZonePack): readonly string[] => pack.members.map((member: PackMember): string => member.monster)));
  for (const enemy of levelMonsters(content, ground(DAM))) assert.ok(seen.has(enemy.id), `${enemy.id} never walks the Dam`);
  assert.ok(packs.filter((pack: ZonePack): boolean => bodies(pack) > PAIR).length > packs.length / 3);
  const weights: readonly number[] = content.runTable.levels.map(meanToKill);
  assert.ok(Math.max(...weights) / Math.min(...weights) < HEAVIEST_SHARE, weights.map((weight: number): string => weight.toFixed(0)).join(' '));
});
