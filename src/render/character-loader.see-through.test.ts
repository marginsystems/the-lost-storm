import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, BufferAttribute, BufferGeometry, Color, Group, MeshStandardMaterial, Skeleton, SkinnedMesh } from 'three';
import type { Object3D } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { heroRig } from '../../sim/hero.ts';
import { wearKey } from '../../sim/wear.ts';
import { must } from '../../test/support.ts';
import { finishOf } from './armour-finish.ts';
import { instantiateRig } from './character-loader.ts';
import type { CharacterLibrary, LoadedRig, LoadedWearable, RigClipSet, RigInstance } from './character-loader.ts';
import { GHOST_LAYERS } from './ghost-layers.ts';
import { createGhostUniforms, type GhostUniforms } from './ghost-material.ts';
import { skinnedMeshes } from './wearables.ts';

const CONTENT = loadContent();
const HOOD: string = 'mage_wayfarer_hood';
const HELMET: string = 'mage_iron_helm';
const HAIR: readonly string[] = ['hair', 'hair_crown', 'hair_hood'];

function skin(parent: Group, name: string, tucks: boolean = false): SkinnedMesh {
  const bone: Bone = new Bone();
  bone.name = 'spine';
  const geometry: BufferGeometry = new BufferGeometry()
    .setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3))
    .setAttribute('skinIndex', new BufferAttribute(new Uint16Array(12), 4))
    .setAttribute('skinWeight', new BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4));
  if (tucks) {
    const tucked: BufferAttribute = new BufferAttribute(new Float32Array(9), 3);
    tucked.name = 'MageHairHelm';
    geometry.morphAttributes.position = [tucked];
  }
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
  mesh.name = name;
  parent.add(bone, mesh);
  mesh.bind(new Skeleton([bone]));
  return mesh;
}

function mage(ghost: GhostUniforms | null): RigInstance {
  const def = must(CONTENT.rigs.get(heroRig(CONTENT, 'woman')), 'woman');
  const template: Group = new Group();
  skin(template, 'body');
  for (const name of HAIR) skin(template, name, name === 'hair');
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const clips: RigClipSet = { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() };
  const loaded: LoadedRig = { def, template, clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const wearables: Map<string, LoadedWearable> = new Map<string, LoadedWearable>();
  for (const id of [HOOD, HELMET]) {
    const source: SkinnedMesh = skin(new Group(), id);
    const wearable = must(CONTENT.wearables.get(id), id);
    wearables.set(wearKey(def.frame, id), { def: wearable, finish: finishOf(CONTENT, wearable), frame: def.frame, model: id, drawn: [source], pieces: [source], iconWith: [] });
  }
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), wearables, attachments: new Map() };
  return instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost, feather: false });
}

const GHOSTS: readonly (readonly [string, GhostUniforms | null])[] = [['herself', null], ['an echo or another player', createGhostUniforms(new Color('#ffffff'), 0)]];

function meshOf(rig: RigInstance, name: string): SkinnedMesh {
  return must(skinnedMeshes(rig.model).find((mesh: SkinnedMesh): boolean => mesh.name === name), name);
}

void test('hoods and helmets tuck the Mage\'s hair away on her echoes and on other players as on herself', (): void => {
  for (const [who, ghost] of GHOSTS) {
    const rig: RigInstance = mage(ghost);
    const shown = (): readonly unknown[] => [...HAIR.map((name: string): boolean => meshOf(rig, name).visible), meshOf(rig, 'hair').morphTargetInfluences?.[0]];
    rig.setWear([], []);
    assert.deepEqual(shown(), [true, true, false, 0], who);
    rig.setWear([HOOD], []);
    assert.deepEqual(shown(), [true, false, true, 1], who);
    rig.setWear([HELMET], []);
    assert.deepEqual(shown(), [true, false, false, 1], who);
    rig.setWear([], []);
    assert.deepEqual(shown(), [true, true, false, 0], who);
  }
});

void test('a see-through figure is painted from the outside in, so no skin or hair shows through its clothes', (): void => {
  for (const [who, ghost] of GHOSTS) {
    const rig: RigInstance = mage(ghost);
    const before: ReadonlySet<Object3D> = new Set(skinnedMeshes(rig.model));
    rig.setWear([HOOD], []);
    const clothes: readonly SkinnedMesh[] = skinnedMeshes(rig.model).filter((mesh: SkinnedMesh): boolean => !before.has(mesh));
    assert.equal(clothes.length, 1, who);
    const [cloth, body, hair] = [must(clothes[0], who), meshOf(rig, 'body'), meshOf(rig, 'hair_hood')].map((mesh: SkinnedMesh): number => mesh.renderOrder);
    if (ghost === null) assert.deepEqual([cloth, body, hair], [0, 0, 0]);
    else assert.deepEqual([cloth, body, hair], [GHOST_LAYERS.clothes, GHOST_LAYERS.skin, GHOST_LAYERS.hair]);
  }
});
