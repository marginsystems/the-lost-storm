import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, AnimationMixer, Group } from 'three';
import { DEFAULT_APPEARANCE } from '../../sim/appearance.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { LoadedAttachment, RigClipSet, StanceClipSet } from '../render/character-loader.ts';
import { bodyKey, floorLift, footSteps, lobbyStanding } from './lobby-body.ts';
import type { IdleSource, LobbyLook } from './lobby-body.ts';

void test('the deepest sole over the idle is lifted to just above the floor, and a floating hero is lowered onto it', (): void => {
  assert.equal(floorLift([-0.01, -0.03, -0.02], 0.002), 0.032);
  assert.equal(floorLift([0.05, 0.08], 0), -0.05);
  assert.equal(floorLift([], 0.002), 0);
});

void test('the lobby hero plays the bare idle with no weapon, the stance idle of a held weapon, and his own armed idle while an equipped weapon is not in his hand yet', (): void => {
  const aim: StanceClipSet = { idle: new AnimationClip('aim_idle', 1, []), actions: new Map() };
  const bare: StanceClipSet = { idle: new AnimationClip('bare_idle', 1, []), actions: new Map() };
  const clips: RigClipSet = { idle: new AnimationClip('armed_idle', 1, []), run: new AnimationClip('run', 1, []), gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: bare, stances: new Map([['crossbow', aim]]) };
  const holding = (held: boolean, stance: StanceClipSet | null): IdleSource => ({ clips, armed: (): boolean => held, stance: (): StanceClipSet | null => (held ? stance : bare) });
  assert.equal(lobbyStanding(holding(false, null), false).idle, bare.idle);
  assert.equal(lobbyStanding(holding(true, aim), true).idle, aim.idle);
  assert.equal(lobbyStanding(holding(true, null), true).idle, clips.idle);
  assert.equal(lobbyStanding(holding(false, null), true).idle, clips.idle);
  assert.equal(lobbyStanding({ ...holding(false, null), clips: { ...clips, unarmed: null } }, false).idle, clips.idle);
});

void test('two looks share a prepared body only when the rig, the clothes and the appearance all match', (): void => {
  const content: Content = loadContent();
  const none = { attachments: new Map<string, LoadedAttachment>() };
  const look: LobbyLook = { equipped: createWorld(content, { now: 0, seed: 1, save: null }).player.equipped, rig: 'hero_man' };
  const key: string = bodyKey(content, none, look);
  assert.equal(bodyKey(content, none, { ...look, equipped: { ...look.equipped }, live: true }), key);
  assert.notEqual(bodyKey(content, none, { ...look, equipped: { ...look.equipped, chest: null } }), key);
  assert.notEqual(bodyKey(content, none, { ...look, rig: 'hero_wight_man' }), key);
  assert.notEqual(bodyKey(content, none, { ...look, appearance: DEFAULT_APPEARANCE }), key);
});

void test('measuring the feet of a hero on stage leaves the pose and the height as they were between turns', (): void => {
  const root: Group = new Group();
  root.position.y = 0.04;
  const mixer: AnimationMixer = new AnimationMixer(root);
  const clip: AnimationClip = new AnimationClip('idle', 2, []);
  const action = mixer.clipAction(clip).play();
  action.time = 1.3;
  let turns: number = 0;
  for (const step of footSteps({ mixer, root }, clip)) {
    assert.deepEqual([step, action.time, root.position.y], ['dressed', 1.3 + turns * 0.1, 0.04]);
    turns += 1;
    mixer.update(0.1);
    action.time = 1.3 + turns * 0.1;
  }
  assert.ok(turns > 1);
  assert.equal(action.time, 1.3 + turns * 0.1);
});
