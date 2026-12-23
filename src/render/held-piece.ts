import type { MeshStandardMaterial, Object3D, Quaternion } from 'three';
import { Group } from 'three';
import type { RigSocket } from '../../sim/content/types.ts';
import type { LoadedAttachment, RigClipSet, StanceClipSet } from './character-library.ts';
import { settledPiece, springTo, WEAR_FADE } from './wear-spring.ts';

export interface HeldPiece {
  readonly holder: Group;
  readonly id: string;
  readonly rest: Quaternion;
  readonly size: number;
  readonly materials: MeshStandardMaterial[];
  value: number;
  velocity: number;
  target: number;
}

const HANDS: ReadonlySet<string> = new Set<string>(['hand_l', 'hand_r']);
const DEGREES: number = Math.PI / 180;

export function createHeldPiece(socket: RigSocket, id: string, instant: boolean): HeldPiece {
  const holder: Group = new Group();
  holder.position.set(socket.position[0], socket.position[1], socket.position[2]);
  holder.rotation.set(socket.rotationDegrees[0] * DEGREES, socket.rotationDegrees[1] * DEGREES, socket.rotationDegrees[2] * DEGREES);
  const piece: HeldPiece = { holder, id, rest: holder.quaternion.clone(), size: socket.scale, materials: [], value: instant ? 1 : 0, velocity: 0, target: 1 };
  holder.visible = piece.value > 0;
  holder.scale.setScalar(socket.scale * piece.value);
  return piece;
}

export function stepHeldPiece(piece: HeldPiece, step: number): void {
  if (settledPiece(piece)) return;
  springTo(piece, step, WEAR_FADE.overshoot);
  piece.holder.visible = piece.value > 0;
  piece.holder.scale.setScalar(piece.size * piece.value);
}

export function reclaimHeldPiece(lettingGo: HeldPiece[], id: string): HeldPiece | undefined {
  const retiring: number = lettingGo.findIndex((piece: HeldPiece): boolean => piece.id === id);
  const returning: HeldPiece | undefined = lettingGo[retiring];
  if (returning !== undefined) lettingGo.splice(retiring, 1);
  return returning;
}

export function showHeldWeapon(pieces: Iterable<HeldPiece>, visible: boolean): void {
  for (const piece of pieces) {
    const weapon: Object3D | undefined = piece.holder.children[0];
    if (weapon !== undefined) weapon.visible = visible;
  }
}

export function heldIn(attachments: ReadonlyMap<string, LoadedAttachment>, held: ReadonlyMap<string, HeldPiece>, socket: string): boolean {
  return [...held.keys()].some((id: string): boolean => attachments.get(id)?.def.socket === socket);
}

export function inHands(attachments: ReadonlyMap<string, LoadedAttachment>, held: ReadonlyMap<string, HeldPiece>): Object3D[] {
  return [...held.values()].filter((piece: HeldPiece): boolean => HANDS.has(attachments.get(piece.id)?.def.socket ?? '')).map((piece: HeldPiece): Object3D => piece.holder);
}

export function heldStance(clips: RigClipSet, attachments: ReadonlyMap<string, LoadedAttachment>, held: ReadonlyMap<string, HeldPiece>): StanceClipSet | null {
  if (held.size === 0) return clips.unarmed;
  for (const id of held.keys()) {
    const named: string | null = attachments.get(id)?.def.stance ?? null;
    const found: StanceClipSet | undefined = named === null ? undefined : clips.stances.get(named);
    if (found !== undefined) return found;
  }
  return null;
}
