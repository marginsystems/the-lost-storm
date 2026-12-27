import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, BufferAttribute, BufferGeometry, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, Vector3 } from 'three';
import { DEFAULT_APPEARANCE, DEFAULT_PROPORTIONS } from '../../sim/appearance.ts';
import type { BodyPart } from '../../sim/appearance.ts';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import type { CharacterLibrary, LoadedRig, LoadedWearable, RigClipSet, RigInstance } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import { createActorView } from './actor-view.ts';
import type { ActorPose } from './actor-pose.ts';
import { skinnedMeshes } from './wearables.ts';
import { isShadowCaster } from './shadow-caster.ts';

const REST = { chest: 0, thigh: 1, head: 2, shoulder: 3, waist: 4, hips: 5, arm: 6, hand: 7, foot: 8, forearm: 9, calf: 10 } as const;
const POINTS = [
  0.065, 1.33, 0.12,
  0.17, 0.77, 0.04,
  0.05, 1.7, 0.12,
  0.19, 1.44, -0.05,
  0.12, 1.17, 0.06,
  0.135, 1.012, 0.012,
  0.38, 1.44, 0.026,
  0.68, 1.44, -0.03,
  0.09, 0.05, 0.04,
  0.54, 1.49, -0.03,
  0.15, 0.335, -0.115,
];
const DT: number = 1 / 60;
const APPEARANCE = { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false } as const;
const STILL: ActorPose = { pos: { x: 0, z: 0 }, facing: 0, motion: 'still', gait: 0, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };
const OPTIONS = { floor: 0, rise: 1, seen: true, turnRate: 10 } as const;

function skin(root: Group): SkinnedMesh {
  const bone: Bone = new Bone();
  bone.name = 'spine';
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(POINTS), 3));
  const slots: number = POINTS.length / 3 * 4;
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(slots), 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array(Array.from({ length: slots }, (_, index: number): number => index % 4 === 0 ? 1 : 0)), 4));
  geometry.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8, 6, 9, 7, 1, 10, 8]);
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
  root.add(bone, mesh);
  mesh.bind(new Skeleton([bone]));
  return mesh;
}

interface Made {
  readonly source: SkinnedMesh;
  readonly rig: RigInstance;
  readonly second: RigInstance;
  readonly body: SkinnedMesh;
}

function made(frame: 'man', portrait: boolean = false): Made {
  const content = loadContent();
  const def = must(content.rigs.get(`hero_${frame}`), frame);
  const template: Group = new Group();
  const source: SkinnedMesh = skin(template);
  if (portrait) source.name = 'Eyes';
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const clips: RigClipSet = { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() };
  const loaded: LoadedRig = { def, template, clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const wearables: Map<string, LoadedWearable> = new Map();
  for (const id of ['traveller_coat', 'linen_shirt', 'traveller_trousers', 'traveller_boots']) {
    const clothing: SkinnedMesh = skin(new Group());
    const garment = must(content.wearables.get(id), id);
    wearables.set(`${frame}/${id}`, { def: garment, frame, model: id, pieces: [clothing], drawn: [clothing], iconWith: [] });
  }
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), attachments: new Map(), wearables };
  const rig: RigInstance = instantiateRig(loaded, library, { ...APPEARANCE, secondaryMotion: portrait, appearance: DEFAULT_APPEARANCE }, 'together');
  const second: RigInstance = instantiateRig(loaded, library, APPEARANCE, 'together');
  const body: SkinnedMesh = must(skinnedMeshes(rig.model).find((mesh: SkinnedMesh): boolean => !isShadowCaster(mesh)), 'body');
  return { source, rig, second, body };
}

function vertex(mesh: SkinnedMesh, index: number): Vector3 {
  return mesh.getVertexPosition(index, new Vector3());
}

function close(value: number, expected: number): void {
  assert.ok(Math.abs(value - expected) < 1e-7, `${value} differs from ${expected}`);
}

void test('each slider shapes its own region of the man and leaves the head, hands and foot planted', (): void => {
  const samples: readonly [BodyPart, number][] = [
    ['shoulders', REST.shoulder], ['chest', REST.chest], ['waist', REST.waist], ['hips', REST.hips], ['arms', REST.arm], ['legs', REST.thigh],
  ];
  for (const frame of ['man'] as const) {
    const { body, source, rig } = made(frame);
    for (const [part, index] of samples) {
      const rest: Vector3 = vertex(body, index);
      const original: Vector3 = vertex(source, index);
      if (part === 'shoulders') assert.ok(rest.x - original.x > 0.012 && rest.x - original.x < 0.023);
      else if (part === 'arms') assert.ok(rest.z - original.z > 0.008 && rest.z - original.z < 0.016);
      else if (part === 'chest') assert.ok(rest.z - original.z > 0 && rest.z - original.z < 0.006);
      else if (part === 'legs') assert.ok(rest.x - original.x > 0.005 && rest.x - original.x < 0.008);
      else assert.deepEqual(rest, original);
      rig.setAppearance({ ...DEFAULT_APPEARANCE, proportions: { ...DEFAULT_PROPORTIONS, [part]: 100 } });
      const atMax: Vector3 = vertex(body, index);
      const delta: number = atMax.distanceTo(rest);
      assert.ok(delta > 0.002 && delta < 0.045, `${frame} ${part}: ${delta}`);
      if (part === 'chest') assert.ok(atMax.z - rest.z < 0.012, frame);
      for (const still of [REST.head, REST.hand, REST.foot]) assert.deepEqual(vertex(body, still), vertex(source, still), frame);
      rig.setAppearance({ ...DEFAULT_APPEARANCE, proportions: { ...DEFAULT_PROPORTIONS, [part]: 0 } });
      const atMin: Vector3 = vertex(body, index);
      assert.ok(atMin.distanceTo(rest) > 0.002);
      close(atMin.distanceTo(rest) + delta, atMin.distanceTo(atMax));
      rig.setAppearance(DEFAULT_APPEARANCE);
      assert.deepEqual(vertex(body, index), rest);
    }
  }
});

