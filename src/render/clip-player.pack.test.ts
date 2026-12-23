import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AnimationClip, Group } from 'three';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { RigDef } from '../../sim/content/types.ts';
import type { CharacterLibrary, LoadedRig, RigInstance } from './character-loader.ts';
import { instantiateRig } from './character-loader.ts';
import { createClipPlayer, type ClipPlayer } from './clip-player.ts';

const def: RigDef = must([...loadContent().rigs.values()].find((rig: RigDef): boolean => rig.idleRate === 1), 'a rig whose idle plays at its own speed');
const IDLE: AnimationClip = new AnimationClip('idle', 2, []);
const RUN: AnimationClip = new AnimationClip('run', 0.8, []);

function packMember(stood: number): ClipPlayer {
  const loaded: LoadedRig = { def, template: new Group(), clips: { idle: IDLE, run: RUN, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const library: CharacterLibrary = { rigs: new Map([[def.id, loaded]]), attachments: new Map(), wearables: new Map() };
  const rig: RigInstance = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost: null, feather: false });
  return createClipPlayer(rig, IDLE, (): void => undefined, stood);
}

function close(actual: number, wanted: number): void {
  assert.ok(Math.abs(actual - wanted) < 1e-6, `${actual} against ${wanted}`);
}

void test('a pack that sets off on the same frame does not run in step', (): void => {
  const pack: readonly ClipPlayer[] = [0, 0.25, 0.75].map(packMember);
  for (const member of pack) member.play(RUN, 0.15, 1, false, false);
  const [first, second, third] = pack.map((member: ClipPlayer): number => member.current().time);
  close(must(first, 'first'), 0);
  close(must(second, 'second'), RUN.duration * 0.25);
  close(must(third, 'third'), RUN.duration * 0.75);
});

void test('a blow, a swing and a channel start at their beginning in every body', (): void => {
  const member: ClipPlayer = packMember(0.6);
  member.play(new AnimationClip('swing', 1, []), 0, 1, true, true);
  close(member.current().time, 0);
  member.play(new AnimationClip('flinch', 1, []), 0, 1, true, false);
  close(member.current().time, 0);
  member.play(new AnimationClip('channel', 1, []), 0, 1, false, true);
  close(member.current().time, 0);
});
