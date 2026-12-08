import type { ZoneAmbience } from '../../sim/content/types.ts';
import { allHold } from '../../sim/world/conditions.ts';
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
};

export const WAKE_MIST = {
  ground: 0x4d5260,
  groundShade: 0x343944,
  pale: 0x63646a,
  mist: 0x6a7788,
  storm: 0x495869,
  deep: 0x26323f,
  ruin: 0x78808a,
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
  hold: 0.9,
  fadeRate: 1.15,
} as const;

export function firstWake(world: World): boolean {
  const journal = world.zone.void?.encounters[0];
  return world.wake !== null && journal?.id === 'journal' && allHold(world, journal.when);
}

export function wakeMistAfter(elapsed: number): number {
  return 1 - shoreEase((elapsed - WAKE_MIST.hold) / WAKE_MIST.fade);
}

export function wakeArchAt(elapsed: number): number {
  return shoreEase((elapsed - WAKE_ARCH.revealFrom) / WAKE_ARCH.revealIn);
}
