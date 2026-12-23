import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { AttachmentDef, RigSocket } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import type { LoadedAttachment } from './character-library.ts';
import { createHeldPiece, heldIn, type HeldPiece } from './held-piece.ts';

const SOCKET: RigSocket = { bone: 'hand', position: [0, 0, 0], rotationDegrees: [0, 0, 0], scale: 1 };

void test('a hand counts as busy only while something is held in that hand', (): void => {
  const content = loadContent();
  const [shield, staff] = ['rank_shield', 'driftwood_staff'].map((id: string): AttachmentDef => must(content.attachments.get(id), id));
  const attachments: Map<string, LoadedAttachment> = new Map<string, LoadedAttachment>([must(shield, 'shield'), must(staff, 'staff')].map((def: AttachmentDef): [string, LoadedAttachment] => [def.id, { def, template: new Group() }]));
  const held: Map<string, HeldPiece> = new Map<string, HeldPiece>([['driftwood_staff', createHeldPiece(SOCKET, 'driftwood_staff', true)]]);
  assert.deepEqual([heldIn(attachments, held, 'hand_r'), heldIn(attachments, held, 'hand_l')], [true, false]);
  held.set('rank_shield', createHeldPiece(SOCKET, 'rank_shield', true));
  assert.equal(heldIn(attachments, held, 'hand_l'), true);
});
