import { stepSpring } from './lobby-orbit.ts';
import type { Spring } from './lobby-orbit.ts';

export const LOBBY_GATHER = {
  spring: { freq: 1.1, damping: 1 },
  most: 0.9,
  breath: 0.14,
  breathSeconds: 1.7,
  patienceSeconds: 14,
  gone: 0.001,
} as const;

export interface LobbyGather {
  step(dt: number, waiting: boolean, still: boolean): number;
}

export function createLobbyGather(): LobbyGather {
  const level: Spring = { x: 0, v: 0 };
  let waited: number = 0;
  return {
    step(dt: number, waiting: boolean, still: boolean): number {
      waited = waiting ? waited + dt : 0;
      const called: boolean = waiting && waited < LOBBY_GATHER.patienceSeconds;
      const ebb: number = still ? 0 : (LOBBY_GATHER.breath * (1 - Math.cos((waited / LOBBY_GATHER.breathSeconds) * 2 * Math.PI))) / 2;
      const goal: number = called ? LOBBY_GATHER.most - ebb : 0;
      return Math.min(1, Math.max(0, stepSpring(level, goal, LOBBY_GATHER.spring.freq, LOBBY_GATHER.spring.damping, dt)));
    },
  };
}

export interface Asked {
  readonly rig: string;
  readonly live?: boolean;
}

export function anotherAsked(asked: Asked | null, standingRig: string | null): boolean {
  if (asked === null || standingRig === null) return false;
  return asked.live !== true || asked.rig !== standingRig;
}
