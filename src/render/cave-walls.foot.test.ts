import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { ShaderLib } from 'three';
import type { CaveWallLook } from '../../sim/content/cave-walls.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { isFloorCell } from '../../sim/nav/layout.ts';
import { drained } from '../../sim/work.ts';
import { must } from '../../test/support.ts';
import { caveWallLook } from './cave-wall-look.ts';
import type { WallBatch } from './cave-walls.ts';
import { CAVE_WALLS, caveWallBatches, clearOfOwnShade, patchWallShader } from './cave-walls.ts';
import { drawnGround } from './ground-terrain.ts';
import { patchPropShader } from './prop-surface.ts';
import { patchZoneLightShader } from './zone-light-bake.ts';

interface WallShader {
  vertexShader: string;
  fragmentShader: string;
  uniforms: Record<string, IUniform>;
}

const LOOK: CaveWallLook = { id: 'cave', surface: 'cave_wall', tall: 5, low: 1, ragged: 1, shade: '#ffffff', gain: 1 };
const ROWS: number = CAVE_WALLS.footing.length + CAVE_WALLS.rows.length + CAVE_WALLS.caps.length + 1;

function dressed(): WallShader {
  const shader: WallShader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  patchPropShader(shader, { tileMetres: 3, wet: 0.5, ground: 0 });
  patchZoneLightShader(shader);
  return shader;
}

void test('the foot of a wall lies on the floor, never sunk in it and never floating over it', (): void => {
  const zone: ZoneDef = must(loadContent().zones.get('under_hall'), 'under_hall');
  const batches: readonly WallBatch[] = drained(caveWallBatches(zone, must(caveWallLook(zone), 'cave walls')));
  let checked: number = 0;
  let floating: number = 0;
  for (const batch of batches) {
    for (let start: number = 0; start < batch.positions.length / 3; start += ROWS) {
      const at: number = start * 3;
      const x: number = batch.positions[at] ?? 0;
      const y: number = batch.positions[at + 1] ?? 0;
      const z: number = batch.positions[at + 2] ?? 0;
      if (!isFloorCell(zone, Math.floor(x / zone.cellSize), Math.floor(z / zone.cellSize))) continue;
      const above: number = y - drawnGround(zone, x, z);
      checked += 1;
      if (above > 0.1) floating += 1;
      assert.ok(above > 0, `${x}, ${z} is ${above} under the floor`);
    }
  }
  assert.ok(checked > 1000);
  assert.ok(floating / checked < 0.02, `${floating} of ${checked} float`);
});

void test('the foot runs out from solid rock to nothing, and only the foot does', (): void => {
  const covers: readonly number[] = CAVE_WALLS.footing.map((row: { readonly cover: number }): number => row.cover);
  assert.equal(covers[0], 0);
  assert.equal(covers.at(-1), 1);
  assert.deepEqual(covers, covers.toSorted((a: number, b: number): number => a - b));
  const whole: number = CAVE_WALLS.breakHigh + CAVE_WALLS.breakThick;
  assert.ok(whole <= 1, 'solid rock would be shaded like a broken edge');
});

void test('the edge of the foot is broken by the stone itself, before any light falls on it', (): void => {
  const shader: WallShader = dressed();
  patchWallShader(shader, LOOK);
  const cut: number = shader.fragmentShader.indexOf('float wallEdge = vWallCover');
  assert.ok(cut > shader.fragmentShader.indexOf('vec4 propTexel ='));
  assert.ok(cut < shader.fragmentShader.indexOf('#include <roughnessmap_fragment>'));
  assert.ok(shader.vertexShader.includes('vWallCover = wallCover;'));
});

void test('a wall reads the shadow of others in front of its own bulges, so it never cuts dark panels into itself', (): void => {
  const shader: WallShader = dressed();
  patchWallShader(shader, LOOK);
  assert.ok(!shader.vertexShader.includes('#include <shadowmap_vertex>'));
  assert.ok(shader.vertexShader.includes(clearOfOwnShade()));
  assert.ok(clearOfOwnShade().includes('wallRise'));
  assert.throws((): string => clearOfOwnShade('void main() {}'), /no place to read/);
});
