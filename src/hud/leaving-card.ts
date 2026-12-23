import { el } from './dom.ts';

export const LEAVING_CARD = {
  tip: 'tip',
  seen: '--seen',
  least: 0.12,
} as const;

export function seenShare(opacities: readonly string[]): number {
  return opacities.reduce((share: number, opacity: string): number => {
    const value: number = Number.parseFloat(opacity);
    return Number.isFinite(value) ? share * value : share;
  }, 1);
}

function seenOf(box: Element, card: Element): number {
  const tip: Element | null = card.classList.contains(LEAVING_CARD.tip) ? null : card.lastElementChild;
  const layers: readonly Element[] = tip === null ? [box, card] : [box, card, tip];
  return seenShare(layers.map((layer: Element): string => getComputedStyle(layer).opacity));
}

export function leaveCard(box: HTMLElement, card: Element | null, parent: HTMLElement, className: string): HTMLElement | null {
  if (card === null) return null;
  const seen: number = seenOf(box, card);
  if (seen < LEAVING_CARD.least) return null;
  const past: HTMLDivElement = el('div', className, parent);
  past.inert = true;
  past.style.setProperty(LEAVING_CARD.seen, seen.toFixed(3));
  if (getComputedStyle(past).animationName === 'none') {
    past.remove();
    return null;
  }
  past.append(card);
  past.addEventListener('animationend', (event: AnimationEvent): void => {
    if (event.target === past) past.remove();
  });
  return past;
}
