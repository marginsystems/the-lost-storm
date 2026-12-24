import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missingLines, threeFunction, threeSource } from '../../test/three-source-support.ts';
import type { PrimeOwner, PrimeProgram } from './program-prime.ts';
import { primeNextProgram, primeReadyPrograms, programsLeft } from './program-prime.ts';

interface FakeProgram extends PrimeProgram {
  ready: boolean;
  firstUses: number;
  isReady(): boolean;
}

function program(ready: boolean): FakeProgram {
  const made: FakeProgram = {
    ready,
    firstUses: 0,
    isReady: (): boolean => made.ready,
    getUniforms: (): void => {
      made.firstUses += 1;
    },
  };
  return made;
}

void test('one ready program is used for the first time per call, in the order the renderer built them', (): void => {
  const first: FakeProgram = program(true);
  const second: FakeProgram = program(true);
  const owner: PrimeOwner = { info: { programs: [first, second] } };
  assert.equal(primeNextProgram(owner), true);
  assert.deepEqual([first.firstUses, second.firstUses], [1, 0]);
  assert.equal(primeNextProgram(owner), true);
  assert.deepEqual([first.firstUses, second.firstUses], [1, 1]);
  assert.equal(primeNextProgram(owner), false);
  assert.deepEqual([first.firstUses, second.firstUses], [1, 1]);
});

void test('every ready program can be used in one call, and one still compiling is left for a later call', (): void => {
  const first: FakeProgram = program(true);
  const compiling: FakeProgram = program(false);
  const last: FakeProgram = program(true);
  const owner: PrimeOwner = { info: { programs: [first, compiling, last] } };
  assert.equal(primeReadyPrograms(owner), true);
  assert.deepEqual([first.firstUses, compiling.firstUses, last.firstUses], [1, 0, 1]);
  assert.equal(primeReadyPrograms(owner), false);
});

void test('a program still compiling is passed over and used once it is ready', (): void => {
  const compiling: FakeProgram = program(false);
  const owner: PrimeOwner = { info: { programs: [compiling] } };
  assert.equal(primeNextProgram(owner), false);
  assert.equal(compiling.firstUses, 0);
  compiling.ready = true;
  assert.equal(primeNextProgram(owner), true);
  assert.equal(compiling.firstUses, 1);
});

void test('the programs still compiling and the programs not used yet can be counted at any time', (): void => {
  const built: FakeProgram = program(true);
  const compiling: FakeProgram = program(false);
  const owner: PrimeOwner = { info: { programs: [built, compiling] } };
  assert.deepEqual(programsLeft(owner), { compiling: 1, unused: 2 });
  primeNextProgram(owner);
  assert.deepEqual(programsLeft(owner), { compiling: 1, unused: 1 });
  compiling.ready = true;
  assert.deepEqual(programsLeft(owner), { compiling: 0, unused: 1 });
  primeNextProgram(owner);
  assert.deepEqual(programsLeft(owner), { compiling: 0, unused: 0 });
  assert.deepEqual(programsLeft({ info: { programs: null } }), { compiling: 0, unused: 0 });
});

void test('a program that cannot say whether it is ready, and a renderer with no programs, are left alone', (): void => {
  const unknown: PrimeProgram = { getUniforms: (): void => assert.fail('used') };
  assert.equal(primeNextProgram({ info: { programs: [unknown] } }), false);
  assert.equal(primeNextProgram({ info: { programs: null } }), false);
});

void test('three still reads a program\'s uniforms and attributes on its first use, once, and says when its compile is complete', (): void => {
  const source: string = threeSource('renderers', 'webgl', 'WebGLProgram.js');
  assert.deepEqual(missingLines(threeFunction(source, 'function onFirstUse'), ['cachedUniforms = new WebGLUniforms( gl, program );', 'cachedAttributes = fetchAttributeLocations( gl, program );']), []);
  assert.deepEqual(missingLines(source, ['this.getUniforms = function () {', 'if ( cachedUniforms === undefined ) {', 'this.isReady = function () {', 'programReady = gl.getProgramParameter( program, COMPLETION_STATUS_KHR );']), []);
  assert.deepEqual(missingLines(threeSource('renderers', 'WebGLRenderer.js'), ['info.programs = programCache.programs;', 'const p_uniforms = program.getUniforms(),']), []);
});
