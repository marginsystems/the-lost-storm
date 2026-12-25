import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CaveWallLook } from '../../sim/content/cave-walls.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { drained } from '../../sim/work.ts';
import { must } from '../../test/support.ts';
import { caveWallLook } from './cave-wall-look.ts';
import { FLOOR_SEARCH, THIN_ROCK, floorUpScreen, thinShade } from './cave-wall-thin.ts';
import type { WallBatch } from './cave-walls.ts';
import { CAVE_WALLS, caveWallBatches, easeAlong, wallTint } from './cave-walls.ts';

const CAVES: readonly string[] = ['under_hall', 'under_hall_2', 'under_hall_3'];
const TALL: number = 1.5;
const CLOSE: number = 6;
const zones: ReadonlyMap<string, ZoneDef> = loadContent().zones;

interface Tops {
  readonly close: number;
  readonly black: number;
}

function topsOf(id: string): Tops {
  const zone: ZoneDef = must(zones.get(id), id);
  const look: CaveWallLook = must(caveWallLook(zone), id);
  const dark: number = wallTint(look).g * CAVE_WALLS.blackTo;
  let close: number = 0;
  let black: number = 0;
  for (const batch of drained(caveWallBatches(zone, look)) satisfies readonly WallBatch[]) {
    for (const [at, rise] of batch.rises.entries()) {
      if (rise < TALL || floorUpScreen(zone, batch.positions[at * 3] ?? 0, batch.positions[at * 3 + 2] ?? 0) > CLOSE) continue;
      close += 1;
      if ((batch.colors[at * 3 + 1] ?? 0) <= dark) black += 1;
    }
  }
  return { close, black };
}

void test('tall rock right in front of the floor of the next hall is lit rock, never a black shape', (): void => {
  for (const id of CAVES) {
    const tops: Tops = topsOf(id);
    assert.ok(tops.close > 300, `${id}: only ${tops.close} such places`);
    assert.equal(tops.black, 0, `${id}: ${tops.black} of ${tops.close}`);
  }
});

void test('lit rock reaches only a few metres along the wall past the place with a floor behind it', (): void => {
  const metres: number = 20;
  const behinds: Float32Array = new Float32Array(metres).fill(FLOOR_SEARCH.reach);
  behinds.set([0]);
  easeAlong(behinds, new Float32Array(metres).fill(1), THIN_ROCK.along);
  assert.equal(thinShade(behinds[0] ?? 0), THIN_ROCK.shade);
  assert.ok(thinShade(behinds[1] ?? 0) > CAVE_WALLS.blackTo);
  assert.equal(thinShade(behinds[5] ?? 0), 0);
});

void test('rock with nothing close behind it still fades to black', (): void => {
  assert.equal(thinShade(FLOOR_SEARCH.reach), 0);
  assert.equal(thinShade(0), THIN_ROCK.shade);
  assert.ok(THIN_ROCK.shade > CAVE_WALLS.blackTo);
});
