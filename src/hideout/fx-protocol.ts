import type { Fields } from '../../sim/content/read.ts';
import { isFields } from '../../sim/content/read.ts';

export const HIDEOUT_FX_VERSION: number = 1;

export const HIDEOUT_FX_LIMITS: {
  readonly idChars: number;
  readonly skillChars: number;
  readonly animChars: number;
  readonly coordinate: number;
  readonly maxWindup: number;
  readonly maxRecovery: number;
  readonly minScale: number;
  readonly maxScale: number;
  readonly minRange: number;
  readonly maxRange: number;
  readonly minSpeed: number;
  readonly maxSpeed: number;
  readonly maxReach: number;
  readonly minDuration: number;
  readonly maxDuration: number;
  readonly precision: number;
} = {
  idChars: 64,
  skillChars: 64,
  animChars: 64,
  coordinate: 10_000,
  maxWindup: 3,
  maxRecovery: 3,
  minScale: 0.5,
  maxScale: 3,
  minRange: 0.5,
  maxRange: 60,
  minSpeed: 1,
  maxSpeed: 120,
  maxReach: 40,
  minDuration: 0.1,
  maxDuration: 60,
  precision: 100,
};

export type HideoutFxEndReason = 'interrupt' | 'channel' | 'travel';

export type HideoutFxResource = 'life' | 'mana';

export type HideoutFxPayload =
  | {
      readonly kind: 'skill_start';
      readonly skill: string;
      readonly anim?: string;
      readonly x: number;
      readonly z: number;
      readonly dirX: number;
      readonly dirZ: number;
      readonly windup: number;
      readonly recovery: number;
    }
  | {
      readonly kind: 'skill_impact';
      readonly skill: string;
      readonly x: number;
      readonly z: number;
      readonly dirX: number;
      readonly dirZ: number;
      readonly echo?: true;
      readonly areaScale?: number;
    }
  | { readonly kind: 'action_end'; readonly reason: HideoutFxEndReason; readonly skill?: string }
  | { readonly kind: 'blink'; readonly skill: string; readonly fromX: number; readonly fromZ: number; readonly toX: number; readonly toZ: number; readonly facing: number }
  | { readonly kind: 'beam'; readonly skill: string; readonly fromX: number; readonly fromZ: number; readonly toX: number; readonly toZ: number }
  | { readonly kind: 'chain'; readonly skill: string; readonly fromX: number; readonly fromZ: number; readonly toX: number; readonly toZ: number }
  | { readonly kind: 'projectile'; readonly skill: string; readonly fromX: number; readonly fromZ: number; readonly dirX: number; readonly dirZ: number; readonly range: number; readonly speed: number; readonly echo?: true }
  | { readonly kind: 'area'; readonly skill: string; readonly x: number; readonly z: number; readonly dirX: number; readonly dirZ: number; readonly reach: number; readonly duration: number; readonly radiusScale?: number }
  | { readonly kind: 'summon'; readonly skill: string; readonly lifetime?: number; readonly slot?: number; readonly x: number; readonly z: number }
  | { readonly kind: 'flask'; readonly resource: HideoutFxResource; readonly x: number; readonly z: number }
  | { readonly kind: 'level_up'; readonly x: number; readonly z: number }
  | { readonly kind: 'portal'; readonly x: number; readonly z: number };

export interface HideoutFxFrame {
  readonly type: 'hideout_fx';
  readonly from: string;
  readonly at: number;
  readonly fx: HideoutFxPayload;
}

const END_REASONS: readonly HideoutFxEndReason[] = ['interrupt', 'channel', 'travel'];

function shortText(value: unknown, limit: number): string | null {
  return typeof value === 'string' && value !== '' && value.length <= limit ? value : null;
}

function finite(value: unknown, limit: number): number | null {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
}

function bounded(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null;
}

function optionalScale(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  return bounded(value, HIDEOUT_FX_LIMITS.minScale, HIDEOUT_FX_LIMITS.maxScale);
}

function rounded(value: number): number {
  return Math.round(value * HIDEOUT_FX_LIMITS.precision) / HIDEOUT_FX_LIMITS.precision;
}

function clampedRounded(value: number, min: number, max: number): number {
  const safe: number = Number.isFinite(value) ? value : min;
  return rounded(Math.min(max, Math.max(min, safe)));
}

