import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import type { BufferGeometry, InterleavedBufferAttribute } from 'three';
import { AnimationClip, Bone, BufferAttribute, Color, DataTexture, Group, Material, MeshStandardMaterial, Skeleton, SkinnedMesh, SphereGeometry } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, MonsterDef, RigDef, WearableDef } from '../../sim/content/types.ts';
import { heroRig } from '../../sim/hero.ts';
import { heroBase, lookOf, wearKey } from '../../sim/wear.ts';
import { must } from '../../test/support.ts';
import { finishOf } from './armour-finish.ts';
import { drawBystanders } from './body-detail.ts';
import type { CharacterLibrary, LoadedRig, RigClipSet, RigInstance, RigLook } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import { CORNER_PAINT, cornerLookOf } from './corner-paint.ts';
import { GHOST_LAYERS } from './ghost-layers.ts';
import type { VisitorFade } from './ghost-material.ts';
import { createGhostUniforms } from './ghost-material.ts';
import { GROUND_FILM } from './ground-film.ts';
import { drawBodies, JOINED_BODY } from './joined-body.ts';
import { joinsBody } from './joined-look.ts';
import { casterSimplifierReady, isShadowCaster, shownWithin } from './shadow-caster.ts';
import { skinnedMeshes } from './wearables.ts';

const FRAME: number = 1 / 60;
const HAIR: readonly string[] = ['hair_short'];
const JOINTS: number = 4;
const MOST_FRAMES: number = 300;
const PLAIN: RigLook = { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false };
const BYSTANDER: RigLook = { ...PLAIN, bystander: true };

const content: Content = loadContent();
const def: RigDef = must(content.rigs.get(heroRig(content, 'man')), 'rig');
const dress: readonly string[] = lookOf(content, def.id, heroBase(content, def.id), null).wearables;

function skin(parent: Group, name: string, material: MeshStandardMaterial = new MeshStandardMaterial()): SkinnedMesh {
  const bone: Bone = new Bone();
  bone.name = 'spine';
  const geometry: BufferGeometry = new SphereGeometry(1, 24, 16);
  const count: number = must(geometry.attributes['position'], 'position').count;
  const weights: Float32Array = Float32Array.from({ length: count * JOINTS }, (_none: unknown, at: number): number => (at % JOINTS === 0 ? 1 : 0));
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(count * JOINTS), JOINTS)).setAttribute('skinWeight', new BufferAttribute(weights, JOINTS));
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, material);
  mesh.name = name;
  parent.add(bone, mesh);
  mesh.bind(new Skeleton([bone]));
  return mesh;
}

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

function dressed(look: RigLook, share: boolean = false): RigInstance {
  const rig: RigInstance = instantiateRig(loaded, library, look, 'together', share);
  rig.setWear(dress, []);
  return rig;
}

function drawn(rig: RigInstance): SkinnedMesh[] {
  return skinnedMeshes(rig.model).filter((mesh: SkinnedMesh): boolean => mesh.visible && !isShadowCaster(mesh));
}

function one(rig: RigInstance): SkinnedMesh {
  for (let frame: number = 0; frame < MOST_FRAMES; frame += 1) {
    const found: SkinnedMesh | undefined = drawn(rig).find((mesh: SkinnedMesh): boolean => mesh.name === JOINED_BODY.mark);
    if (found !== undefined) return found;
    rig.stepWear(FRAME);
  }
  throw new Error('the body was never joined');
}

function materialOf(mesh: SkinnedMesh): Material {
  assert.ok(mesh.material instanceof Material);
  return mesh.material;
}

before(async (): Promise<void> => {
  assert.equal(await casterSimplifierReady(), true);
});

function joined(name: string, run: () => void): void {
  void test(name, (): void => {
    drawBodies('joined');
    try {
      run();
    } finally {
      drawBodies('pieces');
      drawBystanders('full');
    }
  });
}

