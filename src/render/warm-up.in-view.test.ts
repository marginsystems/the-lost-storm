import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three';
import { must } from '../../test/support.ts';
import type { FramePacer } from './paced-work.ts';
import { markSeeThrough } from './see-through.ts';
import type { ShaderCompiler } from './warm-up.ts';
import { warmInView } from './warm-up.ts';

interface Drawn {
  readonly names: readonly string[];
  readonly fading: boolean;
}

interface Watched {
  readonly frames: readonly (readonly Drawn[])[];
  readonly compiler: ShaderCompiler;
  readonly pacer: FramePacer;
}

function materialOf(object: Object3D): MeshStandardMaterial | null {
  return object instanceof Mesh && object.material instanceof MeshStandardMaterial ? object.material : null;
}

function watched(): Watched {
  const frames: Drawn[][] = [[]];
  return {
    frames,
    compiler: {
      compileAsync: (target: Object3D): Promise<Object3D> => Promise.resolve(target),
      drawOnce: (target: Object3D): void => {
        frames.at(-1)?.push({ names: target.children.map((child: Object3D): string => child.name), fading: target.children.some((child: Object3D): boolean => materialOf(child)?.transparent === true) });
      },
      initTexture: (): void => undefined,
      strips: (): null => null,
    },
    pacer: {
      now: (): number => 0,
      next: (): Promise<void> => {
        frames.push([]);
        return Promise.resolve();
      },
    },
  };
}

function part(name: string, material: MeshStandardMaterial): Mesh {
  const made: Mesh = new Mesh(new BoxGeometry(), material);
  made.name = name;
  return made;
}

void test('a body warmed while the player watches brings one new material a frame, and its fade in a frame of its own', async (): Promise<void> => {
  const skin: MeshStandardMaterial = new MeshStandardMaterial();
  const hair: MeshStandardMaterial = new MeshStandardMaterial();
  const sword: MeshStandardMaterial = new MeshStandardMaterial();
  markSeeThrough(skin);
  markSeeThrough(hair);
  const body: Group = new Group();
  body.add(part('head', skin), part('hand', skin), part('hair', hair), part('sword', sword));
  const { frames, compiler, pacer } = watched();
  await warmInView(compiler, new Scene(), new PerspectiveCamera(), [body], pacer);
  assert.deepEqual(
    frames.filter((frame: readonly Drawn[]): boolean => frame.length > 0),
    [
      [{ names: ['head', 'hand'], fading: false }],
      [{ names: ['head', 'hand'], fading: true }],
      [{ names: ['hair'], fading: false }],
      [{ names: ['hair'], fading: true }],
      [{ names: ['sword'], fading: false }],
    ],
  );
  assert.equal(skin.transparent || hair.transparent, false);
});

void test('a body warmed once is not drawn again', async (): Promise<void> => {
  const body: Group = new Group();
  body.add(part('head', new MeshStandardMaterial()));
  const scene: Scene = new Scene();
  const camera: PerspectiveCamera = new PerspectiveCamera();
  const first: Watched = watched();
  await warmInView(first.compiler, scene, camera, [body], first.pacer);
  const second: Watched = watched();
  await warmInView(second.compiler, scene, camera, [body], second.pacer);
  assert.equal(first.frames.flat().length, 1);
  assert.equal(second.frames.flat().length, 0);
});

void test('a draw that throws ends the warm-up without breaking what called it', async (): Promise<void> => {
  const body: Group = new Group();
  body.add(part('head', new MeshStandardMaterial()));
  const { compiler, pacer } = watched();
  let tried: number = 0;
  const broken: ShaderCompiler = {
    ...compiler,
    drawOnce: (): void => {
      tried += 1;
      throw new Error('context lost');
    },
  };
  const head: Object3D = must(body.children[0], 'the head');
  await warmInView(broken, new Scene(), new PerspectiveCamera(), [body], pacer);
  assert.ok(tried > 0);
  assert.equal(body.parent, null);
  assert.deepEqual([head.visible, head.frustumCulled], [true, true]);
});
