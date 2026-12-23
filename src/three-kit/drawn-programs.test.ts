import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Material } from 'three';
import { MeshStandardMaterial } from 'three';
import { missingLines, threeFunction, threeSource } from '../../test/three-source-support.ts';
import type { BringsNew, DrawnPrograms } from './drawn-programs.ts';
import { createDrawnPrograms } from './drawn-programs.ts';

interface Kept {
  readonly programs: Map<string, object>;
}

interface Bench {
  readonly drawn: DrawnPrograms;
  readonly made: (...programs: readonly object[]) => Material;
}

function bench(): Bench {
  const kept: Map<unknown, Kept> = new Map<unknown, Kept>();
  return {
    drawn: createDrawnPrograms({ properties: { get: (object: unknown): unknown => kept.get(object) } }),
    made: (...programs: readonly object[]): Material => {
      const material: MeshStandardMaterial = new MeshStandardMaterial();
      kept.set(material, { programs: new Map<string, object>(programs.map((program: object, index: number): [string, object] => [String(index), program])) });
      return material;
    },
  };
}

void test('a material brings something new until everything it is built with has been drawn once', (): void => {
  const { drawn, made } = bench();
  const material: Material = made({}, {});
  assert.equal(drawn.newcomers()(material), true);
  drawn.drew(material);
  assert.equal(drawn.newcomers()(material), false);
});

void test('of the materials that share a new program only the first one counts, in each load anew', (): void => {
  const { drawn, made } = bench();
  const program: object = {};
  const [first, second]: readonly [Material, Material] = [made(program), made(program)];
  const bringsNew: BringsNew = drawn.newcomers();
  assert.deepEqual([bringsNew(first), bringsNew(second)], [true, false]);
  assert.equal(drawn.newcomers()(second), true);
  drawn.drew(first);
  assert.equal(drawn.newcomers()(second), false);
});

void test('a material nothing was built for yet brings nothing new', (): void => {
  const { drawn, made } = bench();
  assert.equal(drawn.newcomers()(made()), false);
  assert.equal(drawn.newcomers()(new MeshStandardMaterial()), false);
});

void test('three still keeps every program a material was built with, by its cache key', (): void => {
  const source: string = threeFunction(threeSource('renderers', 'WebGLRenderer.js'), 'function getProgram(');
  assert.deepEqual(missingLines(source, ['let programs = materialProperties.programs;', 'programs = new Map();', 'materialProperties.programs = programs;', 'programs.set( programCacheKey, program );']), []);
});
