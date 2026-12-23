import type { Group, IUniform, Mesh } from 'three';
import { Color } from 'three';
import type { SkillDef } from '../../sim/content/types.ts';
import type { EffectKit } from './effect-kit.ts';
import { glow, scorchMesh } from './effect-shapes.ts';
import { burstLook } from './effects-strokes.ts';
import type { GroundLight, GroundLightLook } from './ground-light.ts';
import { createGroundLight, flare, GROUND_LIGHT, spread } from './ground-light.ts';
import { hotCore } from './light-arms.ts';
import type { BurstOptions } from './particles.ts';
import { floorUp } from './terrain-lift.ts';

export const SHOCKWAVE = {
  waveTime: 0.42,
  scorchHeight: 0.1,
  waveStrength: 1.6,
  waveWidth: 0.048,
  waveFrom: 0.12,
  waveFull: 0.5,
  waveWobble: 0.2,
  waveGrain: 0.8,
  crestArms: 7,
  crestArc: 0.85,
  crestTaper: 0.95,
  crestPitch: -0.22,
  crestWidth: 0.03,
  crestGrain: 0.3,
  crestStrength: 1.4,
  crestHot: 0.6,
  crestFrom: 0.3,
  crestFull: 0.65,
  waveSeeds: 40,
  waveGlow: 0.95,
  waveLight: 46,
  scorchTime: 0.9,
  scorchSize: 0.8,
  slamPuffs: 10,
  slamOut: 0.45,
  waveFloor: 0.2,
  dustFloor: 0.4,
  patchWidth: 0.22,
  patchWobble: 0.16,
  patchHollow: 0.4,
  patchGrain: 0.75,
  patchStrength: 0.31,
  shadeGrow: 1.1,
  sprayRays: 20,
  strikeReach: 1.3,
  fireMinRadius: 0.25,
  firePuffs: 14,
  fireOut: 0.38,
  fireSmoke: 0.7,
  fireHot: 0xffd27a,
  fireSoot: 0xa84a18,
  charge: 0x2a63ff,
  chargeShare: 0.85,
  burstBelow: 4,
  burstShare: 0.36,
} as const;

const FIRE_HOT: Color = new Color(SHOCKWAVE.fireHot);
const FIRE_SOOT: Color = new Color(SHOCKWAVE.fireSoot);
const CHARGE: Color = new Color(SHOCKWAVE.charge);

export function charged(color: Color): Color {
  const most: number = Math.max(color.r, color.g, color.b);
  if (most <= 0) return color.clone();
  const pale: number = Math.min(color.r, color.g, color.b) / most;
  return color.clone().lerp(CHARGE, SHOCKWAVE.chargeShare * pale);
}

function risen(front: number, from: number, full: number): number {
  const along: number = Math.min(1, Math.max(0, (front - from) / (full - from)));
  return along * along * (3 - 2 * along);
}

export function crestShare(front: number): number {
  return risen(front, SHOCKWAVE.crestFrom, SHOCKWAVE.crestFull);
}

export function waveShare(front: number): number {
  return risen(front, SHOCKWAVE.waveFrom, SHOCKWAVE.waveFull);
}

export interface ShockwaveKit {
  readonly add: (object: Mesh | Group, duration: number, tick: (t: number) => void, owner: number | null) => void;
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly flashLight: (x: number, y: number, z: number, color: Color, intensity: number) => void;
  readonly shade: (x: number, z: number, radius: number) => void;
  readonly char: (x: number, z: number, radius: number) => void;
  readonly kit: EffectKit;
  readonly dust: Color;
}

export type Shockwave = (x: number, z: number, radius: number, color: Color, skill: SkillDef) => void;

