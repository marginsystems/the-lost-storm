import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera } from 'three';
import type { MonsterState, World } from '../sim/world/types.ts';
import { arena, ARENA_CENTRE, place } from '../test/arena-support.ts';
import { syncActorsInView } from './play-frame.ts';
import type { Actors } from './render/actors.ts';
import { createIsoCamera, type IsoCamera } from './render/iso-camera.ts';
import { cameraSight, drawnBy, type Sight } from './render/sight.ts';

void test('the very first frame after a checkpoint respawn sees enemies at the new camera position', (): void => {
  const world: World = arena(7);
  const monster: MonsterState = place(world, 'mended', ARENA_CENTRE);
  const fxWorld: World = arena(8);
  for (const aspect of [2.2, 1 / 2.2]) {
    const lens: PerspectiveCamera = new PerspectiveCamera(40, aspect, 1, 240);
    const camera: IsoCamera = createIsoCamera(lens, { width: 400 * aspect, height: 400 }, (): boolean => false);
    const sight: Sight = cameraSight(lens);
    camera.snap(world.player.pos.x + 200, world.player.pos.z);
    sight.refresh();
    assert.equal(drawnBy(sight, monster.pos.x, 0, monster.pos.z, 2), false);
    const visible: boolean[] = [];
    const actors: Pick<Actors, 'sync'> = {
      sync(dt: number, current: World, hoveredId: number | null, effects?: World): void {
        assert.equal(dt, 0);
        assert.equal(current, world);
        assert.equal(hoveredId, monster.id);
        assert.equal(effects, fxWorld);
        sight.refresh();
        visible.push(drawnBy(sight, monster.pos.x, 0, monster.pos.z, 2));
      },
    };
    syncActorsInView(camera, actors, world, [{ type: 'player_respawn', hero: world.player.id }], { dt: 1 / 30, actorDt: 0, aim: world.player.pos, hoveredId: monster.id, fxWorld });
    assert.deepEqual(visible, [true]);
  }
});