void test('the Traveller’s trousers, boots and shadow follow the legs through a stride and a change of build', (): void => {
  const { rig, body, second } = made('man');
  const view = createActorView(rig, 1, 0);
  for (const [piece, index] of [['traveller_trousers', REST.thigh], ['traveller_boots', REST.calf]] as const) {
    rig.setWear([piece], []);
    second.setWear([piece], []);
    const meshes = skinnedMeshes(rig.model);
    const garment = must(meshes.find((mesh: SkinnedMesh): boolean => mesh !== body && !isShadowCaster(mesh)), piece);
    const shadow = must(meshes.find(isShadowCaster), 'shadow');
    const shared = must(skinnedMeshes(second.model).find(isShadowCaster), 'default shadow');
    const start: Vector3 = vertex(body, index);
    assert.deepEqual(vertex(shared, index), start);
    rig.setAppearance({ ...DEFAULT_APPEARANCE, proportions: { ...DEFAULT_PROPORTIONS, legs: 80 } });
    view.sync(DT, { ...STILL, motion: 'stride', gait: 7.6 }, OPTIONS);
    assert.ok(vertex(body, index).x > start.x);
    assert.deepEqual(vertex(garment, index), vertex(body, index));
    assert.deepEqual(vertex(shadow, index), vertex(body, index));
    assert.deepEqual(vertex(shared, index), start);
    rig.setAppearance(DEFAULT_APPEARANCE);
    assert.deepEqual(vertex(garment, index), start);
  }
  rig.dispose();
  second.dispose();
});

void test('the male hero blinks independently and reduced motion immediately opens his eyes', (): void => {
  const { rig, body, source, second } = made('man', true);
  rig.stepSecondaryMotion?.(3.276, 0, 0);
  assert.equal(body.morphTargetInfluences?.[0], 1);
  assert.equal(source.geometry.morphAttributes.position, undefined);
  rig.stepSecondaryMotion?.(DT, 0, 0, true);
  assert.equal(body.morphTargetInfluences[0], 0);
  rig.dispose();
  assert.equal(body.geometry, source.geometry);
  second.dispose();
});

void test('clothes and the shared shadow get the same proportions through a wardrobe change, stride and attack', (): void => {
  const { rig, body, source, second } = made('man');
  const view = createActorView(rig, 1, 0);
  const standard: Vector3 = vertex(body, REST.chest);
  const forearm: Vector3 = vertex(body, REST.forearm);
  rig.setAppearance({ ...DEFAULT_APPEARANCE, proportions: { ...DEFAULT_PROPORTIONS, chest: 65, waist: 25, arms: 82 } });
  rig.setWear(['traveller_coat'], []);
  const caster: SkinnedMesh = must(skinnedMeshes(rig.model).find(isShadowCaster), 'caster');
  const first: SkinnedMesh = must(skinnedMeshes(rig.model).find((mesh: SkinnedMesh): boolean => mesh !== body && mesh !== caster), 'coat');
  const resting: number = vertex(body, REST.chest).z;
  close(vertex(first, REST.chest).z, resting);
  close(vertex(caster, REST.chest).z, resting);
  second.setWear(['traveller_coat'], []);
  const secondCaster: SkinnedMesh = must(skinnedMeshes(second.model).find(isShadowCaster), 'second caster');
  assert.deepEqual(vertex(secondCaster, REST.chest), standard);
  assert.deepEqual(vertex(secondCaster, REST.forearm), forearm);
  assert.ok(vertex(body, REST.forearm).z > forearm.z);
  assert.notEqual(resting, standard.z);
  view.sync(DT, { ...STILL, motion: 'stride', gait: 7.6 }, OPTIONS);
  assert.deepEqual(vertex(first, REST.forearm), vertex(body, REST.forearm));
  close(vertex(first, REST.chest).z, resting);
  rig.setWear(['linen_shirt'], []);
  const shirt: SkinnedMesh = must(skinnedMeshes(rig.model).find((mesh: SkinnedMesh): boolean => mesh !== body && mesh !== caster && mesh !== first), 'shirt');
  view.sync(DT, { ...STILL, busy: true }, OPTIONS);
  assert.deepEqual(vertex(shirt, REST.forearm), vertex(body, REST.forearm));
  assert.deepEqual(vertex(caster, REST.forearm), vertex(body, REST.forearm));
  close(vertex(shirt, REST.chest).z, resting);
  close(vertex(caster, REST.chest).z, resting);
  rig.dispose();
  close(vertex(shirt, REST.chest).z, vertex(source, REST.chest).z);
  second.dispose();
});
