import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, Group } from 'three';
import type { Object3D } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { AttachmentDef, Content, RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { instantiateRig } from './character-loader.ts';
import type { CharacterLibrary, LoadedRig, RigClipSet, RigInstance, StanceClipSet } from './character-loader.ts';

const content: Content = loadContent();
const BLADE: string = 'rusted_blade';
const CROSSBOW: string = 'worn_crossbow';
const STEP: number = 1 / 60;

void test('quickly switching back to a weapon takes up its existing holder at its current size', (): void => {
  const def: RigDef = must(content.rigs.get(content.player.hero.rig), 'hero rig');
  const blade: AttachmentDef = must(content.attachments.get(BLADE), 'blade');
  const crossbow: AttachmentDef = must(content.attachments.get(CROSSBOW), 'crossbow');
  const socket = must(def.sockets[blade.socket], 'blade socket');
  assert.equal(crossbow.socket, blade.socket);
  const template: Group = new Group();
  const hand: Bone = new Bone();
  hand.name = socket.bone;
  template.add(hand);
  const stance: StanceClipSet = { idle: new AnimationClip('crossbow', 1, []), actions: new Map() };
  const clips: RigClipSet = {
    idle: new AnimationClip('idle', 1, []), run: new AnimationClip('run', 1, []), gaits: [],
    hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map([['crossbow', stance]]),
  };
  const loaded: LoadedRig = { def, template, clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = {
    rigs: new Map([[def.id, loaded]]), wearables: new Map(),
    attachments: new Map([[BLADE, { def: blade, template: new Group() }], [CROSSBOW, { def: crossbow, template: new Group() }]]),
  };
  const rig: RigInstance = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false });
  const shownHand: Object3D = must(rig.model.getObjectByName(socket.bone), 'hand');
  rig.setGear([BLADE]);
  const original: Object3D = must(shownHand.children[0], 'blade holder');
  rig.setGear([CROSSBOW]);
  rig.stepWear(STEP);
  const retiringScale: number = original.scale.x;
  assert.ok(retiringScale > 0 && retiringScale < socket.scale);
  assert.equal(rig.stance(), stance);
  rig.setGear([BLADE]);
  assert.equal(rig.stance(), null);
  assert.equal(shownHand.children.length, 2);
  assert.equal(original.scale.x, retiringScale);
  for (let frame: number = 0; frame < 120; frame += 1) rig.stepWear(STEP);
  assert.equal(shownHand.children.length, 1);
  assert.equal(shownHand.children[0], original);
  assert.equal(original.scale.x, socket.scale);
});
