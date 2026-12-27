import type { SpeechSample } from './voice-lines.ts';

export interface SpeechPose {
  readonly open: number;
  readonly round: number;
  readonly wide: number;
  readonly teeth: number;
  readonly press: number;
  readonly bite: number;
  readonly tongue: number;
}

export const STILL_LIPS: SpeechPose = { open: 0, round: 0, wide: 0, teeth: 0, press: 0, bite: 0, tongue: 0 };

interface Sound {
  readonly weight: number;
  readonly pose: SpeechPose;
}

const SOUNDS = {
  open: { weight: 1.36, pose: { ...STILL_LIPS, open: 0.96, wide: 0.26, teeth: 0.2 } },
  round: { weight: 1.32, pose: { ...STILL_LIPS, open: 0.79, round: 0.98 } },
  roundedStart: { weight: 0.54, pose: { ...STILL_LIPS, open: 0.46, round: 1 } },
  wide: { weight: 1.24, pose: { ...STILL_LIPS, open: 0.61, wide: 0.98, teeth: 0.68 } },
  teeth: { weight: 0.88, pose: { ...STILL_LIPS, open: 0.32, wide: 0.6, teeth: 1 } },
  hush: { weight: 0.78, pose: { ...STILL_LIPS, open: 0.36, round: 0.33, teeth: 0.8 } },
  closed: { weight: 1.05, pose: { ...STILL_LIPS, press: 1 } },
  light: { weight: 0.64, pose: { ...STILL_LIPS, open: 0.37, wide: 0.17, teeth: 0.35 } },
  space: { weight: 0.38, pose: STILL_LIPS },
  comma: { weight: 1.85, pose: STILL_LIPS },
  pause: { weight: 3.1, pose: STILL_LIPS },
} as const;

const TIMING = { msPerWeight: 79, readingShare: 0.84, seam: 0.24, accent: 0.17, consonantFloor: 0.48 } as const;
const MOTION = { press: 0.011, attack: 0.026, release: 0.037, lips: 0.023, clamp: 0.4 } as const;
const PAIR: ReadonlyMap<string, Sound> = new Map<string, Sound>([
  ['sh', SOUNDS.hush], ['ch', SOUNDS.hush], ['th', SOUNDS.hush], ['ph', SOUNDS.teeth],
  ['wh', SOUNDS.roundedStart], ['qu', SOUNDS.roundedStart], ['oo', SOUNDS.round], ['ou', SOUNDS.round],
  ['ow', SOUNDS.round], ['ee', SOUNDS.wide], ['ea', SOUNDS.wide], ['ie', SOUNDS.wide],
]);

interface Beat {
  readonly at: number;
  readonly sound: Sound;
}

export interface SpeechTrack {
  readonly beats: readonly Beat[];
  readonly weight: number;
  readonly duration: number;
}

function letter(value: string, offset: number): Sound {
  if (/[mbpмбпμπβ]/u.test(value)) return SOUNDS.closed;
  if (/[fvszфвсзцφσςζ]/u.test(value)) return SOUNDS.teeth;
  if (/[шщжч]/u.test(value)) return SOUNDS.hush;
  if (/[ouоуюωου]/u.test(value)) return SOUNDS.round;
  if (value === 'w') return SOUNDS.roundedStart;
  if (/[eiyеиыэειη]/u.test(value)) return SOUNDS.wide;
  if (/[aаяα]/u.test(value)) return SOUNDS.open;
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(value)) return offset % 2 === 0 ? SOUNDS.open : SOUNDS.wide;
  return SOUNDS.light;
}

