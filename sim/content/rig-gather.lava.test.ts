import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import type { RigGather } from './rig-gather.ts';
import type { RigReel } from './rig-reel.ts';
import type { RigTumble } from './rig-tumble.ts';
import type { MonsterDef, RigDef, ZonePack } from './types.ts';

const LAVA: readonly string[] = ['lava_depths', 'lava_depths_2', 'lava_depths_3'];
const BEASTS: readonly string[] = ['ember_spitter', 'cinder_imp', 'imp_firebrand', 'slagback', 'magma_stoneling'];
const STONE: readonly string[] = ['slagback', 'magma_stoneling'];
const FLESH: readonly string[] = ['ember_spitter', 'cinder_imp', 'imp_firebrand'];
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

void test('the beasts of the lava warn with their bodies, reel and are thrown when they are slain', (): void => {
  const met: ReadonlySet<string> = new Set<string>(LAVA.flatMap((id: string): string[] => zones.get(id)?.packs.flatMap((pack: ZonePack): string[] => pack.members.map((member): string => member.monster)) ?? []));
  for (const id of BEASTS) {
    const { gather, reel, tumble } = movesOf(id);
    assert.ok(met.has(id), `${id} lives in the lava`);
    assert.ok(gather.back > 0 && gather.crouch + gather.lean > 0.1, `${id} shows a blow coming`);
    assert.ok(reel.tip > 0 && tumble.hop > 0, id);
  }
});

void test('a stone body is thrown lower, turns less and sags less than one of flesh', (): void => {
  for (const heavy of STONE.map(movesOf)) {
    for (const light of FLESH.map(movesOf)) {
      assert.ok(heavy.tumble.hop < light.tumble.hop);
      assert.ok(heavy.tumble.spin < light.tumble.spin);
      assert.ok(heavy.reel.sag < light.reel.sag);
      assert.ok(heavy.gather.crouch <= light.gather.crouch);
    }
  }
});

void test('a body that hovers drifts a little, one that walks stays on the ground', (): void => {
  for (const id of BEASTS) {
    const { lift, lean } = rigOf(id);
    assert.ok(lean !== undefined && lean.bank > 0, id);
    assert.equal(lean.drift > 0, lift > 0, id);
  }
});
