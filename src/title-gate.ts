import type { Timers } from './backend/backend.ts';
import type { GateWindowName } from './title-gate/frame.ts';
import { createGateHost } from './title-gate/host.ts';
import type { GateHost, GateSize, GateWire } from './title-gate/host.ts';
import { createGateSound } from './title-gate/gate-sound.ts';
import type { GateSound, GateSoundAction } from './title-gate/gate-sound.ts';
import type { GateEnding } from './title-gate/motion.ts';
import type { GateBeat, GateColour, GateOrder } from './title-gate/orders.ts';
import { watchRatio } from './title-gate/screen-ratio.ts';
import { openGateWire } from './title-gate/wire.ts';

export const TITLE_GATE = {
  strainWithinMs: 2600,
  passWithinMs: 5200,
  clearWithinMs: 3600,
  turnWithinMs: 400,
  backWithinMs: 3400,
  standWithinMs: 2500,
  awayMs: 2000,
  goneClass: 'gone',
  awayClass: 'away',
  liveClass: 'live',
  marks: { opening: 'opening', clear: 'clear', misty: 'misty' },
  stillQuery: '(prefers-reduced-motion: reduce)',
} as const;

export type GateMark = keyof typeof TITLE_GATE.marks;

export interface GateAttention {
  readonly hovered: boolean;
  readonly focused: boolean;
}

export interface GateWay {
  readonly ending: GateEnding;
  readonly colour: GateColour;
}

export interface GatePass {
  readonly drawn: boolean;
  readonly opened: Promise<void>;
  cross(passing: () => void): Promise<void>;
  clear(): Promise<void>;
}

export interface TitleGateParts {
  readonly live: () => boolean;
  readonly send: (order: GateOrder) => void;
  readonly heard: (beat: GateBeat, withinMs: number) => Promise<boolean>;
  readonly mark: (mark: GateMark, on: boolean) => void;
  readonly stand: () => Promise<void>;
  readonly left: () => boolean;
}

export interface TitleGate {
  attend(change: Partial<GateAttention>): void;
  through(go: (pass: GatePass) => Promise<void>, way: GateWay): Promise<void>;
  back(show: () => void): Promise<void>;
  returned(now: GateAttention): void;
  moving(): boolean;
}

export interface MountedGate extends TitleGate {
  fill(share: number): void;
  voice(play: (action: GateSoundAction) => void): void;
}

export interface GateStageParts {
  readonly put: (away: boolean) => void;
  readonly timers: Timers;
}

export interface GateStage {
  left(): void;
  returned(): void;
}

export const LOBBY_WAY: GateWay = { ending: 'lobby', colour: [0, 0, 0] };

function channel(colour: string, from: number): number {
  const read: number = Number.parseInt(colour.slice(from, from + 2), 16);
  return Number.isNaN(read) ? 0 : read / 255;
}

export function mistWay(colour: string): GateWay {
  return { ending: 'mist', colour: [channel(colour, 1), channel(colour, 3), channel(colour, 5)] };
}

export function createTitleGate(parts: TitleGateParts): TitleGate {
  let attention: GateAttention = { hovered: false, focused: false };
  let passing: boolean = false;
  let backing: boolean = false;
  const lean = (): void => parts.send({ kind: 'attend', held: attention.hovered || attention.focused });
  const settle = (): void => {
    parts.mark('opening', false);
    parts.mark('misty', false);
    if (backing) return;
    parts.mark('clear', false);
    parts.send({ kind: 'rest' });
    lean();
  };
  const passFor = (way: GateWay): GatePass => {
    const drawn: boolean = parts.live();
    if (!drawn) {
      return {
        drawn,
        opened: Promise.resolve(),
        cross(through: () => void): Promise<void> {
          through();
          return Promise.resolve();
        },
        clear: (): Promise<void> => Promise.resolve(),
      };
    }
    parts.send({ kind: 'press', ending: way.ending, colour: way.colour });
    return {
      drawn,
      opened: parts.heard('strained', TITLE_GATE.strainWithinMs).then((): void => undefined),
      async cross(through: () => void): Promise<void> {
        parts.mark('clear', true);
        if (way.ending === 'mist') parts.mark('misty', true);
        const passed: Promise<boolean> = parts.heard('passed', TITLE_GATE.passWithinMs);
        void parts.heard('passing', TITLE_GATE.passWithinMs).then(through);
        parts.send({ kind: 'part' });
        await passed;
      },
      async clear(): Promise<void> {
        const cleared: Promise<boolean> = parts.heard('settled', TITLE_GATE.clearWithinMs);
        parts.send({ kind: 'thin' });
        await cleared;
        parts.mark('misty', false);
      },
    };
  };
  return {
    attend(change: Partial<GateAttention>): void {
      attention = { ...attention, ...change };
      if (!passing && !parts.left()) lean();
    },
    async through(go: (pass: GatePass) => Promise<void>, way: GateWay): Promise<void> {
      if (passing) return;
      passing = true;
      parts.mark('opening', true);
      try {
        await go(passFor(way));
      } finally {
        passing = false;
        if (!parts.left()) settle();
      }
    },
    async back(show: () => void): Promise<void> {
      backing = true;
      try {
        await parts.stand();
        if (!parts.live()) {
          show();
          return;
        }
        const turned: Promise<boolean> = parts.heard('turned', TITLE_GATE.turnWithinMs);
        parts.send({ kind: 'back' });
        parts.mark('clear', true);
        await turned;
        const settled: Promise<boolean> = parts.heard('settled', TITLE_GATE.backWithinMs);
        show();
        await settled;
      } finally {
        backing = false;
        parts.mark('clear', false);
        lean();
      }
    },
    returned(now: GateAttention): void {
      attention = now;
      settle();
    },
    moving: (): boolean => passing || backing,
  };
}

