import type { FlaskDef } from '../../sim/content/flasks.ts';
import type { FlaskOffer } from '../../sim/world/flask-tiers.ts';
import { tieredFlask } from '../../sim/world/flask-tiers.ts';
import { flaskRestores } from '../../sim/world/flasks.ts';
import { goldShortText } from './gold-short.ts';
import { key, listText, t, tn } from '../../sim/text/translate.ts';

export type FlaskOfferState = FlaskOffer['kind'];

export interface FlaskOfferView {
  readonly state: FlaskOfferState;
  readonly name: string;
  readonly tier: string;
  readonly next: string;
  readonly need: string;
  readonly price: number | null;
}

const RESTORE_LINES: Readonly<Record<FlaskDef['resource'], string>> = { life: key('{amount} life over {time}'), mana: key('{amount} mana over {time}') };

function seconds(value: number): string {
  return t('{seconds} s', { seconds: Number(value.toFixed(1)) });
}

function restoreText(def: FlaskDef, maximum: number): string {
  return t(RESTORE_LINES[def.resource], { amount: Math.round(flaskRestores(def, maximum)), time: seconds(def.duration) });
}

function chargesText(now: FlaskDef, next: FlaskDef): string | null {
  const parts: string[] = [];
  if (next.maxCharges !== now.maxCharges) parts.push(tn('{count} charges', '{count} charges', next.maxCharges));
  if (next.chargesPerKill !== now.chargesPerKill) parts.push(tn('{count} a kill', '{count} a kill', next.chargesPerKill));
  return parts.length === 0 ? null : listText(parts);
}

function tierText(base: FlaskDef, tier: number): string {
  return tier === 0 ? tn('Base, {count} upgrades', 'Base, {count} upgrades', base.tiers.length) : t('Tier {tier} of {count}', { tier, count: base.tiers.length });
}

export function tierRose(before: number | null, now: number): boolean {
  return before !== null && now > before;
}

export function flaskOfferView(base: FlaskDef, offer: FlaskOffer, maximum: number, gold: number): FlaskOfferView {
  const now: FlaskDef = tieredFlask(base, offer.tier);
  const shared: Pick<FlaskOfferView, 'name' | 'tier' | 'state'> = { name: base.name, tier: tierText(base, offer.tier), state: offer.kind };
  if (offer.kind === 'top') return { ...shared, next: t('Restores {restore}', { restore: restoreText(now, maximum) }), need: t('Fully upgraded'), price: null };
  const next: FlaskDef = tieredFlask(base, offer.tier + 1);
  const restore: string = restoreText(next, maximum);
  const was: string = restoreText(now, maximum);
  const charges: string | null = chargesText(now, next);
  const line: string = charges === null ? t('Restores {restore} (now {was})', { restore, was }) : t('Restores {restore}, {charges} (now {was})', { restore, charges, was });
  return { ...shared, next: line, need: needText(offer, gold), price: offer.next.price };
}

function needText(offer: Exclude<FlaskOffer, { readonly kind: 'top' }>, gold: number): string {
  let need: string;
  switch (offer.kind) {
    case 'locked':
      need = t('Needs level {level}', { level: offer.next.level });
      break;
    case 'short':
      need = goldShortText(offer.next.price, gold);
      break;
    case 'ready':
      need = t('Upgrade ready');
      break;
  }
  return need;
}
