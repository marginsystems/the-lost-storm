import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Group } from 'three';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { AttachmentDef, Content, RigSocket } from '../../sim/content/types.ts';
import type { LoadedAttachment, RigClipSet, StanceClipSet } from './character-library.ts';
import type { HeldPiece } from './held-piece.ts';
import { createHeldPiece, heldStance, reclaimHeldPiece, showHeldWeapon, stepHeldPiece } from './held-piece.ts';

const content: Content = loadContent();
const SOCKET: RigSocket = { bone: 'hand', position: [1, 2, 3], rotationDegrees: [0, 90, 0], scale: 2 };

void test('a piece worn at once starts whole, one worn later starts hidden and grows toward its size', (): void => {
  const instant: HeldPiece = createHeldPiece(SOCKET, 'blade', true);
  assert.equal(instant.holder.visible, true);
  assert.equal(instant.holder.scale.x, 2);
  assert.deepEqual(instant.holder.position.toArray(), [1, 2, 3]);
  const later: HeldPiece = createHeldPiece(SOCKET, 'blade', false);
  assert.equal(later.holder.visible, false);
  stepHeldPiece(later, 1 / 60);
  assert.equal(later.holder.visible, true);
  assert.ok(later.holder.scale.x > 0 && later.holder.scale.x < 2.5);
});

void test('a settled piece is left alone by a step', (): void => {
  const piece: HeldPiece = createHeldPiece(SOCKET, 'blade', true);
  piece.holder.scale.setScalar(5);
  stepHeldPiece(piece, 1 / 60);
  assert.equal(piece.holder.scale.x, 5);
});

void test('reclaiming takes the retiring piece out of the list and leaves the rest', (): void => {
  const first: HeldPiece = createHeldPiece(SOCKET, 'a', true);
  const second: HeldPiece = createHeldPiece(SOCKET, 'b', true);
  const list: HeldPiece[] = [first, second];
  assert.equal(reclaimHeldPiece(list, 'b'), second);
  assert.deepEqual(list, [first]);
  assert.equal(reclaimHeldPiece(list, 'missing'), undefined);
  assert.deepEqual(list, [first]);
});

void test('showing the weapon sets the first child of every holder', (): void => {
  const piece: HeldPiece = createHeldPiece(SOCKET, 'blade', true);
  const weapon: Group = new Group();
  piece.holder.add(weapon);
  showHeldWeapon([piece], false);
  assert.equal(weapon.visible, false);
  showHeldWeapon([piece], true);
  assert.equal(weapon.visible, true);
});

void test('the stance is the unarmed one with nothing held, else the first held weapon that names a known stance', (): void => {
  const bare: StanceClipSet = { idle: new AnimationClip('bare_idle', 1, []), actions: new Map() };
  const sword: StanceClipSet = { idle: new AnimationClip('sword_idle', 1, []), actions: new Map() };
  const clips: RigClipSet = { idle: new AnimationClip('idle', 1, []), run: new AnimationClip('run', 1, []), gaits: [], hit: [], death: [], rise: null, actions: new Map(), unarmed: bare, stances: new Map<string, StanceClipSet>([['sword', sword]]) };
  const base: AttachmentDef = must(content.attachments.get('driftwood_staff'), 'staff');
  const attachmentOf = (id: string, stance: string | null): [string, LoadedAttachment] => [id, { def: { ...base, id, stance }, template: new Group() }];
  const attachments: Map<string, LoadedAttachment> = new Map<string, LoadedAttachment>([attachmentOf('plain', null), attachmentOf('blade', 'sword'), attachmentOf('odd', 'none')]);
  const held: Map<string, HeldPiece> = new Map<string, HeldPiece>();
  assert.equal(heldStance(clips, attachments, held), bare);
  held.set('odd', createHeldPiece(SOCKET, 'odd', true));
  held.set('plain', createHeldPiece(SOCKET, 'plain', true));
  assert.equal(heldStance(clips, attachments, held), null);
  held.set('blade', createHeldPiece(SOCKET, 'blade', true));
  assert.equal(heldStance(clips, attachments, held), sword);
});