export function createGateStage(parts: GateStageParts): GateStage {
  let away: boolean = false;
  let cancel: (() => void) | null = null;
  return {
    left(): void {
      cancel?.();
      cancel = parts.timers.after(TITLE_GATE.awayMs, (): void => {
        cancel = null;
        away = true;
        parts.put(true);
      });
    },
    returned(): void {
      cancel?.();
      cancel = null;
      if (!away) return;
      away = false;
      parts.put(false);
    },
  };
}

function still(): boolean {
  return window.matchMedia(TITLE_GATE.stillQuery).matches;
}

export function mountTitleGate(root: HTMLElement, title: HTMLElement, enter: HTMLButtonElement, timers: Timers): MountedGate {
  const left = (): boolean => title.classList.contains(TITLE_GATE.goneClass);
  const host: GateHost = createGateHost({
    timers,
    show: (live: boolean): void => void root.classList.toggle(TITLE_GATE.liveClass, live),
    wire: (plate: GateWindowName, size: GateSize): GateWire | null => openGateWire(root, plate, size),
    size: (): GateSize & { readonly ratio: number } => ({ width: window.innerWidth, height: window.innerHeight, ratio: window.devicePixelRatio }),
  });
  const raise = (): void => {
    if (!still()) host.start();
  };
  const heard: { play: (action: GateSoundAction) => void } = { play: (): void => undefined };
  const sound: GateSound = createGateSound({ timers, play: (action: GateSoundAction): void => heard.play(action) });
  const stage: GateStage = createGateStage({
    put(away: boolean): void {
      root.classList.toggle(TITLE_GATE.awayClass, away);
      if (away) host.stop();
      else raise();
    },
    timers,
  });
  const gate: TitleGate = createTitleGate({
    live: (): boolean => host.live() && !still(),
    send(order: GateOrder): void {
      host.send(order);
      sound.follow(order);
    },
    heard: (beat: GateBeat, withinMs: number): Promise<boolean> => host.heard(beat, withinMs),
    mark: (mark: GateMark, on: boolean): void => void title.classList.toggle(TITLE_GATE.marks[mark], on),
    async stand(): Promise<void> {
      stage.returned();
      await host.heard('drawn', TITLE_GATE.standWithinMs);
    },
    left,
  });
  enter.addEventListener('pointerenter', (): void => gate.attend({ hovered: true }));
  enter.addEventListener('pointerleave', (): void => gate.attend({ hovered: false }));
  enter.addEventListener('focus', (): void => gate.attend({ focused: enter.matches(':focus-visible') }));
  enter.addEventListener('blur', (): void => gate.attend({ focused: false }));
  window.addEventListener('resize', (): void => host.fit());
  watchRatio({ ratio: (): number => window.devicePixelRatio, query: (media: string): MediaQueryList => window.matchMedia(media) }, (): void => host.fit());
  let gone: boolean = left();
  if (gone) stage.left();
  else raise();
  new MutationObserver((): void => {
    const now: boolean = left();
    if (now === gone) return;
    gone = now;
    if (now) {
      if (!gate.moving()) stage.left();
      return;
    }
    stage.returned();
    gate.returned({ hovered: enter.matches(':hover'), focused: enter.matches(':focus-visible') });
  }).observe(title, { attributes: true, attributeFilter: ['class'] });
  return {
    ...gate,
    fill: (share: number): void => host.fill(share),
    voice(play: (action: GateSoundAction) => void): void {
      heard.play = play;
    },
    async through(go: (pass: GatePass) => Promise<void>, way: GateWay): Promise<void> {
      try {
        await gate.through(go, way);
      } finally {
        if (left() && !gate.moving()) stage.left();
      }
    },
  };
}
