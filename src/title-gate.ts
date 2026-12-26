import type { Timers } from './backend/backend.ts';
import type { QualityName } from './mobile/quality.ts';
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
  firstFrameWithinMs: 420,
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
  readonly pending?: () => boolean;
  readonly stop?: () => void;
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
  left(clear?: boolean): void;
  returned(): void;
}

export const LOBBY_WAY: GateWay = { ending: 'lobby', colour: [0, 0, 0] };

interface GatePress {
  drawn: boolean;
}

function channel(colour: string, from: number): number {
  const read: number = Number.parseInt(colour.slice(from, from + 2), 16);
  return Number.isNaN(read) ? 0 : read / 255;
}

export function mistWay(colour: string): GateWay {
  return { ending: 'mist', colour: [channel(colour, 1), channel(colour, 3), channel(colour, 5)] };
}

export function createTitleGate(parts: TitleGateParts): TitleGate {
  let attention: GateAttention = { hovered: false, focused: false };
  let passing: GatePress | null = null;
  let backing: Promise<void> | null = null;
  const lean = (): void => parts.send({ kind: 'attend', held: attention.hovered || attention.focused });
  const settle = (): void => {
    if (passing === null) parts.mark('opening', false);
    parts.mark('misty', false);
    if (backing !== null) return;
    parts.mark('clear', false);
    parts.send({ kind: 'rest' });
    lean();
  };
  const close = async (show: () => void): Promise<void> => {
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
  };
  const open = async (press: GatePress, way: GateWay): Promise<void> => {
    if (!parts.live()) {
      if (parts.pending?.() !== true) return;
      const ready: boolean = await parts.heard('drawn', TITLE_GATE.firstFrameWithinMs);
      if (!ready && passing === press && parts.pending()) parts.stop?.();
      if (!ready || passing !== press || parts.left() || !parts.live()) return;
    }
    press.drawn = true;
    parts.send({ kind: 'press', ending: way.ending, colour: way.colour });
    if (!(await parts.heard('strained', TITLE_GATE.strainWithinMs)) && passing === press) {
      press.drawn = false;
      parts.stop?.();
    }
  };
  const passFor = (press: GatePress, way: GateWay): GatePass => {
    return {
      get drawn(): boolean {
        return press.drawn;
      },
      opened: open(press, way),
      async cross(through: () => void): Promise<void> {
        if (!press.drawn || !parts.live()) {
          press.drawn = false;
          through();
          return;
        }
        parts.mark('clear', true);
        if (way.ending === 'mist') parts.mark('misty', true);
        const passed: Promise<boolean> = parts.heard('passed', TITLE_GATE.passWithinMs);
        void parts.heard('passing', TITLE_GATE.passWithinMs).then(through);
        parts.send({ kind: 'part' });
        if (!(await passed) && passing === press) {
          press.drawn = false;
          parts.stop?.();
          parts.mark('clear', false);
          parts.mark('misty', false);
        }
      },
      async clear(): Promise<void> {
        if (!press.drawn) return;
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
      if (passing === null && !parts.left()) lean();
    },
    async through(go: (pass: GatePass) => Promise<void>, way: GateWay): Promise<void> {
      if (passing !== null) return;
      const press: GatePress = { drawn: false };
      passing = press;
      parts.mark('opening', true);
      try {
        if (backing !== null) {
          await backing;
          if (parts.left()) return;
        }
        await go(passFor(press, way));
      } finally {
        passing = null;
        if (!parts.left()) settle();
      }
    },
    async back(show: () => void): Promise<void> {
      backing = close(show);
      try {
        await backing;
      } finally {
        backing = null;
        parts.mark('clear', false);
        lean();
      }
    },
    returned(now: GateAttention): void {
      attention = now;
      settle();
    },
    moving: (): boolean => passing !== null || backing !== null,
  };
}

export function createGateStage(parts: GateStageParts): GateStage {
  let away: boolean = false;
  let cancel: (() => void) | null = null;
  const putAway = (): void => {
    cancel = null;
    away = true;
    parts.put(true);
  };
  return {
    left(clear: boolean = false): void {
      cancel?.();
      if (clear) putAway();
      else cancel = parts.timers.after(TITLE_GATE.awayMs, putAway);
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

export function animateGate(tier: QualityName, reducedMotion: boolean): boolean {
  return tier === 'desktop' && !reducedMotion;
}

export function mountTitleGate(root: HTMLElement, title: HTMLElement, enter: HTMLButtonElement, timers: Timers, tier: QualityName): MountedGate {
  const left = (): boolean => title.classList.contains(TITLE_GATE.goneClass);
  const host: GateHost = createGateHost({
    timers,
    show: (live: boolean): void => void root.classList.toggle(TITLE_GATE.liveClass, live),
    wire: (plate: GateWindowName, size: GateSize): GateWire | null => openGateWire(root, plate, size),
    size: (): GateSize & { readonly ratio: number } => ({ width: window.innerWidth, height: window.innerHeight, ratio: window.devicePixelRatio }),
  });
  const raise = (): void => {
    if (animateGate(tier, still())) host.start();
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
    pending: (): boolean => host.pending() && !still(),
    stop: (): void => host.stop(),
    send(order: GateOrder): void {
      host.send(order);
      sound.follow(order);
    },
    heard: (beat: GateBeat, withinMs: number): Promise<boolean> => host.heard(beat, withinMs),
    mark: (mark: GateMark, on: boolean): void => void title.classList.toggle(TITLE_GATE.marks[mark], on),
    async stand(): Promise<void> {
      stage.returned();
      raise();
      host.matchPlate();
      await host.heard('drawn', TITLE_GATE.standWithinMs);
    },
    left,
  });
  enter.addEventListener('pointerenter', (): void => gate.attend({ hovered: true }));
  enter.addEventListener('pointerleave', (): void => gate.attend({ hovered: false }));
  enter.addEventListener('focus', (): void => gate.attend({ focused: enter.matches(':focus-visible') }));
  enter.addEventListener('blur', (): void => gate.attend({ focused: false }));
  const resize = (): void => host.fit(gate.moving());
  window.addEventListener('resize', resize);
  watchRatio({ ratio: (): number => window.devicePixelRatio, query: (media: string): MediaQueryList => window.matchMedia(media) }, resize);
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
  const finish = (): void => {
    if (gate.moving()) return;
    if (left()) stage.left(title.classList.contains(TITLE_GATE.marks.clear));
    else if (host.matchPlate()) gate.attend({});
  };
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
        finish();
      }
    },
    async back(show: () => void): Promise<void> {
      try {
        await gate.back(show);
      } finally {
        finish();
      }
    },
  };
}
