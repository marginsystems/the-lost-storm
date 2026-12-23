import type { Timers } from '../backend/backend.ts';
import type { UiAction } from '../../sim/content/audio.ts';
import { GATE_MOTION } from './motion.ts';
import type { GateOrder } from './orders.ts';

export type GateSoundAction = Extract<UiAction, `gate_${string}`>;

export interface GateNote {
  readonly action: GateSoundAction;
  readonly at: number;
}

export interface GateSoundParts {
  readonly timers: Timers;
  readonly play: (action: GateSoundAction) => void;
}

export interface GateSound {
  follow(order: GateOrder): void;
}

const { ring, bars, strain, back } = GATE_MOTION;

const CLOSING = { shutAfter: 4 / back.swingRate, millisecondsPerSecond: 1000 } as const;

export const GATE_NOTES: Readonly<Record<'press' | 'part' | 'back', readonly GateNote[]>> = {
  press: [
    { action: 'gate_turn', at: ring.at },
    { action: 'gate_bar', at: bars.low + bars.takes },
    { action: 'gate_bar', at: bars.high + bars.takes },
    { action: 'gate_strain', at: strain.at },
  ],
  part: [{ action: 'gate_part', at: 0 }],
  back: [
    { action: 'gate_shut', at: back.swingAfter + CLOSING.shutAfter },
    { action: 'gate_bar', at: back.barsAfter + bars.takes },
    { action: 'gate_turn', at: back.ringAfter },
  ],
};

export function createGateSound(parts: GateSoundParts): GateSound {
  let waiting: readonly (() => void)[] = [];
  const hush = (): void => {
    for (const cancel of waiting) cancel();
    waiting = [];
  };
  const score = (notes: readonly GateNote[]): void => {
    hush();
    waiting = notes.map((note: GateNote): (() => void) => parts.timers.after(note.at * CLOSING.millisecondsPerSecond, (): void => parts.play(note.action)));
  };
  return {
    follow(order: GateOrder): void {
      switch (order.kind) {
        case 'press':
        case 'part':
        case 'back':
          score(GATE_NOTES[order.kind]);
          break;
        case 'rest':
          hush();
          break;
        case 'size':
        case 'attend':
        case 'load':
        case 'thin':
          break;
      }
    },
  };
}
