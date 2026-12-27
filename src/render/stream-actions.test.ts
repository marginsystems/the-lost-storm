import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, RigActionClip, RigDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import type { ActionClip } from './character-library.ts';
import { privateRigDef } from './private-bodies.ts';
import { completeAction, streamPlan, type StreamPlan } from './stream-actions.ts';

const content: Content = loadContent();
const caster: RigDef = must(content.rigs.get('unfinished_thrower'), 'thrower');

void test('a delayed throw cannot hold up a body, and the fallback has a usable contact time', (): void => {
  for (const def of content.rigs.values()) {
    if (def.clips.actions['throw']?.clip !== 'Throw') continue;
    const plan: StreamPlan = streamPlan(def, def);
    assert.equal(plan.files.includes('Throw'), false, def.id);
    assert.equal(plan.later.get('throw')?.clip, 'Throw');
    const first: RigActionClip = must(plan.first['throw'], def.id);
    assert.ok(plan.files.includes(first.clip));
    assert.ok(first.impactFraction > 0 && first.impactFraction < 1);
  }
});

void test('a private throw has no dependency on the unused public clip', (): void => {
  const own: RigDef = privateRigDef(caster, must(caster.private, 'caster'), 'caster.glb', (): boolean => true);
  const plan: StreamPlan = streamPlan(caster, own);
  assert.equal(plan.files.includes('Throw'), false);
  assert.equal(plan.later.has('throw'), false);
  assert.equal(plan.first['throw'], own.clips.actions['throw']);
});

for (const replaced of [true, false]) {
  void test(`a late throw preserves the active clip and ${replaced ? 'keeps the new action' : 'updates the next action'}`, async (): Promise<void> => {
    const entry: RigActionClip = must(caster.clips.actions['throw'], 'throw');
    const before: ActionClip = { clip: new AnimationClip('cast', 1), impactTime: 0.3 };
    const actions: Map<string, ActionClip> = new Map([['throw', before]]);
    const ready: Promise<void> = completeAction(actions, 'throw', entry, (): Promise<AnimationClip> => Promise.resolve(new AnimationClip('throw', 2)));
    assert.equal(actions.get('throw'), before);
    if (replaced) actions.set('throw', { clip: new AnimationClip('custom', 1), impactTime: 0.2 });
    await ready;
    assert.equal(before.clip.name, 'cast');
    assert.equal(actions.get('throw')?.clip.name, replaced ? 'custom' : 'throw');
    assert.equal(actions.get('throw')?.impactTime, replaced ? 0.2 : 2 * entry.impactFraction);
  });
}
