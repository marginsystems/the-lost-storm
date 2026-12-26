import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, MeshStandardMaterial, Skeleton, SkinnedMesh } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, WearableDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { loadWearLayers, type LoadedWearable } from './character-library.ts';
import type { LoadedModel } from './loaded-model.ts';

const content: Content = loadContent();
const coat: WearableDef = {
  ...must(content.wearables.get('linen_shirt'), 'shirt'),
  model: '{frame}/coat.glb', pieces: ['Body', 'Cap'], iconWith: ['Hand'],
  overlay: { frame: 'man', model: 'man/guard.glb', pieces: ['Guard'], replaces: ['Cap'] },
};

function model(...pieces: string[]): LoadedModel {
  const scene: Group = new Group();
  for (const name of pieces) {
    const piece: SkinnedMesh = new SkinnedMesh(new BoxGeometry(), new MeshStandardMaterial());
    piece.name = name;
    piece.bind(new Skeleton());
    scene.add(piece);
  }
  return { scene, animations: [] };
}

function names(pieces: readonly SkinnedMesh[]): string[] {
  return pieces.map((piece: SkinnedMesh): string => piece.name);
}

function dress(): never {
  throw new Error('Unexpected surface');
}

void test('the base and guard start together and form one outfit for the rig and its icon only on the intended frame', async (): Promise<void> => {
  const requests: string[] = [];
  const load = (path: string): Promise<LoadedModel> => {
    requests.push(path);
    return Promise.resolve(path === 'man/guard.glb' ? model('Guard', 'Other') : model('Body', 'Cap', 'Hand'));
  };
  const ready: Promise<LoadedWearable> = loadWearLayers(content, dress, coat, 'man', load);
  assert.deepEqual(requests, ['man/coat.glb', 'man/guard.glb']);
  const fitted: LoadedWearable = await ready;
  assert.deepEqual(names(fitted.pieces), ['Body', 'Guard']);
  assert.deepEqual(names(fitted.drawn), ['Body', 'Guard']);
  assert.deepEqual(names(fitted.iconWith), ['Hand']);
  requests.length = 0;
  const original: LoadedWearable = await loadWearLayers(content, dress, coat, 'woman', load);
  assert.deepEqual(requests, ['woman/coat.glb']);
  assert.deepEqual(names(original.pieces), ['Body', 'Cap']);
});
