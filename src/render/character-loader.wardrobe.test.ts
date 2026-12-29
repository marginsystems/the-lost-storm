import { finishOf } from './armour-finish.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GROUND_FILM } from './ground-film.ts';
import { GHOST_LAYERS } from './ghost-layers.ts';
import type { VisitorFade } from './ghost-material.ts';
import type { Material } from 'three';
import { AnimationClip, Bone, BufferAttribute, BufferGeometry, Color, Group, MeshStandardMaterial, Skeleton, SkinnedMesh } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { heroRig } from '../../sim/hero.ts';
import { heroBase, lookOf, wearKey, wornBasesOf } from '../../sim/wear.ts';
import { must } from '../../test/support.ts';
import { instantiateRig } from './character-loader.ts';
import type { CharacterLibrary, LoadedRig, LoadedWearable, RigClipSet } from './character-loader.ts';
import { skinnedMeshes } from './wearables.ts';

const CONTENT = loadContent();
const HEADLESS_LOOK = { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false } as const;
const FRAME_TIME: number = 1 / 60;
const COLOURS = { first: 0x69696a, chest: 0x839986, legs: 0x7f8594, other: 0x997f86 } as const;

function skin(parent: Group, name: string, colour: number): SkinnedMesh {
  const bone: Bone = new Bone();
  bone.name = 'spine';
  const geometry: BufferGeometry = new BufferGeometry()
    .setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3))
    .setAttribute('skinIndex', new BufferAttribute(new Uint16Array(12), 4))
    .setAttribute('skinWeight', new BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4))
    .setIndex([0, 1, 2]);
  geometry.addGroup(0, 3, 0);
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshStandardMaterial({ color: colour }));
  mesh.name = name;
  parent.add(bone, mesh);
  mesh.bind(new Skeleton([bone]));
  return mesh;
}

function pieces(rig: Group): MeshStandardMaterial[] {
  return skinnedMeshes(rig).filter((piece: SkinnedMesh): boolean => piece.name !== 'body').flatMap((piece: SkinnedMesh): MeshStandardMaterial[] =>
    (Array.isArray(piece.material) ? piece.material : [piece.material]).filter((material: Material): material is MeshStandardMaterial => material instanceof MeshStandardMaterial));
}

