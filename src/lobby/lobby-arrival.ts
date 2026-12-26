import { stepSpring } from './lobby-orbit.ts';
import type { Spring } from './lobby-orbit.ts';

export const LOBBY_ARRIVAL = {
  spring: { freq: 0.5, damping: 1 },
  across: 0.5,
  zoom: 0.58,
  centreUntil: 0.26,
  shaft: 0.44,
  carry: { freq: 0.62, damping: 1, across: 0.5, down: 0.02, zoom: 1.45 },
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
  carry(): void;
  settle(): void;
  readonly carried: number;
  step(dt: number, still: boolean): number;
}

export function arrivingFraming(framing: ArrivalFraming, share: number): ArrivalFraming {
  const across: number = Math.max(0, (share - LOBBY_ARRIVAL.centreUntil) / (1 - LOBBY_ARRIVAL.centreUntil));
  const slide: number = across * across * (3 - 2 * across);
  return {
    across: LOBBY_ARRIVAL.across + (framing.across - LOBBY_ARRIVAL.across) * slide,
    down: framing.down * share,
    zoom: framing.zoom * (LOBBY_ARRIVAL.zoom + (1 - LOBBY_ARRIVAL.zoom) * share),
  };
}

export function arrivalLight(share: number): number {
  const remaining: number = 1 - share;
  return LOBBY_ARRIVAL.shaft * remaining * remaining;
}

export function carriedFraming(framing: ArrivalFraming, share: number): ArrivalFraming {
  const { across, down, zoom } = LOBBY_ARRIVAL.carry;
  return {
    across: framing.across + (across - framing.across) * share,
    down: framing.down + (down - framing.down) * share,
    zoom: framing.zoom * (1 + (zoom - 1) * share),
  };
}

export function createLobbyArrival(): LobbyArrival {
  const leaving: Spring = { x: 0, v: 0 };
  let onward: boolean = false;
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
    carry(): void {
      onward = true;
    },
    settle(): void {
      onward = false;
      leaving.x = 0;
      leaving.v = 0;
    },
    get carried(): number {
      return leaving.x;
    },
    step(dt: number, still: boolean): number {
      if (onward && !still) stepSpring(leaving, 1, LOBBY_ARRIVAL.carry.freq, LOBBY_ARRIVAL.carry.damping, dt);
      if (still) {
        spring.x = 1;
        spring.v = 0;
        return 1;
      }
      return Math.min(1, Math.max(0, stepSpring(spring, target, LOBBY_ARRIVAL.spring.freq, LOBBY_ARRIVAL.spring.damping, dt)));
    },
  };
}
