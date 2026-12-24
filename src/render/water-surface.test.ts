import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { GROUND_FILM } from './ground-film.ts';
import { STILL_MIRROR, STILL_MOTION } from './still-water.ts';
import type { MirrorNames, SlopeNames } from './water-surface.ts';
import { waterMirror, waterSlope } from './water-surface.ts';

const SLOPE: SlopeNames = { slope: 'pondSlope', noise: 'pondNoise', hash: 'pondHash', clock: 'pondClock' };
const MIRROR: MirrorNames = { water: 'pond', noise: 'pondNoise', place: 'pondPlace', slope: 'pondTilt', inside: 'pondShape' };

function closed(source: string): void {
  for (const [open, shut] of [['(', ')'], ['{', '}'], ['[', ']']] as const) assert.equal(source.split(open).length, source.split(shut).length, open);
  assert.deepEqual(unsafeGlsl(source), []);
}

void test('the motion of water reads only the noise, the hash and the clock it is given', (): void => {
  for (const motion of [GROUND_FILM, STILL_MOTION]) {
    const source: string = waterSlope(SLOPE, motion).join('\n');
    closed(source);
    assert.match(source, /^vec2 pondSlope\( vec2 p \) \{/);
    assert.deepEqual([...new Set<string>(source.match(/\bpond\w+/g))].toSorted(), ['pondClock', 'pondHash', 'pondNoise', 'pondSlope']);
    assert.doesNotMatch(source, /\bu[A-Z]\w+|\bground\w+|\bfilm\w+/);
  }
});

void test('the shine of water declares its names after the water they belong to, so two waters can share one shader', (): void => {
  const source: string = waterMirror(MIRROR, STILL_MIRROR).join('\n');
  closed(source);
  const declared: readonly string[] = [...source.matchAll(/\b(?:float|vec2|vec3) (\w+) =/g)].map((found: RegExpExecArray): string => found[1] ?? '');
  assert.deepEqual(declared, ['pondLight', 'pondLit', 'pondLie', 'pondSheen', 'pondMirror', 'pondSky']);
  assert.equal(source.split('#if ').length, source.split('#endif').length);
});

void test('water with no light on it has no shine of its own', (): void => {
  const lines: readonly string[] = waterMirror(MIRROR, STILL_MIRROR);
  assert.ok(lines.some((line: string): boolean => line.startsWith('vec3 pondMirror = pondLight * ')));
  assert.ok(lines.some((line: string): boolean => line.startsWith('vec3 pondSky = hemisphereLights[ 0 ].skyColor')));
});
