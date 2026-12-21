import type { PitchRange, RepeatSoften } from '../../sim/content/audio.ts';

export const VARIATION = {
  pitchCents: 70,
  volumeSpread: 0.12,
  centsPerOctave: 1200,
  recentBarred: 2,
  sequencePauseSeconds: 45,
  offsetShareMax: 0.25,
} as const;

export interface RepeatState {
  readonly at: number;
  readonly scale: number;
}

export interface VariantBag {
  next(sound: string, count: number, castTime?: number): number;
}

function barredCount(count: number): number {
  return Math.min(VARIATION.recentBarred, count - 1);
}

function isBarred(index: number, recent: readonly number[], from: number): boolean {
  for (let at: number = from; at < recent.length; at += 1) {
    if (recent[at] === index) return true;
  }
  return false;
}

export function pickVariant(count: number, recent: readonly number[], random: () => number): number {
  if (count <= 1) return 0;
  const from: number = Math.max(0, recent.length - barredCount(count));
  let open: number = 0;
  for (let index: number = 0; index < count; index += 1) {
    if (!isBarred(index, recent, from)) open += 1;
  }
  const wanted: number = Math.min(open - 1, Math.floor(random() * open));
  let seen: number = 0;
  for (let index: number = 0; index < count; index += 1) {
    if (isBarred(index, recent, from)) continue;
    if (seen === wanted) return index;
    seen += 1;
  }
  return 0;
}

export function createVariantBag(random: () => number): VariantBag {
  const lastCast = new Map<string, number>();
  const recent: Map<string, number[]> = new Map<string, number[]>();
  return {
    next(sound: string, count: number, castTime?: number): number {
      let history: number[] | undefined = recent.get(sound);
      if (history === undefined) {
        history = [];
        recent.set(sound, history);
      }
      if (castTime !== undefined) {
        const previous = lastCast.get(sound);
        if (previous !== undefined && castTime - previous >= VARIATION.sequencePauseSeconds) history.length = 0;
        lastCast.set(sound, castTime);
      }
      let kept: number = 0;
      for (const index of history) {
        if (index < count) {
          history[kept] = index;
          kept += 1;
        }
      }
      history.length = kept;
      const variant: number = castTime !== undefined && history.length === 0 ? 0 : pickVariant(count, history, random);
      history.push(variant);
      while (history.length > VARIATION.recentBarred) history.shift();
      return variant;
    },
  };
}

export function pitchRate(random: () => number, range: PitchRange | null = null): number {
  if (range !== null) return range.min + random() * (range.max - range.min);
  const cents: number = (random() * 2 - 1) * VARIATION.pitchCents;
  return 2 ** (cents / VARIATION.centsPerOctave);
}

export function volumeScale(random: () => number, jitter: number | null = null): number {
  return 1 + (random() * 2 - 1) * (jitter ?? VARIATION.volumeSpread);
}

export function startOffset(random: () => number, most: number, duration: number): number {
  if (most <= 0 || duration <= 0) return 0;
  return random() * Math.min(most, duration * VARIATION.offsetShareMax);
}

export function repeatScale(previous: RepeatState | undefined, now: number, rule: RepeatSoften | null): RepeatState {
  if (rule === null || previous === undefined || now - previous.at >= rule.within) return { at: now, scale: 1 };
  return { at: now, scale: Math.max(rule.floor, previous.scale * rule.gain) };
}

export interface RepeatSoftener {
  scale(sound: string, now: number, rule: RepeatSoften | null): number;
}

export function createRepeatSoftener(): RepeatSoftener {
  const last: Map<string, RepeatState> = new Map<string, RepeatState>();
  return {
    scale(sound: string, now: number, rule: RepeatSoften | null): number {
      const next: RepeatState = repeatScale(last.get(sound), now, rule);
      last.set(sound, next);
      return next.scale;
    },
  };
}

export interface ReadyPath {
  readonly play: string;
  readonly warm: string | null;
}

export function pickReadyPath(paths: readonly string[], preferred: number, isCached: (path: string) => boolean): ReadyPath | null {
  const wanted: string | undefined = paths[preferred];
  if (wanted === undefined) return null;
  if (isCached(wanted)) return { play: wanted, warm: null };
  for (let offset: number = 1; offset < paths.length; offset += 1) {
    const candidate: string | undefined = paths[(preferred + offset) % paths.length];
    if (candidate !== undefined && isCached(candidate)) return { play: candidate, warm: wanted };
  }
  return { play: wanted, warm: null };
}

export function delayBetween(minimum: number, maximum: number, random: () => number): number {
  return minimum + random() * (maximum - minimum);
}

export function chooseTake(bag: VariantBag, banks: ReadonlyMap<string, readonly string[]>, sound: string, alternates: readonly string[] | undefined, ready: (path: string) => boolean, castTime: number): ReadyPath | null {
  const primary = banks.get(sound) ?? [];
  const choices = alternates?.filter((id: string): boolean => (banks.get(id)?.length ?? 0) > 0);
  const index = choices !== undefined && choices.length > 0 ? bag.next([sound, ...choices].join(':'), choices.length + 1, castTime) : 0;
  const bank = choices?.[index - 1] ?? sound;
  const paths = banks.get(bank) ?? [];
  if (paths.length === 0) return null;
  const chosen = pickReadyPath(paths, bag.next(bank, paths.length), ready);
  if (chosen === null || bank === sound || ready(chosen.play)) return chosen;
  const fallback = primary.find(ready);
  return fallback === undefined ? chosen : { play: fallback, warm: chosen.play };
}
