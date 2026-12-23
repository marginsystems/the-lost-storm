import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rigClipNames } from '../../sim/content/clips.ts';
import { rig } from '../../sim/content/parse-rigs.ts';
import { ContentError } from '../../sim/content/read.ts';
import type { RigDef, RigPrivateBody } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { privateClipIds, privateRigDef } from './private-bodies.ts';

const SMASH: string = 'mixamo_monster_stalker_lunge_2';
const RAKE: string = 'mixamo_monster_stalker_lunge';

function taker(others: unknown): RigDef {
  return rig(
    {
      id: 'taker',
      url: 'man.glb',
      clipFolder: 'clips',
      scale: 1,
      yawOffsetDegrees: 0,
      height: 1.8,
      rootMotionBone: null,
      gaits: [{ clip: 'Walk', groundSpeed: 1 }],
      clips: { idle: 'Idle', run: 'Walk', hit: ['Hit'], death: ['Death'], actions: { lunge: { clip: 'Claw', impactFraction: 0.4 } } },
      sockets: {},
      hiddenNodes: [],
      bodyParts: {},
      private: { model: 'taker', clips: { actions: { lunge: { clip: SMASH, impactFraction: 0.33, ...(others === undefined ? {} : { others }) } } } },
    },
    'rig',
  );
}

function bodyOf(def: RigDef): RigPrivateBody {
  return must(def.private, 'private');
}

function everyClip(): boolean {
  return true;
}

function onlyRake(clip: string): boolean {
  return clip === RAKE;
}

function onlySmash(clip: string): boolean {
  return clip === SMASH;
}

void test('a second strike is asked for, kept beside the first and counted as a clip of the rig', (): void => {
  const def: RigDef = taker([{ clip: RAKE, impactFraction: 0.42 }]);
  assert.deepEqual(new Set(privateClipIds(bodyOf(def))), new Set([SMASH, RAKE]));
  const resolved: RigDef = privateRigDef(def, bodyOf(def), 'taker.glb', everyClip);
  assert.deepEqual(resolved.clips.actions['lunge'], { clip: SMASH, impactFraction: 0.33, private: null, others: [{ clip: RAKE, impactFraction: 0.42 }] });
  assert.ok(rigClipNames(resolved).includes(RAKE));
});

void test('a strike whose file is missing drops out and the other one plays alone', (): void => {
  const def: RigDef = taker([{ clip: RAKE, impactFraction: 0.42 }]);
  assert.deepEqual(privateRigDef(def, bodyOf(def), 'taker.glb', onlySmash).clips.actions['lunge'], { clip: SMASH, impactFraction: 0.33, private: null });
  assert.deepEqual(privateRigDef(def, bodyOf(def), 'taker.glb', onlyRake).clips.actions['lunge'], { clip: RAKE, impactFraction: 0.42, private: null });
});

void test('an empty list of other strikes, or one with a bad impact, is refused', (): void => {
  assert.throws((): unknown => taker([]), ContentError);
  assert.throws((): unknown => taker([{ clip: RAKE, impactFraction: 1 }]), ContentError);
  assert.throws((): unknown => taker([{ impactFraction: 0.4 }]), ContentError);
});
