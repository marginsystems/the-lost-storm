import { Vector3 } from 'three';
import type { Matrix4 } from 'three';
import type { PropDef } from '../../sim/content/prop-types.ts';
import type { Glow, LobbySet, SetPiece, Skyline } from './lobby-sets.ts';
import { skylineWindows } from './lobby-skyline.ts';
import type { RingPoint } from './lobby-skyline.ts';

export const LOBBY_GLOWS = {
  window: { color: '#ffb766', slit: { size: 0.15, tall: 2.1, strength: 0.9 }, halo: { size: 0.95, tall: 1, strength: 0.09 } },
} as const;

export function lanternPoint(piece: SetPiece, props: ReadonlyMap<string, PropDef>, placed: (piece: SetPiece) => Matrix4): Vector3 | null {
  const light: PropDef['light'] = props.get(piece.prop)?.light ?? null;
  if (light === null || light.form !== 'flame' || light.reach <= 0) return null;
  return new Vector3(0, light.height, light.reach).applyMatrix4(placed(piece));
}

export function lanternGlows(set: Pick<LobbySet, 'pieces' | 'lantern'>, props: ReadonlyMap<string, PropDef>, placed: (piece: SetPiece) => Matrix4): readonly Glow[] {
  const { lantern } = set;
  if (lantern === null) return [];
  return set.pieces.flatMap((piece: SetPiece): Glow[] => {
    const at: Vector3 | null = lanternPoint(piece, props, placed);
    return at === null ? [] : [{ x: at.x, y: at.y, z: at.z, size: lantern.size, tall: 1, color: lantern.color, strength: lantern.strength }];
  });
}

type WindowPart = Pick<Glow, 'size' | 'tall' | 'strength'>;

function windowPart(point: RingPoint, part: WindowPart): Glow {
  return { x: point.x, y: point.y, z: point.z, size: part.size, tall: part.tall, color: LOBBY_GLOWS.window.color, strength: part.strength };
}

export function windowGlows(skylines: readonly Skyline[]): readonly Glow[] {
  const { slit, halo } = LOBBY_GLOWS.window;
  return skylines.flatMap((skyline: Skyline): Glow[] => skylineWindows(skyline).flatMap((point: RingPoint): Glow[] => [windowPart(point, slit), windowPart(point, halo)]));
}
