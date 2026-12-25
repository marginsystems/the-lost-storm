import { Color } from 'three';
import type { ZoneAmbience } from '../../sim/content/types.ts';
import type { ZoneGrade, ZoneHaze } from '../../sim/content/ambience-types.ts';

export const SHORE_LIGHT = {
  from: -9,
  to: 2,
  fillSeconds: 1.6,
} as const;

function mixColor(from: string, to: string, t: number): string {
  return `#${new Color(from).lerp(new Color(to), t).getHexString()}`;
}

function mixNumber(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

export function shoreEase(depth: number): number {
  const t: number = Math.min(1, Math.max(0, depth));
  return t * t * (3 - 2 * t);
}

export function shoreReach(inland: number | null): number {
  return inland === null ? 0 : Math.min(1, Math.max(0, (inland - SHORE_LIGHT.from) / (SHORE_LIGHT.to - SHORE_LIGHT.from)));
}

export function shoreLight(inland: number | null): number {
  return shoreEase(shoreReach(inland));
}

export function fillReach(shown: number | null, wanted: number, dt: number): number {
  if (shown === null) return wanted;
  const most: number = Math.max(0, dt) / SHORE_LIGHT.fillSeconds;
  return shown + Math.min(most, Math.max(-most, wanted - shown));
}

export function blendGrade(from: ZoneGrade, to: ZoneGrade, t: number): ZoneGrade {
  return {
    exposure: mixNumber(from.exposure, to.exposure, t),
    contrast: mixNumber(from.contrast, to.contrast, t),
    saturation: mixNumber(from.saturation, to.saturation, t),
    warmSaturation: mixNumber(from.warmSaturation, to.warmSaturation, t),
    shadowTint: mixColor(from.shadowTint, to.shadowTint, t),
    shadowAmount: mixNumber(from.shadowAmount, to.shadowAmount, t),
    highlightTint: mixColor(from.highlightTint, to.highlightTint, t),
    highlightAmount: mixNumber(from.highlightAmount, to.highlightAmount, t),
    balance: mixNumber(from.balance, to.balance, t),
  };
}

export function blendHaze(from: ZoneHaze, to: ZoneHaze, t: number): ZoneHaze {
  return {
    color: mixColor(from.color, to.color, t),
    density: mixNumber(from.density, to.density, t),
    height: mixNumber(from.height, to.height, t),
    depth: mixNumber(from.depth, to.depth, t),
    glow: mixNumber(from.glow, to.glow, t),
    drift: mixNumber(from.drift, to.drift, t),
    scale: mixNumber(from.scale, to.scale, t),
    clear: mixNumber(from.clear, to.clear, t),
    lit: mixNumber(from.lit, to.lit, t),
  };
}

export function blendAmbience(from: ZoneAmbience, to: ZoneAmbience, t: number): ZoneAmbience {
  return {
    background: mixColor(from.background, to.background, t),
    abyss: mixColor(from.abyss, to.abyss, t),
    fogNear: mixNumber(from.fogNear, to.fogNear, t),
    fogFar: mixNumber(from.fogFar, to.fogFar, t),
    skyColor: mixColor(from.skyColor, to.skyColor, t),
    groundColor: mixColor(from.groundColor, to.groundColor, t),
    skyIntensity: mixNumber(from.skyIntensity, to.skyIntensity, t),
    keyColor: mixColor(from.keyColor, to.keyColor, t),
    keyIntensity: mixNumber(from.keyIntensity, to.keyIntensity, t),
    grade: blendGrade(from.grade, to.grade, t),
    haze: blendHaze(from.haze, to.haze, t),
  };
}
