import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { stationAt } from '../../sim/world/trade.ts';
import type { Station } from '../../sim/world/trade.ts';
import { stepWorld } from '../../sim/world/step.ts';
import type { Command, ItemInstance, NpcState, World } from '../../sim/world/types.ts';
import { createItemFinder, placeOf } from './item-finder.ts';
import type { ItemShown } from './item-finder.ts';
import { createPointedItems } from './pointed-items.ts';
import type { FoundItem, PointedItems } from './pointed-items.ts';

const content: Content = loadContent();
const DT: number = 1 / 60;
const WORN: number = 901;
const BAGGED: number = 902;
const STASHED: number = 903;
const CARRIED: number = 904;

interface Rig {
  readonly world: World;
  readonly pointed: PointedItems;
  readonly sent: Command[];
  readonly opened: () => number;
  readonly find: (uid: number) => ItemShown;
}

function hood(uid: number): ItemInstance {
  return { uid, base: 'hood', rarity: 'rare', level: 40, affixes: [], ledger: null };
}

function rig(zone: string = 'hideout', bagOpens: boolean = true): Rig {
  const world: World = worldIn(content, zone, 5);
  world.player.equipped.head = hood(WORN);
  world.player.inventory[2] = hood(BAGGED);
  world.stash[90] = hood(STASHED);
  world.satchel[0] = hood(CARRIED);
  const pointed: PointedItems = createPointedItems();
  const sent: Command[] = [];
  let opened: number = 0;
  const openBag = (): boolean => {
    opened += 1;
    return bagOpens;
  };
  return { world, pointed, sent, opened: (): number => opened, find: createItemFinder({ world: (): World => world, pointed, send: (command: Command): void => void sent.push(command), openBag }) };
}

function stashIn(world: World): Station {
  return must(world.zone.props.map((_: unknown, index: number): Station | null => stationAt(world, index)).find((station: Station | null): boolean => station?.service === 'stash') ?? null, 'stash');
}

function porterIn(world: World): NpcState {
  return must(world.npcs.find((npc: NpcState): boolean => npc.def.service === 'porter'), 'porter');
}

void test('one of four copies of an item is told by the place it lies in', (): void => {
  const { world } = rig();
  assert.deepEqual([WORN, BAGGED, STASHED, CARRIED, -1].map((uid: number): string | null => placeOf(world, uid)), ['worn', 'bag', 'stash', 'satchel', null]);
});

void test('an item in the bag or on the hero opens the bag and lights that very item', (): void => {
  for (const [uid, worn] of [[WORN, true], [BAGGED, false]] as const) {
    const { pointed, sent, opened, find } = rig();
    assert.equal(find(uid), 'shown');
    assert.equal(opened(), 1);
    assert.deepEqual(sent, []);
    assert.deepEqual(pointed.found(), { uid, worn } satisfies FoundItem);
  }
});

void test('an item in the stash opens the stash beside the chest', (): void => {
  const { world, pointed, sent, find } = rig();
  const chest: Station = stashIn(world);
  world.player.pos = { x: chest.placed.x + 2, z: chest.placed.z };
  stepWorld(world, [], DT);
  assert.equal(find(STASHED), 'shown');
  assert.deepEqual(sent, [{ type: 'use', prop: chest.index }]);
  assert.equal(pointed.has(STASHED), true);
  stepWorld(world, sent, DT);
  assert.equal(world.service?.kind, 'stash');
  assert.equal(find(STASHED), 'shown');
  assert.equal(sent.length, 1);
});

void test('away from the chest the stash stays shut, and the item is lit once the player opens it', (): void => {
  for (const zone of ['hideout', content.world.town]) {
    const { world, pointed, sent, opened, find } = rig(zone);
    if (zone === 'hideout') {
      const { placed }: Station = stashIn(world);
      world.player.pos = { x: placed.x + 9, z: placed.z };
    }
    assert.equal(find(STASHED), 'in_stash', zone);
    assert.deepEqual(sent, []);
    assert.equal(opened(), 0);
    assert.equal(pointed.has(STASHED), true);
  }
});

void test('an item the porter carries opens the satchel beside the porter and nowhere else', (): void => {
  const { world, sent, find } = rig();
  const porter: NpcState = porterIn(world);
  world.player.pos = { x: porter.pos.x + 30, z: porter.pos.z };
  assert.equal(find(CARRIED), 'in_satchel');
  assert.deepEqual(sent, []);
  world.player.pos = { x: porter.pos.x + 1, z: porter.pos.z };
  assert.equal(find(CARRIED), 'shown');
  assert.deepEqual(sent, [{ type: 'talk', npcId: porter.id }]);
});

void test('an item that is gone and a bag that cannot open light nothing', (): void => {
  const gone: Rig = rig();
  assert.equal(gone.find(-1), 'missed');
  assert.equal(gone.pointed.found(), null);
  const shut: Rig = rig('hideout', false);
  assert.equal(shut.find(BAGGED), 'missed');
  assert.equal(shut.pointed.found(), null);
});
