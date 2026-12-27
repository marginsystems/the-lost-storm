import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bone, BufferAttribute, BufferGeometry, Group, MeshBasicMaterial, Skeleton, SkinnedMesh } from 'three';
import { must } from '../../test/support.ts';
import { RAIN_MIRROR } from './rain-mirror.ts';
import { groupBodies, skipEnemyFaceMirror, visibleBodyGeometry } from './wearables.ts';

function threePartBody(): { readonly mesh: SkinnedMesh; readonly names: readonly string[]; readonly masks: readonly number[] } {
  const head: Bone = new Bone();
  head.name = 'Head';
  const torso: Bone = new Bone();
  torso.name = 'Spine';
  const arm: Bone = new Bone();
  arm.name = 'Arm';
  const skeleton: Skeleton = new Skeleton([head, torso, arm]);
  const positions: Float32Array = new Float32Array(27);
  const skinIndex: Uint16Array = new Uint16Array([
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0,
    2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0,
  ]);
  const skinWeight: Float32Array = new Float32Array(Array.from({ length: 36 }, (_: unknown, slot: number): number => (slot % 4 === 0 ? 1 : 0)));
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('skinIndex', new BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(skinWeight, 4));
  geometry.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
  mesh.name = 'Head_1';
  mesh.bind(skeleton);
  const grouped = groupBodies([mesh], { head: ['Head'], torso: ['Spine'], arms: ['Arm'] });
  return { mesh, names: grouped.names, masks: must(grouped.masks.get('Head_1'), 'Head_1 masks') };
}

void test('visibleBodyGeometry collapses multiple visible groups into one cached groupless geometry sharing vertex buffers', (): void => {
  const { mesh, names, masks } = threePartBody();
  const source: BufferGeometry = mesh.geometry;
  assert.equal(source.groups.length, 3);
  assert.equal(visibleBodyGeometry(source, masks, names, []), source);
  assert.equal(visibleBodyGeometry(source, masks, names, ['feet']), source);

  const filtered: BufferGeometry = must(visibleBodyGeometry(source, masks, names, ['torso']), 'filtered');
  assert.notEqual(filtered, source);
  assert.equal(filtered.groups.length, 0);
  assert.equal(filtered.getAttribute('position'), source.getAttribute('position'));
  assert.deepEqual(Array.from(must(filtered.getIndex(), 'index').array), [0, 1, 2, 6, 7, 8]);
  assert.equal(visibleBodyGeometry(source, masks, names, ['torso']), filtered);
  assert.equal(visibleBodyGeometry(source, masks, names, ['head', 'torso', 'arms']), null);

  const position = source.attributes['position'];
  let disposedFiltered: boolean = false;
  filtered.addEventListener('dispose', (): void => {
    disposedFiltered = true;
  });
  source.dispose();
  assert.equal(disposedFiltered, true);
  assert.equal(source.attributes['position'], position);
});

void test('skipEnemyFaceMirror moves only sub-pixel face detail meshes to the unreflected layer', (): void => {
  const root: Group = new Group();
  const face: SkinnedMesh = new SkinnedMesh(new BufferGeometry(), new MeshBasicMaterial());
  face.name = 'Head_1';
  const eyes: SkinnedMesh = new SkinnedMesh(new BufferGeometry(), new MeshBasicMaterial());
  eyes.name = 'Eyes';
  const brows: SkinnedMesh = new SkinnedMesh(new BufferGeometry(), new MeshBasicMaterial());
  brows.name = 'Eyebrows';
  const detail: SkinnedMesh = new SkinnedMesh(new BufferGeometry(), new MeshBasicMaterial());
  detail.name = 'Head_2';
  root.add(face, eyes, brows, detail);
  skipEnemyFaceMirror(root);
  assert.equal(face.layers.isEnabled(0), true);
  assert.equal(face.layers.isEnabled(RAIN_MIRROR.unreflectedLayer), false);
  for (const part of [eyes, brows, detail]) {
    assert.equal(part.layers.isEnabled(0), false);
    assert.equal(part.layers.isEnabled(RAIN_MIRROR.unreflectedLayer), true);
  }
});