joined('a dressed bystander ends up as one mesh and its hair on the same skeleton, and its shadow shape stays', (): void => {
  assert.ok(HAIR.every((id: string): boolean => dress.includes(id)));
  const rig: RigInstance = dressed(BYSTANDER);
  assert.equal(drawn(rig).length, dress.length + 1);
  const body: SkinnedMesh = one(rig);
  assert.equal(drawn(rig).length, 1 + HAIR.length);
  const caster: SkinnedMesh = must(skinnedMeshes(rig.model).find(isShadowCaster), 'caster');
  assert.ok(body.skeleton === caster.skeleton);
  assert.equal(body.castShadow, false);
});

joined('an enemy knows its clothes from its body, so only the body carries its marks', (): void => {
  const enemy: MonsterDef = must([...content.monsters.values()].find((monster: MonsterDef): boolean => joinsBody({ enemy: monster }, def.id)), 'enemy');
  const rig: RigInstance = dressed({ ...PLAIN, enemy });
  const looks: readonly (boolean | undefined)[] = drawn(rig).map((mesh: SkinnedMesh): boolean | undefined => cornerLookOf(materialOf(mesh))?.worn);
  assert.equal(looks[0], false);
  assert.equal(looks.filter((worn: boolean | undefined): boolean => worn === true).length, dress.length - HAIR.length);
  const tone: BufferAttribute | InterleavedBufferAttribute | undefined = one(rig).geometry.attributes['tone'];
  const kinds: ReadonlySet<number> = new Set<number>(Array.from({ length: must(tone, 'tone').count }, (_none: unknown, at: number): number => must(tone, 'tone').getW(at)));
  assert.deepEqual([...kinds].toSorted((a: number, b: number): number => a - b), [0, CORNER_PAINT.worn / CORNER_PAINT.byte]);
});

joined('the hero is always drawn in pieces', (): void => {
  const rig: RigInstance = dressed(PLAIN);
  for (let frame: number = 0; frame < 60; frame += 1) rig.stepWear(FRAME);
  assert.equal(drawn(rig).length, dress.length + 1);
});

joined('clothes taken off are gone from the joined body', (): void => {
  const rig: RigInstance = dressed(BYSTANDER);
  const whole: number = must(one(rig).geometry.index, 'index').count;
  rig.setWear(dress.filter((id: string): boolean => id !== 'undertunic'), []);
  assert.equal(drawn(rig).length, dress.length);
  assert.ok(must(one(rig).geometry.index, 'index').count < whole);
  rig.setWear([], []);
  assert.deepEqual(drawn(rig).map((mesh: SkinnedMesh): string => mesh.name), ['body']);
});

joined('a joined body fades and comes back like its pieces do, also when it was joined halfway', (): void => {
  const rig: RigInstance = dressed(BYSTANDER);
  rig.setFade(0.5);
  const material: Material = materialOf(one(rig));
  assert.equal(material.transparent, true);
  rig.setFade(1);
  assert.equal(material.transparent, false);
  assert.equal(material.opacity, 1);
  rig.setFade(0.25);
  assert.equal(material.transparent, true);
});

joined('a joined ghost is drawn where its clothes were, before its hair, and shares its opacity', (): void => {
  const rig: RigInstance = dressed({ ...BYSTANDER, ghost: createGhostUniforms(new Color('#ffffff'), 0.5) });
  rig.setOpacity(0.4);
  const body: SkinnedMesh = one(rig);
  assert.equal(body.renderOrder, GHOST_LAYERS.clothes);
  assert.equal(materialOf(body).opacity, 0.4);
  rig.setOpacity(0.7);
  assert.equal(materialOf(body).opacity, 0.7);
});

