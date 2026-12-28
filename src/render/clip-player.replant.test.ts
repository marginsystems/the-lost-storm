import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AnimationClip, Group, type AnimationAction } from 'three';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { CharacterLibrary, LoadedRig, RigClipSet } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import { createClipPlayer } from './clip-player.ts';

void test('an interrupted step resumes from its last visible support phase after the entire attack', (): void => {
  const def = must(loadContent().rigs.get('hero_man'), 'hero rig');
  const idle: AnimationClip = new AnimationClip('idle', 1.1, []);
  const walk: AnimationClip = new AnimationClip('Walk_Loop', 1.333, []);
  const run: AnimationClip = new AnimationClip('Jog_Fwd_Loop', 0.933, []);
  const hit: AnimationClip = new AnimationClip('Cleave', 1.2, []);
  const clips: RigClipSet = {
    idle, run, gaits: [{ clip: walk, groundSpeed: 1.14 }, { clip: run, groundSpeed: 6 }],
    hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map(),
  };
  const loaded: LoadedRig = { def, template: new Group(), clips, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), attachments: new Map(), wearables: new Map() };
  for (const next of [run, walk]) {
    const rig = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false });
    const player = createClipPlayer(rig, idle, (): void => {});
    player.play(run, 0.17, 1, false, false);
    player.stride(idle, 1);
    player.advance(0.34);
    const initial: AnimationAction = player.current();
    player.play(hit, 0.1, 1, true, true);
    assert.equal(player.current().time, 0);
    player.advance(0.05);
    player.advance(0.29);
    const foot: number = initial.time / run.duration;
    assert.ok(foot > 0.4 && foot < 0.43);
    player.play(next, 0.14, 1, false, false);
    assert.ok(Math.abs(player.current().time / next.duration - foot) < 1e-6);
    rig.dispose();
  }
});
