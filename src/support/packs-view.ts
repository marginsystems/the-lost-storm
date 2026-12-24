import type { SupporterTier } from '../backend/api.ts';
import { formatPackPrice } from '../backend/supporter-api.ts';
import type { SupporterPack, SupporterUpgradePrices } from '../backend/supporter-api.ts';
import { crossfade, swapText } from '../armory/motion.ts';
import { createCrestIcon } from '../site/crest-icon.ts';
import { packActionLabel, packPricing } from './pack-action.ts';
import type { PackAction, PackPricing } from './pack-action.ts';
import { el } from './dom.ts';

const CREST_SIZE: number = 18;

interface PackCard {
  readonly pack: SupporterPack;
  readonly element: HTMLElement;
  readonly price: HTMLSpanElement;
  readonly button: HTMLButtonElement;
  readonly label: HTMLSpanElement;
  priceKey: string;
}

export interface PacksView {
  readonly show: (packs: readonly SupporterPack[], actionOf: (tier: SupporterTier) => PackAction, upgradePrices?: SupporterUpgradePrices | null) => void;
}

function priceNode(pack: SupporterPack, pricing: PackPricing): HTMLSpanElement {
  const line: HTMLSpanElement = el('span', 'support-pack-price-line');
  if (pricing.upgrade) {
    line.append(
      el('s', 'support-pack-price-was', formatPackPrice(pricing.fullCents, pack.currency)),
      el('span', 'support-pack-price-due', formatPackPrice(pricing.dueCents, pack.currency)),
    );
    return line;
  }
  line.textContent = formatPackPrice(pricing.fullCents, pack.currency);
  return line;
}

function createPackCard(pack: SupporterPack, onPick: (pack: SupporterPack) => void): PackCard {
  const element: HTMLElement = el('article', `support-pack tier-${pack.id}`);
  const head: HTMLDivElement = el('div', 'support-pack-head');
  const price: HTMLSpanElement = el('span', 'support-pack-price');
  head.append(createCrestIcon(pack.id, CREST_SIZE), el('h2', '', pack.name), price);
  const perks: HTMLUListElement = el('ul', 'support-pack-perks');
  for (const perk of pack.perks) perks.append(el('li', '', perk));
  const button: HTMLButtonElement = el('button', pack.id === 'warden' ? 'support-btn' : 'support-btn quiet');
  button.type = 'button';
  const label: HTMLSpanElement = el('span', 'support-btn-label');
  button.append(label);
  button.addEventListener('click', (): void => onPick(pack));
  element.append(head, el('p', 'support-pack-summary', pack.summary), perks, button);
  return { pack, element, price, button, label, priceKey: '' };
}

export function createPacksView(host: HTMLElement, onPick: (pack: SupporterPack) => void): PacksView {
  let cards: readonly PackCard[] = [];
  let shown: string = '';
  return {
    show: (packs: readonly SupporterPack[], actionOf: (tier: SupporterTier) => PackAction, upgradePrices: SupporterUpgradePrices | null = null): void => {
      const next: string = JSON.stringify(packs);
      if (next !== shown) {
        shown = next;
        cards = packs.map((pack: SupporterPack): PackCard => createPackCard(pack, onPick));
        host.replaceChildren(...cards.map((card: PackCard): HTMLElement => card.element));
      }
      for (const card of cards) {
        const action: PackAction = actionOf(card.pack.id);
        const pricing: PackPricing = packPricing(card.pack, upgradePrices);
        const key: string = pricing.upgrade ? `up:${pricing.fullCents}:${pricing.dueCents}:${card.pack.currency}` : `full:${pricing.fullCents}:${card.pack.currency}`;
        if (key !== card.priceKey) {
          const initial: boolean = card.priceKey === '';
          card.priceKey = key;
          const node: HTMLSpanElement = priceNode(card.pack, pricing);
          if (initial) card.price.replaceChildren(node);
          else crossfade(card.price, node);
        }
        card.button.disabled = action !== 'open';
        card.button.dataset['action'] = action;
        const upgrade = pricing.upgrade ? { cents: pricing.dueCents, currency: card.pack.currency } : null;
        swapText(card.label, packActionLabel(action, card.pack.name, upgrade));
      }
    },
  };
}
