import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Bone, BoxGeometry, Group, Mesh, Quaternion, QuaternionKeyframeTrack, Vector3 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { instantiateRig, type ActionClip, type CharacterLibrary, type LoadedRig } from './character-loader.ts';
import { createClipPlayer } from './clip-player.ts';
import { strikeClock } from './strike-pace.ts';

const content = loadContent();
const UP = new Vector3(0, 1, 0);
const WINDUP: number = 0.14;
const IMPACT: number = 0.3;
const SPEED: number = 3;
const LENGTH: number = 1.2;
const RECOVERY: number = (LENGTH - IMPACT) / SPEED;
const EPSILON: number = 1e-6;

function motion(angle: number): number[] {
  return new Quaternion().setFromAxisAngle(UP, angle).toArray();
}

for (const hero of content.player.heroes) {
  void test(`${hero.id} eases a fast follow-through after the exact contact and keeps its timing through a flinch`, (): void => {
    const def = must(content.rigs.get(hero.rig), 'rig');
    const arm = new Bone();
    arm.name = 'sword_arm';
    const hand = new Bone();
    hand.name = must(def.sockets['hand_r'], 'weapon socket').bone;
    hand.position.z = 1.5;
    arm.add(hand);
    const times: number[] = [0, IMPACT, 0.36, 0.75, 0.8, LENGTH];
    const keys: number[] = [0, 1, 3, 3, 0, 0].flatMap(motion);
    const entry: ActionClip = { clip: new AnimationClip('strike', LENGTH, [new QuaternionKeyframeTrack('sword_arm.quaternion', times, keys)]), impactTime: IMPACT };
    const idle = new AnimationClip('rest', 1, []);
    const loaded: LoadedRig = {
      def, template: new Group().add(arm), bodyParts: [], bodyMasks: new Map(), fitted: new Map(),
      clips: { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map([['attack', entry]]), unarmed: null, stances: new Map() },
    };
    const steel = new Mesh(new BoxGeometry(0.1, 1, 0.04));
    steel.position.y = 0.5;
    const library: CharacterLibrary = {
      rigs: new Map([[def.id, loaded]]), wearables: new Map(),
      attachments: new Map([['millwheel', { def: must(content.attachments.get('millwheel'), 'blade'), template: new Group().add(steel) }]]),
    };
    const rig = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false });
    rig.setGear(['millwheel']);
    const player = createClipPlayer(rig, idle, (): void => {});
    const clock = must(strikeClock(rig, entry, 0, true), 'blade clock');
    const begin = (): void => {
      player.play(entry.clip, 0, 1, true, true);
      player.followWith({ duration: WINDUP, left: WINDUP, rate: IMPACT / WINDUP, speed: SPEED, clock });
    };
    begin();
    player.advance(WINDUP);
    assert.ok(Math.abs(player.current().time - IMPACT) < EPSILON);
    const interval: number = RECOVERY / 8;
    player.advance(interval);
    const carried: number = player.current().time;
    assert.ok(carried > IMPACT && carried < 0.36);
    begin();
    player.advance(WINDUP + interval);
    assert.ok(Math.abs(player.current().time - carried) < EPSILON);
    const action = player.current();
    const resume = { action, time: action.time, speed: action.timeScale, follow: player.following() };
    player.play(idle, 0, 1, true, true);
    player.advance(interval);
    player.resume(resume, 0);
    player.advance(RECOVERY - interval);
    assert.ok(action.time > carried && action.time < 0.75);
    const settled: number = action.time;
    player.advance(RECOVERY);
    assert.ok(Math.abs(action.time - settled) < EPSILON);
    rig.dispose();
  });
}