export function speechTrack(text: string, readingMs: number): SpeechTrack {
  const beats: Beat[] = [];
  let weight = 0;
  const add = (sound: Sound): void => {
    beats.push({ at: weight, sound });
    weight += sound.weight;
  };
  const tokens = text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+|[.!?…！？。]+|[,;:—–、，]+|\s+/gu) ?? [];
  for (const token of tokens) {
    if (/^\s/u.test(token)) {
      if (beats.at(-1)?.sound.pose !== STILL_LIPS) add(SOUNDS.space);
    } else if (/^[.!?…！？。]/u.test(token)) add(SOUNDS.pause);
    else if (/^[,;:—–、，]/u.test(token)) add(SOUNDS.comma);
    else {
      const word = /^[a-z]{2,}[^aeiou]e$/u.test(token) ? token.slice(0, -1) : token;
      for (let i = 0; i < word.length; i += 1) {
        const pair = PAIR.get(word.slice(i, i + 2));
        const current = word.charAt(i);
        add(pair ?? letter(current, i));
        if (pair !== undefined || current === word.charAt(i + 1)) i += 1;
      }
    }
  }
  while (beats.at(-1)?.sound.pose === STILL_LIPS) weight = beats.pop()?.at ?? 0;
  return { beats, weight, duration: Math.min(readingMs * TIMING.readingShare, weight * TIMING.msPerWeight) };
}

function blend(a: number, b: number, ratio: number): number {
  return a + (b - a) * ratio;
}

export function speechPose(track: SpeechTrack, sample: SpeechSample): SpeechPose {
  if (track.weight <= 0 || sample.progress <= 0 || sample.progress >= 1 || sample.level <= 0) return STILL_LIPS;
  const at = track.weight * sample.progress;
  let start = 0;
  let end = track.beats.length;
  while (end - start > 1) {
    const mid = Math.floor((start + end) / 2);
    if ((track.beats[mid]?.at ?? 0) > at) end = mid;
    else start = mid;
  }
  const beat = track.beats[start];
  if (beat === undefined) return STILL_LIPS;
  const phase = (at - beat.at) / beat.sound.weight;
  const neighbor = track.beats[phase < 0.5 ? start - 1 : start + 1]?.sound.pose ?? STILL_LIPS;
  const shape = beat.sound.pose;
  const edge = Math.max(0, 1 - Math.min(phase, 1 - phase) / TIMING.seam);
  const ratio = edge * edge * (3 - 2 * edge) / 2;
  const level = Math.min(1, sample.level);
  const energy = Math.sqrt(level);
  const accent = 1 - TIMING.accent * (1 - Math.sin(Math.PI * phase));
  const clarity = TIMING.consonantFloor + (1 - TIMING.consonantFloor) * energy;
  return {
    open: blend(shape.open, neighbor.open, ratio) * level * accent,
    round: blend(shape.round, neighbor.round, ratio) * energy,
    wide: blend(shape.wide, neighbor.wide, ratio) * energy,
    teeth: blend(shape.teeth, neighbor.teeth, ratio) * clarity,
    press: blend(shape.press, neighbor.press, ratio) * clarity,
    bite: 0,
    tongue: 0,
  };
}

export function silentSpeech(track: SpeechTrack, elapsed: number): SpeechPose {
  return track.duration > 0 ? speechPose(track, { progress: elapsed / track.duration, level: 1 }) : STILL_LIPS;
}

export function easeSpeech(from: SpeechPose, goal: SpeechPose | null, dt: number): SpeechPose {
  if (goal === null || dt <= 0) return STILL_LIPS;
  const closing = goal.press > MOTION.clamp;
  const jaw = 1 - Math.exp(-dt / (closing ? MOTION.press : goal.open > from.open ? MOTION.attack : MOTION.release));
  const lips = 1 - Math.exp(-dt / (closing ? MOTION.press : MOTION.lips));
  return {
    open: blend(from.open, goal.open, jaw),
    round: blend(from.round, goal.round, lips),
    wide: blend(from.wide, goal.wide, lips),
    teeth: blend(from.teeth, goal.teeth, lips),
    press: blend(from.press, goal.press, lips),
    bite: blend(from.bite, goal.bite, lips),
    tongue: blend(from.tongue, goal.tongue, lips),
  };
}
