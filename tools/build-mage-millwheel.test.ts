import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Document } from '@gltf-transform/core';
import { type Matrix4, Vector3 } from 'three';
import { loadContent } from '../sim/content/content.ts';
import { MAGE_RIG } from '../sim/mage-looks.ts';
import { phoneCopyOf } from '../src/mobile/phone-models.ts';
import { spinStyleFrom } from '../src/render/spin-style.ts';
import { must } from '../test/support.ts';
import { mageMillwheel } from './build-mage-millwheel.ts';
import { clipLocals, placeOf, readSkeleton, worldsOf, type Locals, type Skeleton, type Worlds } from './mage-idle-rig.ts';
import { modelFiles } from './model-size.ts';

const rig = must(loadContent().rigs.get(MAGE_RIG), 'Mage');
const spin = must(spinStyleFrom('').clips, 'Millwheel');
const JOINTS: readonly string[] = ['DEF-spine', 'DEF-spine.006', 'DEF-hand.R', 'DEF-hand.L', 'DEF-toe.L', 'DEF-toe.R'];

function closePose(from: Locals, to: Locals): void {
  for (const [jointName, before] of from) {
    const after = must(to.get(jointName), jointName);
    assert.ok(before.place.distanceTo(after.place) < 0.001, jointName);
    assert.ok(before.turn.clone().normalize().angleTo(after.turn.clone().normalize()) < 0.001, jointName);
  }
}

function joint(world: Worlds, name: string): Vector3 {
  return placeOf(must<Matrix4>(world.get(name), name));
}

function measure(document: Document, skeleton: Skeleton): void {
  const fist: Locals = clipLocals(document, skeleton, 'combat_idle_01');
  const clips = mageMillwheel(document, skeleton);
  const phases: readonly string[] = [spin.start, spin.loop, spin.end];
  const expected = phases.map((key: string): string => must(rig.clips.actions[key], key).clip);
  assert.deepEqual(clips.map(({ name }): string => name), expected);
  let previous: Locals | null = null;
  for (const clip of clips) {
    assert.ok(clip.reach < 1, clip.name);
    const start: Locals = clipLocals(document, skeleton, clip.name);
    if (previous !== null) closePose(previous, start);
    const loop: boolean = clip.name === expected[1];
    const travel: Map<string, number> = new Map();
    const first: Worlds = worldsOf(skeleton, start);
    for (const [i, time] of clip.times.entries()) {
      const locals: Locals = clipLocals(document, skeleton, clip.name, time);
      const world: Worlds = worldsOf(skeleton, locals);
      const authored: Worlds = worldsOf(skeleton, must(clip.frames[i], 'baked pose'));
      for (const name of JOINTS) {
        const position: Vector3 = joint(world, name);
        assert.ok(position.distanceTo(joint(authored, name)) < 0.005, `${clip.name} ${name} at ${time}`);
        travel.set(name, Math.max(travel.get(name) ?? 0, position.distanceTo(joint(first, name))));
      }
      const toe: Vector3 = joint(world, 'DEF-toe.L');
      const other: Vector3 = joint(world, 'DEF-toe.R');
      assert.ok(Math.min(toe.y, other.y) < 0.021, 'one foot supports the body');
      if (loop) {
        assert.ok(toe.distanceTo(new Vector3(0, 0.014, 0)) < 0.0015, 'the pivot stays planted');
        assert.ok(other.y > 0.06, 'trailing foot clears the ground');
      }
      for (const [bone, original] of fist) {
        if (!/^DEF-(?:f_|thumb|palm)/.test(bone)) continue;
        const actual = must(locals.get(bone), bone);
        assert.ok(actual.turn.clone().normalize().angleTo(original.turn.clone().normalize()) < 0.001, bone);
        assert.ok(actual.place.distanceTo(original.place) < 0.0001, bone);
      }
      previous = locals;
    }
    for (const name of JOINTS) {
      if (loop && name === 'DEF-toe.L') continue;
      assert.ok(must(travel.get(name), name) > 0.02, `${clip.name} moves ${name}`);
    }
    if (loop) closePose(must(previous, clip.name), start);
  }
}

for (const path of [rig.url, phoneCopyOf(rig.url)]) {
  void test(`${path} carries the three keyed Millwheel phases, a planted pivot and the original grip`, async (): Promise<void> => {
    const io = await modelFiles();
    const document: Document = await io.read(`public/${path}`);
    measure(document, readSkeleton(document));
  });
}