function readSkillStart(source: Fields): HideoutFxPayload | null {
  const skill: string | null = shortText(source['skill'], HIDEOUT_FX_LIMITS.skillChars);
  const rawAnim: unknown = source['anim'];
  const anim: string | null | undefined = rawAnim === undefined ? undefined : shortText(rawAnim, HIDEOUT_FX_LIMITS.animChars);
  const x: number | null = finite(source['x'], HIDEOUT_FX_LIMITS.coordinate);
  const z: number | null = finite(source['z'], HIDEOUT_FX_LIMITS.coordinate);
  const dirX: number | null = finite(source['dirX'], 2);
  const dirZ: number | null = finite(source['dirZ'], 2);
  const windup: number | null = bounded(source['windup'], 0, HIDEOUT_FX_LIMITS.maxWindup);
  const recovery: number | null = bounded(source['recovery'], 0, HIDEOUT_FX_LIMITS.maxRecovery);
  if (skill === null || anim === null || x === null || z === null || dirX === null || dirZ === null || windup === null || recovery === null) return null;
  return { kind: 'skill_start', skill, ...(anim === undefined ? {} : { anim }), x, z, dirX, dirZ, windup, recovery };
}

function readSkillImpact(source: Fields): HideoutFxPayload | null {
  const skill: string | null = shortText(source['skill'], HIDEOUT_FX_LIMITS.skillChars);
  const x: number | null = finite(source['x'], HIDEOUT_FX_LIMITS.coordinate);
  const z: number | null = finite(source['z'], HIDEOUT_FX_LIMITS.coordinate);
  const dirX: number | null = finite(source['dirX'], 2);
  const dirZ: number | null = finite(source['dirZ'], 2);
  const areaScale: number | null | undefined = optionalScale(source['areaScale']);
  if (skill === null || x === null || z === null || dirX === null || dirZ === null || areaScale === null) return null;
  if (source['echo'] !== undefined && source['echo'] !== true && source['echo'] !== false) return null;
  return { kind: 'skill_impact', skill, x, z, dirX, dirZ, ...(source['echo'] === true ? { echo: true } : {}), ...(areaScale === undefined ? {} : { areaScale }) };
}

function readActionEnd(source: Fields): HideoutFxPayload | null {
  const reason: HideoutFxEndReason | undefined = END_REASONS.find((known: HideoutFxEndReason): boolean => known === source['reason']);
  const rawSkill: unknown = source['skill'];
  const skill: string | null | undefined = rawSkill === undefined ? undefined : shortText(rawSkill, HIDEOUT_FX_LIMITS.skillChars);
  if (reason === undefined || skill === null) return null;
  return { kind: 'action_end', reason, ...(skill === undefined ? {} : { skill }) };
}

function readSegment(source: Fields, kind: 'beam' | 'chain'): HideoutFxPayload | null {
  const skill: string | null = shortText(source['skill'], HIDEOUT_FX_LIMITS.skillChars);
  const fromX: number | null = finite(source['fromX'], HIDEOUT_FX_LIMITS.coordinate);
  const fromZ: number | null = finite(source['fromZ'], HIDEOUT_FX_LIMITS.coordinate);
  const toX: number | null = finite(source['toX'], HIDEOUT_FX_LIMITS.coordinate);
  const toZ: number | null = finite(source['toZ'], HIDEOUT_FX_LIMITS.coordinate);
  if (skill === null || fromX === null || fromZ === null || toX === null || toZ === null) return null;
  return { kind, skill, fromX, fromZ, toX, toZ };
}

function readBlink(source: Fields): HideoutFxPayload | null {
  const skill: string | null = shortText(source['skill'], HIDEOUT_FX_LIMITS.skillChars);
  const fromX: number | null = finite(source['fromX'], HIDEOUT_FX_LIMITS.coordinate);
  const fromZ: number | null = finite(source['fromZ'], HIDEOUT_FX_LIMITS.coordinate);
  const toX: number | null = finite(source['toX'], HIDEOUT_FX_LIMITS.coordinate);
  const toZ: number | null = finite(source['toZ'], HIDEOUT_FX_LIMITS.coordinate);
  const facing: number | null = finite(source['facing'], HIDEOUT_FX_LIMITS.coordinate);
  if (skill === null || fromX === null || fromZ === null || toX === null || toZ === null || facing === null) return null;
  return { kind: 'blink', skill, fromX, fromZ, toX, toZ, facing: Math.atan2(Math.sin(facing), Math.cos(facing)) };
}

