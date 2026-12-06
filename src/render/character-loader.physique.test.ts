import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, BufferAttribute, BufferGeometry, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, Vector3 } from 'three';
import { DEFAULT_APPEARANCE } from '../../sim/appearance.ts';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import type { CharacterLibrary, LoadedRig, LoadedWearable, RigClipSet, RigInstance } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import { createActorView } from './actor-view.ts';
import type { ActorPose } from './actor-pose.ts';
import { skinnedMeshes } from './wearables.ts';
import { isShadowCaster } from './shadow-caster.ts';

const REST = { chest: 0, thigh: 1, head: 2, shoulder: 3 } as const;
const DT: number = 1 / 60;
const APPEARANCE = { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false } as const;
const STILL: ActorPose = { pos: { x: 0, z: 0 }, facing: 0, motion: 'still', gait: 0, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 };
const OPTIONS = { floor: 0, rise: 1, seen: true, turnRate: 10 } as const;

function skin(root: Group): SkinnedMesh {
  const bone: Bone = new Bone();
  bone.name = 'spine';
  const geometry: BufferGeometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0.065, 1.36, 0.12, 0.18, 0.87, 0.04, 0.05, 1.7, 0.12, 0.24, 1.38, 0.12]), 3));
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(16), 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
  root.add(bone, mesh);
  mesh.bind(new Skeleton([bone]));
  return mesh;
}

interface Made {
  readonly source: SkinnedMesh;
  readonly rig: RigInstance;
  readonly plain: RigInstance;
  readonly body: SkinnedMesh;
}

function made(frame: 'man' | 'woman'): Made {
  const content = loadContent();
  const def = must(content.rigs.get(`hero_${frame}`), frame);
  const template: Group = new Group();
  const source: SkinnedMesh = skin(template);
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const clips: RigClipSet = { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() };
  const loaded: LoadedRig = { def, template, clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const wearables: Map<string, LoadedWearable> = new Map();
  for (const id of ['traveller_coat', 'linen_shirt']) {
    const clothing: SkinnedMesh = skin(new Group());
    const garment = must(content.wearables.get(id), id);
    wearables.set(`${frame}/${id}`, { def: garment, frame, model: id, pieces: [clothing], drawn: [clothing], iconWith: [] });
  }
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), attachments: new Map(), wearables };
  const rig: RigInstance = instantiateRig(loaded, library, { ...APPEARANCE, appearance: DEFAULT_APPEARANCE }, 'together');
  const plain: RigInstance = instantiateRig(loaded, library, APPEARANCE);
  const body: SkinnedMesh = must(skinnedMeshes(rig.model).find((mesh: SkinnedMesh): boolean => !isShadowCaster(mesh)), 'body');
  return { source, rig, plain, body };
}

function vertex(mesh: SkinnedMesh, index: number): Vector3 {
  return mesh.getVertexPosition(index, new Vector3());
}

function close(value: number, expected: number): void {
  assert.ok(Math.abs(value - expected) < 1e-7, `${value} differs from ${expected}`);
}

void test('the physique slider leaves the neutral body intact and shapes chest and thighs without moving the head or shoulder', (): void => {
  const man: Made = made('man');
  const woman: Made = made('woman');
  const base: Vector3 = vertex(woman.body, REST.chest);
  close(base.z, vertex(woman.source, REST.chest).z);
  const thigh: Vector3 = vertex(woman.body, REST.thigh);
  const shoulder: Vector3 = vertex(woman.body, REST.shoulder);
  const head: Vector3 = vertex(woman.body, REST.head);
  woman.rig.setAppearance({ ...DEFAULT_APPEARANCE, physique: 100 });
  man.rig.setAppearance({ ...DEFAULT_APPEARANCE, physique: 100 });
  const chestGain: number = vertex(woman.body, REST.chest).z - base.z;
  assert.ok(chestGain > vertex(man.body, REST.chest).z - vertex(man.source, REST.chest).z);
  assert.ok(chestGain > 0.02 && chestGain < 0.05);
  const thighGain: number = vertex(woman.body, REST.thigh).x - thigh.x;
  assert.ok(thighGain > 0 && thighGain < 0.009);
  assert.deepEqual(vertex(woman.body, REST.shoulder), shoulder);
  assert.deepEqual(vertex(woman.body, REST.head), head);
  woman.rig.setAppearance({ ...DEFAULT_APPEARANCE, physique: 0 });
  close(vertex(woman.body, REST.chest).z, base.z - chestGain);
  assert.equal(woman.source.geometry.morphAttributes.position, undefined);
  assert.equal(woman.plain.stepPhysique, undefined);
});

void test('clothes and their shadow keep the same shape through a live wardrobe change, stride and attack', (): void => {
  const { rig, body } = made('woman');
  const view = createActorView(rig, 1, 0);
  rig.setWear(['traveller_coat'], []);
  const caster: SkinnedMesh = must(skinnedMeshes(rig.model).find(isShadowCaster), 'caster');
  const first: SkinnedMesh = must(skinnedMeshes(rig.model).find((mesh: SkinnedMesh): boolean => mesh !== body && mesh !== caster), 'coat');
  rig.setAppearance({ ...DEFAULT_APPEARANCE, physique: 78 });
  const resting: number = vertex(body, REST.chest).z;
  close(vertex(first, REST.chest).z, resting);
  close(vertex(caster, REST.chest).z, resting);
  view.sync(DT, { ...STILL, motion: 'stride', gait: 7.6 }, OPTIONS);
  assert.ok(Math.abs(vertex(first, REST.chest).z - resting) > 1e-6);
  assert.deepEqual(first.morphTargetInfluences, caster.morphTargetInfluences);
  rig.setWear(['linen_shirt'], []);
  const shirt: SkinnedMesh = must(skinnedMeshes(rig.model).find((mesh: SkinnedMesh): boolean => mesh !== body && mesh !== caster && mesh !== first), 'shirt');
  view.sync(DT, { ...STILL, busy: true }, OPTIONS);
  assert.deepEqual(shirt.morphTargetInfluences, first.morphTargetInfluences);
  assert.deepEqual(shirt.morphTargetInfluences, caster.morphTargetInfluences);
  view.sync(DT, { ...STILL, busy: true }, { ...OPTIONS, reducePhysiqueMotion: true });
  close(vertex(shirt, REST.chest).z, resting);
  close(vertex(caster, REST.chest).z, resting);
  rig.dispose();
  assert.equal(shirt.geometry.morphAttributes.position, undefined);
});
