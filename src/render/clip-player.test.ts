import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AnimationClip, Group, type AnimationAction } from 'three';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { RigDef } from '../../sim/content/types.ts';
import type { CharacterLibrary, LoadedRig, RigInstance } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import { createClipPlayer, type ClipPlayer, type Resume } from './clip-player.ts';

const def: RigDef = must([...loadContent().rigs.values()].find((rig: RigDef): boolean => rig.idleRate === 1), 'a rig whose idle plays at its own speed');

function clip(name: string, length: number): AnimationClip {
  return new AnimationClip(name, length, []);
}

function player(first: AnimationClip): { readonly clips: ClipPlayer; readonly switches: () => number } {
  let switches: number = 0;
  const loaded: LoadedRig = { def, template: new Group(), clips: { idle: first, run: first, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), attachments: new Map(), wearables: new Map() };
  const rig: RigInstance = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false });
  const clips: ClipPlayer = createClipPlayer(rig, first, (): void => {
    switches += 1;
  });
  return { clips, switches: (): number => switches };
}

void test('asking for the clip that already plays at that speed changes nothing', () => {
  const idle: AnimationClip = clip('idle', 2);
  const { clips, switches } = player(idle);
  clips.play(idle, 0.1, 1, false, false);
  assert.equal(switches(), 0);
  clips.play(clip('run', 1), 0.1, 1, false, false);
  assert.equal(switches(), 1);
  assert.equal(clips.current().getClip().name, 'run');
});

void test('a swing comes back after a flinch at the same point with its follow through', () => {
  const { clips } = player(clip('idle', 2));
  clips.play(clip('swing', 1), 0, 1, true, true);
  clips.followWith({ duration: 0.5, rate: 1, left: 0.25, speed: 2 });
  const swing: AnimationAction = clips.current();
  const held: Resume = { action: swing, time: 0.4, speed: 1, follow: clips.following() };
  clips.play(clip('hit', 1), 0, 1, true, true);
  assert.equal(clips.following(), null);
  clips.resume(held, 0);
  assert.equal(clips.current(), swing);
  assert.equal(swing.time, 0.4);
  assert.equal(clips.following()?.left, 0.25);
});

void test('a frozen body holds its pose and goes on when it is let go', () => {
  const { clips } = player(clip('idle', 2));
  clips.freeze(true);
  clips.advance(0.5);
  assert.equal(clips.current().time, 0);
  clips.freeze(false);
  clips.advance(0.5);
  assert.equal(clips.current().time, 0.5);
});