joined('a visitor is joined into one mesh, still arriving or already in the look its clothes share with others', (): void => {
  for (const dissolve of [1, 0]) {
    drawBodies('pieces');
    const ghost: VisitorFade = { visitor: true, dissolve: { value: dissolve } };
    const rig: RigInstance = dressed({ ...BYSTANDER, ghost });
    rig.stepWear(FRAME);
    const clothes: readonly SkinnedMesh[] = drawn(rig).filter((mesh: SkinnedMesh): boolean => cornerLookOf(materialOf(mesh))?.worn === true);
    assert.equal(clothes.length, dress.length - HAIR.length);
    drawBodies('joined');
    const body: SkinnedMesh = one(rig);
    assert.equal(drawn(rig).length, 1 + HAIR.length);
    assert.ok(body.renderOrder > GROUND_FILM.order && body.renderOrder <= GHOST_LAYERS.clothes);
    ghost.dissolve.value = 0;
    rig.stepWear(FRAME);
    assert.equal(drawn(rig).length, 1 + HAIR.length);
    rig.dispose();
  }
});

joined('two bystanders in the same clothes share one shape and, at rest, one material', (): void => {
  const first: RigInstance = dressed(BYSTANDER, true);
  const body: SkinnedMesh = one(first);
  const second: RigInstance = dressed(BYSTANDER, true);
  assert.ok(one(second).geometry === body.geometry);
  first.stepWear(FRAME);
  second.stepWear(FRAME);
  assert.ok(materialOf(one(second)) === materialOf(body));
  second.setHover(new Color('#ffffff'), 1);
  second.stepWear(FRAME);
  assert.ok(materialOf(one(second)) !== materialOf(body));
});

joined('a body whose first piece is a hidden one is seen in one shape, and so is its shadow', (): void => {
  const spare: Group = new Group();
  spare.name = 'spare';
  skin(spare, 'spare_piece');
  const whole: Group = new Group();
  whole.add(spare);
  skin(whole, 'body');
  const own: LoadedRig = { ...loaded, def: { ...def, hiddenNodes: [spare.name] }, template: whole, fitted: new Map() };
  for (let bodies: number = 0; bodies < 2; bodies += 1) {
    const rig: RigInstance = instantiateRig(own, library, BYSTANDER, 'together');
    rig.setWear(dress, []);
    assert.equal(shownWithin(one(rig), rig.model), true);
    assert.equal(shownWithin(must(skinnedMeshes(rig.model).find(isShadowCaster), 'caster'), rig.model), true);
    rig.setWear([], []);
    assert.equal(shownWithin(must(drawn(rig).find((mesh: SkinnedMesh): boolean => mesh.name === 'body'), 'body'), rig.model), true);
  }
});

joined('a creature with a painted picture keeps its pieces, one in plain colours is drawn in one shape', (): void => {
  const picture: DataTexture = new DataTexture(Uint8Array.from([200, 120, 40, 255]), 1, 1);
  for (const map of [picture, null]) {
    const beast: Group = new Group();
    const shell: SkinnedMesh = skin(beast, 'shell', new MeshStandardMaterial({ map }));
    const legs: SkinnedMesh = new SkinnedMesh(shell.geometry.clone(), new MeshStandardMaterial({ map }));
    legs.name = 'legs';
    beast.add(legs);
    legs.bind(shell.skeleton, shell.bindMatrix);
    const rig: RigInstance = instantiateRig({ ...loaded, template: beast, fitted: new Map() }, library, BYSTANDER, 'together');
    rig.setWear([], []);
    for (let frame: number = 0; frame < MOST_FRAMES; frame += 1) rig.stepWear(FRAME);
    assert.equal(drawn(rig).length, map === null ? 1 : 2);
  }
});

joined('a body let go leaves its shape to the others', (): void => {
  const first: RigInstance = dressed(BYSTANDER);
  const body: SkinnedMesh = one(first);
  const second: RigInstance = dressed(BYSTANDER);
  let gone: number = 0;
  body.geometry.addEventListener('dispose', (): void => void (gone += 1));
  first.dispose();
  assert.equal(gone, 0);
  assert.ok(one(second).geometry === body.geometry);
  assert.equal(drawn(second).length, 1 + HAIR.length);
});
