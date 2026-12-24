import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import type { RigGather } from './rig-gather.ts';
import type { RigReel } from './rig-reel.ts';
import type { RigTumble } from './rig-tumble.ts';
import type { MonsterDef, RigDef, ZonePack } from './types.ts';

const BEASTS: readonly string[] = [
  'cave_shade', 'rift_shade', 'drifter', 'silt_ooze', 'spined_ooze', 'mire_spitter', 'sluice_leech', 'sluice_spitter',
  'needle_wasp', 'seam_wraith', 'loose_seam', 'hush_wraith', 'rime_hart', 'gale_stalker', 'storm_drake', 'eye_wyvern', 'thunder_horn', 'gust',
];
const HEAVY: readonly string[] = ['thunder_horn', 'storm_drake', 'spined_ooze'];
const LIGHT: readonly string[] = ['needle_wasp', 'cave_shade', 'gale_stalker'];
const { rigs, monsters, zones } = loadContent();

interface Moves {
  readonly gather: RigGather;
  readonly reel: RigReel;
  readonly tumble: RigTumble;
}

function rigOf(id: string): RigDef {
  const monster: MonsterDef | undefined = monsters.get(id);
  const rig: RigDef | undefined = monster === undefined ? undefined : rigs.get(monster.rig);
  if (rig === undefined) throw new Error(`${id} has no body`);
  return rig;
}

function movesOf(id: string): Moves {
  const { gather, reel, tumble } = rigOf(id);
  if (gather === undefined || reel === undefined || tumble === undefined) throw new Error(`${id} does not warn, reel or fall`);
  return { gather, reel, tumble };
}

void test('the beasts of the later areas warn with their bodies, reel and are thrown when they are slain', (): void => {
  const met: ReadonlySet<string> = new Set<string>([...zones.values()].flatMap((zone): string[] => zone.packs.flatMap((pack: ZonePack): string[] => pack.members.map((member): string => member.monster))));
  for (const id of BEASTS) {
    const { gather, reel, tumble } = movesOf(id);
    assert.ok(met.has(id), `${id} is met in a level`);
    assert.ok(gather.back > 0 && gather.crouch + gather.lean > 0.1, `${id} shows a blow coming`);
    assert.ok(reel.tip > 0 && tumble.hop > 0, id);
  }
});

void test('a heavy body is thrown lower and turns less than a light one', (): void => {
  for (const heavy of HEAVY.map(movesOf)) {
    for (const light of LIGHT.map(movesOf)) {
      assert.ok(heavy.tumble.hop < light.tumble.hop);
      assert.ok(heavy.tumble.spin < light.tumble.spin);
    }
  }
});

void test('a body that flies drifts as it turns, one that walks stays on the ground', (): void => {
  for (const id of BEASTS) {
    const { lift, lean } = rigOf(id);
    assert.ok(lean !== undefined && lean.bank > 0, id);
    assert.equal(lean.drift > 0, lift > 0, id);
  }
});
