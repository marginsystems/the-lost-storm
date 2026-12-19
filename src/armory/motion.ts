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

export function unfold(host: HTMLElement, change: () => void): void {
  const from: number = host.offsetHeight;
  change();
  grow(host, from);
  for (const child of host.children) if (child instanceof HTMLElement) reveal(child);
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
