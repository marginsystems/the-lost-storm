import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D, WebGLRenderer, WebGLRenderTarget } from 'three';
import { Material, Mesh, NoToneMapping, PMREMGenerator } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { bakedInSteps } from './baked-in-steps.ts';
import type { FramePacer } from './paced-work.ts';

const BLUR: number = 0.04;

interface FakeProgram {
  readonly isReady: () => boolean;
  readonly getUniforms: () => void;
}

interface Bench {
  readonly renderer: WebGLRenderer;
  readonly pacer: FramePacer;
  readonly events: readonly string[];
  readonly unready: ReadonlySet<string>;
}

function isRenderer(value: unknown): value is WebGLRenderer {
  return typeof value === 'object' && value !== null && 'compileAsync' in value;
}

function kindsIn(scene: Object3D): ReadonlySet<string> {
  const found: Set<string> = new Set<string>();
  scene.traverse((node: Object3D): void => {
    if (node instanceof Mesh && node.material instanceof Material) found.add(`${node.material.type} ${node.material.name}`);
  });
  return found;
}

function bench(): Bench {
  const events: string[] = [];
  const used: Set<string> = new Set<string>();
  const known: Set<string> = new Set<string>();
  const unready: Set<string> = new Set<string>();
  const programs: FakeProgram[] = [];
  const renderer: unknown = {
    autoClear: true,
    toneMapping: NoToneMapping,
    xr: { enabled: false },
    info: { programs },
    state: { buffers: { depth: { getReversed: (): boolean => false } } },
    getRenderTarget: (): null => null,
    getActiveCubeFace: (): number => 0,
    getActiveMipmapLevel: (): number => 0,
    getClearColor: (): void => undefined,
    setRenderTarget: (): void => undefined,
    clear: (): void => undefined,
    render: (scene: Object3D): void => {
      events.push('draw');
      for (const kind of kindsIn(scene)) if (!used.has(kind)) unready.add(kind);
    },
    compileAsync: (scene: Object3D): Promise<Object3D> => {
      for (const kind of kindsIn(scene)) {
        if (known.has(kind)) continue;
        known.add(kind);
        events.push('compile');
        programs.push({
          isReady: (): boolean => true,
          getUniforms: (): void => {
            used.add(kind);
            events.push('first use');
          },
        });
      }
      return Promise.resolve(scene);
    },
  };
  assert.ok(isRenderer(renderer));
  const pacer: FramePacer = {
    now: (): number => 0,
    next: (): Promise<void> => {
      events.push('frame');
      return Promise.resolve();
    },
  };
  return { renderer, pacer, events, unready };
}

void test('a room is baked into light only after every shader the bake draws with was built and used once, one a frame', async (): Promise<void> => {
  const { renderer, pacer, events, unready } = bench();
  const generator: PMREMGenerator = new PMREMGenerator(renderer);
  const room: RoomEnvironment = new RoomEnvironment();
  const baked: WebGLRenderTarget = await bakedInSteps(renderer, (): WebGLRenderTarget => generator.fromScene(room, BLUR), pacer, [generator, room]);
  assert.ok(baked.width > 0);
  assert.deepEqual([...unready], []);
  const firstDraw: number = events.indexOf('draw');
  assert.ok(events.lastIndexOf('compile') < events.indexOf('first use'));
  assert.ok(events.lastIndexOf('first use') < firstDraw);
  assert.ok(events.filter((event: string): boolean => event === 'first use').length >= 4);
  for (const [at, event] of events.entries()) if (event === 'first use') assert.equal(events[at - 1], 'frame');
});

void test('the light baked while the shaders were being built is let go of, and only the second one is handed over', async (): Promise<void> => {
  const { renderer, pacer } = bench();
  const released: number[] = [];
  let made: number = 0;
  const baked: { readonly index: number; readonly dispose: () => void } = await bakedInSteps(
    renderer,
    (): { readonly index: number; readonly dispose: () => void } => {
      const index: number = made;
      made += 1;
      return { index, dispose: (): void => void released.push(index) };
    },
    pacer,
    [{ dispose: (): void => void released.push(2) }, { dispose: (): void => void released.push(3) }],
  );
  assert.equal(baked.index, 1);
  assert.deepEqual(released, [0, 2, 3]);
});

void test('the studio releases its lighting scratch space even if the real draw fails', async (): Promise<void> => {
  const { renderer, pacer } = bench();
  let released: number = 0;
  let primed: boolean = false;
  await assert.rejects(bakedInSteps(renderer, (): { dispose(): void } => {
    if (primed) throw new Error('context lost');
    return { dispose(): void { primed = true; } };
  }, pacer, [{ dispose(): void { released += 1; } }]), /context lost/);
  assert.equal(released, 1);
});