function readProjectile(source: Fields): HideoutFxPayload | null {
  const skill: string | null = shortText(source['skill'], HIDEOUT_FX_LIMITS.skillChars);
  const fromX: number | null = finite(source['fromX'], HIDEOUT_FX_LIMITS.coordinate);
  const fromZ: number | null = finite(source['fromZ'], HIDEOUT_FX_LIMITS.coordinate);
  const dirX: number | null = finite(source['dirX'], 2);
  const dirZ: number | null = finite(source['dirZ'], 2);
  const range: number | null = bounded(source['range'], HIDEOUT_FX_LIMITS.minRange, HIDEOUT_FX_LIMITS.maxRange);
  const speed: number | null = bounded(source['speed'], HIDEOUT_FX_LIMITS.minSpeed, HIDEOUT_FX_LIMITS.maxSpeed);
  if (skill === null || fromX === null || fromZ === null || dirX === null || dirZ === null || range === null || speed === null) return null;
  if (source['echo'] !== undefined && source['echo'] !== true && source['echo'] !== false) return null;
  return { kind: 'projectile', skill, fromX, fromZ, dirX, dirZ, range, speed, ...(source['echo'] === true ? { echo: true } : {}) };
}

function readArea(source: Fields): HideoutFxPayload | null {
  const skill: string | null = shortText(source['skill'], HIDEOUT_FX_LIMITS.skillChars);
  const x: number | null = finite(source['x'], HIDEOUT_FX_LIMITS.coordinate);
  const z: number | null = finite(source['z'], HIDEOUT_FX_LIMITS.coordinate);
  const dirX: number | null = finite(source['dirX'], 2);
  const dirZ: number | null = finite(source['dirZ'], 2);
  const reach: number | null = bounded(source['reach'], 0, HIDEOUT_FX_LIMITS.maxReach);
  const duration: number | null = bounded(source['duration'], HIDEOUT_FX_LIMITS.minDuration, HIDEOUT_FX_LIMITS.maxDuration);
  const radiusScale: number | null | undefined = optionalScale(source['radiusScale']);
  if (skill === null || x === null || z === null || dirX === null || dirZ === null || reach === null || duration === null || radiusScale === null) return null;
  return { kind: 'area', skill, x, z, dirX, dirZ, reach, duration, ...(radiusScale === undefined ? {} : { radiusScale }) };
}

export function readHideoutFxPayload(value: unknown): HideoutFxPayload | null {
  if (!isFields(value)) return null;
  switch (value['kind']) {
    case 'skill_start':
      return readSkillStart(value);
    case 'skill_impact':
      return readSkillImpact(value);
    case 'action_end':
      return readActionEnd(value);
    case 'blink':
      return readBlink(value);
    case 'beam':
      return readSegment(value, 'beam');
    case 'chain':
      return readSegment(value, 'chain');
    case 'projectile':
      return readProjectile(value);
    case 'area':
      return readArea(value);
    case 'summon': {
      const skill: string | null = shortText(value['skill'], HIDEOUT_FX_LIMITS.skillChars);
      const x: number | null = finite(value['x'], HIDEOUT_FX_LIMITS.coordinate);
      const z: number | null = finite(value['z'], HIDEOUT_FX_LIMITS.coordinate);
      const lifetime: number | null | undefined = value['lifetime'] === undefined ? undefined : bounded(value['lifetime'], HIDEOUT_FX_LIMITS.minDuration, HIDEOUT_FX_LIMITS.maxDuration);
      const slot: number | null | undefined = value['slot'] === undefined ? undefined : bounded(value['slot'], 0, 31);
      if (skill === null || x === null || z === null || lifetime === null || slot === null || (slot !== undefined && !Number.isInteger(slot))) return null;
      return { kind: 'summon', skill, x, z, ...(lifetime === undefined ? {} : { lifetime }), ...(slot === undefined ? {} : { slot }) };
    }
    case 'flask': {
      const resource: unknown = value['resource'];
      const x: number | null = finite(value['x'], HIDEOUT_FX_LIMITS.coordinate);
      const z: number | null = finite(value['z'], HIDEOUT_FX_LIMITS.coordinate);
      return (resource !== 'life' && resource !== 'mana') || x === null || z === null ? null : { kind: 'flask', resource, x, z };
    }
    case 'level_up':
    case 'portal': {
      const x: number | null = finite(value['x'], HIDEOUT_FX_LIMITS.coordinate);
      const z: number | null = finite(value['z'], HIDEOUT_FX_LIMITS.coordinate);
      return x === null || z === null ? null : { kind: value['kind'], x, z };
    }
    default:
      return null;
  }
}

export function readHideoutFxFrame(source: Fields): HideoutFxFrame | null {
  if (source['type'] !== 'hideout_fx') return null;
  const from: string | null = shortText(source['from'], HIDEOUT_FX_LIMITS.idChars);
  const at: unknown = source['at'];
  const fx: HideoutFxPayload | null = readHideoutFxPayload(source['fx']);
  if (from === null || typeof at !== 'number' || !Number.isSafeInteger(at) || at < 0 || fx === null) return null;
  return { type: 'hideout_fx', from, at, fx };
}