export function createShockwave(deps: ShockwaveKit): Shockwave {
  const dustSlam = (x: number, z: number, radius: number): void => {
    for (let step: number = 0; step < SHOCKWAVE.slamPuffs; step += 1) {
      const angle: number = (step / SHOCKWAVE.slamPuffs) * Math.PI * 2 + Math.random() * 0.4;
      const dirX: number = Math.sin(angle);
      const dirZ: number = Math.cos(angle);
      const out: number = radius * SHOCKWAVE.slamOut;
      deps.spray(x + dirX * out, 0.15, z + dirZ * out, deps.dust, 1, { dirX, dirZ, spread: 0.5, speed: { min: radius * 0.4, max: radius * 0.9 }, lift: { min: 0.6, max: 1.8 }, life: { min: 0.3, max: 0.55 }, size: { min: 0.6, max: 1.2 }, gravity: 0.6, drag: 3, jitter: 0.4 });
    }
  };

  const fireSlam = (x: number, z: number, radius: number, color: Color, skill: SkillDef, light: number): void => {
    for (let step: number = 0; step < SHOCKWAVE.firePuffs; step += 1) {
      const angle: number = (step / SHOCKWAVE.firePuffs) * Math.PI * 2 + Math.random() * 0.4;
      const dirX: number = Math.sin(angle);
      const dirZ: number = Math.cos(angle);
      const out: number = radius * SHOCKWAVE.fireOut;
      deps.spray(x + dirX * out, 0.2, z + dirZ * out, step % 2 === 0 ? FIRE_HOT : color, 1, { dirX, dirZ, spread: 0.45, speed: { min: radius * 0.6, max: radius * 1.4 }, lift: { min: 1.8, max: 4.4 }, life: { min: 0.25, max: 0.55 }, size: { min: 0.24, max: 0.5 }, gravity: -1.6, drag: 2.2, jitter: 0.35 });
    }
    if (skill.vfx.impact !== null && light > 0) deps.kit.impact(x, z, color, skill.vfx.impact, light, 0);
  };

  const crest = (x: number, z: number, radius: number, color: Color, strength: number, seed: number): void => {
    const lit: GroundLight = createGroundLight(hotCore(color), { kind: 'round', radius, inner: 0, arc: SHOCKWAVE.crestArc }, { fill: 0, band: 1, width: radius * SHOCKWAVE.crestWidth, wobble: radius * SHOCKWAVE.waveWobble, grain: SHOCKWAVE.crestGrain, arms: SHOCKWAVE.crestArms, taper: SHOCKWAVE.crestTaper, pitch: SHOCKWAVE.crestPitch, fine: true, seed });
    lit.mesh.position.set(x, floorUp(x, GROUND_LIGHT.height + 0.05, z), z);
    lit.mesh.renderOrder += 1;
    deps.add(
      lit.mesh,
      SHOCKWAVE.waveTime,
      (t: number): void => {
        const front: number = spread(t);
        lit.front(front);
        lit.pose(strength * SHOCKWAVE.crestStrength * crestShare(front) * flare(t), t * SHOCKWAVE.waveTime);
      },
      null,
    );
  };

  return (x: number, z: number, radius: number, color: Color, skill: SkillDef): void => {
    const light: number = skill.vfx.light;
    const heft: number = SHOCKWAVE.dustFloor + (1 - SHOCKWAVE.dustFloor) * Math.min(1, light);
    const dustCount: number = light < 1 ? 1 : 2;
    const strength: number = SHOCKWAVE.waveStrength * (SHOCKWAVE.waveFloor + (1 - SHOCKWAVE.waveFloor) * Math.min(1, light));
    deps.shade(x, z, radius * SHOCKWAVE.shadeGrow);
    const lightning = skill.vfx.lightning;
    const fiery: boolean = lightning === null && (skill.vfx.style === 'fire' || skill.burn !== null) && radius >= SHOCKWAVE.fireMinRadius;
    const ring: boolean = lightning !== null || fiery;
    const seed: number = Math.random() * SHOCKWAVE.waveSeeds;
    const lit: Color = lightning === null ? color : charged(color);
    const tight: boolean = lightning !== null && radius < SHOCKWAVE.burstBelow;
    const open: number = tight ? SHOCKWAVE.burstShare : 1;
    const look: GroundLightLook = tight ? { ...burstLook(radius), seed } : ring ? { fill: 0, band: 1, width: radius * SHOCKWAVE.waveWidth, wobble: radius * SHOCKWAVE.waveWobble, grain: SHOCKWAVE.waveGrain, seed } : { fill: 1, band: 0, width: radius * SHOCKWAVE.patchWidth, wobble: radius * SHOCKWAVE.patchWobble, hollow: SHOCKWAVE.patchHollow, grain: SHOCKWAVE.patchGrain };
    const wave: GroundLight = createGroundLight(glow(lit, SHOCKWAVE.waveGlow), { kind: 'round', radius, inner: 0, arc: Math.PI * 2 }, look);
    wave.mesh.position.set(x, floorUp(x, GROUND_LIGHT.height + 0.05, z), z);
    deps.add(
      wave.mesh,
      SHOCKWAVE.waveTime,
      (t: number): void => {
        const front: number = ring ? spread(t) : 1;
        wave.front(front);
        wave.pose((ring ? strength * open * waveShare(front) : strength * SHOCKWAVE.patchStrength) * flare(t), t * SHOCKWAVE.waveTime);
      },
      null,
    );
    if (ring && !tight) crest(x, z, radius, lit, strength, seed);
    if (ring) deps.char(x, z, radius);
    const scorch = scorchMesh(lit);
    scorch.mesh.position.set(x, floorUp(x, SHOCKWAVE.scorchHeight, z), z);
    scorch.mesh.scale.setScalar(radius * SHOCKWAVE.scorchSize);
    deps.add(
      scorch.mesh,
      SHOCKWAVE.scorchTime,
      (t: number): void => {
        const fade: IUniform<unknown> | undefined = scorch.material.uniforms['uFade'];
        if (fade !== undefined) fade.value = 1 - t * t;
      },
      null,
    );
    if (lightning !== null) deps.kit.skyStrike(x, z, color, lightning, radius * SHOCKWAVE.strikeReach, skill.vfx.impact, light, 0);
    else if (fiery) fireSlam(x, z, radius, color, skill, light);
    else dustSlam(x, z, radius);
    const dustColor: Color = fiery ? FIRE_SOOT : deps.dust;
    const smoke: number = fiery ? SHOCKWAVE.fireSmoke : 1;
    for (let step: number = 0; step < SHOCKWAVE.sprayRays; step += 1) {
      const angle: number = (step / SHOCKWAVE.sprayRays) * Math.PI * 2 + Math.random() * 0.3;
      const dirX: number = Math.sin(angle);
      const dirZ: number = Math.cos(angle);
      deps.spray(x + dirX * 0.7, 0.25, z + dirZ * 0.7, color, 2, { dirX, dirZ, spread: 0.35, speed: { min: radius * 2.4, max: radius * 4.2 }, lift: { min: 0.3, max: 2.6 }, life: { min: 0.22, max: 0.5 }, size: { min: 0.22, max: 0.5 }, drag: 4.5 });
      deps.spray(x + dirX * 1.1, 0.2, z + dirZ * 1.1, dustColor, dustCount, { dirX, dirZ, spread: 0.6, speed: { min: radius * 0.9, max: radius * 1.7 }, lift: { min: 0.2, max: 1.4 }, life: { min: 0.35, max: 0.7 * heft }, size: { min: 1.6 * heft * smoke, max: 3.2 * heft * smoke }, gravity: fiery ? -0.5 : 0.4, drag: 2.6, jitter: 0.6 });
    }
    deps.spray(x, 0.4, z, color, 20, { speed: { min: 1, max: 5 }, lift: { min: 4, max: 12 }, life: { min: 0.25, max: 0.6 }, size: { min: 0.16, max: 0.36 } });
    deps.flashLight(x, 3, z, color, SHOCKWAVE.waveLight * light);
  };
}
