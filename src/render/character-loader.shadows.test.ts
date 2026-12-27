import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Skeleton, SkinnedMesh } from 'three';
import type { Object3D } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { AttachmentDef, Content, MonsterDef, RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import type { CharacterLibrary, LoadedRig, RigClipSet, RigInstance } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';

const content: Content = loadContent();
const rigDef: RigDef = must(content.rigs.get(content.player.hero.rig), 'player rig');
const visual: string = must(must(content.itemBases.get('rusted_blade'), 'rusted_blade').visual, 'blade visual');
const bladeDef: AttachmentDef = must(content.attachments.get(visual), 'blade attachment');
const plainEnemy: MonsterDef = must([...content.monsters.values()].find((def: MonsterDef): boolean => def.boss === null), 'plain enemy');
const bossEnemy: MonsterDef = must([...content.monsters.values()].find((def: MonsterDef): boolean => def.boss !== null), 'boss enemy');

const clips: RigClipSet = {
  idle: new AnimationClip('idle', 1, []),
  run: new AnimationClip('run', 1, []),
  gaits: [],
  hit: [],
  death: [],
  rise: null,
  actions: new Map(),
  unarmed: { idle: new AnimationClip('bare_idle', 1, []), actions: new Map() },
  stances: new Map(),
};

function makeMixedRig(): { readonly loaded: LoadedRig; readonly library: CharacterLibrary; readonly hand: string } {
  const sharedMaterial: MeshStandardMaterial = new MeshStandardMaterial();
  const template: Group = new Group();
  const hand: Bone = new Bone();
  hand.name = must(rigDef.sockets[bladeDef.socket], 'socket').bone;
  const skinnedGeometry: BufferGeometry = new BufferGeometry();
  skinnedGeometry.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
  skinnedGeometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(12), 4));
  skinnedGeometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4));
  const body: SkinnedMesh = new SkinnedMesh(skinnedGeometry, sharedMaterial);
  body.name = 'Stag_4';
  const horns: Mesh = new Mesh(new BufferGeometry(), sharedMaterial);
  horns.name = 'Stag_Horns';
  template.add(hand, body, horns);
  template.updateMatrixWorld(true);
  body.bind(new Skeleton([hand]));
  const blade: Group = new Group();
  const bladeMesh: Mesh = new Mesh(new BufferGeometry(), new MeshStandardMaterial());
  bladeMesh.castShadow = true;
  blade.add(bladeMesh);
  const loaded: LoadedRig = { def: rigDef, template, clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  return {
    loaded,
    library: { rigs: new Map([[rigDef.id, loaded]]), attachments: new Map([[visual, { def: bladeDef, template: blade }]]), wearables: new Map() },
    hand: hand.name,
  };
}

function heldCastsShadow(rig: RigInstance, hand: string): boolean[] {
  const casts: boolean[] = [];
  must(rig.root.getObjectByName(hand), 'hand').traverse((node: Object3D): void => {
    if (node instanceof Mesh) casts.push(node.castShadow);
  });
  return casts;
}

void test('skinned and rigid meshes sharing a source material use distinct resting materials across instances', (): void => {
  const mixed = makeMixedRig();
  const first: RigInstance = instantiateRig(mixed.loaded, mixed.library, { enemy: plainEnemy, tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }, 'together', true);
  const second: RigInstance = instantiateRig(mixed.loaded, mixed.library, { enemy: plainEnemy, tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }, 'together', true);
  first.stepWear(1 / 60);
  second.stepWear(1 / 60);
  const body1 = must(first.root.getObjectByName('Stag_4'), 'body1');
  const horns1 = must(first.root.getObjectByName('Stag_Horns'), 'horns1');
  const body2 = must(second.root.getObjectByName('Stag_4'), 'body2');
  const horns2 = must(second.root.getObjectByName('Stag_Horns'), 'horns2');
  assert.ok(body1 instanceof SkinnedMesh && horns1 instanceof Mesh && body2 instanceof SkinnedMesh && horns2 instanceof Mesh);
  assert.notEqual(body1.material, horns1.material);
  assert.equal(body1.material, body2.material);
  assert.equal(horns1.material, horns2.material);
  first.dispose();
  second.dispose();
});

void test('non-boss enemy held weapons skip shadow casting while hero and boss held weapons keep it', (): void => {
  const mixed = makeMixedRig();
  const enemy: RigInstance = instantiateRig(mixed.loaded, mixed.library, { enemy: plainEnemy, tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }, 'together', true);
  const boss: RigInstance = instantiateRig(mixed.loaded, mixed.library, { enemy: bossEnemy, tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }, 'together', true);
  const hero: RigInstance = instantiateRig(mixed.loaded, mixed.library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }, 'together', false);
  enemy.setGear([visual]);
  boss.setGear([visual]);
  hero.setGear([visual]);
  assert.deepEqual(heldCastsShadow(enemy, mixed.hand), [false]);
  assert.deepEqual(heldCastsShadow(boss, mixed.hand), [true]);
  assert.deepEqual(heldCastsShadow(hero, mixed.hand), [true]);
  enemy.dispose();
  boss.dispose();
  hero.dispose();
});
