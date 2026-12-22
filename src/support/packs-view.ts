import type { SupporterTier } from '../backend/api.ts';
import { formatPackPrice } from '../backend/supporter-api.ts';
import type { SupporterPack } from '../backend/supporter-api.ts';
import { swapText } from '../armory/motion.ts';
import { createCrestIcon } from '../site/crest-icon.ts';
import { packActionLabel } from './pack-action.ts';
import type { PackAction } from './pack-action.ts';
import { el } from './dom.ts';

const CREST_SIZE: number = 18;

interface PackCard {
  readonly pack: SupporterPack;
  readonly element: HTMLElement;
  readonly button: HTMLButtonElement;
  readonly label: HTMLSpanElement;
}

export interface PacksView {
  readonly show: (packs: readonly SupporterPack[], actionOf: (tier: SupporterTier) => PackAction) => void;
}

function createPackCard(pack: SupporterPack, onPick: (pack: SupporterPack) => void): PackCard {
  const element: HTMLElement = el('article', `support-pack tier-${pack.id}`);
  const head: HTMLDivElement = el('div', 'support-pack-head');
  head.append(createCrestIcon(pack.id, CREST_SIZE), el('h2', '', pack.name), el('span', 'support-pack-price', formatPackPrice(pack.priceCents, pack.currency)));
  const perks: HTMLUListElement = el('ul', 'support-pack-perks');
  for (const perk of pack.perks) perks.append(el('li', '', perk));
  const button: HTMLButtonElement = el('button', pack.id === 'warden' ? 'support-btn' : 'support-btn quiet');
  button.type = 'button';
  const label: HTMLSpanElement = el('span', 'support-btn-label');
  button.append(label);
  button.addEventListener('click', (): void => onPick(pack));
  element.append(head, el('p', 'support-pack-summary', pack.summary), perks, button);
  return { pack, element, button, label };
}

export function createPacksView(host: HTMLElement, onPick: (pack: SupporterPack) => void): PacksView {
  let cards: readonly PackCard[] = [];
  let shown: string = '';
  return {
    show: (packs: readonly SupporterPack[], actionOf: (tier: SupporterTier) => PackAction): void => {
      const next: string = JSON.stringify(packs);
      if (next !== shown) {
        shown = next;
        cards = packs.map((pack: SupporterPack): PackCard => createPackCard(pack, onPick));
        host.replaceChildren(...cards.map((card: PackCard): HTMLElement => card.element));
      }
      for (const card of cards) {
        const action: PackAction = actionOf(card.pack.id);
        card.button.disabled = action !== 'open';
        card.button.dataset['action'] = action;
        swapText(card.label, packActionLabel(action, card.pack.name));
      }
    },
  };
}
