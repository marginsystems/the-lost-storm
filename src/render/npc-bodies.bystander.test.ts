import assert from 'node:assert/strict';
import { afterEach, before, test } from 'node:test';
import type { BufferGeometry } from 'three';
import { AnimationClip, Bone, BufferAttribute, Group, MeshStandardMaterial, Scene, Skeleton, SkinnedMesh, SphereGeometry } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, NpcDef, RigDef } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import { npcAt } from '../../sim/world/dialogue.ts';
import type { NpcState } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import { drawBystanders } from './body-detail.ts';
import type { LoadedRig } from './character-loader.ts';
import { fullShape } from './lean-shape.ts';
import type { NpcBodies, NpcFrame } from './npc-bodies.ts';
import { createNpcBodies } from './npc-bodies.ts';
import { casterSimplifierReady, isShadowCaster } from './shadow-caster.ts';
import { skinnedMeshes } from './wearables.ts';

const TICK: number = 1 / 60;
const JOINTS: number = 4;
const FRAME: NpcFrame = { fadesIn: false, sameZone: true, hoveredId: null, floorAt: (): number => 0, draw: (): void => undefined, seen: (): boolean => true };

const source: Content = loadContent();
const content: Content = { ...source, baseLayers: new Map(), npcs: new Map([...source.npcs].map(([id, def]) => [id, { ...def, wear: [], gear: [] }])) };
const townsperson: NpcDef = must(content.npcs.get('warden_guide'), 'the Warden');

function loaded(def: RigDef): LoadedRig {
  const template: Group = new Group();
  const bone: Bone = new Bone();
  const shape: BufferGeometry = new SphereGeometry(1, 96, 64);
  const count: number = must(shape.attributes['position'], 'position').count;
  const weights: Float32Array = Float32Array.from({ length: count * JOINTS }, (_none: unknown, at: number): number => (at % JOINTS === 0 ? 1 : 0));
  shape.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(count * JOINTS), JOINTS)).setAttribute('skinWeight', new BufferAttribute(weights, JOINTS));
  const body: SkinnedMesh = new SkinnedMesh(shape, new MeshStandardMaterial());
  template.add(bone, body);
  body.bind(new Skeleton([bone]));
  const clip: AnimationClip = new AnimationClip('idle', 1, []);
  return { def, template, clips: { idle: clip, run: clip, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
}

before(async (): Promise<void> => {
  assert.equal(await casterSimplifierReady(), true);
});

afterEach((): void => drawBystanders('full'));

void test('people of the town are thinned on a level that asks for it, and follow a change of level', (): void => {
  const rigs: ReadonlyMap<string, LoadedRig> = new Map([...content.rigs.values()].map((def: RigDef): [string, LoadedRig] => [def.id, loaded(def)]));
  const npcs: NpcBodies = createNpcBodies(new Scene(), { rigs: new Map(rigs), wearables: new Map(), attachments: new Map() }, content, false);
  const npc: NpcState = must(npcAt(createWorld(content, { seed: 7, save: null }), { npc: townsperson.id, x: 2, z: 3, facingDegrees: 90, when: [], leave: 0 }), townsperson.id);
  const thinned = (): boolean => {
    npcs.sync(TICK, [npc], FRAME);
    const { model } = must(npcs.view(npc.id), 'the townsperson').rig;
    const shape: BufferGeometry = must(skinnedMeshes(model).find((mesh: SkinnedMesh): boolean => !isShadowCaster(mesh)), 'body').geometry;
    return fullShape(shape) !== shape;
  };
  drawBystanders('lean');
  assert.equal(thinned(), true);
  drawBystanders('full');
  assert.equal(thinned(), false);
});
