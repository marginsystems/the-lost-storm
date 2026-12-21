import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, MeshStandardMaterial, ShaderLib } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, WearableDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { finishArmour, finishOf, hasTailoredHem } from './armour-finish.ts';

const CONTENT: Content = loadContent();

void test('both frames and coat fits keep each item’s own family even on shared meshes', (): void => {
  for (const base of CONTENT.itemBases.values()) {
    for (const id of [...base.wear, ...Array.from(base.wearByRig?.values() ?? []).flat()]) {
      const def: WearableDef = must(CONTENT.wearables.get(id), id);
      for (const piece of [id, ...Object.values(def.fits)]) {
        const finish = must(finishOf(CONTENT, must(CONTENT.wearables.get(piece), piece)), piece);
        assert.equal(finish.family, base.power?.family, base.id);
      }
    }
  }
});

void test('inlay leaves bare skin and the original heel hardware alone', (): void => {
  const def = must(CONTENT.wearables.get('mage_legend_strider_boots'), 'forkstep');
  const geometry = new BoxGeometry();
  for (const name of ['skin', 'storm_heel', 'storm_filigree', 'leather']) {
    const material = new MeshStandardMaterial();
    material.name = name;
    const before: string = material.customProgramCacheKey();
    finishArmour(material, geometry, { def, finish: finishOf(CONTENT, def), frame: 'mage', model: '', pieces: [], drawn: [], iconWith: [] });
    assert.equal(before === material.customProgramCacheKey(), name !== 'leather');
    material.dispose();
  }
  geometry.dispose();
  assert.ok(ShaderLib.standard.vertexShader.includes('void main() {'));
  assert.ok(ShaderLib.standard.fragmentShader.includes('#include <metalnessmap_fragment>'));
});

void test('the mage wardrobe keeps its sewn hem without a second inlay above it', (): void => {
  for (const id of ['mage_drover_smock', 'mage_stitched_tunic', 'mage_drowned_leathers', 'mage_ringmail_hauberk', 'mage_squall_plate']) {
    assert.ok(hasTailoredHem(must(CONTENT.wearables.get(id), id)), id);
  }
  for (const id of ['mage_sallet', 'mage_top', 'mage_tanner_gloves', 'drover_smock']) {
    assert.equal(hasTailoredHem(must(CONTENT.wearables.get(id), id)), false, id);
  }
});
