import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, MeshStandardMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { finishArmour, finishOf } from './armour-finish.ts';

const CONTENT = loadContent();

function painted(id: string, name: string, frame: string, cloth: boolean = false): MeshStandardMaterial {
  const def = must(CONTENT.wearables.get(id), id);
  const geometry = new BoxGeometry();
  const material = new MeshStandardMaterial();
  material.name = name;
  if (cloth) {
    material.userData['fieldCloth'] = true;
    material.color.set('#d343cc');
  }
  finishArmour(material, geometry, { def, finish: finishOf(CONTENT, def), frame, model: '', pieces: [], drawn: [], iconWith: [] });
  geometry.dispose();
  return material;
}

void test('plate keeps the temper of the steel without luminous inlays on either rarity', (): void => {
  for (const [id, tint] of [['blackened_plate', '969492'], ['legend_blackened_plate', 'b8b4a9']] as const) {
    const steel = painted(id, 'forge_steel', 'man');
    assert.equal(steel.color.getHexString(), tint);
    assert.equal(steel.emissive.getHex(), 0);
    assert.doesNotMatch(steel.customProgramCacheKey(), /armour-inlay/);
    steel.dispose();
  }
});

void test('the field atlas retains the thread colours under strong item tints and leaves other frames alone', (): void => {
  for (const id of ['legend_leather_bracers', 'legend_leather_boots']) {
    const male = painted(id, 'MI_Ranger', 'man', true);
    const female = painted(id, 'MI_Ranger', 'woman');
    assert.ok(male.color.g > 0.75 && male.color.r - male.color.g < 0.16);
    assert.equal(male.emissive.getHex(), 0);
    assert.doesNotMatch(male.customProgramCacheKey(), /armour-inlay/);
    assert.match(female.customProgramCacheKey(), /armour-inlay-0\.0$/);
    male.dispose();
    female.dispose();
  }
});
