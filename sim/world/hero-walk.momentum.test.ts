import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sceneZone } from '../../test/motion-support.ts';
import { SCENE_BASE } from '../../test/road-support.ts';
import { loadContent } from '../content/content.ts';
import { createWorld } from './create.ts';
import { stepWorld } from './step.ts';
import { enterZone } from './zones.ts';

const content = loadContent();

for (const hero of ['man', 'woman']) {
  void test(`${hero} carries a bounded stride into a reversal before accelerating in the new direction`, (): void => {
    const world = createWorld(content, { seed: 11, save: null, hero });
    enterZone(world, sceneZone(SCENE_BASE, 'test_pivot', { tiles: Array.from({ length: 12 }, (): string => '............'), props: [], start: { x: 12, z: 24 } }), { type: 'start' });
    world.monsters = [];
    const player = world.player;
    player.facing = Math.PI / 2;
    const tick = (x: number): void => {
      stepWorld(world, [{ type: 'move', held: false, dest: { x, z: 24 } }], 1 / 60);
    };
    for (let i: number = 0; i < 40; i += 1) tick(22);
    const turn: number = player.pos.x;
    const speed: number = player.gait;
    tick(10);
    assert.ok(player.pos.x > turn && player.gait < speed && player.gait > speed * 0.7);
    for (let i: number = 0; i < 55; i += 1) {
      tick(10);
      assert.ok(player.pos.x < turn + 0.4);
    }
    assert.ok(player.pos.x < turn - 1);
  });
}
