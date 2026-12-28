import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MeshStandardMaterial, ShaderLib, Texture } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { dressDialArmour } from './dial-armour.ts';

const CONTENT = loadContent();

void test('the three inlays follow separate atlas pieces and keep steel, normal and packed roughness maps', (): void => {
  const programs: Set<string> = new Set<string>();
  for (const id of ['iron_vambraces', 'iron_sabatons', 'iron_greaves']) {
    const def = must(CONTENT.wearables.get(id), id);
    const base = new Texture();
    const normal = new Texture();
    const packed = new Texture();
    const material = new MeshStandardMaterial({ name: 'forge_steel', map: base, normalMap: normal, roughnessMap: packed });
    const before: string = material.customProgramCacheKey();
    dressDialArmour(material, { def, frame: 'man' });
    assert.equal(material.map, base);
    assert.equal(material.normalMap, normal);
    assert.equal(material.roughnessMap, packed);
    for (const map of [base, normal, packed]) assert.equal(map.anisotropy, 16);
    const key: string = material.customProgramCacheKey();
    assert.ok(key.startsWith(before) && key.includes(id));
    programs.add(key);
    material.dispose();
    for (const map of [base, normal, packed]) map.dispose();
  }
  assert.equal(programs.size, 3);
  assert.match(ShaderLib.standard.vertexShader, /void main\(\) {/);
  assert.match(ShaderLib.standard.fragmentShader, /#include <metalnessmap_fragment>/);
});

void test('straps, unpaired chest plates and unsupported frames keep their original finish', (): void => {
  for (const [id, frame, name] of [['iron_greaves', 'man', 'forge_strap'], ['blackened_plate', 'man', 'forge_steel'], ['iron_sabatons', 'mage', 'forge_steel']] as const) {
    const material = new MeshStandardMaterial({ name });
    const key: string = material.customProgramCacheKey();
    dressDialArmour(material, { def: must(CONTENT.wearables.get(id), id), frame });
    assert.equal(material.customProgramCacheKey(), key);
    assert.equal(material.normalScale.x, 1);
    material.dispose();
  }
});
