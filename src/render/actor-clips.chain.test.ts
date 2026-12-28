import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip } from 'three';
import { actionClip, nextActionClip } from './actor-clips.ts';
import type { ActionClip, RigInstance } from './character-loader.ts';

const first = (): number => 0;
const cut = (name: string): ActionClip => ({ clip: new AnimationClip(name, 1, []), impactTime: 0.3 });

void test('a cast, a missing action or another type of attack cannot consume the next strike', (): void => {
  const idle = new AnimationClip('wait', 1, []);
  const actions: Map<string, ActionClip> = new Map([
    ['attack', { ...cut('up'), others: [cut('back')] }],
    ['cast', cut('cast')],
    ['jab', { ...cut('left'), others: [cut('right')] }],
  ]);
  const rig: Pick<RigInstance, 'clips' | 'stance'> = {
    clips: { idle, run: idle, actions, gaits: [], hit: [], death: [], rise: null, unarmed: null, stances: new Map() },
    stance: (): null => null,
  };
  assert.equal(nextActionClip(rig, 'attack', first)?.clip.name, 'up');
  nextActionClip(rig, 'cast', first);
  nextActionClip(rig, 'missing', first);
  nextActionClip(rig, 'jab', first);
  assert.equal(actionClip(rig, 'attack')?.clip.name, 'up');
  assert.equal(nextActionClip(rig, 'attack', first)?.clip.name, 'back');
  assert.equal(nextActionClip(rig, 'jab', first)?.clip.name, 'right');
});
