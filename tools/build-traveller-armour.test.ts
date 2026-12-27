import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Material, Mesh, Primitive, Texture } from '@gltf-transform/core';
import { loadContent } from '../sim/content/content.ts';
import { wearLayers, type WearLayer } from '../sim/wear.ts';
import { must } from '../test/support.ts';
import { modelFiles } from './model-size.ts';

void test('the shipped greaves keep steel off the shoes and the two field outfits retain their own fabric maps', async (): Promise<void> => {
  const io = await modelFiles();
  const [peasant, ranger, armour] = await Promise.all([
    io.read('public/models/wear/man/peasant.glb'),
    io.read('public/models/wear/man/ranger.glb'),
    io.read('public/models/wear/man/armour.glb'),
  ]);
  for (const [file, material] of [[peasant, 'MI_Peasant'], [ranger, 'MI_Ranger'], [armour, 'forge_steel']] as const) {
    const root = file.getRoot();
    const surface = must(root.listMaterials().find((entry: Material): boolean => entry.getName() === material), material);
    assert.equal(surface.getExtras()['heroSurface'], true);
    assert.equal(surface.getExtras()['fixedTrim'], true);
    if (file !== armour) assert.equal(surface.getExtras()['fieldCloth'], true);
    const maps: readonly (Texture | null)[] = [surface.getBaseColorTexture(), surface.getNormalTexture(), surface.getMetallicRoughnessTexture()];
    for (const map of maps) {
      const size = must(must(map, material).getSize(), material);
      assert.ok(Math.min(...size) >= 1024);
    }
    if (file !== armour) continue;
    const greaves = must(root.listMeshes().find((mesh: Mesh): boolean => mesh.getName() === 'Plate_Boots'), 'greaves');
    const metals = greaves.listPrimitives().filter((part: Primitive): boolean => part.getMaterial() === surface);
    assert.ok(metals.length > 0);
    for (const metal of metals) {
      const points = must(metal.getAttribute('POSITION'), material);
      const at: number[] = [];
      for (let i: number = 0; i < points.getCount(); i++) assert.ok((points.getElement(i, at)[1] ?? 0) > 0.1);
    }
  }
});

void test('male coat layers use one belt and leave the shared base outfit intact', (): void => {
  const content = loadContent();
  for (const def of content.wearables.values()) {
    if (def.overlay?.frame !== 'man' || !def.pieces.includes('Ranger_Belt_2')) continue;
    const layers = (frame: string): string[] => wearLayers(def, frame).flatMap((layer: WearLayer): readonly string[] => layer.pieces);
    assert.deepEqual(layers('man').filter((name: string): boolean => name.startsWith('Ranger_Belt_')), ['Ranger_Belt_2'], def.id);
    assert.deepEqual(layers('woman'), def.pieces, def.id);
  }
});
