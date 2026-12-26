import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, SRGBColorSpace, TangentSpaceNormalMap, Texture } from 'three';
import type { Material } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, PropDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { lookOf } from './prop-surface.ts';
import { dressedProp, dressingFor, propDressing } from './surfaces.ts';
import type { PropDressing } from './surfaces.ts';

const content: Content = loadContent();
const camp: PropDressing = propDressing(must(content.zones.get('hideout'), 'hideout'));

function worn(id: string, source: MeshStandardMaterial, dressing: PropDressing = camp): MeshStandardMaterial {
  const def: PropDef = must(content.props.get(id), id);
  const result: Material = dressedProp(content, def.surfaces, source, dressingFor(dressing, def));
  assert.ok(result instanceof MeshStandardMaterial);
  return result;
}

void test('the table and hinged stash keep their own normal and packed material maps under the wet camp finish', (): void => {
  for (const id of ['table_long', 'stash_chest']) {
    const colour: Texture = new Texture();
    colour.colorSpace = SRGBColorSpace;
    const normal: Texture = new Texture();
    const packed: Texture = new Texture();
    packed.minFilter = LinearFilter;
    packed.generateMipmaps = false;
    const source: MeshStandardMaterial = new MeshStandardMaterial({ map: colour, normalMap: normal, roughnessMap: packed, metalnessMap: packed, roughness: 0.85, metalness: 0.2 });
    source.userData['heroSurface'] = true;
    const made: MeshStandardMaterial = worn(id, source);
    assert.notEqual(made, source);
    assert.equal(made.map, colour);
    assert.equal(made.normalMap, normal);
    assert.equal(made.normalMapType, TangentSpaceNormalMap);
    assert.equal(made.roughnessMap, packed);
    assert.equal(made.metalnessMap, packed);
    assert.equal(made.roughness, 0.85);
    assert.equal(made.metalness, 0.2);
    assert.equal(lookOf(made)?.tileMetres, null);
    assert.equal(lookOf(made)?.wet, camp.wet);
    for (const map of [colour, normal, packed]) {
      assert.equal(map.anisotropy, 16);
      assert.equal(map.minFilter, LinearMipmapLinearFilter);
      assert.equal(map.generateMipmaps, true);
      assert.equal(map.version, 1);
    }
    assert.equal(worn(id, source), made);
    assert.equal(worn(id, source, { ...camp, wet: 0 }).roughnessMap, packed);
    assert.equal(packed.version, 1);
  }
});

void test('ordinary nonmetal props still get the matte finish unless the material explicitly opts in', (): void => {
  const packed: Texture = new Texture();
  const source: MeshStandardMaterial = new MeshStandardMaterial({ roughnessMap: packed, metalnessMap: packed, roughness: 0.6, metalness: 0.2 });
  source.userData['heroSurface'] = 'true';
  const made: MeshStandardMaterial = worn('table_long', source);
  assert.equal(made.roughness, 1);
  assert.equal(made.metalness, 0);
  assert.equal(made.roughnessMap, null);
  assert.equal(made.metalnessMap, null);
  assert.equal(packed.version, 0);
});
