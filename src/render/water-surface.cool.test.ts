import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GROUND_FILM } from './ground-film.ts';
import { STILL_MIRROR } from './still-water.ts';
import { waterMirror } from './water-surface.ts';

const LAMP: readonly [number, number] = [2.4, 1.1];
const NIGHT: readonly [number, number] = [1, 1.2];

function mirrored([red, blue]: readonly [number, number]): number {
  const along: number = Math.min(1, Math.max(0, (red / blue - GROUND_FILM.coolFrom) / (GROUND_FILM.warmTo - GROUND_FILM.coolFrom)));
  const warm: number = along * along * (3 - 2 * along);
  return GROUND_FILM.mirrorCool + (1 - GROUND_FILM.mirrorCool) * warm;
}

void test('a puddle mirrors a lamp in full and the cool light of a cave only faintly', (): void => {
  assert.equal(mirrored(LAMP), 1);
  assert.ok(mirrored(NIGHT) < 0.5);
  assert.ok(mirrored(NIGHT) > 0);
});

void test('the sky in a puddle stays below what a lamp may show there, so a dark floor keeps no pale smear', (): void => {
  assert.ok(GROUND_FILM.skyMost < GROUND_FILM.mirrorMost);
  assert.ok(GROUND_FILM.skyMost < GROUND_FILM.litMost / 5);
});

void test('a lake takes the same faint mirror from cool light as a puddle', (): void => {
  for (const part of ['mirrorCool', 'coolFrom', 'warmTo', 'skyMost'] as const) assert.equal(STILL_MIRROR[part], GROUND_FILM[part], part);
});

void test('the cool share is taken after the cap and before the sky, so a strong cool light cannot fill the cap again', (): void => {
  const lines: readonly string[] = waterMirror({ water: 'pond', noise: 'pondNoise', place: 'pondPlace', slope: 'pondTilt', inside: 'pondShape' }, GROUND_FILM);
  const cap: number = lines.findIndex((line: string): boolean => line.startsWith('pondMirror *= min( 1.0,'));
  const cool: number = lines.findIndex((line: string): boolean => line.includes('pondLight.r / max( pondLight.b'));
  const sky: number = lines.findIndex((line: string): boolean => line.startsWith('vec3 pondSky'));
  assert.ok(cap >= 0 && cap < cool && cool < sky);
});
