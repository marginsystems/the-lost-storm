import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Color } from 'three';
import { DEFAULT_GRADE, DEFAULT_HAZE } from '../../sim/content/parse-look.ts';
import type { ZoneAmbience } from '../../sim/content/types.ts';
import { CHARACTER_SHADE } from './character-loader.ts';
import { moonEdge, moonEdgeFor, MOON_EDGE, MOON_EDGE_LOOK, withoutMoonEdge } from './moon-edge.ts';

const NIGHT: ZoneAmbience = { background: '#25364a', abyss: '#05070b', fogNear: 1, fogFar: 57, skyColor: '#6688b2', groundColor: '#324158', skyIntensity: 2.2, keyColor: '#d2e4fc', keyIntensity: 3.4, grade: DEFAULT_GRADE, haze: { ...DEFAULT_HAZE, color: '#25364a' } };

function strongest(colour: Color): number {
  return Math.max(colour.r, colour.g, colour.b);
}

void test('a figure in the dark takes a moonlit edge, and one in white mist takes none worth seeing', (): void => {
  const dark: number = strongest(moonEdgeFor(NIGHT));
  const mist: number = strongest(moonEdgeFor({ ...NIGHT, background: '#d9dcdf', keyColor: '#f3f5f8', keyIntensity: 0.9 }));
  assert.ok(dark > MOON_EDGE_LOOK.strength * 0.7, `${dark}`);
  assert.ok(mist < dark * 0.02, `${mist}`);
});

void test('the edge follows the colour of the moon and never grows past its own strength', (): void => {
  const edge: Color = moonEdgeFor({ ...NIGHT, keyIntensity: 20 });
  assert.ok(edge.b > edge.r);
  assert.ok(strongest(edge) <= MOON_EDGE_LOOK.strength);
  assert.equal(strongest(moonEdgeFor({ ...NIGHT, keyIntensity: 0 })), 0);
});

void test('only the side that faces the moon is lit, and every character draws it', (): void => {
  assert.match(moonEdge('normal', 'edgeFacing'), /^uMoonEdge \* smoothstep\( 0\.1, 0\.85, dot\( normal, vec3\( -0\.67, 0\.73, 0\.13 \) \) \) \* pow\( edgeFacing, 1\.9 \)$/);
  assert.ok(CHARACTER_SHADE.includes(moonEdge('normal', 'edgeFacing')));
});

void test('a picture of an item is drawn without the edge, and the figures in the world keep theirs even when the drawing fails', (): void => {
  MOON_EDGE.value.copy(moonEdgeFor(NIGHT));
  const before: number = strongest(MOON_EDGE.value);
  assert.equal(withoutMoonEdge((): number => strongest(MOON_EDGE.value)), 0);
  assert.equal(strongest(MOON_EDGE.value), before);
  assert.throws((): void => withoutMoonEdge((): void => { throw new Error('no picture'); }), /no picture/);
  assert.equal(strongest(MOON_EDGE.value), before);
});
