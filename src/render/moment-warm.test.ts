import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D, Texture } from 'three';
import { BufferGeometry, Group, Light, Mesh, MeshStandardMaterial, PerspectiveCamera, PointLight, Scene } from 'three';
import type { MomentCompiler } from './moment-warm.ts';
import { warmRootsInTurn } from './moment-warm.ts';
import type { FramePacer } from './paced-work.ts';
import { WARM_UP } from './warm-up.ts';

interface Call {
  readonly meshes: readonly Object3D[];
  readonly lights: number;
}

interface Bench {
  readonly calls: Call[];
  readonly pacer: FramePacer;
  readonly renderer: MomentCompiler;
  readonly longest: () => number;
}

interface Figure {
  readonly root: Group;
  readonly body: Mesh;
  readonly cloak: Mesh;
}

function mesh(): Mesh {
  return new Mesh(new BufferGeometry(), new MeshStandardMaterial());
}

function figure(): Figure {
  const root: Group = new Group();
  const body: Mesh = mesh();
  const cloak: Mesh = mesh();
  const unlit: PointLight = new PointLight();
  unlit.visible = false;
  body.add(cloak);
  root.add(body, new PointLight(), unlit);
  return { root, body, cloak };
}

function bench(inLine: boolean, linksPerCall: number = 1): Bench {
  const calls: Call[] = [];
  let queued: number = 0;
  let longest: number = 0;
  return {
    calls,
    longest: (): number => longest,
    pacer: {
      now: (): number => 0,
      next: (): Promise<void> => {
        queued = Math.max(0, queued - 1);
        return Promise.resolve();
      },
    },
    renderer: {
      linking: inLine ? (): number => queued : null,
      compileAsync(target: Object3D): Promise<unknown> {
        const meshes: Object3D[] = [];
        let lights: number = 0;
        target.traverse((object: Object3D): void => {
          if (object instanceof Mesh) meshes.push(object);
        });
        target.traverseVisible((object: Object3D): void => {
          if (object instanceof Light) lights += 1;
        });
        calls.push({ meshes, lights });
        queued += linksPerCall;
        longest = Math.max(longest, queued);
        return Promise.resolve();
      },
      initTexture(): void {},
      strips: (): null => null,
    },
  };
}

function warm({ renderer, pacer }: Bench, roots: readonly Object3D[]): Promise<void> {
  return warmRootsInTurn(renderer, roots, new PerspectiveCamera(), new Scene(), new WeakMap<Texture, number>(), pacer);
}

void test('a browser that links in line gets each mesh alone, under the lights the whole figure has, and the figure is whole again afterwards', async (): Promise<void> => {
  const run: Bench = bench(true);
  const { root, body, cloak }: Figure = figure();
  await warm(run, [root]);
  assert.deepEqual(run.calls, [{ meshes: [body], lights: 1 }, { meshes: [cloak], lights: 1 }]);
  assert.deepEqual([body.children, cloak.parent, body.parent], [[cloak], body, root]);
});

void test('a crowd of figures never fills the queue past one portion', async (): Promise<void> => {
  const perCall: number = 5;
  const run: Bench = bench(true, perCall);
  await warm(run, Array.from({ length: 20 }, (): Group => figure().root));
  assert.equal(run.calls.length, 40);
  assert.ok(run.longest() < WARM_UP.linksAtOnce + perCall);
});

void test('a browser that links side by side still gets everything in one call', async (): Promise<void> => {
  const run: Bench = bench(false);
  const { root, body, cloak }: Figure = figure();
  await warm(run, [root]);
  assert.deepEqual(run.calls, [{ meshes: [body, cloak], lights: 1 }]);
});
