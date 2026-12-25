import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, ShaderMaterial } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { createFireEmbers, EMBER_FRAGMENT, EMBER_VERTEX, FIRE_EMBERS, fireEmberKeeper } from './fire-embers.ts';

const SOURCES: readonly string[] = [EMBER_VERTEX, EMBER_FRAGMENT];

function declared(text: string, kind: string): string[] {
  return [...text.matchAll(new RegExp(`^${kind} (\\w+ \\w+);`, 'gm'))].map((match: RegExpMatchArray): string => match[1] ?? '').toSorted();
}

function count(text: string, mark: string): number {
  return text.split(mark).length - 1;
}

void test('the ember shaders pass the safety checks and close every bracket', (): void => {
  for (const source of SOURCES) {
    assert.deepEqual(unsafeGlsl(source), []);
    assert.equal(count(source, '('), count(source, ')'));
    assert.equal(count(source, '{'), count(source, '}'));
    assert.ok(!/NaN|undefined|Infinity|\[object/.test(source));
  }
});

void test('the ember shaders use floats only, as a phone refuses to mix them with whole numbers', (): void => {
  for (const source of SOURCES) assert.deepEqual([...source.matchAll(/(?<![\w.])\d+(?![\w.])/g)].map((match: RegExpMatchArray): string => match[0]), []);
});

void test('every value the ember body reads is written for it, on every way through', (): void => {
  const written: readonly string[] = declared(EMBER_VERTEX, 'varying');
  assert.deepEqual(declared(EMBER_FRAGMENT, 'varying'), written);
  const early: string = EMBER_VERTEX.slice(0, EMBER_VERTEX.indexOf('return;'));
  for (const one of written) assert.match(early, new RegExp(`${one.split(' ')[1]} = `));
});

void test('every attribute and uniform of the ember shaders is there on the mesh', (): void => {
  const { mesh } = createFireEmbers(new Group());
  for (const one of declared(EMBER_VERTEX, 'attribute')) {
    const name: string = one.split(' ')[1] ?? '';
    assert.ok(mesh.geometry.hasAttribute(name), name);
    assert.equal(mesh.geometry.getAttribute(name).itemSize, 4);
  }
  assert.deepEqual([...declared(EMBER_VERTEX, 'uniform'), ...declared(EMBER_FRAGMENT, 'uniform')], ['float uTime']);
  assert.deepEqual(Object.keys(mesh.material.uniforms), ['uTime']);
});

void test('no name of the ember shaders is a word the language keeps for itself', (): void => {
  const kept: ReadonlySet<string> = new Set<string>(['sample', 'filter', 'input', 'output', 'half', 'fixed', 'active', 'common', 'partition', 'flat', 'smooth', 'patch', 'resource', 'noise', 'cast', 'using', 'superp', 'buffer', 'shared', 'texture']);
  for (const source of SOURCES) {
    const names: readonly string[] = [...source.matchAll(/\b(?:float|vec[234]) (\w+)/g)].map((match: RegExpMatchArray): string => match[1] ?? '');
    assert.deepEqual(names.filter((name: string): boolean => kept.has(name)), []);
  }
});

void test('the keeper prepares the very program the first ember needs', (): void => {
  const { mesh } = createFireEmbers(new Group());
  const keeper = fireEmberKeeper();
  assert.ok(keeper.material instanceof ShaderMaterial);
  assert.equal(keeper.geometry.instanceCount, 1);
  assert.equal(keeper.renderOrder, FIRE_EMBERS.renderOrder);
  for (const key of ['vertexShader', 'fragmentShader', 'blending', 'side', 'transparent', 'depthWrite', 'depthTest', 'fog', 'toneMapped', 'premultipliedAlpha'] as const) assert.equal(keeper.material[key], mesh.material[key], key);
});
