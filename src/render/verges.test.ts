import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Matrix4, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { tileAtCell } from '../../sim/nav/layout.ts';
import { heightAt } from '../../sim/nav/terrain.ts';
import { createVerges } from './verges.ts';

const content: Content = loadContent();

void test('ground cover stays on dry ground outside marker interactions and follows the terrain', (): void => {
  const grown: Set<string> = new Set();
  const matrix = new Matrix4();
  for (const zone of content.zones.values()) {
    const plants = createVerges(zone, false);
    if (plants === null) continue;
    grown.add(zone.id);
    let total: number = 0;
    for (const patch of plants.patches) {
      total += patch.mesh.count;
      const places = [...zone.exits, ...zone.checkpoints, ...(zone.waypoint === null ? [] : [zone.waypoint])];
      for (let i = 0; i < patch.mesh.count; i += 1) {
        patch.mesh.getMatrixAt(i, matrix);
        const { x, y, z } = new Vector3().setFromMatrixPosition(matrix);
        const tile: string = tileAtCell(zone, Math.floor(x / zone.cellSize), Math.floor(z / zone.cellSize));
        assert.ok(['lichen_stone', 'silt', 'cobble', 'pale_flagstone', 'worn_path', 'dirt', 'ruined_road', 'crag_ground', 'cave_pebbles'].includes(zone.floors[tile] ?? ''), zone.id);
        assert.ok(Math.abs(y - heightAt(zone, x, z)) < 0.001, zone.id);
        for (const place of places) assert.ok(Math.hypot(x - place.x, z - place.z) > place.radius + 0.54, zone.id);
      }
    }
    assert.ok(total > 0 && total <= 720);
    plants.dispose();
  }
  for (const id of ['the_landing', 'lampbreak_road', 'still_reach']) assert.ok(grown.has(id), id);
  assert.equal(grown.has('lava_depths'), false);
});

void test('quality changes retain the same clumps and release owned buffers', (): void => {
  const zone: ZoneDef | undefined = content.zones.get('the_landing');
  assert.ok(zone !== undefined);
  const desktop = createVerges(zone, false);
  const mobile = createVerges(zone, true);
  assert.ok(desktop !== null && mobile !== null);
  assert.ok(desktop.patches.length > 1);
  let total: number = 0;
  for (const patch of mobile.patches) {
    assert.equal(patch.roots, null);
    total += patch.capacity;
    const matching: typeof patch | undefined = desktop.patches.find((other): boolean => other.mesh.instanceMatrix.array[12] === patch.mesh.instanceMatrix.array[12] && other.mesh.instanceMatrix.array[14] === patch.mesh.instanceMatrix.array[14]);
    assert.ok(matching !== undefined);
    assert.deepEqual(patch.mesh.instanceMatrix.array, matching.mesh.instanceMatrix.array.slice(0, patch.capacity * 16));
  }
  assert.ok(total <= 180);
  desktop.setDensity(0.35);
  for (const patch of desktop.patches) {
    assert.equal(patch.mesh.count, Math.round(patch.capacity * 0.35));
    assert.equal(patch.roots?.visible, false);
  }
  desktop.setDensity(1);
  let disposed: number = 0;
  const record = (): void => { disposed += 1; };
  const first = desktop.patches[0];
  assert.ok(first !== undefined);
  first.mesh.geometry.addEventListener('dispose', record);
  for (const patch of desktop.patches) {
    assert.ok(patch.roots !== null);
    assert.equal(patch.roots.visible, true);
    assert.equal(patch.roots.count, patch.capacity);
    assert.equal(patch.mesh.count, patch.capacity);
    patch.mesh.addEventListener('dispose', record);
    patch.roots.addEventListener('dispose', record);
  }
  desktop.dispose();
  assert.equal(disposed, desktop.patches.length * 2 + 1);
  mobile.dispose();
});
