import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Group } from 'three';
import { must } from '../../test/support.ts';
import { settle } from '../../test/backend-support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { RigDef } from '../../sim/content/types.ts';
import { MAGE_RIG } from '../../sim/mage-looks.ts';
import type { LoadedRig } from './character-library.ts';
import { createGestureClips } from './gesture-clips.ts';

void test('a body that carries its own clips and has no clip folder asks for no gesture file', async (): Promise<void> => {
  const def: RigDef = must(loadContent().rigs.get(MAGE_RIG), MAGE_RIG);
  assert.equal(def.clipFolder, '');
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  const rig: LoadedRig = { def, template: new Group(), clips: { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
  const asked: string[] = [];
  const clips = createGestureClips((_rig: LoadedRig, name: string): Promise<AnimationClip> => {
    asked.push(name);
    return Promise.resolve(new AnimationClip(name, 1, []));
  }, ['Yes']);
  clips.want(rig);
  await settle();
  assert.deepEqual(asked, []);
  assert.equal(clips.clip(rig, 'Yes'), null);
});