function roundedPayload(fx: HideoutFxPayload): HideoutFxPayload {
  const coord: number = HIDEOUT_FX_LIMITS.coordinate;
  switch (fx.kind) {
    case 'skill_start':
      return {
        kind: 'skill_start',
        skill: fx.skill,
        ...(fx.anim === undefined ? {} : { anim: fx.anim }),
        x: clampedRounded(fx.x, -coord, coord),
        z: clampedRounded(fx.z, -coord, coord),
        dirX: clampedRounded(fx.dirX, -2, 2),
        dirZ: clampedRounded(fx.dirZ, -2, 2),
        windup: clampedRounded(fx.windup, 0, HIDEOUT_FX_LIMITS.maxWindup),
        recovery: clampedRounded(fx.recovery, 0, HIDEOUT_FX_LIMITS.maxRecovery),
      };
    case 'skill_impact':
      return {
        kind: 'skill_impact',
        skill: fx.skill,
        x: clampedRounded(fx.x, -coord, coord),
        z: clampedRounded(fx.z, -coord, coord),
        dirX: clampedRounded(fx.dirX, -2, 2),
        dirZ: clampedRounded(fx.dirZ, -2, 2),
        ...(fx.echo === true ? { echo: true } : {}),
        ...(fx.areaScale === undefined ? {} : { areaScale: clampedRounded(fx.areaScale, HIDEOUT_FX_LIMITS.minScale, HIDEOUT_FX_LIMITS.maxScale) }),
      };
    case 'action_end':
      return fx;
    case 'blink':
      return {
        kind: 'blink',
        skill: fx.skill,
        fromX: clampedRounded(fx.fromX, -coord, coord),
        fromZ: clampedRounded(fx.fromZ, -coord, coord),
        toX: clampedRounded(fx.toX, -coord, coord),
        toZ: clampedRounded(fx.toZ, -coord, coord),
        facing: clampedRounded(fx.facing, -coord, coord),
      };
    case 'beam':
    case 'chain':
      return {
        kind: fx.kind,
        skill: fx.skill,
        fromX: clampedRounded(fx.fromX, -coord, coord),
        fromZ: clampedRounded(fx.fromZ, -coord, coord),
        toX: clampedRounded(fx.toX, -coord, coord),
        toZ: clampedRounded(fx.toZ, -coord, coord),
      };
    case 'projectile':
      return {
        kind: 'projectile',
        skill: fx.skill,
        fromX: clampedRounded(fx.fromX, -coord, coord),
        fromZ: clampedRounded(fx.fromZ, -coord, coord),
        dirX: clampedRounded(fx.dirX, -2, 2),
        dirZ: clampedRounded(fx.dirZ, -2, 2),
        range: clampedRounded(fx.range, HIDEOUT_FX_LIMITS.minRange, HIDEOUT_FX_LIMITS.maxRange),
        speed: clampedRounded(fx.speed, HIDEOUT_FX_LIMITS.minSpeed, HIDEOUT_FX_LIMITS.maxSpeed),
        ...(fx.echo === true ? { echo: true } : {}),
      };
    case 'area':
      return {
        kind: 'area',
        skill: fx.skill,
        x: clampedRounded(fx.x, -coord, coord),
        z: clampedRounded(fx.z, -coord, coord),
        dirX: clampedRounded(fx.dirX, -2, 2),
        dirZ: clampedRounded(fx.dirZ, -2, 2),
        reach: clampedRounded(fx.reach, 0, HIDEOUT_FX_LIMITS.maxReach),
        duration: clampedRounded(fx.duration, HIDEOUT_FX_LIMITS.minDuration, HIDEOUT_FX_LIMITS.maxDuration),
        ...(fx.radiusScale === undefined ? {} : { radiusScale: clampedRounded(fx.radiusScale, HIDEOUT_FX_LIMITS.minScale, HIDEOUT_FX_LIMITS.maxScale) }),
      };
    case 'summon':
      return { ...fx, x: clampedRounded(fx.x, -coord, coord), z: clampedRounded(fx.z, -coord, coord) };
    case 'flask':
      return { kind: 'flask', resource: fx.resource, x: clampedRounded(fx.x, -coord, coord), z: clampedRounded(fx.z, -coord, coord) };
    case 'level_up':
    case 'portal':
      return { kind: fx.kind, x: clampedRounded(fx.x, -coord, coord), z: clampedRounded(fx.z, -coord, coord) };
    default:
      return fx;
  }
}

export function hideoutFxFrame(fx: HideoutFxPayload, sentAt?: number): string {
  const sent: { readonly t?: number } = sentAt !== undefined && Number.isFinite(sentAt) && sentAt >= 0 ? { t: Math.round(sentAt) } : {};
  return JSON.stringify({ type: 'hideout_fx', fx: roundedPayload(fx), ...sent });
}
