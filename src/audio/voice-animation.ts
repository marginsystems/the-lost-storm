import raw from '../../data/voice-cues.json' with { type: 'json' };
import { fields, nonNegative, positive, text } from '../../sim/content/read.ts';
import { STILL_LIPS, type SpeechPose } from './speech-shapes.ts';
import type { RecordingTime } from './voice-lines.ts';

const SHAPES: ReadonlyMap<string, SpeechPose> = new Map<string, SpeechPose>([
  ['_', STILL_LIPS],
  ['b', { ...STILL_LIPS, press: 1 }],
  ['f', { ...STILL_LIPS, open: 0.24, wide: 0.33, teeth: 1, bite: 1 }],
  ['t', { ...STILL_LIPS, open: 0.37, wide: 0.34, teeth: 0.86, tongue: 1 }],
  ['s', { ...STILL_LIPS, open: 0.28, wide: 0.69, teeth: 0.94 }],
  ['h', { ...STILL_LIPS, open: 0.39, round: 0.56, teeth: 0.84 }],
  ['l', { ...STILL_LIPS, open: 0.48, wide: 0.3, teeth: 0.58, tongue: 0.78 }],
  ['n', { ...STILL_LIPS, open: 0.32, wide: 0.35, teeth: 0.52, tongue: 0.34 }],
  ['g', { ...STILL_LIPS, open: 0.39, wide: 0.12, teeth: 0.25 }],
  ['r', { ...STILL_LIPS, open: 0.45, round: 0.51, teeth: 0.26 }],
  ['u', { ...STILL_LIPS, open: 0.44, round: 1 }],
  ['o', { ...STILL_LIPS, open: 0.81, round: 0.93, teeth: 0.06 }],
  ['i', { ...STILL_LIPS, open: 0.44, wide: 0.99, teeth: 0.77 }],
  ['e', { ...STILL_LIPS, open: 0.64, wide: 0.77, teeth: 0.58 }],
  ['a', { ...STILL_LIPS, open: 0.98, wide: 0.39, teeth: 0.34, tongue: 0.18 }],
  ['x', { ...STILL_LIPS, open: 0.66, wide: 0.19, teeth: 0.28 }],
]);

const TIMING = {
  frameMs: 10, toleranceMs: 50, durationToleranceMs: 75, paddingMs: 18,
  easeMs: 34, pressMs: 11, pauseMs: 24, anticipationMs: 10, jawFloor: 0.47, softness: 0.68,
} as const;
const LINES = fields(raw, 'voice cues');

interface MouthCue {
  readonly start: number;
  readonly span: number;
  readonly pose: SpeechPose;
}

export interface Recording {
  readonly version: string;
  readonly duration: number;
  readonly lead: number;
  readonly cues: readonly MouthCue[];
}

export function parseRecording(source: unknown, id: string): Recording {
  const line = fields(source, id);
  const version = text(line, 'version', id);
  if (!/^[a-f0-9]{10}$/u.test(version)) throw new Error(`Invalid recording version for ${id}`);
  const duration = positive(line, 'ms', id);
  const lead = nonNegative(line, 'lead', id);
  const track = text(line, 'cues', id);
  const cues: MouthCue[] = [];
  let start = 0;
  let consumed = 0;
  for (const match of track.matchAll(/([a-z_])([1-9]\d*)/gu)) {
    const pose = SHAPES.get(match[1] ?? '');
    if (pose === undefined) throw new Error(`Invalid mouth shape for ${id}`);
    const span = Number(match[2]) * TIMING.frameMs;
    cues.push({ start, span, pose });
    start += span;
    consumed += match[0].length;
  }
  if (lead >= duration || !cues.some((cue: MouthCue): boolean => cue.pose !== STILL_LIPS) || consumed !== track.length || Math.abs(start - duration) > TIMING.toleranceMs) throw new Error(`Invalid timing for ${id}`);
  return { version, duration, lead, cues };
}

export function recordingOf(id: string): Recording | null {
  return Object.hasOwn(LINES, id) ? parseRecording(LINES[id], id) : null;
}

function interpolate(a: number, b: number, ratio: number): number {
  return a + (b - a) * ratio;
}

function atTime(recording: Recording, time: number, level: number): SpeechPose {
  const cues = recording.cues;
  let from = 0;
  let to = cues.length;
  while (to - from > 1) {
    const index = Math.floor((from + to) / 2);
    if ((cues[index]?.start ?? 0) > time) to = index;
    else from = index;
  }
  const cue = cues[from];
  if (cue === undefined || time < 0 || time >= cue.start + cue.span) return STILL_LIPS;
  const local = time - cue.start;
  const near = cues[from + (local < cue.span / 2 ? -1 : 1)];
  const a = cue.pose;
  const b = near?.pose ?? STILL_LIPS;
  const duration = a.press + b.press > 0 ? TIMING.pressMs : a === STILL_LIPS || b === STILL_LIPS ? TIMING.pauseMs : TIMING.easeMs;
  const width = Math.min(duration, cue.span / 2, (near?.span ?? cue.span) / 2);
  const edge = Math.max(0, 1 - Math.min(local, cue.span - local) / width);
  const ratio = edge * edge * (3 - 2 * edge) / 2;
  if (a === STILL_LIPS && (b === STILL_LIPS || ratio === 0)) return STILL_LIPS;
  const energy = Math.sqrt(Math.max(0, Math.min(1, level)));
  const jaw = interpolate(TIMING.jawFloor, 1, energy);
  const lips = interpolate(TIMING.softness, 1, energy);
  return {
    open: interpolate(a.open, b.open, ratio) * jaw,
    round: interpolate(a.round, b.round, ratio) * lips,
    wide: interpolate(a.wide, b.wide, ratio) * lips,
    teeth: interpolate(a.teeth, b.teeth, ratio),
    press: interpolate(a.press, b.press, ratio),
    bite: interpolate(a.bite, b.bite, ratio),
    tongue: interpolate(a.tongue, b.tongue, ratio),
  };
}

export function recordedPose(recording: Recording, clock: RecordingTime, level: number): SpeechPose | null {
  if (clock.version !== undefined && clock.version !== recording.version) return null;
  const discrepancy = Math.abs(clock.durationMs - recording.duration);
  if (discrepancy > TIMING.durationToleranceMs) return null;
  if (clock.elapsedMs < 0) return STILL_LIPS;
  const lead = discrepancy < TIMING.paddingMs ? clock.leadMs : recording.lead;
  return atTime(recording, lead + clock.elapsedMs + TIMING.anticipationMs, level);
}

export function mutedPose(recording: Recording, elapsedMs: number): SpeechPose {
  return atTime(recording, recording.lead + elapsedMs + TIMING.anticipationMs, 1);
}
