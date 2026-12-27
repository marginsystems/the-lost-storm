import { Color, MathUtils } from 'three';
import { DEGREES_TO_RADIANS, facingOf } from '../../sim/math.ts';
import type { AuraFront } from './aura-front.ts';
import { AURA_FRONT, createAuraFront } from './aura-front.ts';
import { bladeTint } from './blade-trail.ts';
import type { CastGather } from './cast-gather.ts';
import { createCastGather } from './cast-gather.ts';
import { glow, slashMesh } from './effect-shapes.ts';
import type { AddTransient } from './effects-transients.ts';
import type { GroundLight, GroundLightLook } from './ground-light.ts';
import { createGroundLight, flare, GROUND_LIGHT, held, spread } from './ground-light.ts';
import { floorUp } from './terrain-lift.ts';

export const STROKES = {
  slashTime: 0.2,
  slashHeight: 1.15,
  slashTilt: 0.22,
  slashGlow: 0.8,
  rakeClaws: [0.86, 1.08, 1.3],
  rakeArc: 115,
  ringGlow: 0.62,
  ringFill: 0.08,
  ringWidth: 0.11,
  ringMinWidth: 0.2,
  ringMaxWidth: 0.34,
  ringFillReach: 3,
  ringWobble: 0.08,
  waveWobble: 0.13,
  burstRadius: 2,
  waveRadius: 4,
  burst: { fill: 0.75, band: 0.3, width: 0.24, wobble: 0.3, hollow: 0.9, grain: 0.75 },
  markGlow: 0.55,
  markFill: 0.8,
  markBand: 0.4,
  markWidth: 0.35,
  markerSize: 0.75,
  markerFill: 0.8,
  markerBand: 0.45,
  markerWidth: 0.26,
  markerWobble: 0.18,
  markerHollow: 0.8,
  markerGrain: 0.4,
  markerClose: 0.55,
  markerGlow: 0.8,
  markerTime: 0.4,
} as const;

const MOVE_MARK: Color = new Color(0xb9c6d6);
const ATTACK_MARK: Color = new Color(0xd9705a);

const MARKER_LOOK: GroundLightLook = {
  fill: STROKES.markerFill,
  band: STROKES.markerBand,
  width: STROKES.markerSize * STROKES.markerWidth,
  wobble: STROKES.markerSize * STROKES.markerWobble,
  hollow: STROKES.markerHollow,
  grain: STROKES.markerGrain,
};

export interface Strokes {
  readonly slash: (x: number, z: number, direction: { readonly x: number; readonly z: number }, reach: number, arcDegrees: number, color: Color, mirrored: boolean, gilded?: boolean) => void;
  readonly front: (x: number, z: number, radius: number, color: Color) => void;
  readonly gather: (x: number, z: number, color: Color, duration: number) => void;
  readonly rake: (x: number, z: number, direction: { readonly x: number; readonly z: number }, reach: number, color: Color) => void;
  readonly ring: (x: number, z: number, radius: number, color: Color, duration: number) => void;
  readonly mark: (x: number, z: number, radius: number, color: Color, duration: number) => void;
  readonly clickMarker: (x: number, z: number, hostile: boolean) => void;
}

function easeOut(t: number): number {
  return 1 - (1 - t) * (1 - t) * (1 - t);
}

export function ringWidth(radius: number): number {
  return Math.min(STROKES.ringMaxWidth, Math.max(STROKES.ringMinWidth, radius * STROKES.ringWidth));
}

export function ringFill(radius: number): number {
  const wide: number = Math.max(1, radius / STROKES.ringFillReach);
  return STROKES.ringFill / (wide * wide);
}

export function burstLook(radius: number): GroundLightLook {
  const { burst } = STROKES;
  return { fill: burst.fill, band: burst.band, width: radius * burst.width, wobble: radius * burst.wobble, hollow: burst.hollow, grain: burst.grain };
}

