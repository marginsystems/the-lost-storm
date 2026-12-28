import type { Group, Mesh } from 'three';
import { Color } from 'three';
import type { SkillDef, VfxCue, VfxStyle } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import type { CastGather, GatherLook } from './cast-gather.ts';
import { CAST_GATHER, createCastGather, gatherScale, WAVE_GATHER } from './cast-gather.ts';
import type { GatherRing } from './gather-sparks.ts';
import { gatherSparks } from './gather-sparks.ts';
import type { GroundLight, GroundLightForm } from './ground-light.ts';
import { createGroundLight } from './ground-light.ts';
import type { Mote } from './hit-matter.ts';
import type { BurstOptions } from './particles.ts';
import type { Scatter } from './spark-spray.ts';
import type { Sweep, SweepKind } from './sweep-light.ts';
import { bladeOrClaw, createSweep } from './sweep-light.ts';
import { floorUp } from './terrain-lift.ts';

export const CUES = {
  handHeight: 1.45,
  handReach: 0.45,
  handMotes: 18,
  handRadius: 1.25,
  handAbove: { min: -0.5, max: 0.75 },
  handMoteSize: { min: 0.14, max: 0.28 },
  handLight: 6,
  handLightReach: 1.5,
  groundMotes: 9,
  groundMoteHeight: 0.3,
  groundAbove: { min: -0.15, max: 0 },
  groundMoteSize: { min: 0.08, max: 0.18 },
  shadeHeight: 0.055,
  sweepLift: 0.03,
  shadeDepth: 0.38,
  shadeTime: 0.32,
  shadeGrow: 1.15,
  whirlTime: 0.22,
  whirlSparks: 24,
  whirlHeight: 1.05,
  gustMotes: 26,
  releaseLight: 12,
  shadeSoft: 0.35,
  shadeWobble: 0.1,
  groundUnder: 1.1,
  groundUnderWobble: 0.3,
  whirlSparkMin: 0.14,
  whirlSparkMax: 0.28,
  galeSparks: 7,
  galeMotes: 2,
  blazeSparks: 20,
  blazeEmbers: 6,
  blazeSparkMin: 0.2,
  blazeSparkMax: 0.4,
  blazeLight: 1.8,
  blazeLightHeight: 1.1,
  blazeTime: 0.26,
} as const;

function round(radius: number): GroundLightForm {
  return { kind: 'round', radius, inner: 0, arc: Math.PI * 2 };
}

export type NovaLook = 'shockwave' | 'whirl' | 'gust' | 'ring' | 'gale' | 'blaze' | 'mend' | 'claw';

const NOVA_LOOK: Readonly<Record<VfxStyle, NovaLook>> = {
  slash: 'whirl',
  claw: 'claw',
  heave: 'whirl',
  shockwave: 'shockwave',
  storm: 'shockwave',
  brand: 'shockwave',
  wind: 'gust',
  mist: 'gust',
  bolt: 'ring',
  orb: 'ring',
  roll: 'ring',
  fork: 'ring',
  beam: 'ring',
  gap: 'ring',
  mend: 'mend',
  gale: 'gale',
  blaze: 'blaze',
  wave: 'gust',
  fire: 'shockwave',
  firebird: 'gust',
};

export function novaLook(style: VfxStyle): NovaLook {
  return NOVA_LOOK[style];
}

export function shadeOpacity(t: number): number {
  const rise: number = Math.min(1, t * 6);
  return CUES.shadeDepth * rise * (1 - t) * (1 - t);
}

export interface CueKit {
  readonly add: (object: Mesh | Group, duration: number, tick: (t: number) => void, owner: number | null) => void;
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly sparks: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly flashLight: (x: number, y: number, z: number, color: Color, intensity: number) => void;
  readonly gather: (x: number, y: number, z: number, color: Color, intensity: number, rise: number) => void;
  readonly ring: (x: number, z: number, radius: number, color: Color, duration: number) => void;
  readonly scatter: Scatter;
  readonly density: () => number;
}

export interface AbilityCues {
  windup(owner: number, pos: Vec2, direction: Vec2, skill: SkillDef, duration: number, color: Color): void;
  shade(x: number, z: number, radius: number): void;
  whirl(x: number, z: number, radius: number, color: Color): void;
  gust(x: number, z: number, radius: number, color: Color, light: number): void;
  gale(x: number, z: number, radius: number, color: Color): void;
  blaze(x: number, z: number, radius: number, color: Color): void;
}

const SHADE: Color = new Color(0x05070b);
const MIST: Color = new Color(0xdfe8f0);
const EMBER: Color = new Color(0xffc266);

