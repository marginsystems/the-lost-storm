import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Material, Object3D } from 'three';
import { Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three';
import type { FakeTimers } from '../../test/backend-support.ts';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import { missingLines, threeFunction, threeSource } from '../../test/three-source-support.ts';
import type { CompileOwner } from './compile-ready.ts';
import { COMPILE_READY, compileUntilReady } from './compile-ready.ts';

interface FakeProgram {
  ready: boolean;
  isReady(): boolean;
}

interface Bench {
  readonly owner: CompileOwner;
  readonly waits: FakeTimers;
  readonly kept: Map<unknown, unknown>;
}

function program(ready: boolean): FakeProgram {
  const made: FakeProgram = { ready, isReady: (): boolean => made.ready };
  return made;
}

function bench(materials: readonly Material[]): Bench {
  const kept: Map<unknown, unknown> = new Map<unknown, unknown>();
  return {
    kept,
    owner: { compile: (): Set<Material> => new Set<Material>(materials), properties: { get: (object: unknown): unknown => kept.get(object) } },
    waits: createFakeTimers(createFakeClock()),
  };
}

function compiled({ owner, waits }: Bench): { readonly done: () => boolean; readonly result: Promise<Object3D> } {
  let finished: boolean = false;
  const result: Promise<Object3D> = compileUntilReady(owner, new Mesh(), new PerspectiveCamera(), new Scene(), waits.timers);
  const watch = async (): Promise<void> => {
    await result;
    finished = true;
  };
  void watch();
  return { done: (): boolean => finished, result };
}

void test('a target is ready only when every version of its materials is, not just the last one compiled', async (): Promise<void> => {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  const run: Bench = bench([material]);
  const [solid, faded]: readonly [FakeProgram, FakeProgram] = [program(false), program(true)];
  run.kept.set(material, { currentProgram: faded, programs: new Map<string, FakeProgram>([['solid', solid], ['faded', faded]]) });
  const work: { readonly done: () => boolean; readonly result: Promise<Object3D> } = compiled(run);
  await run.waits.advance(COMPILE_READY.pollMs);
  assert.equal(work.done(), false);
  solid.ready = true;
  await run.waits.advance(COMPILE_READY.pollMs);
  assert.equal(work.done(), true);
  assert.equal(run.waits.pending(), 0);
  assert.ok((await work.result) instanceof Mesh);
});

void test('a material that was disposed, or has no program, is not waited for', async (): Promise<void> => {
  const [gone, plain]: readonly [MeshStandardMaterial, MeshStandardMaterial] = [new MeshStandardMaterial(), new MeshStandardMaterial()];
  const run: Bench = bench([gone, plain]);
  run.kept.set(gone, { programs: new Map<string, FakeProgram>([['only', program(false)]]) });
  const work: { readonly done: () => boolean } = compiled(run);
  await run.waits.advance(COMPILE_READY.pollMs);
  assert.equal(work.done(), false);
  run.kept.delete(gone);
  await run.waits.advance(COMPILE_READY.pollMs);
  assert.equal(work.done(), true);
});

void test('a program that never gets ready, as after a lost graphics context, is given up on and not asked again', async (): Promise<void> => {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  const run: Bench = bench([material]);
  run.kept.set(material, { programs: new Map<string, FakeProgram>([['only', program(false)]]) });
  const work: { readonly done: () => boolean } = compiled(run);
  await run.waits.advance(COMPILE_READY.longestMs - 1);
  assert.equal(work.done(), false);
  await run.waits.advance(1);
  assert.equal(work.done(), true);
  assert.equal(run.waits.pending(), 0);
});

void test('three still keeps every version of a material beside the current one, and its own wait still looks at the current one alone', (): void => {
  const source: string = threeSource('renderers', 'WebGLRenderer.js');
  assert.deepEqual(missingLines(source, ['this.properties = properties;', 'materialProperties.programs = programs;', 'materialProperties.currentProgram = program;', 'const materials = this.compile( scene, camera, targetScene );', 'const program = materialProperties.currentProgram;', 'return materials;']), []);
  assert.deepEqual(missingLines(threeFunction(threeSource('renderers', 'webgl', 'WebGLProgram.js'), 'this.isReady = function ()'), ['programReady = gl.getProgramParameter( program, COMPLETION_STATUS_KHR );']), []);
});
