import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { BoxGeometry, Mesh, MeshStandardMaterial, SkinnedMesh } from 'three';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ItemBaseDef } from '../../sim/content/types.ts';
import { heroRig } from '../../sim/hero.ts';
import { wearKey } from '../../sim/wear.ts';
import { BARE_SKIN, NETTED_SKIN, PAINTED_NAIL } from './bare-skin.ts';
import type { CharacterLibrary, LoadedWearable } from './character-library.ts';
import type { GroundTemplate } from './ground-models.ts';
import { groundModelReady, groundTemplate } from './ground-models.ts';

const content: Content = loadContent();
const man: string = heroRig(content, 'man');
const mage: string = heroRig(content, 'woman');
const base: ItemBaseDef = must(content.itemBases.get('warden_jerkin'), 'warden_jerkin');
const own: string = must(base.wearByRig?.get(mage)?.[0], base.id);
const shared: string = must(base.wear[0], base.id);

function loadedWear(frame: string, id: string, materials: readonly string[]): [string, LoadedWearable] {
  const pieces: readonly SkinnedMesh[] = materials.map((name: string): SkinnedMesh => new SkinnedMesh(new BoxGeometry(0.4, 0.3, 0.2), new MeshStandardMaterial({ name })));
  return [wearKey(frame, id), { def: must(content.wearables.get(id), id), frame, model: '', pieces, drawn: pieces, iconWith: [] }];
}

function library(...worn: readonly [string, LoadedWearable][]): CharacterLibrary {
  return { rigs: new Map(), attachments: new Map(), wearables: new Map<string, LoadedWearable>(worn) };
}

function materialsOf(template: GroundTemplate): string[] {
  const names: string[] = [];
  template.model.traverse((node: Object3D): void => {
    if (node instanceof Mesh && node.material instanceof MeshStandardMaterial) names.push(node.material.name);
  });
  return names;
}

void test('her drop waits for her own piece, even while the shared one is ready', (): void => {
  const before: CharacterLibrary = library(loadedWear('woman', shared, ['leather']));
  assert.equal(groundModelReady(content, before, base, mage), false);
  assert.equal(groundTemplate(content, before, base, mage).waiting, true);
  const after: CharacterLibrary = library(loadedWear('woman', shared, ['leather']), loadedWear('mage', own, ['silk']));
  assert.equal(groundModelReady(content, after, base, mage), true);
  assert.deepEqual(materialsOf(groundTemplate(content, after, base, mage)), ['silk']);
});

void test('her drop is the cloth alone, with none of the skin modelled into the piece', (): void => {
  const made: CharacterLibrary = library(loadedWear('mage', own, [BARE_SKIN, 'silk', NETTED_SKIN, 'trim']));
  assert.deepEqual(materialsOf(groundTemplate(content, made, base, mage)), ['silk', 'trim']);
});

void test('a drop from a shared piece lies there as cloth alone too, with no arms or hands in its sleeves', (): void => {
  const made: CharacterLibrary = library(loadedWear('man', shared, [BARE_SKIN, 'leather', PAINTED_NAIL]));
  assert.deepEqual(materialsOf(groundTemplate(content, made, base, man)), ['leather']);
});