void test('both heroes keep a complete opaque outfit through delayed, repeated and reversed gear swaps', (): void => {
  for (const hero of ['woman', 'man']) {
    const def = must(CONTENT.rigs.get(heroRig(CONTENT, hero)), hero);
    const base = heroBase(CONTENT, def.id);
    const starter = lookOf(CONTENT, def.id, base, null);
    const equipped = lookOf(CONTENT, def.id, base, wornBasesOf({ chest: 'cairnheart_plate', legs: 'bastion_greaves' }));
    const alternate = lookOf(CONTENT, def.id, base, wornBasesOf({ chest: 'squallweave_robe', legs: 'stalker_leggings' }));
    const template: Group = new Group();
    skin(template, 'body', COLOURS.first);
    const idle: AnimationClip = new AnimationClip('idle', 1, []);
    const clips: RigClipSet = { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() };
    const masked: string = must(equipped.hidden[0] ?? def.bodyParts['head']?.[0], hero);
    const loaded: LoadedRig = { def, template, clips, bodyParts: [masked], bodyMasks: new Map([['body', [1]]]), fitted: new Map() };
    const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), wearables: new Map(), attachments: new Map() };
    const load = (id: string, colour: number): void => {
      const source: SkinnedMesh = skin(new Group(), id, colour);
      const wearable = must(CONTENT.wearables.get(id), id);
      const piece: LoadedWearable = { def: wearable, finish: finishOf(CONTENT, wearable), frame: def.frame, model: id, drawn: [source], pieces: [source], iconWith: [] };
      library.wearables.set(wearKey(def.frame, id), piece);
    };
    for (const id of starter.wearables) load(id, COLOURS.first);
    const actor = instantiateRig(loaded, library, HEADLESS_LOOK);
    const shown = (): MeshStandardMaterial[] => pieces(actor.root);
    const body = must(skinnedMeshes(actor.model).find((mesh: SkinnedMesh): boolean => mesh.name === 'body'), hero);
    const visibleSkin = (): boolean => (Array.isArray(body.material) ? body.material[0] : body.material)?.visible === true;
    actor.setWear(starter.wearables, []);
    const before = shown();
    const [chest, legs] = equipped.wearables.filter((id: string): boolean => !starter.wearables.includes(id));
    load(must(chest, hero), COLOURS.chest);
    actor.setWear(equipped.wearables, [masked]);
    actor.stepWear(FRAME_TIME);
    assert.deepEqual(shown(), before, hero);
    assert.equal(visibleSkin(), true, hero);

    load(must(legs, hero), COLOURS.legs);
    for (const id of equipped.wearables) if (!library.wearables.has(wearKey(def.frame, id))) load(id, COLOURS.other);
    for (const id of alternate.wearables) if (!library.wearables.has(wearKey(def.frame, id))) load(id, COLOURS.other);
    const check = (count: number, skinVisible: boolean): void => {
      assert.equal(visibleSkin(), skinVisible, hero);
      assert.equal(shown().length, count, hero);
      for (const material of shown()) {
        assert.equal(material.opacity, 1, hero);
        assert.equal(material.transparent, false, hero);
        assert.equal(material.depthWrite, true, hero);
      }
    };
    actor.setWear(equipped.wearables, [masked]);
    check(equipped.wearables.length, false);
    actor.setWear(alternate.wearables, []);
    check(alternate.wearables.length, true);
    actor.setWear(equipped.wearables, [masked]);
    check(equipped.wearables.length, false);
    actor.setWear(starter.wearables, []);
    check(starter.wearables.length, true);
    actor.stepWear(FRAME_TIME);
    check(starter.wearables.length, true);
    actor.setFade(0.4);
    actor.setWear(equipped.wearables, [masked]);
    assert.ok(shown().every((material: MeshStandardMaterial): boolean => material.opacity === 0.4 && material.transparent && !material.depthWrite), hero);
    actor.setFade(1);
    check(equipped.wearables.length, false);
    if (hero === 'man') {
      const shared = instantiateRig(loaded, library, HEADLESS_LOOK, 'pieces', true);
      shared.setWear(equipped.wearables, []);
      const finished = (): MeshStandardMaterial[] => pieces(shared.root).filter((material: MeshStandardMaterial): boolean => material.customProgramCacheKey().includes('armour-inlay'));
      const active = finished();
      assert.ok(active.length >= 2);
      shared.stepWear(FRAME_TIME);
      assert.ok(shared.sharedLook());
      assert.equal(finished().length, active.length);
      assert.notEqual(finished()[0], active[0]);
      shared.dispose();
    }
    const visitor = (): { fade: VisitorFade; rig: ReturnType<typeof instantiateRig>; garment: SkinnedMesh } => {
      const fade: VisitorFade = { visitor: true, dissolve: { value: 1 } };
      const rig = instantiateRig(loaded, library, { ...HEADLESS_LOOK, ghost: fade });
      rig.setWear(equipped.wearables, []);
      const garment = must(skinnedMeshes(rig.root).find((mesh: SkinnedMesh): boolean => mesh.renderOrder === GHOST_LAYERS.clothes), hero);
      return { fade, rig, garment };
    };
    const crowd = Array.from({ length: 10 }, visitor);
    const first = must(crowd[0], hero);
    const own = first.garment.material;
    for (const { rig, fade } of crowd) {
      fade.dissolve.value = 0;
      rig.stepWear(FRAME_TIME);
    }
    const shared = first.garment.material;
    assert.notEqual(shared, own);
    assert.equal(new Set(crowd.map(({ garment }) => garment.material)).size, 1);
    assert.equal(new Set(crowd.map(({ garment }) => garment.skeleton)).size, 10);
    assert.ok(first.garment.renderOrder > GROUND_FILM.order && first.garment.renderOrder < GHOST_LAYERS.clothes);
    first.rig.setHover(new Color(0xffffff), 1);
    first.rig.stepWear(FRAME_TIME);
    assert.equal(first.garment.material, own);
    first.rig.setHover(new Color(0xffffff), 0);
    first.rig.stepWear(FRAME_TIME);
    assert.equal(first.garment.material, shared);
    first.fade.dissolve.value = 0.25;
    first.rig.stepWear(FRAME_TIME);
    assert.equal(first.garment.renderOrder, GHOST_LAYERS.clothes);
    assert.equal(first.garment.material, own);
    const neighbour = must(crowd[1], hero);
    assert.ok(neighbour.garment.renderOrder < first.garment.renderOrder);
    assert.equal(neighbour.garment.material, shared);
    first.rig.setWear(alternate.wearables, []);
    first.rig.stepWear(FRAME_TIME);
    assert.equal(neighbour.garment.material, shared);
    for (const member of crowd) member.rig.dispose();
    actor.dispose();
  }
});
