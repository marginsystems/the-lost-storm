import { stepSpring } from './lobby-orbit.ts';
import type { Spring } from './lobby-orbit.ts';

export const LOBBY_ARRIVAL = {
  spring: { freq: 0.5, damping: 1 },
  across: 0.5,
  zoom: 0.66,
} as const;

export interface ArrivalFraming {
  readonly across: number;
  readonly down: number;
  readonly zoom: number;
}

export interface LobbyArrival {
  wait(): void;
  approach(): void;
  withdraw(): void;
  step(dt: number, still: boolean): number;
}

export function arrivingFraming(framing: ArrivalFraming, share: number): ArrivalFraming {
  return {
    across: LOBBY_ARRIVAL.across + (framing.across - LOBBY_ARRIVAL.across) * share,
    down: framing.down * share,
    zoom: framing.zoom * (LOBBY_ARRIVAL.zoom + (1 - LOBBY_ARRIVAL.zoom) * share),
  };
}

export function createLobbyArrival(): LobbyArrival {
  const spring: Spring = { x: 1, v: 0 };
  let target: number = 1;
  return {
    wait(): void {
      spring.x = 0;
      spring.v = 0;
      target = 0;
    },
    approach(): void {
      target = 1;
    },
    withdraw(): void {
      target = 0;
    },
    step(dt: number, still: boolean): number {
      if (still) {
        spring.x = 1;
        spring.v = 0;
        return 1;
      }
      return Math.min(1, Math.max(0, stepSpring(spring, target, LOBBY_ARRIVAL.spring.freq, LOBBY_ARRIVAL.spring.damping, dt)));
    },
  };
}
