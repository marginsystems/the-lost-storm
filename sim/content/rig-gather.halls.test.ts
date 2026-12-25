import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import type { RigGather } from './rig-gather.ts';
import type { RigLean } from './rig-lean.ts';
import type { RigReel } from './rig-reel.ts';
import type { MonsterDef, RigDef, ZonePack } from './types.ts';

const HALLS: readonly string[] = ['ledger_hall', 'ledger_hall_2', 'ledger_hall_3'];
const PLATE: readonly string[] = ['timekeeper_rank', 'timekeeper_marshal'];
const CLOTH: readonly string[] = ['timekeeper_tallier', 'timekeeper_custodian', 'timekeeper_binder', 'timekeeper_adept', 'timekeeper_duelist'];
const BONE: readonly string[] = ['risen_thrall', 'charred_thrall', 'bone_sentinel', 'ossuary_brute', 'bone_hurler', 'grave_hexer'];
const LEFT: RegExp = /[._]l$/iu;
const RIGHT: RegExp = /[._]r$/iu;
const { rigs, monsters, zones } = loadContent();

interface Moves {
  readonly gather: RigGather;
  readonly lean: RigLean;
  readonly reel: RigReel;
}

function rigOf(id: string): RigDef {
  const monster: MonsterDef | undefined = monsters.get(id);
  const rig: RigDef | undefined = monster === undefined ? undefined : rigs.get(monster.rig);
  if (rig === undefined) throw new Error(`${id} has no body`);
  return rig;
}

function movesOf(id: string): Moves {
  const { gather, lean, reel } = rigOf(id);
  if (gather === undefined || lean === undefined || reel === undefined) throw new Error(`${id} does not warn, lean or reel`);
  return { gather, lean, reel };
}

function bendsLess(stiff: readonly string[], loose: readonly string[]): void {
  for (const one of stiff.map(movesOf)) {
    for (const other of loose.map(movesOf)) {
      assert.ok(one.gather.arch < other.gather.arch);
      assert.ok(one.reel.tip < other.reel.tip);
      assert.ok(one.reel.sag < other.reel.sag);
    }
  }
}

void test('every enemy that roams the columned halls warns with its body, leans and reels', (): void => {
  const met: ReadonlySet<string> = new Set<string>(HALLS.flatMap((id: string): string[] => zones.get(id)?.packs.flatMap((pack: ZonePack): string[] => pack.members.map((member): string => member.monster)) ?? []));
  assert.ok(met.size >= PLATE.length + CLOTH.length);
  for (const id of met) movesOf(id);
  for (const id of [...PLATE, ...CLOTH, ...BONE]) {
    const { gather } = movesOf(id);
    assert.ok(gather.arch > 0 && gather.coil > 0, `${id} draws its shoulders back`);
    assert.equal(gather.back, 0, `${id} keeps its feet where they stand`);
  }
});

void test('plate bends and reels less than cloth, and cloth less than bone', (): void => {
  bendsLess(PLATE, CLOTH);
  bendsLess(CLOTH, BONE);
});

void test('nothing in the halls leans into a run less than a body in plate', (): void => {
  const least: number = Math.min(...[...CLOTH, ...BONE].map((id: string): number => movesOf(id).lean.pitch));
  for (const id of PLATE) assert.ok(movesOf(id).lean.pitch < least, id);
});

void test('a body that coils names its left arm before its right, which is how the turn of its shoulders is read', (): void => {
  const coiling: readonly RigDef[] = [...rigs.values()].filter(({ gather }: RigDef): boolean => (gather?.coil ?? 0) > 0);
  assert.ok(coiling.length > 0);
  for (const { id, flex, bodyParts } of coiling) {
    const arms: readonly string[] = (flex ?? bodyParts)['arms'] ?? [];
    const [left, right]: readonly number[] = [LEFT, RIGHT].map((side: RegExp): number => arms.findIndex((name: string): boolean => side.test(name)));
    assert.ok(left !== undefined && right !== undefined && left >= 0 && left < right, id);
  }
});
