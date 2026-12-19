import type { Timers } from './backend/backend.ts';

export const TITLE_GATE = {
  passMs: 600,
  goneClass: 'gone',
  raisedClass: 'raised',
  paintedSelector: '.gate-half:first-child > i',
  stillQuery: '(prefers-reduced-motion: reduce)',
} as const;

export type GatePose = 'shut' | 'ajar' | 'open';

export interface GateAttention {
  readonly hovered: boolean;
  readonly focused: boolean;
}

export interface TitleGateParts {
  readonly show: (pose: GatePose) => void;
  readonly left: () => boolean;
  readonly still: () => boolean;
  readonly timers: Timers;
}

export interface TitleGate {
  attend(change: Partial<GateAttention>): void;
  through(go: () => Promise<void>): Promise<void>;
  returned(now: GateAttention): void;
}

export function restPose(attention: GateAttention): GatePose {
  return attention.hovered || attention.focused ? 'ajar' : 'shut';
}

export function imageUrls(backgroundImage: string): readonly string[] {
  return [...backgroundImage.matchAll(/url\("([^"]+)"\)/g)].flatMap((found: RegExpMatchArray): readonly string[] => (found[1] === undefined ? [] : [found[1]]));
}

export function createTitleGate(parts: TitleGateParts): TitleGate {
  let attention: GateAttention = { hovered: false, focused: false };
  let passing: boolean = false;
  const rest = (): void => parts.show(restPose(attention));
  return {
    attend(change: Partial<GateAttention>): void {
      attention = { ...attention, ...change };
      if (!passing && !parts.left()) rest();
    },
    async through(go: () => Promise<void>): Promise<void> {
      if (passing) return;
      passing = true;
      parts.show('open');
      try {
        if (!parts.still()) await new Promise<void>((resolve: () => void): void => void parts.timers.after(TITLE_GATE.passMs, resolve));
        await go();
      } finally {
        passing = false;
        if (!parts.left()) rest();
      }
    },
    returned(now: GateAttention): void {
      attention = now;
      rest();
    },
  };
}

async function raise(root: HTMLElement): Promise<void> {
  const painted: readonly Element[] = [...root.querySelectorAll(TITLE_GATE.paintedSelector)];
  const urls: readonly string[] = painted.flatMap((layer: Element): readonly string[] => imageUrls(getComputedStyle(layer).backgroundImage));
  await Promise.allSettled(
    urls.map((url: string): Promise<void> => {
      const image: HTMLImageElement = new Image();
      image.src = url;
      return image.decode();
    }),
  );
  root.classList.add(TITLE_GATE.raisedClass);
}

export function mountTitleGate(root: HTMLElement, title: HTMLElement, enter: HTMLButtonElement, timers: Timers): TitleGate {
  const left = (): boolean => title.classList.contains(TITLE_GATE.goneClass);
  const gate: TitleGate = createTitleGate({
    show: (pose: GatePose): void => void (root.dataset['pose'] = pose),
    left,
    still: (): boolean => window.matchMedia(TITLE_GATE.stillQuery).matches,
    timers,
  });
  enter.addEventListener('pointerenter', (): void => gate.attend({ hovered: true }));
  enter.addEventListener('pointerleave', (): void => gate.attend({ hovered: false }));
  enter.addEventListener('focus', (): void => gate.attend({ focused: enter.matches(':focus-visible') }));
  enter.addEventListener('blur', (): void => gate.attend({ focused: false }));
  let away: boolean = left();
  new MutationObserver((): void => {
    const now: boolean = left();
    if (away && !now) gate.returned({ hovered: enter.matches(':hover'), focused: enter.matches(':focus-visible') });
    away = now;
  }).observe(title, { attributes: true, attributeFilter: ['class'] });
  raise(root).catch((): void => undefined);
  return gate;
}
