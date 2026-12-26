import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Mesh, MeshStandardMaterial, type Object3D, PerspectiveCamera, Scene, Texture } from 'three';
import { loadContent } from '../sim/content/content.ts';
import { createWorld } from '../sim/world/create.ts';
import type { World } from '../sim/world/types.ts';
import { zoneOf } from '../test/support.ts';
import { CROSSING } from './mist-crossing.ts';
import type { FramePacer, GpuWork } from './render/paced-work.ts';
import type { AheadPace } from './render/shaders-ahead.ts';
import { drawAhead, type ShaderCompiler } from './render/warm-up.ts';
import { mobileMistPace } from './title-warm.ts';

const CONTENT = loadContent();
const FRAME_MS: number = 16;

interface Crossing {
  readonly pace: AheadPace;
  readonly frame: () => number;
  readonly fences: () => number;
}

function crossing(step: (world: World, frame: number) => void, behind: number = 1): Crossing {
  const world: World = createWorld(CONTENT, { seed: 18, save: null, opening: true });
  let frame: number = 0;
  let fences: number = 0;
  const frames: FramePacer = {
    now: (): number => frame * FRAME_MS,
    next(): Promise<void> {
      frame += 1;
      assert.ok(frame < 100);
      step(world, frame);
      return Promise.resolve();
    },
  };
  const gpu: GpuWork = {
    mark(): number {
      fences += 1;
      return frame + behind;
    },
    finished: (ticket: number): boolean => frame >= ticket,
  };
  const pace: AheadPace = mobileMistPace(world, frames, gpu, (): boolean => false);
  return { pace, frame: (): number => frame, fences: (): number => fences };
}

void test('mobile prepares one shader at a time after waking and rests between draws without flushing the GPU every frame', async (): Promise<void> => {
  const { pace, frame, fences }: Crossing = crossing((world: World, at: number): void => {
    if (at === 3) world.wake = null;
    world.player.gait = 1;
  });
  assert.equal(pace.links, 1);
  await pace.build.next();
  assert.equal(frame(), 3);
  await pace.build.next();
  assert.equal(frame(), 4);
  await pace.draw.next();
  assert.ok((frame() - 5) * FRAME_MS >= CROSSING.restMs);
  assert.equal(fences(), 3);
});

void test('a slow GPU pauses shader work while walking but cannot hold the next area at its door', async (): Promise<void> => {
  await Promise.all([false, true].map(async (leave: boolean): Promise<void> => {
    const { pace, frame }: Crossing = crossing((world: World, at: number): void => {
      world.wake = null;
      world.player.gait = leave || at < 10 ? 1 : 0;
      if (leave && at === 10) world.zone = zoneOf(CONTENT, 'hall_of_time');
    }, 5);
    await pace.build.next();
    assert.equal(frame(), 10);
  }));
});

void test('the Hall waits before the first upload, spreads phone textures across frames and cancels a stale batch', async (): Promise<void> => {
  await Promise.all([false, true].map(async (leave: boolean): Promise<void> => {
    const { pace, frame }: Crossing = crossing((world: World): void => { world.wake = null; });
    const scene: Scene = new Scene();
    const walls: Mesh[] = Array.from({ length: 3 }, (): Mesh => new Mesh(undefined, new MeshStandardMaterial({ map: new Texture({ width: 512, height: 512 }) })));
    scene.add(...walls);
    const frames: number[] = [];
    const compiler: ShaderCompiler = {
      compileAsync: (target: Object3D): Promise<Object3D> => Promise.resolve(target),
      initTexture: (): void => void frames.push(frame()),
      strips: (): null => null,
      drawOnce: (): void => undefined,
    };
    await drawAhead(compiler, scene, [], walls, new PerspectiveCamera(), pace.draw, (): boolean => !leave || frame() < 2, pace.uploads);
    assert.deepEqual(frames, leave ? [1] : [1, 2, 3]);
  }));
});
