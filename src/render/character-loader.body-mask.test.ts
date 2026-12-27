import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, BufferAttribute, BufferGeometry, Group, MeshStandardMaterial, Skeleton, SkinnedMesh } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, MonsterDef, RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { instantiateRig } from './character-loader.ts';
import type { CharacterLibrary, LoadedRig, RigClipSet, RigInstance } from './character-loader.ts';
import { RAIN_MIRROR } from './rain-mirror.ts';
import { isShadowCaster } from './shadow-caster.ts';
import { groupBodies, skinnedMeshes } from './wearables.ts';

const CONTENT: Content = loadContent();
const CLIPS: RigClipSet = {
  idle: new AnimationClip('idle', 1, []),
  run: new AnimationClip('run', 1, []),
  gaits: [],
  hit: [],
  death: [],
  rise: null,
  actions: new Map(),
  unarmed: null,
  stances: new Map(),
};

function maskedTemplate(): { readonly loaded: LoadedRig; readonly library: CharacterLibrary; readonly enemy: MonsterDef } {
  const enemy: MonsterDef = must([...CONTENT.monsters.values()].find((def: MonsterDef): boolean => def.boss === null && def.rig !== 'hero_woman'), 'non-boss monster');
  const rigDef: RigDef = must(CONTENT.rigs.get(enemy.rig), enemy.rig);
  const template: Group = new Group();
  const head: Bone = new Bone();
  head.name = 'Head';
  const spine: Bone = new Bone();
  spine.name = 'Spine';
  const skeleton: Skeleton = new Skeleton([head, spine]);
  const makeMesh = (name: string, joints: readonly number[]): SkinnedMesh => {
    const geometry: BufferGeometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(joints.length * 3), 3));
    const skinIndex: Uint16Array = new Uint16Array(joints.length * 4);
    const skinWeight: Float32Array = new Float32Array(joints.length * 4);
    joints.forEach((joint: number, vertex: number): void => {
      skinIndex[vertex * 4] = joint;
      skinWeight[vertex * 4] = 1;
    });
    geometry.setAttribute('skinIndex', new BufferAttribute(skinIndex, 4));
    geometry.setAttribute('skinWeight', new BufferAttribute(skinWeight, 4));
    geometry.setIndex(Array.from({ length: joints.length }, (_: unknown, at: number): number => at));
    const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
    mesh.name = name;
    mesh.bind(skeleton);
    return mesh;
  };
  const body: SkinnedMesh = makeMesh('Head_1', [0, 0, 0, 1, 1, 1]);
  const eyes: SkinnedMesh = makeMesh('Eyes', [0, 0, 0]);
  template.add(head, spine, body, eyes);
  const grouped = groupBodies([body, eyes], { head: ['Head'], torso: ['Spine'] });
  const loaded: LoadedRig = { def: rigDef, template, clips: CLIPS, bodyParts: grouped.names, bodyMasks: grouped.masks, fitted: new Map() };
  return { loaded, library: { rigs: new Map([[rigDef.id, loaded]]), wearables: new Map(), attachments: new Map() }, enemy };
}

function namedMesh(rig: RigInstance, name: string): SkinnedMesh {
  return must(skinnedMeshes(rig.model).find((mesh: SkinnedMesh): boolean => !isShadowCaster(mesh) && mesh.name === name), name);
}

void test('hiding body parts keeps a single material and shares one filtered geometry across rigs while skipping non-boss enemy face mirrors', (): void => {
  const { loaded, library, enemy } = maskedTemplate();
  const first: RigInstance = instantiateRig(loaded, library, { enemy, tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }, 'together', true);
  const second: RigInstance = instantiateRig(loaded, library, { enemy, tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }, 'together', true);
  const heroLike: RigInstance = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }, 'together', false);
  const firstBody: SkinnedMesh = namedMesh(first, 'Head_1');
  const secondBody: SkinnedMesh = namedMesh(second, 'Head_1');
  const original: BufferGeometry = firstBody.geometry;

  first.setWear([], ['torso']);
  second.setWear([], ['torso']);
  assert.equal(Array.isArray(firstBody.material), false);
  assert.equal(firstBody.geometry.groups.length, 0);
  assert.equal(firstBody.geometry, secondBody.geometry);
  assert.deepEqual(Array.from(must(firstBody.geometry.getIndex(), 'filtered index').array), [0, 1, 2]);

  first.setWear([], ['head', 'torso']);
  assert.equal(Array.isArray(firstBody.material), false);
  if (!Array.isArray(firstBody.material)) assert.equal(firstBody.material.visible, false);

  first.setWear([], []);
  assert.equal(firstBody.geometry, original);
  if (!Array.isArray(firstBody.material)) assert.equal(firstBody.material.visible, true);

  assert.equal(namedMesh(first, 'Eyes').layers.isEnabled(RAIN_MIRROR.unreflectedLayer), true);
  assert.equal(namedMesh(first, 'Head_1').layers.isEnabled(0), true);
  assert.equal(namedMesh(heroLike, 'Eyes').layers.isEnabled(0), true);

  first.dispose();
  second.dispose();
  heroLike.dispose();
});
