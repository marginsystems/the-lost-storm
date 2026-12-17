import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Group } from 'three';
import { must } from '../../test/support.ts';
import { settle } from '../../test/backend-support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigDef } from '../../sim/content/types.ts';
import type { LoadedRig } from './character-library.ts';
import type { GestureClips } from './gesture-clips.ts';
import { createGestureClips } from './gesture-clips.ts';

const content: Content = loadContent();

function rigOf(id: string): LoadedRig {
  const def: RigDef = must(content.rigs.get(id), id);
  const idle: AnimationClip = new AnimationClip('idle', 1, []);
  return { def, template: new Group(), clips: { idle, run: idle, gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: null, stances: new Map() }, bodyParts: [], bodyMasks: new Map(), fitted: new Map() };
}

void test('a body fetches each gesture clip once, and a clip is there only once it has arrived', async (): Promise<void> => {
  const asked: string[] = [];
  const clips: GestureClips = createGestureClips(async (rig: LoadedRig, name: string): Promise<AnimationClip> => {
    asked.push(`${rig.def.id}/${name}`);
    await settle();
    return new AnimationClip(name, 2, []);
  }, ['Yes', 'Sitting_Enter']);
  const man: LoadedRig = rigOf('hero_man');
  const woman: LoadedRig = rigOf('hero_wight_woman');
  clips.want(man);
  clips.want(man);
  assert.equal(clips.clip(man, 'Yes'), null);
  await settle();
  await settle();
  assert.equal(clips.clip(man, 'Yes')?.duration, 2);
  assert.equal(clips.clip(woman, 'Yes'), null);
  clips.want(woman);
  await settle();
  await settle();
  assert.deepEqual(asked, ['hero_man/Yes', 'hero_man/Sitting_Enter', 'hero_wight_woman/Yes', 'hero_wight_woman/Sitting_Enter']);
  assert.equal(clips.clip(woman, 'Sitting_Enter')?.name, 'Sitting_Enter');
  assert.equal(clips.clip(woman, 'Nope'), null);
});

void test('a failed clip backs off between attempts and recovers without a reload', async (): Promise<void> => {
  let now: number = 0;
  let tries: number = 0;
  const clips: GestureClips = createGestureClips((): Promise<AnimationClip> => {
    tries += 1;
    return tries < 3 ? Promise.reject(new Error('offline')) : Promise.resolve(new AnimationClip('Yes', 1, []));
  }, ['Yes'], (): number => now);
  const man: LoadedRig = rigOf('hero_man');
  clips.want(man);
  await settle();
  clips.want(man);
  assert.equal(clips.clip(man, 'Yes'), null);
  assert.equal(tries, 1);
  now = 1000;
  clips.want(man);
  clips.want(man);
  await settle();
  now = 2999;
  clips.want(man);
  assert.equal(tries, 2);
  now = 3000;
  clips.want(man);
  await settle();
  assert.equal(clips.clip(man, 'Yes')?.name, 'Yes');
  assert.equal(tries, 3);
});
