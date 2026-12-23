import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip } from 'three';
import { must } from '../../test/support.ts';
import { ACTOR_CLIPS, actionClip, nextActionClip } from './actor-clips.ts';
import type { StrikeClip } from './character-library.ts';
import type { ActionClip, RigClipSet, RigInstance } from './character-loader.ts';

type Body = Pick<RigInstance, 'clips' | 'stance'>;

function strike(name: string, impactTime: number): StrikeClip {
  return { clip: new AnimationClip(name, 1, []), impactTime };
}

function bodyWith(lunge: ActionClip): Body {
  const still: AnimationClip = new AnimationClip('still', 1, []);
  const clips: RigClipSet = { idle: still, run: still, gaits: [], hit: [], death: [], rise: null, actions: new Map<string, ActionClip>([['lunge', lunge]]), unarmed: null, stances: new Map() };
  return { clips, stance: (): null => null };
}

function first(): number {
  return 0;
}

function second(): number {
  return 1 / ACTOR_CLIPS.firstTurns;
}

function nameOf(entry: StrikeClip | undefined): string {
  return must(entry, 'strike').clip.name;
}

void test('a body with two strikes takes turns between them', (): void => {
  const body: Body = bodyWith({ ...strike('smash', 0.3), others: [strike('rake', 0.4)] });
  const seen: string[] = Array.from({ length: 4 }, (): string => nameOf(nextActionClip(body, 'lunge', first)));
  assert.deepEqual(seen, ['smash', 'rake', 'smash', 'rake']);
});

void test('two bodies of one kind can open with different strikes', (): void => {
  const lunge: ActionClip = { ...strike('smash', 0.3), others: [strike('rake', 0.4)] };
  assert.equal(nameOf(nextActionClip(bodyWith(lunge), 'lunge', first)), 'smash');
  assert.equal(nameOf(nextActionClip(bodyWith(lunge), 'lunge', second)), 'rake');
});

void test('whoever asks during the strike hears of the same clip and its own impact time', (): void => {
  const body: Body = bodyWith({ ...strike('smash', 0.3), others: [strike('rake', 0.4)] });
  nextActionClip(body, 'lunge', second);
  assert.equal(nameOf(actionClip(body, 'lunge')), 'rake');
  assert.equal(nameOf(actionClip(body, 'lunge')), 'rake');
  assert.equal(must(actionClip(body, 'lunge'), 'strike').impactTime, 0.4);
});

void test('a body with one strike always plays it, and an action it lacks stays missing', (): void => {
  const body: Body = bodyWith(strike('smash', 0.3));
  assert.equal(nameOf(nextActionClip(body, 'lunge', second)), 'smash');
  assert.equal(nameOf(nextActionClip(body, 'lunge', second)), 'smash');
  assert.equal(nextActionClip(body, 'grab', first), undefined);
});
