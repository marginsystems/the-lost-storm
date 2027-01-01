import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import type { BufferGeometry } from 'three';
import { AnimationClip, Bone, BufferAttribute, BufferGeometry as Geometry, Group, MeshStandardMaterial, Skeleton, SkinnedMesh } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigDef } from '../../sim/content/types.ts';
import { heroRig } from '../../sim/hero.ts';
import { must } from '../../test/support.ts';
import type { CharacterLibrary, LoadedRig, RigClipSet, RigInstance, RigLook } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import { drawBodies, JOINED_BODY } from './joined-body.ts';
import { casterSimplifierReady, isShadowCaster } from './shadow-caster.ts';
import type { BodyGroupings } from './wearables.ts';
import { groupBodies, skinnedMeshes } from './wearables.ts';

const FRAME: number = 1 / 60;
const MOST_FRAMES: number = 300;
const JOINTS: number = 4;
const HEAD_AT: number = 2;
const TORSO_AT: number = 1;
const EYES_AT: number = 3;
const BYSTANDER: RigLook = { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false, bystander: true };

const content: Content = loadContent();
const def: RigDef = must(content.rigs.get(heroRig(content, 'man')), 'rig');
const idle: AnimationClip = new AnimationClip('idle', 1, []);
const clips: RigClipSet = { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() };

function bone(name: string): Bone {
  const made: Bone = new Bone();
  made.name = name;
  return made;
}

function skin(name: string, skeleton: Skeleton, faces: readonly { readonly joint: number; readonly height: number }[]): SkinnedMesh {
  const corners: number = faces.length * 3;
  const geometry: BufferGeometry = new Geometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(faces.flatMap(({ height }): number[] => [0, height, 0, 0.3, height, 0, 0, height, 0.3])), 3));
  geometry.setAttribute('normal', new BufferAttribute(Float32Array.from({ length: corners * 3 }, (_none: unknown, at: number): number => (at % 3 === 1 ? 1 : 0)), 3));
  geometry.setAttribute('skinIndex', new BufferAttribute(Uint16Array.from({ length: corners * JOINTS }, (_none: unknown, at: number): number => (at % JOINTS === 0 ? faces[Math.floor(at / (3 * JOINTS))]?.joint ?? 0 : 0)), JOINTS));
  geometry.setAttribute('skinWeight', new BufferAttribute(Float32Array.from({ length: corners * JOINTS }, (_none: unknown, at: number): number => (at % JOINTS === 0 ? 1 : 0)), JOINTS));
  geometry.setIndex(Array.from({ length: corners }, (_none: unknown, at: number): number => at));
  const mesh: SkinnedMesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
  mesh.name = name;
  mesh.bind(skeleton);
  return mesh;
}

function library(): CharacterLibrary {
  const bones: readonly Bone[] = [bone('Head'), bone('Spine')];
  const skeleton: Skeleton = new Skeleton([...bones]);
  const body: SkinnedMesh = skin('Body', skeleton, [{ joint: 0, height: HEAD_AT }, { joint: 1, height: TORSO_AT }]);
  const eyes: SkinnedMesh = skin('Eyes', skeleton, [{ joint: 0, height: EYES_AT }]);
  const template: Group = new Group().add(...bones, body, eyes);
  const { names, masks }: BodyGroupings = groupBodies([body, eyes], { head: ['Head'], torso: ['Spine'] });
  const loaded: LoadedRig = { def, template, clips, bodyParts: names, bodyMasks: masks, fitted: new Map() };
  return { rigs: new Map([[def.id, loaded]]), wearables: new Map(), attachments: new Map() };
}

function heights({ geometry }: SkinnedMesh): number[] {
  const position = must(geometry.attributes['position'], 'position');
  const index: BufferAttribute = must(geometry.index, 'index');
  return [...new Set<number>(Array.from({ length: index.count }, (_none: unknown, at: number): number => position.getY(index.getX(at))))].toSorted((a: number, b: number): number => a - b);
}

function standing(from: CharacterLibrary, hidden: readonly string[]): RigInstance {
  const rig: RigInstance = instantiateRig(must(from.rigs.get(def.id), 'loaded rig'), from, BYSTANDER, 'together');
  rig.setWear([], hidden);
  for (let frame: number = 0; frame < MOST_FRAMES; frame += 1) rig.stepWear(FRAME);
  return rig;
}

function joinedIn(rig: RigInstance): SkinnedMesh {
  return must(skinnedMeshes(rig.model).find((mesh: SkinnedMesh): boolean => mesh.name === JOINED_BODY.mark && mesh.visible), 'joined body');
}

function shadowIn(rig: RigInstance): SkinnedMesh {
  return must(skinnedMeshes(rig.model).find(isShadowCaster), 'shadow');
}

function joined(name: string, run: () => void): void {
  void test(name, (): void => {
    drawBodies('joined');
    try {
      run();
    } finally {
      drawBodies('pieces');
    }
  });
}

before(async (): Promise<void> => {
  assert.equal(await casterSimplifierReady(), true);
});

joined('a joined body and its shadow leave out the parts that are hidden, and no others', (): void => {
  for (const [hidden, left] of [[[], [TORSO_AT, HEAD_AT, EYES_AT]], [['torso'], [HEAD_AT, EYES_AT]], [['head'], [TORSO_AT]]] as const) {
    const rig: RigInstance = standing(library(), hidden);
    assert.deepEqual(heights(joinedIn(rig)), left, `joined body without ${hidden.join(', ')}`);
    assert.deepEqual(heights(shadowIn(rig)), left, `shadow without ${hidden.join(', ')}`);
    rig.dispose();
  }
});

joined('someone shown whole keeps a whole body beside someone of the same build who is hidden whole', (): void => {
  const shared: CharacterLibrary = library();
  const unseen: RigInstance = standing(shared, ['head', 'torso']);
  const seen: RigInstance = standing(shared, []);
  assert.deepEqual(heights(joinedIn(unseen)), []);
  assert.deepEqual(heights(joinedIn(seen)), [TORSO_AT, HEAD_AT, EYES_AT]);
  unseen.dispose();
  seen.dispose();
});
