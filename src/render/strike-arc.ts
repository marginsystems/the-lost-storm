import type { StrikeClip } from './character-library.ts';
import { coilBias, easeInOut } from './motion-blend.ts';

export interface StrikeArc {
  readonly ready: number;
  readonly draw: number;
  readonly sink: number;
  readonly wrist: number;
  readonly drop: boolean;
}

export const STRIKE_ARC = {
  blend: 0.59,
  bias: -0.38,
  reverseBias: -0.98,
  combo: {
    rise: { blend: 0.9, bias: -0.52, lead: 0.92, release: 1.21, guard: 0.135 },
    reverse: { blend: 1, bias: -0.98, lead: 0.22, release: 'full', guard: 0.135 },
    finish: { blend: 1, bias: -0.48, lead: 0.48, release: 1, guard: 0 },
  },
  heaveBias: -0.98,
  heaveLead: 0.76,
  heaveFade: 1.2,
  boss: { start: 0.35, full: 1.1, transfer: 0.18, share: 0.25, heave: 0, sweep: 0.65, uncoil: 0.72, recover: 0.7 },
  minimum: 0.001,
  rise: { ready: 0.366, draw: -0.26, sink: 0.057, wrist: -0.16, drop: false },
  reverse: { ready: 0.328, draw: 0.29, sink: 0.041, wrist: 0.21, drop: false },
  finish: { ready: 0.69, draw: -0.15, sink: 0.079, wrist: -0.21, drop: true },
  heave: { ready: 1, draw: -0.065, sink: 0.136, wrist: -0.29, drop: true },
  sweep: { ready: 1, draw: 0.23, sink: 0.093, wrist: 0.22, drop: false },
  cut: { ready: 1, draw: -0.17, sink: 0.068, wrist: -0.14, drop: false },
} as const;

export function strikeArc(name: string): StrikeArc | null {
  switch (name) {
    case 'Sword_Combo_A': return STRIKE_ARC.rise;
    case 'Sword_Combo_B': return STRIKE_ARC.reverse;
    case 'Sword_Combo_C': return STRIKE_ARC.finish;
    case 'Sword_Slam':
    case 'Sword_Slam_Charged': return STRIKE_ARC.heave;
    case 'Sword_Sweep': return STRIKE_ARC.sweep;
    case 'Sword_Attack': return STRIKE_ARC.cut;
    default: return null;
  }
}

type ComboBeat = typeof STRIKE_ARC.combo[keyof typeof STRIKE_ARC.combo];

function comboBeat(arc: StrikeArc, animation?: string): ComboBeat | undefined {
  if (animation === 'attack' && arc === STRIKE_ARC.rise) return STRIKE_ARC.combo.rise;
  if (animation === 'attack_b' && arc === STRIKE_ARC.reverse) return STRIKE_ARC.combo.reverse;
  if (animation === 'attack_c' && arc === STRIKE_ARC.finish) return STRIKE_ARC.combo.finish;
  return undefined;
}

export interface StrikeTiming {
  readonly combo?: ComboBeat;
  readonly fade: number;
  readonly follow: number;
  readonly bias?: number;
  readonly heaveLead?: number;
}

export function enemyTiming(timing: StrikeTiming, clip: string, windup: number, armedBoss: boolean): StrikeTiming {
  const bias: number = coilBias(windup);
  const boss = STRIKE_ARC.boss;
  if (!armedBoss || windup <= boss.start) return { ...timing, bias };
  const fade: number = Math.max(timing.fade, Math.min(boss.transfer, windup * boss.share));
  const arc: StrikeArc | null = strikeArc(clip);
  const cadence: number = arc === STRIKE_ARC.heave ? boss.heave : arc === STRIKE_ARC.sweep ? boss.sweep : bias;
  const weight: number = easeInOut((windup - boss.start) / (boss.full - boss.start));
  return { fade, follow: timing.follow, bias: bias + (cadence - bias) * weight };
}

export function strikeTiming({ clip, impactTime }: StrikeClip, windup: number, recovery: number, tail: number, fade: number, heroAnimation?: string, fitted: boolean = false): StrikeTiming {
  const arc: StrikeArc | null = strikeArc(clip.name);
  const full: number = (clip.duration - impactTime) / (recovery + tail);
  if (heroAnimation === 'slam_millrace' && clip.name === 'Sword_Slam') return { fade: Math.min(windup, fade * STRIKE_ARC.heaveFade), follow: full, bias: STRIKE_ARC.heaveBias, heaveLead: STRIKE_ARC.heaveLead };
  if (arc === null || arc.ready >= 1 || clip.duration * arc.ready <= impactTime) return { fade, follow: full };
  const follow: number = (clip.duration * arc.ready - impactTime) / Math.max(STRIKE_ARC.minimum, recovery);
  const combo: ComboBeat | undefined = fitted ? comboBeat(arc, heroAnimation) : undefined;
  if (combo !== undefined) return {
    fade: Math.min(fade, windup * combo.blend),
    follow: combo.release === 'full' ? (clip.duration - impactTime) / (recovery + tail + combo.guard) : Math.min(full, follow * combo.release),
    bias: combo.bias,
    combo,
  };
  const reverse: boolean = heroAnimation === 'attack_b' && arc === STRIKE_ARC.reverse;
  return {
    fade: Math.min(fade, reverse ? windup : windup * STRIKE_ARC.blend),
    follow: Math.min(full, follow),
    bias: reverse ? STRIKE_ARC.reverseBias : STRIKE_ARC.bias,
  };
}
