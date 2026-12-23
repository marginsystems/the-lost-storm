import type { ZoneAmbience } from '../../sim/content/types.ts';
import { DEFAULT_GRADE, DEFAULT_HAZE } from '../../sim/content/parse-look.ts';
import { allHold } from '../../sim/world/conditions.ts';
import { shoreBelongs } from '../../sim/world/shore-early.ts';
import type { World } from '../../sim/world/types.ts';
import { shoreEase } from '../render/shore-look.ts';

export const WAKE_VEIL: string = '#101925';

export const WAKE_AMBIENCE: ZoneAmbience = {
  background: '#2e3743',
  abyss: '#22272f',
  fogNear: 20,
  fogFar: 61,
  skyColor: '#8997ac',
  groundColor: '#66584f',
  skyIntensity: 1.45,
  keyColor: '#e7c6a4',
  keyIntensity: 1.1,
  grade: DEFAULT_GRADE,
  haze: { ...DEFAULT_HAZE, color: '#8997ac' },
};

export const WAKE_MIST = {
  ground: 0x3f444f,
  groundShade: 0x2a2f38,
  pale: 0x3f434b,
  mist: 0x465260,
  storm: 0x333e4b,
  deep: 0x19212b,
  ruin: 0x78808a,
  bank: 0x414c59,
  bankLit: 0x9aa6b5,
  crest: 0x9aabbf,
  mote: 0x8b95a3,
  hold: 3,
  fade: 5,
} as const;

export const WAKE_ARCH = {
  offsetX: -1.85,
  offsetZ: -1.95,
  scale: 0.58,
  turn: 0.75,
  nearHaze: 0.04,
  crest: 3.2,
  bury: 0.27,
  revealFrom: 0.2,
  revealIn: 0.8,
  leave: 42,
  fadeRate: 0.55,
} as const;

export function firstWake(world: World): boolean {
  const journal = world.zone.void?.encounters[0];
  return world.wake !== null && journal?.id === 'journal' && allHold(world, journal.when);
}

export function stormOver(world: World): number {
  return shoreBelongs(world) ? 1 : 0;
}

export function arrivalColour(world: World): string {
  return shoreBelongs(world) ? WAKE_VEIL : world.zone.ambience.background;
}

export function wakeAirAfter(elapsed: number): number {
  return 1 - shoreEase((elapsed - WAKE_MIST.hold) / WAKE_MIST.fade);
}

export function wakeArchLeft(away: number): boolean {
  return away > WAKE_ARCH.leave;
}

export function wakeArchAt(elapsed: number): number {
  return shoreEase((elapsed - WAKE_ARCH.revealFrom) / WAKE_ARCH.revealIn);
}
