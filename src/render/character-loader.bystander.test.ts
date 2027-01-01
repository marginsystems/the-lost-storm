import assert from 'node:assert/strict';
import { afterEach, before, test } from 'node:test';
import type { BufferGeometry } from 'three';
import { AnimationClip, Bone, BufferAttribute, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, SphereGeometry } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigDef, WearableDef } from '../../sim/content/types.ts';
import { heroRig } from '../../sim/hero.ts';
import { heroBase, lookOf, wearKey } from '../../sim/wear.ts';
import { must } from '../../test/support.ts';
import { finishOf } from './armour-finish.ts';
import { drawBystanders } from './body-detail.ts';
import type { CharacterLibrary, LoadedRig, RigClipSet, RigInstance, RigLook } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import { casterSimplifierReady, isShadowCaster } from './shadow-caster.ts';
import { skinnedMeshes } from './wearables.ts';

const FRAME: number = 1 / 60;
const JOINTS: number = 4;
const SIDES: readonly [number, number] = [96, 64];
const WHOLE: number = must(new SphereGeometry(1, ...SIDES).index, 'index').count;
const PLAIN: RigLook = { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false };
const BYSTANDER: RigLook = { ...PLAIN, bystander: true };

const content: Content = loadContent();
const def: RigDef = must(content.rigs.get(heroRig(content, 'man')), 'rig');
const dress: readonly string[] = lookOf(content, def.id, heroBase(content, def.id), null).wearables;

function skin(parent: Group, name: string): SkinnedMesh {
  const bone: Bone = new Bone();
  bone.name = 'spine';
  const geometry: BufferGeometry = new SphereGeometry(1, ...SIDES);
  const count: number = must(geometry.attributes['position'], 'position').count;
  const weights: Float32Array = Float32Array.from({ length: count * JOINTS }, (_none: unknown, at: number): number => (at % JOINTS === 0 ? 1 : 0));
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(count * JOINTS), JOINTS)).setAttribute('skinWeight', new BufferAttribute(weights, JOINTS));
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
  mesh.name = name;
  parent.add(bone, mesh);
  mesh.bind(new Skeleton([bone]));
  return mesh;
}

function dressed(look: RigLook): RigInstance {
  const template: Group = new Group();
  skin(template, 'body');
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const clips: RigClipSet = { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() };
  const loaded: LoadedRig = { def, template, clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), wearables: new Map(), attachments: new Map() };
  for (const id of dress) {
    const source: SkinnedMesh = skin(new Group(), id);
    const wearable: WearableDef = must(content.wearables.get(id), id);
    library.wearables.set(wearKey(def.frame, id), { def: wearable, finish: finishOf(content, wearable), frame: def.frame, model: id, drawn: [source], pieces: [source], iconWith: [] });
  }
  const rig: RigInstance = instantiateRig(loaded, library, look, 'together', true);
  rig.setWear(dress, []);
  return rig;
}

function shapes(rig: RigInstance): readonly BufferGeometry[] {
  return skinnedMeshes(rig.model).filter((mesh: SkinnedMesh): boolean => !isShadowCaster(mesh)).map((mesh: SkinnedMesh): BufferGeometry => mesh.geometry);
}

function thinned(shape: BufferGeometry): boolean {
  return must(shape.index, 'index').count < WHOLE;
}

before(async (): Promise<void> => {
  assert.equal(await casterSimplifierReady(), true);
});

afterEach((): void => drawBystanders('full'));

void test('a bystander is drawn with thinned body and clothes on a level that asks for it, and whole again on one that does not', (): void => {
  const rig: RigInstance = dressed(BYSTANDER);
  assert.equal(shapes(rig).length, dress.length + 1);
  assert.equal(shapes(rig).some(thinned), false);
  drawBystanders('lean');
  rig.stepWear(FRAME);
  assert.equal(shapes(rig).every(thinned), true);
  const late: RigInstance = dressed(BYSTANDER);
  assert.equal(shapes(late).every(thinned), true);
  drawBystanders('full');
  for (const body of [rig, late]) {
    body.stepWear(FRAME);
    assert.equal(shapes(body).some(thinned), false);
  }
});

void test('the hero keeps every triangle on every level', (): void => {
  drawBystanders('lean');
  const rig: RigInstance = dressed(PLAIN);
  rig.stepWear(FRAME);
  assert.equal(shapes(rig).some(thinned), false);
});

void test('clothes put on after a change of level match the rest, and clothes taken off are let go', (): void => {
  drawBystanders('lean');
  const rig: RigInstance = dressed(BYSTANDER);
  rig.setWear([], []);
  assert.equal(shapes(rig).length, 1);
  drawBystanders('full');
  rig.stepWear(FRAME);
  rig.setWear(dress, []);
  assert.equal(shapes(rig).length, dress.length + 1);
  assert.equal(shapes(rig).some(thinned), false);
});
