import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { ZoneDef } from '../content/types.ts';
import type { ZonePack, ZoneProp } from '../content/zone-types.ts';
import { distance } from '../math.ts';
import { buildDescent, floorOf } from './descent-path.ts';
import { setting } from './descent-scene.ts';
import { dressVerge } from './descent-verge.ts';

const content = loadContent();
const mine = new Set([
  'cave_plank_pile', 'cave_pickaxe_heads', 'cave_moss_a', 'cave_shroom_red',
  'cave_slab_pile', 'cave_shield_broken', 'cave_ribcage', 'cave_chain_coil',
]);

function descent(zone: string, seed: number): ZoneDef {
  return buildDescent(content, must(content.zones.get(zone), zone), { zone, depth: 32, pins: [], route: { layout: 2, seed, choices: [] } });
}

function checkVerge(host: string, details: ReadonlySet<string>): void {
  const scenes = new Set<string>();
  const seen = new Set<string>();
  for (const seed of [1, 2, 7, 8]) {
    const zone = descent(host, seed);
    const floor = must(floorOf(zone), host);
    scenes.add(floor.boundary);
    const groups = zone.props.filter((prop: ZoneProp): boolean => details.has(prop.prop));
    const fixtures = zone.props.filter((prop: ZoneProp): boolean => !details.has(prop.prop));
    const anchors = groups.filter((_: ZoneProp, index: number): boolean => index % 2 === 0);
    assert.equal(groups.length, 2 * anchors.length);
    assert.ok(anchors.length <= 2 + floor.forks.length * 4);
    for (const [index, fork] of floor.forks.entries()) {
      const lower = floor.forks[index + 1]?.cut ?? floor.arena;
      const leg = anchors.filter((prop: ZoneProp): boolean => prop.z < fork.cut && prop.z > lower);
      assert.ok(leg.length >= 2 && leg.length <= 4);
    }
    for (const [index, prop] of groups.entries()) {
      seen.add(prop.prop);
      const def = must(content.props.get(prop.prop), prop.prop);
      assert.deepEqual(def.footprints, []);
      assert.equal(def.light, null);
      assert.equal(prop.y, 0);
      const col = Math.floor(prop.x / zone.cellSize);
      const row = Math.floor(prop.z / zone.cellSize);
      const line = must(zone.tiles[row], 'verge');
      assert.equal(line[col], 'v');
      assert.ok(prop.z >= floor.arena + 10 && distance(prop, zone.playerStart) > 5);
      assert.ok(zone.packs.every((pack: ZonePack): boolean => distance(prop, pack) > 5));
      assert.ok(fixtures.every((item: ZoneProp): boolean => distance(prop, item) > 3.5));
      for (const fork of floor.forks) {
        for (const x of [fork.left, fork.right]) assert.ok(distance(prop, { x, z: fork.cut }) > 5);
      }
      if (index % 2 === 0) {
        assert.ok([line[col - 1], line[col + 1], zone.tiles[row - 1]?.[col], zone.tiles[row + 1]?.[col]].includes('r'));
        assert.ok(anchors.every((other: ZoneProp): boolean => prop === other || distance(prop, other) > 12));
      } else assert.ok(distance(prop, must(groups[index - 1], 'missing main prop')) < zone.cellSize);
    }
    assert.deepEqual(descent(zone.id, seed).props, zone.props);
  }
  assert.equal(scenes.size, 2);
  assert.deepEqual(seen, details);
}

void test('the mine, woodland and wharf dress the shoulders without crowding any fight or gate', (): void => {
  checkVerge('under_hall_3', mine);
  const reach = new Set([
    'hideout_moss_a', 'withered_sedge', 'branches', 'hideout_moss_b', 'still_shards', 'path_stone',
    'hideout_plank_pile', 'hideout_chain_coil', 'cave_sack_open', 'basket', 'lampbreak_barrel_wreck', 'pail',
  ]);
  for (const prop of reach) assert.ok(!mine.has(prop), prop);
  checkVerge('still_reach_3', reach);
});

void test('storm quarry tools and the fallen rearguard stay on clear stretches beside the road', (): void => {
  checkVerge('storm_eye', new Set([
    'lava_slab_pile', 'lava_pickaxe_heads', 'lava_sack_split', 'lava_rubble_grit',
    'lava_barrel_wreck', 'lava_chain_coil', 'lava_chunk_cool', 'cave_pickaxe',
    'lava_shield_broken', 'lava_spear_down', 'ash_ribcage', 'ash_skull',
    'lava_plank_pile', 'lava_rubble_shard', 'lava_roots_charred',
  ]));
});

void test('an isolated verge tile never spills a pair into the road or outside the floor', (): void => {
  const rows = Array.from({ length: 32 }, (): string[] => '    r    '.split(''));
  rows[14] = '    rv   '.split('');
  const props: ZoneProp[] = [];
  dressVerge(rows, props, [], { forks: [{ cut: 53, left: 3, right: 17, redLeft: true, power: 'swift' }], arena: 3 }, { x: 9, z: 61 }, 2, setting('under_hall_3', false).trail);
  assert.deepEqual(props, []);
});
