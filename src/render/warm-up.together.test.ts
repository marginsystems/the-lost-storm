import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { BufferAttribute, BufferGeometry, DataTexture, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three';
import type { Timers } from '../backend/backend.ts';
import type { FramePacer } from './paced-work.ts';
import type { ShaderCompiler } from './warm-up.ts';
import { WARM_UP, warmUpWithin } from './warm-up.ts';

interface Bench {
  readonly log: string[];
  readonly slices: (readonly Object3D[])[];
  readonly compiler: ShaderCompiler;
  readonly timers: Timers;
  readonly pacer: FramePacer;
  finish(object: Object3D): Promise<void>;
  runOut(): Promise<void>;
}

const TURNS: number = 200;

async function turns(): Promise<void> {
  await Array.from({ length: TURNS }).reduce<Promise<void>>((before: Promise<void>): Promise<void> => before.then((): void => undefined), Promise.resolve());
}

function bench(): Bench {
  const log: string[] = [];
  const slices: (readonly Object3D[])[] = [];
  const finishers: Map<string, () => void> = new Map<string, () => void>();
  const tasks: Set<() => void> = new Set<() => void>();
  const compiler: ShaderCompiler = {
    compileAsync: (target: Object3D): Promise<Object3D> => {
      const name: string = target.children[0]?.name ?? '';
      log.push(`ask ${name}`);
      return new Promise<Object3D>((resolve: (compiled: Object3D) => void): void => void finishers.set(name, (): void => resolve(target)));
    },
    drawOnce: (target: Object3D): void => {
      slices.push([...target.children]);
      for (const object of target.children) log.push(`draw ${object.name}`);
    },
    initTexture: (): void => void log.push('upload'),
    strips: (): null => null,
  };
  return {
    log,
    slices,
    compiler,
    timers: {
      after: (_ms: number, task: () => void): (() => void) => {
        tasks.add(task);
        return (): void => void tasks.delete(task);
      },
    },
    pacer: { now: (): number => 0, next: (): Promise<void> => Promise.resolve() },
    finish: (object: Object3D): Promise<void> => {
      finishers.get(object.name)?.();
      return turns();
    },
    runOut: (): Promise<void> => {
      for (const task of tasks) task();
      return turns();
    },
  };
}

function piece(name: string, material: MeshStandardMaterial = new MeshStandardMaterial()): Mesh {
  const mesh: Mesh = new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3)), material);
  mesh.name = name;
  return mesh;
}

function start({ compiler, timers, pacer }: Bench, pieces: readonly Mesh[], pace: FramePacer = pacer): Promise<void> {
  const scene: Scene = new Scene();
  scene.add(...pieces);
  return warmUpWithin(compiler, scene, new PerspectiveCamera(), [], timers, 1, null, pace);
}

void test('an object is drawn as soon as its own programs are ready, while the others still compile', async (): Promise<void> => {
  const run: Bench = bench();
  const [slow, quick]: readonly [Mesh, Mesh] = [piece('slow'), piece('quick')];
  const warming: Promise<void> = start(run, [slow, quick]);
  await turns();
  assert.deepEqual(run.log, ['ask slow', 'ask quick']);
  await run.finish(quick);
  assert.deepEqual(run.log.slice(2), ['draw quick']);
  await run.finish(slow);
  await warming;
  assert.deepEqual(run.log.slice(2), ['draw quick', 'draw slow']);
});

void test('nothing is drawn before the textures it may need are on the graphics card', async (): Promise<void> => {
  const run: Bench = bench();
  const map: DataTexture = new DataTexture(new Uint8Array(4), 1, 1);
  const painted: Mesh = piece('painted', new MeshStandardMaterial({ map }));
  const warming: Promise<void> = start(run, [painted]);
  await turns();
  await run.finish(painted);
  await warming;
  assert.ok(run.log.indexOf('upload') >= 0);
  assert.ok(run.log.indexOf('upload') < run.log.indexOf('draw painted'));
});

void test('one draw brings only a few materials the graphics card has not met, and as many known ones as fit', async (): Promise<void> => {
  const run: Bench = bench();
  const limit: number = WARM_UP.freshMaterialsPerDraw;
  const known: MeshStandardMaterial = new MeshStandardMaterial();
  const alike: Mesh[] = Array.from({ length: limit * 3 }, (_: unknown, index: number): Mesh => piece(`alike ${index}`, known));
  const apart: Mesh[] = Array.from({ length: limit * 2 }, (_: unknown, index: number): Mesh => piece(`apart ${index}`));
  const warming: Promise<void> = start(run, [...alike, ...apart]);
  await turns();
  await run.runOut();
  await warming;
  const met: Set<unknown> = new Set<unknown>();
  const fresh: number[] = run.slices.map((slice: readonly Object3D[]): number => {
    const before: number = met.size;
    for (const object of slice) if (object instanceof Mesh) met.add(object.material);
    return met.size - before;
  });
  assert.equal(run.slices.flat().length, alike.length + apart.length);
  assert.ok(Math.max(...fresh) <= limit);
  assert.ok((run.slices[0]?.length ?? 0) > limit);
});

void test('programs are asked for on plain frames, so a busy graphics card never holds the asking back', async (): Promise<void> => {
  const run: Bench = bench();
  let now: number = 0;
  const asking: FramePacer = {
    now: (): number => {
      now += 10;
      return now;
    },
    next: (): Promise<void> => Promise.resolve(),
  };
  const stuck: FramePacer = { now: (): number => 0, next: (): Promise<void> => new Promise<void>((): void => undefined), unheld: asking };
  void start(run, [piece('first'), piece('second'), piece('third')], stuck);
  await turns();
  assert.deepEqual(run.log, ['ask first', 'ask second', 'ask third']);
});

void test('when the wait for the programs runs out, what is left is drawn all the same', async (): Promise<void> => {
  const run: Bench = bench();
  const warming: Promise<void> = start(run, [piece('stuck')]);
  await turns();
  assert.deepEqual(run.log, ['ask stuck']);
  await run.runOut();
  await warming;
  assert.deepEqual(run.log, ['ask stuck', 'draw stuck']);
});
