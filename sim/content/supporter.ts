import type { Fields } from './read.ts';
import { choice, isFields } from './read.ts';

export const SUPPORTER_TIERS = ['wayfarer', 'stormkeeper', 'warden'] as const;
export type SupporterTier = (typeof SUPPORTER_TIERS)[number];

export interface SupporterMark {
  readonly tier: SupporterTier;
  readonly beta: boolean;
}

export const SUPPORTER_PERKS = {
  portal: 'stormkeeper',
  aura: 'warden',
  roll: 'wayfarer',
  gildedRoll: 'warden',
} as const satisfies Readonly<Record<string, SupporterTier>>;

export function parseSupporterTier(value: unknown): SupporterTier | null {
  return SUPPORTER_TIERS.find((tier: SupporterTier): boolean => tier === value) ?? null;
}

export function readSupporterMark(value: unknown): SupporterMark | null {
  if (!isFields(value)) return null;
  const tier: SupporterTier | null = parseSupporterTier(value['tier']);
  return tier === null ? null : { tier, beta: value['beta'] === true };
}

export function sameMark(one: SupporterMark | null, other: SupporterMark | null): boolean {
  return one?.tier === other?.tier && one?.beta === other?.beta;
}

export function tierReaches(tier: SupporterTier | null, needed: SupporterTier | null): boolean {
  if (needed === null) return true;
  return tier !== null && SUPPORTER_TIERS.indexOf(tier) >= SUPPORTER_TIERS.indexOf(needed);
}

export function readNeededTier(source: Fields, name: string, where: string): SupporterTier | null {
  return source[name] === undefined ? null : choice(source, name, SUPPORTER_TIERS, where);
}