export function createAbilityCues(kit: CueKit): AbilityCues {
  const shade = (x: number, z: number, radius: number): void => {
    const pool: GroundLight = createGroundLight(SHADE, round(radius), { fill: 1, band: 0, width: radius * CUES.shadeSoft, wobble: radius * CUES.shadeWobble }, 'shade');
    pool.mesh.position.set(x, floorUp(x, CUES.shadeHeight, z), z);
    kit.add(
      pool.mesh,
      CUES.shadeTime,
      (t: number): void => {
        pool.front(1 + (CUES.shadeGrow - 1) * t);
        pool.pose(shadeOpacity(t), t * CUES.shadeTime);
      },
      null,
    );
  };

  const sweep = (x: number, z: number, radius: number, color: Color, kind: SweepKind, duration: number): void => {
    const light: Sweep = createSweep(color, radius, Math.random() * Math.PI * 2, kind, duration);
    light.place(x, floorUp(x, CUES.shadeHeight + CUES.sweepLift, z), z);
    for (const mesh of light.meshes) kit.add(mesh, duration, light.pose, null);
  };

  const gatherIn = (ring: GatherRing, duration: number, color: Color): void => {
    const motes: readonly Mote[] = gatherSparks(ring, color, duration, kit.density(), Math.random);
    if (motes.length > 0) kit.scatter(ring.x, ring.z, motes);
  };

  const hand = (pos: Vec2, direction: Vec2, duration: number, color: Color): void => {
    const x: number = pos.x + direction.x * CUES.handReach;
    const z: number = pos.z + direction.z * CUES.handReach;
    gatherIn({ x, y: CUES.handHeight, z, count: CUES.handMotes, from: CUES.handRadius, to: 0, above: CUES.handAbove, size: CUES.handMoteSize }, duration, color);
    kit.gather(pos.x + direction.x * CUES.handLightReach, CUES.handHeight, pos.z + direction.z * CUES.handLightReach, color, CUES.handLight, duration);
  };

  const ground = (owner: number, pos: Vec2, duration: number, color: Color, toward: Vec2 | null): void => {
    const look: GatherLook = toward === null ? CAST_GATHER : WAVE_GATHER;
    const turn: number = Math.random() * Math.PI * 2;
    const gathered: CastGather = createCastGather(color, toward === null ? turn : Math.atan2(-toward.x, -toward.z), look);
    gathered.place(pos.x, floorUp(pos.x, CUES.shadeHeight + 0.02, pos.z), pos.z);
    const under: GroundLight = createGroundLight(SHADE, round(look.from * CUES.groundUnder), { fill: 1, band: 0, width: look.from * CUES.shadeSoft, wobble: CUES.groundUnderWobble }, 'shade');
    under.mesh.position.set(pos.x, floorUp(pos.x, CUES.shadeHeight, pos.z), pos.z);
    if (toward !== null) under.mesh.rotation.z = turn;
    for (const mesh of gathered.meshes) kit.add(mesh, duration, (t: number): void => gathered.pose(t, duration), owner);
    kit.add(
      under.mesh,
      duration,
      (t: number): void => {
        under.front(gatherScale(t, look) / look.from);
        under.pose(CUES.shadeDepth * 0.6 * t, t * duration);
      },
      owner,
    );
    gatherIn({ x: pos.x, y: CUES.groundMoteHeight, z: pos.z, count: CUES.groundMotes, from: look.from, to: look.to, above: CUES.groundAbove, size: CUES.groundMoteSize }, duration, color);
  };

  return {
    windup(owner: number, pos: Vec2, direction: Vec2, skill: SkillDef, duration: number, color: Color): void {
      if (duration <= 0) return;
      const cue: VfxCue = skill.vfx.cue;
      if (cue === 'hand') hand(pos, direction, duration, color);
      else if (cue === 'ground') ground(owner, pos, duration, color, skill.vfx.wave === null ? null : direction);
    },
    shade,
    whirl(x: number, z: number, radius: number, color: Color): void {
      shade(x, z, radius * 1.05);
      sweep(x, z, radius, color, bladeOrClaw(radius), CUES.whirlTime);
      for (let index: number = 0; index < CUES.whirlSparks; index += 1) {
        const angle: number = (index / CUES.whirlSparks) * Math.PI * 2;
        const reach: number = radius * (0.55 + Math.random() * 0.4);
        kit.sparks(x + Math.sin(angle) * reach, CUES.whirlHeight, z + Math.cos(angle) * reach, color, 1, { dirX: Math.cos(angle), dirZ: -Math.sin(angle), spread: 0.2, speed: { min: radius * 2.5, max: radius * 4 }, lift: { min: -0.3, max: 0.6 }, life: { min: 0.14, max: CUES.whirlTime + 0.06 }, size: { min: CUES.whirlSparkMin, max: CUES.whirlSparkMax }, gravity: 0, drag: 3, jitter: 0 });
      }
    },
    gale(x: number, z: number, radius: number, color: Color): void {
      const turn: number = Math.random() * Math.PI * 2;
      for (let index: number = 0; index < CUES.galeSparks; index += 1) {
        const angle: number = turn + (index / CUES.galeSparks) * Math.PI * 2;
        const reach: number = radius * (0.7 + Math.random() * 0.3);
        kit.sparks(x + Math.sin(angle) * reach, CUES.whirlHeight, z + Math.cos(angle) * reach, color, 1, { dirX: Math.cos(angle), dirZ: -Math.sin(angle), spread: 0.25, speed: { min: radius * 2, max: radius * 3.2 }, lift: { min: -0.2, max: 0.5 }, life: { min: 0.12, max: CUES.whirlTime }, size: { min: CUES.whirlSparkMin, max: CUES.whirlSparkMax }, gravity: 0, drag: 3, jitter: 0 });
      }
      for (let index: number = 0; index < CUES.galeMotes; index += 1) {
        const angle: number = turn + (index / CUES.galeMotes) * Math.PI * 2;
        kit.sparks(x + Math.sin(angle) * radius * 0.5, 0.35, z + Math.cos(angle) * radius * 0.5, MIST, 1, { dirX: Math.sin(angle), dirZ: Math.cos(angle), spread: 0.5, speed: { min: radius, max: radius * 1.8 }, lift: { min: 0.3, max: 1.4 }, life: { min: 0.25, max: 0.45 }, size: { min: 0.25, max: 0.5 }, gravity: -0.4, drag: 2.6 });
      }
    },
    blaze(x: number, z: number, radius: number, color: Color): void {
      const turn: number = Math.random() * Math.PI * 2;
      sweep(x, z, radius, color, 'fire', CUES.blazeTime);
      for (let index: number = 0; index < CUES.blazeSparks; index += 1) {
        const angle: number = turn + (index / CUES.blazeSparks) * Math.PI * 2;
        const reach: number = radius * (0.6 + Math.random() * 0.4);
        kit.sparks(x + Math.sin(angle) * reach, CUES.whirlHeight, z + Math.cos(angle) * reach, color, 1, { dirX: Math.cos(angle), dirZ: -Math.sin(angle), spread: 0.3, speed: { min: radius * 2.2, max: radius * 3.6 }, lift: { min: 0, max: 1.2 }, life: { min: 0.16, max: CUES.whirlTime + 0.12 }, size: { min: CUES.blazeSparkMin, max: CUES.blazeSparkMax }, gravity: -0.6, drag: 3, jitter: 0 });
      }
      for (let index: number = 0; index < CUES.blazeEmbers; index += 1) {
        const angle: number = turn + (index / CUES.blazeEmbers) * Math.PI * 2;
        const reach: number = radius * (0.35 + Math.random() * 0.5);
        kit.sparks(x + Math.sin(angle) * reach, 0.3, z + Math.cos(angle) * reach, EMBER, 1, { dirX: Math.cos(angle), dirZ: -Math.sin(angle), spread: 0.6, speed: { min: 0.4, max: 1.4 }, lift: { min: 1.4, max: 3.2 }, life: { min: 0.45, max: 0.85 }, size: { min: 0.08, max: 0.16 }, gravity: -0.8, drag: 1.6, jitter: 0.6 });
      }
      kit.flashLight(x, CUES.blazeLightHeight, z, color, CUES.blazeLight);
    },
    gust(x: number, z: number, radius: number, color: Color, light: number): void {
      shade(x, z, radius);
      kit.ring(x, z, radius, color, CUES.shadeTime);
      for (let index: number = 0; index < CUES.gustMotes; index += 1) {
        const angle: number = (index / CUES.gustMotes) * Math.PI * 2;
        const dirX: number = Math.sin(angle);
        const dirZ: number = Math.cos(angle);
        kit.spray(x + dirX * 0.6, 0.3, z + dirZ * 0.6, MIST, 1, { dirX, dirZ, spread: 0.3, speed: { min: radius * 2.2, max: radius * 3.4 }, lift: { min: 2, max: 7 }, life: { min: 0.22, max: 0.45 }, size: { min: 0.5, max: 1.1 }, gravity: 3, drag: 3.5 });
      }
      kit.flashLight(x, 2.4, z, color, CUES.releaseLight * light);
    },
  };
}
