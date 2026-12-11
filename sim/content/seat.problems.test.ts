import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rig } from './parse-rigs.ts';
import { seatProblems } from './seat.ts';
import type { RigDef, RigSocket } from './types.ts';

const HAND: RigSocket = { bone: 'wep', position: [0, 0, 0], rotationDegrees: [0, 0, 0], scale: 1 };

function stanceRig(stanceSockets: Readonly<Record<string, RigSocket>>): RigDef {
  return rig({
    id: 'stance',
    url: 'stance.glb',
    clipFolder: '',
    scale: 1,
    yawOffsetDegrees: 0,
    height: 1.8,
    rootMotionBone: null,
    gaits: [{ clip: 'run', groundSpeed: 7 }],
    clips: { idle: 'idle', run: 'run', actions: {}, stances: { crossbow: { idle: 'idle', actions: {}, sockets: stanceSockets } } },
    sockets: { hand_r: HAND },
    hiddenNodes: [],
    bodyParts: {},
  }, 'rig');
}

void test('a stance may re-seat a socket the rig has', (): void => {
  assert.deepEqual(seatProblems([stanceRig({ hand_r: HAND })]), []);
});

void test('a stance that re-seats a socket the rig lacks is a content problem', (): void => {
  assert.deepEqual(seatProblems([stanceRig({ hand_l: HAND })]), ['rig stance stance crossbow re-seats hand_l, which the rig has no socket for']);
});
