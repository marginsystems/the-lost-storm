import type { Timers } from '../backend/backend.ts';
import type { GateView } from './frame.ts';
import { gateView } from './frame.ts';
import type { GateBeat, GateOrder } from './orders.ts';
import { readBeat } from './orders.ts';

export const GATE_HOST = {
  sharpest: 2,
  mostPixels: 7_400_000,
} as const;

export interface GateSize {
  readonly width: number;
  readonly height: number;
}

export interface GateWire {
  send(order: GateOrder): void;
  listen(heard: (said: unknown) => void, broke: () => void): void;
  close(): void;
}

export interface GateHostParts {
  readonly timers: Timers;
  readonly show: (live: boolean) => void;
  readonly wire: (plate: GateView['name'], size: GateSize) => GateWire | null;
  readonly size: () => GateSize & { readonly ratio: number };
}

export interface GateHost {
  start(): void;
  stop(): void;
  live(): boolean;
  pending(): boolean;
  send(order: GateOrder): void;
  heard(beat: GateBeat, withinMs: number): Promise<boolean>;
  fit(keepPlate?: boolean): void;
  matchPlate(): boolean;
  fill(share: number): void;
}

export function gatePixels(width: number, height: number, ratio: number): GateSize {
  const wanted: number = Math.min(GATE_HOST.sharpest, Math.max(1, ratio));
  const scale: number = Math.min(wanted, Math.sqrt(GATE_HOST.mostPixels / Math.max(1, width * height)));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

interface Running {
  readonly wire: GateWire;
  readonly plate: GateView['name'];
}

interface Wait {
  readonly beat: GateBeat;
  readonly done: (heard: boolean) => void;
}

function wireOf(launch: () => GateWire | null): GateWire | null {
  try {
    return launch();
  } catch {
    return null;
  }
}

export function createGateHost(parts: GateHostParts): GateHost {
  let running: Running | null = null;
  let drawn: boolean = false;
  let waits: readonly Wait[] = [];
  let filled: number = 0;
  let presented: boolean = false;
  const finish = (beat: GateBeat): void => {
    const ready: readonly Wait[] = waits.filter((wait: Wait): boolean => wait.beat === beat);
    waits = waits.filter((wait: Wait): boolean => wait.beat !== beat);
    ready.forEach((wait: Wait): void => wait.done(true));
  };
  const pixels = (): GateSize => {
    const { width, height, ratio } = parts.size();
    return gatePixels(width, height, ratio);
  };
  const plateNow = (): GateView['name'] => {
    const { width, height } = parts.size();
    return gateView(width, height).name;
  };
  const stop = (): void => {
    if (running === null) return;
    running.wire.close();
    running = null;
    drawn = false;
    parts.show(false);
    const left: readonly Wait[] = waits;
    waits = [];
    left.forEach((wait: Wait): void => wait.done(false));
  };
  const start = (): void => {
    if (running !== null) return;
    const plate: GateView['name'] = plateNow();
    const wire: GateWire | null = wireOf((): GateWire | null => parts.wire(plate, pixels()));
    if (wire === null) return;
    running = { wire, plate };
    wire.send({ kind: 'load', share: filled, restored: presented });
    wire.listen((said: unknown): void => {
      const beat: GateBeat | null = readBeat(said);
      if (beat === null || running?.wire !== wire) return;
      if (beat === 'failed') {
        stop();
        return;
      }
      if (beat === 'drawn') {
        drawn = true;
        presented = true;
        parts.show(true);
      }
      finish(beat);
    }, (): void => {
      if (running?.wire === wire) stop();
    });
  };
  const matchPlate = (): boolean => {
    if (running === null || plateNow() === running.plate) return false;
    stop();
    start();
    return true;
  };
  return {
    start,
    matchPlate,
    stop,
    live: (): boolean => drawn,
    pending: (): boolean => running !== null && !drawn,
    send(order: GateOrder): void {
      running?.wire.send(order);
    },
    heard(beat: GateBeat, withinMs: number): Promise<boolean> {
      if (running === null) return Promise.resolve(false);
      if (beat === 'drawn' && drawn) return Promise.resolve(true);
      return new Promise<boolean>((resolve: (heard: boolean) => void): void => {
        const cancel: () => void = parts.timers.after(withinMs, (): void => {
          waits = waits.filter((other: Wait): boolean => other !== wait);
          resolve(false);
        });
        const wait: Wait = {
          beat,
          done(heard: boolean): void {
            cancel();
            resolve(heard);
          },
        };
        waits = [...waits, wait];
      });
    },
    fill(share: number): void {
      filled = share;
      running?.wire.send({ kind: 'load', share });
    },
    fit(keepPlate: boolean = false): void {
      if (running === null || (!keepPlate && matchPlate())) return;
      running.wire.send({ kind: 'size', ...pixels() });
    },
  };
}
