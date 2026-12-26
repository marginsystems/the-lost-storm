import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Group, Object3D, Quaternion } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { createActorView, type ActorPose, type ActorView, type SyncOptions } from './actor-view.ts';
import { gathering, strainAt } from './body-gather.ts';
import { instantiateRig, type LoadedRig } from './character-loader.ts';

const content = loadContent();
const WINDUP = 1.5;
const READY: ActorPose = { pos: { x: 3, z: 7 }, facing: 1.2, motion: 'still', gait: 0, knockTime: 0, busy: true, held: false, beat: null, deadTime: 0 };
const SHOWN: SyncOptions = { rise: 1, floor: 1, turnRate: 10, seen: true };

function drawn(id: string): ActorView {
  const def: RigDef = must(content.rigs.get(id), id);
  const template: Group = new Group();
  let upper: Object3D = template;
  for (const name of ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head']) {
    const part: Object3D = new Object3D();
    part.name = name;
    part.position.y = 0.2;
    upper.add(part);
    upper = part;
  }
  const idle: AnimationClip = new AnimationClip('idle', 2, []);
  const loaded: LoadedRig = { def, template, clips: { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const body: ActorView = createActorView(instantiateRig(loaded, { rigs: new Map([[def.id, loaded]]), wearables: new Map(), attachments: new Map() }, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false }), 1, READY.facing);
  return gathering(body, 1);
}

void test('a drawn-out warning builds tension in the neck without shaking the feet', (): void => {
  assert.equal(strainAt(0.45, 0.32), 0);
  assert.equal(strainAt(WINDUP, 0.75), 0);
  assert.ok(strainAt(WINDUP, 1.16) > 0.05);
  const body = drawn('unfinished_heavy');
  const spine = must(body.rig.root.getObjectByName('spine_03'), 'spine');
  body.startAction('slam_charged', WINDUP, 0.6, true);
  for (let frame: number = 0; frame < 75; frame++) {
    body.sync(1 / 60, READY, SHOWN);
    assert.deepEqual(body.rig.root.position.toArray(), [3, 1, 7]);
  }
  assert.ok(spine.quaternion.angleTo(new Quaternion()) > 0.08);
  body.interrupt();
  for (let frame: number = 0; frame < 60; frame++) body.sync(1 / 60, { ...READY, busy: false }, SHOWN);
  assert.ok(spine.quaternion.angleTo(new Quaternion()) < 1e-5);
  body.dispose();
});

void test('a lunging scavenger sinks lower than a thrower, a colossus braces harder, a cleric stays upright', (): void => {
  const heavy = must(content.rigs.get('echo_colossus'), 'colossus');
  const quick = must(content.rigs.get('unfinished_taker'), 'taker');
  const thrower = must(content.rigs.get('unfinished_thrower'), 'thrower');
  const cleric = must(content.rigs.get('mender'), 'mender');
  assert.ok(must(quick.gather, 'sink').crouch > must(thrower.gather, 'set').crouch * 2);
  assert.ok(must(quick.lean, 'bank').bank > must(heavy.lean, 'weight').bank);
  assert.ok(must(heavy.reel, 'brace').tip < must(quick.reel, 'reel').tip);
  assert.ok(must(heavy.gather, 'wind up').arch > must(cleric.gather, 'cast').arch);
});
