type Spring = 'interactive' | 'smooth';

const MOTION = { rise: 'translateY(6px)', leaving: 'leaving' } as const;

const calm: MediaQueryList = window.matchMedia('(prefers-reduced-motion: reduce)');

function spring(name: Spring): KeyframeAnimationOptions {
  const style: CSSStyleDeclaration = getComputedStyle(document.documentElement);
  const easing: string = style.getPropertyValue(`--spring-ios-${name}`).trim();
  const length: string = style.getPropertyValue(`--spring-ios-${name}-ms`).trim();
  const duration: number = Number.parseFloat(length) * (length.endsWith('ms') ? 1 : 1000);
  return {
    duration: calm.matches || !Number.isFinite(duration) ? 0 : duration,
    easing: CSS.supports('animation-timing-function', easing) ? easing : 'ease-out',
  };
}

function grow(host: HTMLElement, from: number): void {
  const to: number = host.offsetHeight;
  if (from === to) return;
  host.animate([{ height: `${from}px`, overflow: 'hidden' }, { height: `${to}px`, overflow: 'hidden' }], spring('smooth'));
}

export function reveal(element: HTMLElement): void {
  element.animate([{ opacity: 0, transform: MOTION.rise }, { opacity: 1, transform: 'none' }], spring('interactive'));
}

export function unfold(host: HTMLElement, change: () => void, from: number = host.offsetHeight): void {
  change();
  grow(host, from);
  for (const child of host.children) if (child instanceof HTMLElement) reveal(child);
}

export interface Fold {
  readonly opened: () => boolean;
  readonly open: (change: () => void) => void;
  readonly close: () => void;
}

export function createFold(host: HTMLElement): Fold {
  let closing: Animation | null = null;
  const opened = (): boolean => host.hidden === false && closing === null;
  return {
    opened,
    open: (change: () => void): void => {
      const from: number = host.offsetHeight;
      if (closing !== null) closing.cancel();
      closing = null;
      unfold(host, (): void => {
        host.hidden = false;
        change();
      }, from);
    },
    close: (): void => {
      if (!opened()) return;
      const motion: Animation = host.animate([{ height: `${host.offsetHeight}px`, opacity: 1, overflow: 'hidden' }, { height: '0px', opacity: 0, overflow: 'hidden' }], { ...spring('smooth'), fill: 'forwards' });
      closing = motion;
      motion.addEventListener('finish', (): void => {
        if (closing !== motion) return;
        host.hidden = true;
        closing = null;
        motion.cancel();
      });
    },
  };
}

export function swapText(host: HTMLElement, text: string): void {
  if (host.dataset['text'] === text) return;
  host.dataset['text'] = text;
  const line: HTMLSpanElement = document.createElement('span');
  line.textContent = text;
  crossfade(host, line);
}

export function crossfade(host: HTMLElement, next: HTMLElement): void {
  const from: number = host.offsetHeight;
  const old: HTMLElement | undefined = [...host.children].findLast((child: Element): child is HTMLElement => child instanceof HTMLElement && !child.classList.contains(MOTION.leaving));
  const top: number = old?.getBoundingClientRect().top ?? 0;
  host.append(next);
  host.scrollTop = 0;
  if (old !== undefined) {
    old.classList.add(MOTION.leaving);
    old.inert = true;
    old.style.top = `${top - host.getBoundingClientRect().top - host.clientTop}px`;
    old.animate([{ opacity: 1 }, { opacity: 0 }], { ...spring('interactive'), fill: 'forwards' }).addEventListener('finish', (): void => old.remove());
  }
  if (from > 0) grow(host, from);
  reveal(next);
}
