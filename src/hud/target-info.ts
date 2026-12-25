import type { MonsterElement } from '../../sim/content/combat-types.ts';
import type { DamageType, SkillDef } from '../../sim/content/types.ts';
import { key, t } from '../../sim/text/translate.ts';
import { globeReadout } from './globe-readout.ts';

const HEALTH = {
  full: 100,
  minimum: 1,
} as const;

export function lifePercent(life: number, maximum: number): number {
  if (life <= 0 || maximum <= 0) return 0;
  if (life >= maximum) return HEALTH.full;
  return Math.min(HEALTH.full - 1, Math.max(HEALTH.minimum, Math.round((life / maximum) * HEALTH.full)));
}

export function targetLifeReadout(life: number, maximum: number): string {
  const full: number = Math.round(maximum);
  const belowFull: number = Math.max(HEALTH.minimum, full - 1);
  return globeReadout(life < maximum ? Math.min(life, belowFull) : life, maximum);
}

const TYPES: Readonly<Record<DamageType, string>> = {
  physical: key('Physical'),
  fire: key('Fire'),
  frost: key('Frost'),
  storm: key('Storm'),
  shadow: key('Shadow'),
};

export interface BaseHit {
  readonly type: DamageType;
  readonly label: string;
  readonly range: string;
  readonly split: string;
}

type Attack = Pick<SkillDef['damage'], 'type' | 'weaponPercent' | 'flatMin' | 'flatMax'>;

export function baseHit(low: number, high: number, damage: Attack, element: MonsterElement | null): BaseHit | null {
  const max: number = high * damage.weaponPercent + damage.flatMax;
  if (max <= 0) return null;
  const min: number = Math.max(1, Math.round(low * damage.weaponPercent + damage.flatMin));
  const upper: number = Math.max(1, Math.round(max));
  const range: string = min === upper ? String(min) : t('{min}–{max}', { min, max: upper });
  if (element === null || element.share <= 0 || element.type === damage.type || element.share >= 1) {
    const type: DamageType = element !== null && element.share >= 1 ? element.type : damage.type;
    return { type, label: t(TYPES[type]), range, split: '' };
  }
  const share: number = Math.round(element.share * 100);
  const first: string = t(TYPES[damage.type]);
  const second: string = t(TYPES[element.type]);
  return {
    type: element.share > 0.5 ? element.type : damage.type,
    label: t('{first} + {second}', { first, second }),
    range,
    split: t('{base}% {first} · {share}% {second}', { base: 100 - share, first, share, second }),
  };
}
