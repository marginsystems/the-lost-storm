import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FrontSide, Group, ShaderMaterial } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { must } from '../../test/support.ts';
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

function sideOf(way: readonly [number, number]): readonly [number, number] {
  const written: RegExpMatchArray = must(/vec2\((-?)way\.([xy]), (-?)way\.([xy])\) \* across/.exec(EMBER_VERTEX), 'the side of an ember');
  const part = (minus: string | undefined, axis: string | undefined): number => (minus === '-' ? -1 : 1) * (axis === 'x' ? way[0] : way[1]);
  return [part(written[1], written[2]), part(written[3], written[4])];
}

void test('an ember turns its front to the camera whichever way it flies, or the graphics card would leave it out', (): void => {
  const { mesh } = createFireEmbers(new Group());
  assert.equal(mesh.material.side, FrontSide);
  const corners = mesh.geometry.getAttribute('position');
  const index = must(mesh.geometry.getIndex(), 'index');
  for (const way of [[0, 1], [0.6, 0.8], [-1, 0], [0.8, -0.6]] as const) {
    const side: readonly [number, number] = sideOf(way);
    const at = (place: number): readonly [number, number] => {
      const corner: number = index.getX(place);
      return [way[0] * corners.getY(corner) + side[0] * corners.getX(corner), way[1] * corners.getY(corner) + side[1] * corners.getX(corner)];
    };
    for (let first: number = 0; first < index.count; first += 3) {
      const [a, b, c] = [at(first), at(first + 1), at(first + 2)];
      assert.ok((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0, `${way.join(' ')}: triangle ${first / 3} shows its back`);
    }
  }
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
