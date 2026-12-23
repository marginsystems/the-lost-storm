import type { Group, IUniform } from 'three';
import { Vector4 } from 'three';
import type { PropDef } from '../../sim/content/prop-types.ts';
import type { GlimpsePiece, VoidGlimpse } from '../../sim/content/story-types.ts';
import type { Content } from '../../sim/content/types.ts';
import type { ReadonlyVec2, Vec2 } from '../../sim/math.ts';
import { shoreEase } from './shore-look.ts';
import type { ShorePlace } from './shore-place.ts';
import { toShore } from './shore-place.ts';

export const RUIN_TIDE = {
  sink: 0.4,
  clear: 0.1,
  most: 6,
  far: 9999,
  mistFrom: -24,
  mistTo: -13,
  dryFrom: -3,
  dryTo: -0.5,
  shownFull: 0.9,
} as const;

const RADIANS: number = Math.PI / 180;

export interface RuinFoot {
  readonly from: ReadonlyVec2;
  readonly to: ReadonlyVec2;
  readonly radius: number;
}

export interface SeaRuins {
  readonly at: IUniform<Vector4[]>;
  readonly wide: IUniform<number[]>;
  readonly shown: IUniform<number>;
}

export interface TideRuins {
  readonly group: Pick<Group, 'position' | 'rotation' | 'scale'>;
  readonly uniforms: { readonly uVeilShow: IUniform<number>; readonly uVeilSolid: IUniform<number>; readonly uVeilTide: IUniform<number> };
}

export interface RuinTide {
  step(ruins: TideRuins, place: ShorePlace | null, share: number): void;
}

interface Spread {
  readonly middle: number;
  readonly half: number;
}

export function createSeaRuins(): SeaRuins {
  const { most, far }: Readonly<Record<'most' | 'far', number>> = RUIN_TIDE;
  return {
    at: { value: Array.from({ length: most }, (): Vector4 => new Vector4(far, far, 0, 0)) },
    wide: { value: Array.from({ length: most }, (): number => 0) },
    shown: { value: 0 },
  };
}

function spreadAlong(outline: readonly ReadonlyVec2[], x: number, z: number): Spread {
  const reach: number[] = outline.map((point: ReadonlyVec2): number => point.x * x + point.z * z);
  const least: number = Math.min(...reach);
  const most: number = Math.max(...reach);
  return { middle: (least + most) / 2, half: (most - least) / 2 };
}

function longestTurn(outline: readonly ReadonlyVec2[]): number {
  const count: number = outline.length;
  const x: number = outline.reduce((sum: number, point: ReadonlyVec2): number => sum + point.x, 0) / count;
  const z: number = outline.reduce((sum: number, point: ReadonlyVec2): number => sum + point.z, 0) / count;
  let wide: number = 0;
  let deep: number = 0;
  let both: number = 0;
  for (const point of outline) {
    wide += (point.x - x) ** 2;
    deep += (point.z - z) ** 2;
    both += (point.x - x) * (point.z - z);
  }
  return Math.atan2(2 * both, wide - deep) / 2;
}

export function footOf(outline: readonly ReadonlyVec2[]): RuinFoot {
  const turn: number = longestTurn(outline);
  const x: number = Math.cos(turn);
  const z: number = Math.sin(turn);
  const along: Spread = spreadAlong(outline, x, z);
  const across: Spread = spreadAlong(outline, -z, x);
  const radius: number = Math.min(along.half, across.half);
  const reach: number = along.half - radius;
  const end = (side: number): ReadonlyVec2 => ({ x: x * (along.middle + side * reach) - z * across.middle, z: z * (along.middle + side * reach) + x * across.middle });
  return { from: end(-1), to: end(1), radius };
}

function placed(point: ReadonlyVec2, turn: number, scale: number, at: ReadonlyVec2): Vec2 {
  const x: number = point.x * scale;
  const z: number = point.z * scale;
  return { x: at.x + x * Math.cos(turn) + z * Math.sin(turn), z: at.z - x * Math.sin(turn) + z * Math.cos(turn) };
}

function movedFoot(foot: RuinFoot, turn: number, scale: number, at: ReadonlyVec2): RuinFoot {
  return { from: placed(foot.from, turn, scale, at), to: placed(foot.to, turn, scale, at), radius: foot.radius * scale };
}

export function ruinFeet(content: Content, glimpse: VoidGlimpse | null, groupScale: number): RuinFoot[] {
  const least: number = RUIN_TIDE.sink + RUIN_TIDE.clear;
  const found: RuinFoot[] = (glimpse?.pieces ?? []).flatMap((piece: GlimpsePiece): RuinFoot[] => {
    const def: PropDef | undefined = content.props.get(piece.prop);
    if (def === undefined || def.height * piece.scale * groupScale < least) return [];
    return def.footprints.map((outline: readonly ReadonlyVec2[]): RuinFoot => movedFoot(footOf(outline), piece.rotationDegrees * RADIANS, piece.scale, piece));
  });
  return found.slice(0, RUIN_TIDE.most);
}

export function tideAt(inland: number, share: number): number {
  const { mistFrom, mistTo, dryFrom, dryTo }: Readonly<Record<'mistFrom' | 'mistTo' | 'dryFrom' | 'dryTo', number>> = RUIN_TIDE;
  return shoreEase(share) * shoreEase((inland - mistFrom) / (mistTo - mistFrom)) * (1 - shoreEase((inland - dryFrom) / (dryTo - dryFrom)));
}

export function createRuinTide(feet: readonly RuinFoot[], sea: SeaRuins | null, floor: number): RuinTide {
  return {
    step(ruins: TideRuins, place: ShorePlace | null, share: number): void {
      const { position, rotation, scale } = ruins.group;
      const standing: number = ruins.uniforms.uVeilSolid.value * Math.min(1, ruins.uniforms.uVeilShow.value / RUIN_TIDE.shownFull);
      const tide: number = place === null || standing <= 0 ? 0 : tideAt(toShore(place, position).z, share);
      position.y = floor - RUIN_TIDE.sink * tide;
      ruins.uniforms.uVeilTide.value = tide;
      if (sea === null) return;
      sea.shown.value = tide * standing;
      if (place === null || tide <= 0) return;
      feet.forEach((foot: RuinFoot, index: number): void => {
        const stands: RuinFoot = movedFoot(foot, rotation.y, scale.x, position);
        const from: Vec2 = toShore(place, stands.from);
        const to: Vec2 = toShore(place, stands.to);
        sea.at.value[index]?.set((from.x + to.x) / 2, (from.z + to.z) / 2, (to.x - from.x) / 2, (to.z - from.z) / 2);
        sea.wide.value[index] = stands.radius;
      });
    },
  };
}
