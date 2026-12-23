import type { AnimationClip } from 'three';
import type { Chance } from './actor-clips.ts';
import type { RestClipSet, RestMoment } from './character-library.ts';

type Span = readonly [number, number];

export const STAND_REST: { readonly calm: number; readonly first: Span; readonly settledFirst: Span; readonly next: Span; readonly enterFade: number; readonly loopFade: number; readonly momentFade: number } = {
  calm: 3,
  first: [5, 8],
  settledFirst: [3.5, 5],
  next: [8, 14],
  enterFade: 0.25,
  loopFade: 0.3,
  momentFade: 0.35,
};

export interface RestCue {
  readonly clip: AnimationClip;
  readonly fade: number;
  readonly once: boolean;
}

export interface RestAsk {
  readonly set: RestClipSet | undefined;
  readonly holding: (socket: string) => boolean;
  readonly still: boolean;
}

export interface StandRest {
  step(dt: number, ask: RestAsk): RestCue | null;
  reset(): void;
}

type Stage =
  | { readonly kind: 'ready'; readonly cue: null }
  | { readonly kind: 'enter' | 'loop'; readonly cue: RestCue }
  | { readonly kind: 'moment'; readonly cue: RestCue; readonly moment: RestMoment };

const READY: Stage = { kind: 'ready', cue: null };

function allowed(moment: RestMoment, ask: RestAsk): boolean {
  return !ask.still && !moment.free.some(ask.holding);
}

export function createStandRest(chance: Chance, settled: boolean): StandRest {
  let stage: Stage = READY;
  let left: number = STAND_REST.calm;
  let known: RestClipSet | undefined;
  let last: RestMoment | null = null;

  const loop = (set: RestClipSet, [low, high]: Span): void => {
    stage = { kind: 'loop', cue: { clip: set.loop, fade: STAND_REST.loopFade, once: false } };
    left = low + (high - low) * chance();
  };

  const reset = (): void => {
    stage = READY;
    left = STAND_REST.calm;
  };

  const pick = (set: RestClipSet, ask: RestAsk): RestMoment | null => {
    const able: readonly RestMoment[] = set.moments.filter((moment: RestMoment): boolean => allowed(moment, ask));
    const fresh: readonly RestMoment[] = able.length > 1 ? able.filter((moment: RestMoment): boolean => moment !== last) : able;
    return fresh[Math.min(fresh.length - 1, Math.floor(chance() * fresh.length))] ?? null;
  };

  const advance = (set: RestClipSet, ask: RestAsk): void => {
    switch (stage.kind) {
      case 'ready':
        stage = { kind: 'enter', cue: { clip: set.enter, fade: STAND_REST.enterFade, once: true } };
        left = set.enter.duration - STAND_REST.loopFade;
        return;
      case 'enter':
        loop(set, STAND_REST.first);
        return;
      case 'loop': {
        const moment: RestMoment | null = pick(set, ask);
        if (moment === null) {
          loop(set, STAND_REST.next);
          return;
        }
        last = moment;
        stage = { kind: 'moment', moment, cue: { clip: moment.clip, fade: STAND_REST.momentFade, once: true } };
        left = moment.clip.duration - STAND_REST.loopFade;
        return;
      }
      case 'moment':
        loop(set, STAND_REST.next);
    }
  };

  return {
    step(dt: number, ask: RestAsk): RestCue | null {
      const { set } = ask;
      if (set === undefined) {
        reset();
        return null;
      }
      if (stage.kind !== 'ready' && set !== known) loop(set, STAND_REST.next);
      if (stage.kind === 'ready' && settled) loop(set, STAND_REST.settledFirst);
      known = set;
      if (stage.kind === 'moment' && !allowed(stage.moment, ask)) loop(set, STAND_REST.next);
      left -= dt;
      if (left <= 0) advance(set, ask);
      return stage.cue;
    },
    reset,
  };
}
