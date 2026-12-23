import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { rigClipNames } from './clips.ts';
import { loadContent } from './content.ts';
import { rig } from './parse-rigs.ts';
import { ContentError, type Fields } from './read.ts';
import type { RigRest, RigRestMoment } from './rig-types.ts';
import type { RigDef, RigStanceClips } from './types.ts';

const mage: RigDef = must(loadContent().rigs.get('hero_mage'), 'hero_mage');
const rests: readonly RigRest[] = [mage.clips, must(mage.clips.unarmed, 'bare hands'), ...Object.values(mage.clips.stances)].map((stance: RigStanceClips | RigDef['clips']): RigRest => must(stance.rest, `rest beside ${stance.idle}`));

void test('the Mage rests with a weapon, with bare hands and in every stance', (): void => {
  for (const rest of rests) {
    assert.ok(rest.moments.length >= 2, rest.loop);
    assert.equal(new Set<string>(rest.moments.map((moment: RigRestMoment): string => moment.clip)).size, rest.moments.length);
  }
});

void test('the resting clips count as clips of the rig, so they are loaded and checked like the rest', (): void => {
  const names: ReadonlySet<string> = new Set<string>(rigClipNames(mage));
  for (const rest of rests) for (const clip of [rest.enter, rest.loop, ...rest.moments.map((moment: RigRestMoment): string => moment.clip)]) assert.ok(names.has(clip), clip);
});

const REST: Fields = { enter: 'Settle', loop: 'Rest', moments: [{ clip: 'Flick', free: ['hand_l'] }] };
const TYPO: Fields = { ...REST, moments: [{ clip: 'Flick', free: ['hand_L'] }] };

function resting(base: Fields, bare: Fields, stance: Fields): Fields {
  const actions: Fields = { slam: { clip: 'Slam', impactFraction: 0.3 } };
  return {
    id: 'brute',
    url: 'man.glb',
    clipFolder: 'clips',
    scale: 1,
    yawOffsetDegrees: 0,
    height: 1.85,
    rootMotionBone: null,
    gaits: [{ clip: 'Walk', groundSpeed: 1 }],
    clips: { idle: 'Idle', run: 'Run', hit: ['Hit'], death: ['Death'], actions, rest: base, unarmed: { idle: 'Bare', actions, rest: bare }, stances: { heavy: { idle: 'Heavy', actions, rest: stance, sockets: { brace: { bone: 'hand_l', position: [0, 0, 0], rotationDegrees: [0, 0, 0], scale: 1 } } } } },
    sockets: { hand_l: { bone: 'hand_l', position: [0, 0, 0], rotationDegrees: [0, 90, 0], scale: 1 } },
    hiddenNodes: [],
    bodyParts: {},
  };
}

void test('a hand that must be free is a hand the rig has, armed, with bare hands and in every stance', (): void => {
  assert.deepEqual(rig(resting(REST, REST, REST), 'rig').clips.rest, REST);
  const own: Fields = { ...REST, moments: [{ clip: 'Flick', free: ['brace'] }] };
  assert.deepEqual(rig(resting(REST, REST, own), 'rig').clips.stances['heavy']?.rest, own);
  assert.throws((): unknown => rig(resting(own, REST, REST), 'rig'), ContentError);
  for (const typo of [resting(TYPO, REST, REST), resting(REST, TYPO, REST), resting(REST, REST, TYPO)]) assert.throws((): unknown => rig(typo, 'rig'), ContentError);
});

void test('a rig that names no resting clips has none', (): void => {
  assert.equal(must(loadContent().rigs.get('hero_man'), 'hero_man').clips.rest, undefined);
});
