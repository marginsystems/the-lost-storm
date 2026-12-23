import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { AnimationClip, BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, NpcDef, RigDef } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import { npcAt } from '../../sim/world/dialogue.ts';
import type { NpcState, World } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import type { CharacterLibrary, LoadedRig } from './character-loader.ts';
import type { NpcBodies, NpcFrame } from './npc-bodies.ts';
import { createNpcBodies } from './npc-bodies.ts';

const FRAME: NpcFrame = { fadesIn: true, sameZone: true, hoveredId: null, floorAt: (): number => 0, draw: (): void => undefined, seen: (): boolean => true };

const source: Content = loadContent();
const content: Content = { ...source, baseLayers: new Map(), npcs: new Map([...source.npcs].map(([id, def]) => [id, { ...def, wear: [], gear: [] }])) };
const visitor: NpcDef = must(content.npcs.get('warden_guide'), 'the Warden');
const other: NpcDef = must(content.npcs.get('reeve'), 'the Reeve');

function loaded(def: RigDef): LoadedRig {
  const template: Group = new Group();
  template.add(new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial()));
  const clip: AnimationClip = new AnimationClip('idle', 1, []);
  return { def, template, clips: { idle: clip, run: clip, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
}

function bodies(scene: Scene): NpcBodies {
  const rigs: LoadedRig[] = [...content.rigs.values()].map(loaded);
  const library: CharacterLibrary = { rigs: new Map(rigs.map((rig: LoadedRig): [string, LoadedRig] => [rig.def.id, rig])), wearables: new Map(), attachments: new Map() };
  return createNpcBodies(scene, library, content, false);
}

function arrival(def: NpcDef): NpcState {
  const world: World = createWorld(content, { seed: 7, save: null });
  return must(npcAt(world, { npc: def.id, x: 2, z: 3, facingDegrees: 90, when: [], leave: 0 }), def.id);
}

void test('the body made ready behind loading is the one that walks in', (): void => {
  const scene: Scene = new Scene();
  const npcs: NpcBodies = bodies(scene);
  const [ready] = npcs.expect([visitor]);
  const root: Object3D = must(ready, 'a prepared body');
  assert.equal(root.parent, null);
  const npc: NpcState = arrival(visitor);
  npcs.sync(1 / 60, [npc], FRAME);
  assert.equal(must(npcs.view(npc.id), 'the arrival').rig.root, root);
  assert.equal(root.parent, scene);
});

void test('a second visitor of the same kind gets a body of their own', (): void => {
  const scene: Scene = new Scene();
  const npcs: NpcBodies = bodies(scene);
  npcs.expect([visitor]);
  const first: NpcState = arrival(visitor);
  const second: NpcState = { ...arrival(visitor), id: first.id + 1 };
  npcs.sync(1 / 60, [first, second], FRAME);
  assert.notEqual(must(npcs.view(first.id), 'first').rig.root, must(npcs.view(second.id), 'second').rig.root);
});

void test('a body still waited for is kept and one no longer waited for is let go', (): void => {
  const scene: Scene = new Scene();
  const npcs: NpcBodies = bodies(scene);
  const [kept, dropped] = npcs.expect([visitor, other]);
  assert.deepEqual(npcs.expect([visitor]), [must(kept, 'kept')]);
  assert.notEqual(npcs.expect([visitor, other])[1], must(dropped, 'dropped'));
});
