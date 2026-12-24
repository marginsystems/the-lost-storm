import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Material, Object3D } from 'three';
import { BoxGeometry, DirectionalLight, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three';
import type { FramePacer } from './paced-work.ts';
import type { NextLook, ShaderCompiler } from './warm-up.ts';
import { warmNextLook } from './warm-up.ts';

interface Bench {
  readonly scene: Scene;
  readonly log: string[];
  readonly run: (live?: () => boolean, shownOnly?: boolean) => Promise<void>;
}

function bench(known: (material: Material) => boolean = (): boolean => false): Bench {
  const scene: Scene = new Scene();
  const storm: DirectionalLight = new DirectionalLight();
  storm.castShadow = true;
  scene.add(storm, new Mesh(new BoxGeometry(), new MeshStandardMaterial()), new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
  const log: string[] = [];
  let frame: number = 0;
  const note = (what: string): void => void log.push(`${what} ${storm.castShadow ? 'shadows' : 'flat'} frame ${frame}`);
  const compiler: ShaderCompiler = {
    compileAsync(target: Object3D): Promise<Object3D> {
      note('compile');
      return Promise.resolve(target);
    },
    drawOnce: (): void => note('draw'),
    initTexture: (): void => undefined,
    strips: (): null => null,
    drawnWith: { newcomers: (): ((material: Material) => boolean) => (material: Material): boolean => !known(material), drew: (): void => undefined },
  };
  const pacer: FramePacer = {
    now: (): number => 0,
    next(): Promise<void> {
      frame += 1;
      assert.equal(storm.castShadow, true);
      return Promise.resolve();
    },
  };
  const within: NextLook['within'] = <T>(work: () => T): T => {
    storm.castShadow = false;
    try {
      return work();
    } finally {
      storm.castShadow = true;
    }
  };
  return { scene, log, run: (live: () => boolean = (): boolean => true, shownOnly: boolean = false): Promise<void> => warmNextLook(compiler, scene, new PerspectiveCamera(), [], pacer, { within, live, shownOnly }) };
}

void test('shaders of the coming look are built and drawn once in it, while every frame between keeps the look on screen', async (): Promise<void> => {
  const { log, run } = bench();
  await run();
  assert.deepEqual(log.map((line: string): string => line.replace(/ frame \d+$/, '')), ['compile flat', 'compile flat', 'draw flat', 'draw flat']);
  const frames: readonly (string | undefined)[] = log.filter((line: string): boolean => line.startsWith('draw')).map((line: string): string | undefined => line.split(' ').at(-1));
  assert.equal(new Set(frames).size, 2);
});

void test('a look nobody wants any more is neither built nor drawn', async (): Promise<void> => {
  const { log, run } = bench();
  await run((): boolean => false);
  assert.deepEqual(log, []);
});

void test('an object whose shaders were all drawn before is not drawn again, so the look comes sooner', async (): Promise<void> => {
  const met: Set<Material> = new Set<Material>();
  const { scene, log, run } = bench((material: Material): boolean => met.has(material));
  scene.traverse((object: Object3D): void => {
    if (object instanceof Mesh && object.material instanceof MeshStandardMaterial && met.size === 0) met.add(object.material);
  });
  await run();
  assert.equal(log.filter((line: string): boolean => line.startsWith('compile')).length, 2);
  assert.equal(log.filter((line: string): boolean => line.startsWith('draw')).length, 1);
});
