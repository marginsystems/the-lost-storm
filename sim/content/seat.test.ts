import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rig } from './parse-rigs.ts';
import { seatFor } from './seat.ts';
import type { AttachmentDef, RigDef, RigSocket } from './types.ts';

const HAND: RigSocket = { bone: 'wep', position: [0, 0, 0], rotationDegrees: [0, 0, -90], scale: 0.75 };
const AIM: RigSocket = { bone: 'wep', position: [0, 0, 0], rotationDegrees: [0, 0, 0], scale: 0.75 };

function wandRig(): RigDef {
  return rig({
    id: 'wand',
    url: 'wand.glb',
    clipFolder: '',
    scale: 1,
    yawOffsetDegrees: 0,
    height: 1.8,
    rootMotionBone: null,
    gaits: [{ clip: 'run', groundSpeed: 7 }],
    clips: { idle: 'idle', run: 'run', actions: {}, stances: { crossbow: { idle: 'idle', actions: {}, sockets: { hand_r: AIM } }, heavy: { idle: 'idle', actions: {} } } },
    sockets: { hand_r: HAND },
    hiddenNodes: [],
    bodyParts: {},
  }, 'rig');
}

function held(stance: string | null): AttachmentDef {
  return { id: 'piece', model: 'piece.glb', socket: 'hand_r', stance, view: 'side', surfaces: {} };
}

void test('a stance may re-seat a socket, and the piece held in that stance sits in the stance seat', (): void => {
  assert.deepEqual(seatFor(wandRig(), held('crossbow')), AIM);
});

void test('a piece with no stance, or a stance that re-seats nothing, sits in the rig socket', (): void => {
  assert.deepEqual(seatFor(wandRig(), held(null)), HAND);
  assert.deepEqual(seatFor(wandRig(), held('heavy')), HAND);
  assert.deepEqual(seatFor(wandRig(), held('unknown')), HAND);
});

void test('a stance with no sockets reads as re-seating nothing', (): void => {
  assert.deepEqual(wandRig().clips.stances['heavy']?.sockets, {});
});