export function ringLook(radius: number): GroundLightLook {
  const { burst } = STROKES;
  const wide: number = MathUtils.smoothstep(radius, STROKES.burstRadius, STROKES.waveRadius);
  return {
    fill: MathUtils.lerp(burst.fill, ringFill(radius), wide),
    band: MathUtils.lerp(burst.band, 1, wide),
    width: MathUtils.lerp(radius * burst.width, ringWidth(radius), wide),
    wobble: radius * MathUtils.lerp(burst.wobble, STROKES.waveWobble, wide),
    hollow: burst.hollow * (1 - wide),
    grain: burst.grain * (1 - wide),
  };
}

export function createStrokes(add: AddTransient): Strokes {
  const slash: Strokes['slash'] = (x: number, z: number, direction: { readonly x: number; readonly z: number }, reach: number, arcDegrees: number, color: Color, mirrored: boolean, gilded: boolean = false): void => {
    const steel: Color = glow(color, STROKES.slashGlow);
    if (gilded) bladeTint(steel, steel);
    const { mesh, progress, opacity } = slashMesh(arcDegrees * DEGREES_TO_RADIANS, reach, steel);
    mesh.position.set(x, floorUp(x, STROKES.slashHeight, z), z);
    mesh.rotation.set(0, facingOf(direction), mirrored ? -STROKES.slashTilt : STROKES.slashTilt, 'YXZ');
    mesh.scale.x = mirrored ? -1 : 1;
    add(
      mesh,
      STROKES.slashTime,
      (t: number): void => {
        progress.value = easeOut(t);
        opacity.value = 1 - t * t * t;
      },
      null,
    );
  };
  return {
    slash,
    front: (x: number, z: number, radius: number, color: Color): void => {
      const arms: AuraFront = createAuraFront(color, radius, Math.random() * Math.PI * 2);
      arms.place(x, floorUp(x, AURA_FRONT.height, z), z);
      for (const mesh of arms.meshes) add(mesh, AURA_FRONT.time, arms.pose, null);
    },
    gather: (x: number, z: number, color: Color, duration: number): void => {
      const arms: CastGather = createCastGather(color, Math.random() * Math.PI * 2);
      arms.place(x, floorUp(x, AURA_FRONT.height, z), z);
      for (const mesh of arms.meshes) add(mesh, duration, (t: number): void => arms.pose(t, duration), null);
    },
    rake: (x: number, z: number, direction: { readonly x: number; readonly z: number }, reach: number, color: Color): void => {
      for (const share of STROKES.rakeClaws) slash(x, z, direction, reach * share, STROKES.rakeArc, color, false);
    },
    ring: (x: number, z: number, radius: number, color: Color, duration: number): void => {
      const wave: GroundLight = createGroundLight(color, { kind: 'round', radius, inner: 0, arc: Math.PI * 2 }, ringLook(radius));
      wave.mesh.position.set(x, floorUp(x, GROUND_LIGHT.height + 0.04, z), z);
      add(
        wave.mesh,
        duration,
        (t: number): void => {
          wave.front(spread(t));
          wave.pose(STROKES.ringGlow * flare(t), t * duration);
        },
        null,
      );
    },
    mark: (x: number, z: number, radius: number, color: Color, duration: number): void => {
      const spot: GroundLight = createGroundLight(color, { kind: 'round', radius, inner: 0, arc: Math.PI * 2 }, { fill: STROKES.markFill, band: STROKES.markBand, width: radius * STROKES.markWidth, wobble: radius * STROKES.ringWobble });
      spot.mesh.position.set(x, floorUp(x, GROUND_LIGHT.height + 0.03, z), z);
      add(
        spot.mesh,
        duration,
        (t: number): void => {
          spot.pose(STROKES.markGlow * held(t), t * duration);
        },
        null,
      );
    },
    clickMarker: (x: number, z: number, hostile: boolean): void => {
      const marker: GroundLight = createGroundLight(hostile ? ATTACK_MARK : MOVE_MARK, { kind: 'round', radius: STROKES.markerSize, inner: 0, arc: Math.PI * 2 }, MARKER_LOOK);
      marker.mesh.position.set(x, floorUp(x, GROUND_LIGHT.height + 0.05, z), z);
      add(
        marker.mesh,
        STROKES.markerTime,
        (t: number): void => {
          marker.front(1 - STROKES.markerClose * spread(t));
          marker.pose(STROKES.markerGlow * flare(t), t * STROKES.markerTime);
        },
        null,
      );
    },
  };
}
