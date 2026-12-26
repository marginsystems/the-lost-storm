import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, MeshStandardMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { finishArmour, finishOf } from './armour-finish.ts';

const CONTENT = loadContent();

function painted(id: string, name: string, frame: string): MeshStandardMaterial {
  const def = must(CONTENT.wearables.get(id), id);
  const geometry = new BoxGeometry();
  const material = new MeshStandardMaterial();
  material.name = name;
  finishArmour(material, geometry, { def, finish: finishOf(CONTENT, def), frame, model: '', pieces: [], drawn: [], iconWith: [] });
  geometry.dispose();
  return material;
}

void test('the new metal and cut stone take separate colours on the equipped frame', (): void => {
  const steel = painted('blackened_plate', 'forge_steel', 'man');
  const stone = painted('blackened_plate', 'forge_jewel', 'man');
  assert.equal(steel.color.getHexString(), '847e7e');
  assert.equal(stone.color.getHexString(), 'fab251');
  assert.ok(stone.emissive.r > 0 && stone.emissive.r > stone.emissive.b);
  assert.equal(steel.emissive.getHex(), 0);
  steel.dispose();
  stone.dispose();
});

void test('legendary stones retain the family colour without painting a second motif across cuffs or boots', (): void => {
  const stone = painted('legend_blackened_plate', 'forge_jewel', 'man');
  assert.notEqual(stone.color.getHexString(), '49ebf2');
  assert.ok(stone.emissive.r > 0);
  for (const id of ['legend_leather_bracers', 'legend_leather_boots']) {
    const male = painted(id, 'MI_Ranger', 'man');
    const female = painted(id, 'MI_Ranger', 'woman');
    assert.match(male.customProgramCacheKey(), /armour-inlay-1\.0$/);
    assert.doesNotMatch(stone.customProgramCacheKey(), /armour-inlay/);
    assert.match(female.customProgramCacheKey(), /armour-inlay-0\.0$/);
    male.dispose();
    female.dispose();
  }
  stone.dispose();
});
