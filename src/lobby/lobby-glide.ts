import { el } from '../hud/dom.ts';

export const LOBBY_GLIDE = {
  heldClass: 'held',
  leastPixels: 0.5,
  labelClass: 'lobby-primary-label',
  leavingClass: 'leaving',
} as const;

export interface GlideBody {
  readonly classList: Pick<DOMTokenList, 'add' | 'remove'>;
  readonly style: Pick<CSSStyleDeclaration, 'transform'>;
  readonly scrollTop: number;
  readonly getBoundingClientRect: () => Pick<DOMRect, 'top'>;
}

export type Glide = (change: () => void, seen: boolean) => void;

function topOf(body: GlideBody): number {
  return body.getBoundingClientRect().top - body.scrollTop;
}

export function createGlide(body: GlideBody): Glide {
  let inside: boolean = false;
  return (change: () => void, seen: boolean): void => {
    if (!seen || inside) {
      change();
      return;
    }
    inside = true;
    const from: number = topOf(body);
    try {
      change();
    } finally {
      inside = false;
    }
    body.classList.add(LOBBY_GLIDE.heldClass);
    body.style.transform = '';
    const delta: number = from - topOf(body);
    if (Math.abs(delta) >= LOBBY_GLIDE.leastPixels) {
      body.style.transform = `translateY(${delta}px)`;
      body.getBoundingClientRect();
    }
    body.classList.remove(LOBBY_GLIDE.heldClass);
    body.style.transform = '';
  };
}

export type LabelSwap = (text: string, seen: boolean) => void;

export function createLabelSwap(host: HTMLElement, first: string): LabelSwap {
  host.textContent = '';
  const make = (text: string): HTMLSpanElement => {
    const made: HTMLSpanElement = el('span', LOBBY_GLIDE.labelClass, host);
    made.textContent = text;
    return made;
  };
  let current: HTMLSpanElement = make(first);
  return (text: string, seen: boolean): void => {
    if (current.textContent === text) return;
    if (!seen) {
      current.textContent = text;
      return;
    }
    const old: HTMLSpanElement = current;
    old.classList.add(LOBBY_GLIDE.leavingClass);
    old.setAttribute('aria-hidden', 'true');
    old.addEventListener('animationend', (): void => old.remove());
    current = make(text);
    current.classList.add('arriving');
  };
}
