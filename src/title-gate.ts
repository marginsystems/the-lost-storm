import type { Timers } from './backend/backend.ts';
import { BOUNDED_WAIT, framesWithin } from './bounded-wait.ts';
import { createBrowserFrames } from './browser-timers.ts';

export const TITLE_GATE = {
  passMs: 600,
  crossMs: 760,
  backMs: 900,
  awayMs: 2000,
  styledFrames: 2,
  crossingClass: 'crossing',
  clearClass: 'clear',
  goneClass: 'gone',
  raisedClass: 'raised',
  awayClass: 'away',
  paintedSelector: '.gate-beyond, .gate-scene, .gate-leaf',
  stillQuery: '(prefers-reduced-motion: reduce)',
} as const;

export type GatePose = 'shut' | 'ajar' | 'open';

export interface GateAttention {
  readonly hovered: boolean;
  readonly focused: boolean;
}

export interface TitleGateParts {
  readonly show: (pose: GatePose) => void;
  readonly push: (through: boolean) => void;
  readonly clear: (clear: boolean) => void;
  readonly left: () => boolean;
  readonly still: () => boolean;
  readonly painted: () => boolean;
  readonly prepare: () => Promise<void>;
  readonly styled: () => Promise<void>;
  readonly timers: Timers;
}

export interface GatePass {
  readonly opened: Promise<void>;
  cross(): Promise<void>;
}

export interface TitleGate {
  attend(change: Partial<GateAttention>): void;
  through(go: (pass: GatePass) => Promise<void>): Promise<void>;
  back(show: () => void): Promise<void>;
  returned(now: GateAttention): void;
}

export interface GateStageParts {
  readonly put: (away: boolean) => void;
  readonly raise: () => void;
  readonly decode: () => Promise<void>;
  readonly stand: () => void;
  readonly timers: Timers;
}

export interface GateStage {
  left(): void;
  returned(): void;
  prepare(): Promise<void>;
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
  let backing: boolean = false;
  const after = (ms: number): Promise<void> => new Promise<void>((resolve: () => void): void => void parts.timers.after(ms, resolve));
  const rest = (): void => parts.show(restPose(attention));
  const settle = (): void => {
    parts.push(false);
    if (!backing) parts.clear(false);
    rest();
  };
  const moves = (): boolean => parts.painted() && !parts.still();
  const cross = async (): Promise<void> => {
    if (!moves()) return;
    parts.clear(true);
    parts.push(true);
    await after(TITLE_GATE.crossMs);
  };
  return {
    attend(change: Partial<GateAttention>): void {
      attention = { ...attention, ...change };
      if (!passing && !parts.left()) rest();
    },
    async through(go: (pass: GatePass) => Promise<void>): Promise<void> {
      if (passing) return;
      passing = true;
      parts.show('open');
      try {
        await go({ opened: parts.still() ? Promise.resolve() : after(TITLE_GATE.passMs), cross });
      } finally {
        passing = false;
        if (!parts.left()) settle();
      }
    },
    async back(show: () => void): Promise<void> {
      backing = true;
      try {
        await parts.prepare();
        if (moves()) {
          parts.show('open');
          parts.clear(true);
          parts.push(true);
          await parts.styled();
        }
        show();
        await after(TITLE_GATE.backMs);
      } finally {
        backing = false;
        parts.clear(false);
      }
    },
    returned(now: GateAttention): void {
      attention = now;
      settle();
    },
  };
}

export function createGateStage(parts: GateStageParts): GateStage {
  let away: boolean = false;
  let cancel: (() => void) | null = null;
  const stay = (): void => {
    cancel?.();
    cancel = null;
  };
  return {
    left(): void {
      stay();
      cancel = parts.timers.after(TITLE_GATE.awayMs, (): void => {
        cancel = null;
        away = true;
        parts.put(true);
      });
    },
    returned(): void {
      stay();
      if (!away) return;
      away = false;
      parts.put(false);
      parts.raise();
    },
    async prepare(): Promise<void> {
      stay();
      if (!away) return;
      await parts.decode();
      away = false;
      parts.put(false);
      parts.stand();
    },
  };
}

async function decodePictures(root: HTMLElement): Promise<boolean> {
  const painted: readonly Element[] = [...root.querySelectorAll(TITLE_GATE.paintedSelector)];
  const urls: readonly string[] = painted.flatMap((layer: Element): readonly string[] => {
    const style: CSSStyleDeclaration = getComputedStyle(layer);
    return imageUrls(style.backgroundImage).concat(imageUrls(style.maskImage));
  });
  const decoded: readonly PromiseSettledResult<void>[] = await Promise.allSettled(
    urls.map((url: string): Promise<void> => {
      const image: HTMLImageElement = new Image();
      image.src = url;
      return image.decode();
    }),
  );
  return decoded.every((one: PromiseSettledResult<void>): boolean => one.status === 'fulfilled');
}

export function mountTitleGate(root: HTMLElement, title: HTMLElement, enter: HTMLButtonElement, timers: Timers): TitleGate {
  const left = (): boolean => title.classList.contains(TITLE_GATE.goneClass);
  let painted: boolean = false;
  const decode = async (): Promise<void> => {
    painted = await decodePictures(root);
  };
  const stand = (): void => {
    if (!root.classList.contains(TITLE_GATE.awayClass)) root.classList.add(TITLE_GATE.raisedClass);
  };
  const lift = (): void => void decode().then(stand).catch((): void => undefined);
  const stage: GateStage = createGateStage({
    put: (away: boolean): void => {
      root.classList.toggle(TITLE_GATE.awayClass, away);
      if (away) root.classList.remove(TITLE_GATE.raisedClass);
    },
    raise: lift,
    decode,
    stand,
    timers,
  });
  const gate: TitleGate = createTitleGate({
    show: (pose: GatePose): void => void (root.dataset['pose'] = pose),
    push: (through: boolean): void => void title.classList.toggle(TITLE_GATE.crossingClass, through),
    clear: (clear: boolean): void => void title.classList.toggle(TITLE_GATE.clearClass, clear),
    painted: (): boolean => painted && root.classList.contains(TITLE_GATE.raisedClass),
    prepare: (): Promise<void> => stage.prepare(),
    styled: (): Promise<void> => framesWithin(createBrowserFrames(), timers, TITLE_GATE.styledFrames, BOUNDED_WAIT.frameMs),
    left,
    still: (): boolean => window.matchMedia(TITLE_GATE.stillQuery).matches,
    timers,
  });
  enter.addEventListener('pointerenter', (): void => gate.attend({ hovered: true }));
  enter.addEventListener('pointerleave', (): void => gate.attend({ hovered: false }));
  enter.addEventListener('focus', (): void => gate.attend({ focused: enter.matches(':focus-visible') }));
  enter.addEventListener('blur', (): void => gate.attend({ focused: false }));
  let gone: boolean = left();
  if (gone) stage.left();
  new MutationObserver((): void => {
    const now: boolean = left();
    if (now === gone) return;
    gone = now;
    if (now) {
      stage.left();
      return;
    }
    gate.returned({ hovered: enter.matches(':hover'), focused: enter.matches(':focus-visible') });
    stage.returned();
  }).observe(title, { attributes: true, attributeFilter: ['class'] });
  lift();
  return gate;
}
