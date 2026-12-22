import type { SupporterTier } from '../backend/api.ts';
import { createCrestIcon } from './crest-icon.ts';

const BADGE_ICON_SIZE: number = 12;

export function supporterTierLabel(tier: SupporterTier): string {
  if (tier === 'warden') return 'Warden Patron';
  if (tier === 'stormkeeper') return 'Stormkeeper';
  return 'Wayfarer';
}

export function createSupporterBadge(tier: SupporterTier): HTMLSpanElement {
  const badge: HTMLSpanElement = document.createElement('span');
  badge.className = `supporter-badge tier-${tier}`;
  const label: HTMLSpanElement = document.createElement('span');
  label.textContent = supporterTierLabel(tier);
  badge.append(createCrestIcon(tier, BADGE_ICON_SIZE), label);
  return badge;
}

export function createSupporterMark(tier: SupporterTier): HTMLSpanElement {
  const mark: HTMLSpanElement = document.createElement('span');
  mark.className = `supporter-mark tier-${tier}`;
  mark.setAttribute('role', 'img');
  mark.setAttribute('aria-label', `${supporterTierLabel(tier)} supporter`);
  mark.append(createCrestIcon(tier, BADGE_ICON_SIZE));
  return mark;
}
