import type { Timers } from '../backend/backend.ts';
import { LIVE_LIMITS } from '../backend/live-protocol.ts';

export const PUSH_TO_TALK = {
  key: 'KeyV',
  lang: 'en-US',
  maxListenMs: 15000,
  finishMs: 4000,
} as const;

export interface Heard {
  readonly transcript: string;
  readonly final: boolean;
}

export type RecognitionFault = 'blocked' | 'nothing' | 'failed';

export interface RecognitionHandlers {
  readonly heard: (results: readonly Heard[]) => void;
  readonly fault: (fault: RecognitionFault) => void;
  readonly ended: () => void;
}

export interface Recognition {
  start(): void;
  stop(): void;
  abort(): void;
}

export type RecognitionMaker = (lang: string, handlers: RecognitionHandlers) => Recognition | null;

export type TalkState = 'idle' | 'listening' | 'finishing';

export type TalkOutcome = { readonly kind: 'heard'; readonly text: string } | { readonly kind: 'nothing' } | { readonly kind: 'blocked' } | { readonly kind: 'failed' };

export interface PushToTalkOptions {
  readonly make: RecognitionMaker;
  readonly language?: () => string;
  readonly timers: Timers;
  readonly changed: (state: TalkState) => void;
  readonly done: (outcome: TalkOutcome) => void;
}

export interface PushToTalk {
  press(): void;
  release(): void;
  cancel(): void;
  state(): TalkState;
  blocked(): boolean;
}

const SPACES: RegExp = /\s+/g;
const GRAPHEMES: Intl.Segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });

function fitSay(text: string): string {
  let kept: string = '';
  let points: number = 0;
  for (const part of GRAPHEMES.segment(text)) {
    points += Array.from(part.segment).length;
    if (points > LIVE_LIMITS.sayChars) break;
    kept += part.segment;
  }
  return kept.trim();
}

export function draftWithSpoken(typed: string, spoken: string): string {
  const kept: string = typed.trimEnd();
  return fitSay(kept === '' ? spoken : `${kept} ${spoken}`);
}

export function spokenText(results: readonly Heard[]): string {
  const text: string = results
    .map((result: Heard): string => result.transcript)
    .join(' ')
    .replaceAll(SPACES, ' ')
    .trim();
  return fitSay(text);
}

export function faultOf(error: unknown): RecognitionFault {
  switch (error) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'blocked';
    case 'no-speech':
    case 'aborted':
      return 'nothing';
    default:
      return 'failed';
  }
}

export function outcomeOf(results: readonly Heard[], fault: RecognitionFault | null): TalkOutcome {
  const text: string = spokenText(results);
  if (text !== '') return { kind: 'heard', text };
  switch (fault) {
    case 'blocked':
      return { kind: 'blocked' };
    case 'failed':
      return { kind: 'failed' };
    case 'nothing':
    case null:
      return { kind: 'nothing' };
  }
  return { kind: 'nothing' };
}

interface Session {
  readonly recognition: Recognition;
  results: readonly Heard[];
  fault: RecognitionFault | null;
  stopTimer: () => void;
}

export function createPushToTalk(options: PushToTalkOptions): PushToTalk {
  let state: TalkState = 'idle';
  let refused: boolean = false;
  let session: Session | null = null;

  const set = (next: TalkState): void => {
    if (state === next) return;
    state = next;
    options.changed(next);
  };

  const finish = (outcome: TalkOutcome): void => {
    const ending: Session | null = session;
    session = null;
    ending?.stopTimer();
    set('idle');
    options.done(outcome);
  };

  const stopListening = (): void => {
    const current: Session | null = session;
    if (current === null || state !== 'listening') return;
    set('finishing');
    current.stopTimer();
    current.stopTimer = options.timers.after(PUSH_TO_TALK.finishMs, (): void => {
      if (session !== current) return;
      current.recognition.abort();
      finish(outcomeOf(current.results, current.fault));
    });
    try {
      current.recognition.stop();
    } catch {
      finish(outcomeOf(current.results, current.fault));
    }
  };

  return {
    press(): void {
      if (state !== 'idle' || refused) return;
      let made: Recognition | null = null;
      const handlers: RecognitionHandlers = {
        heard: (results: readonly Heard[]): void => {
          if (session !== null && session.recognition === made) session.results = results;
        },
        fault: (fault: RecognitionFault): void => {
          if (session === null || session.recognition !== made) return;
          session.fault = fault;
          if (fault === 'blocked') refused = true;
        },
        ended: (): void => {
          if (session === null || session.recognition !== made) return;
          finish(outcomeOf(session.results, session.fault));
        },
      };
      made = options.make(options.language?.() ?? PUSH_TO_TALK.lang, handlers);
      if (made === null) {
        options.done({ kind: 'failed' });
        return;
      }
      session = { recognition: made, results: [], fault: null, stopTimer: (): void => undefined };
      set('listening');
      session.stopTimer = options.timers.after(PUSH_TO_TALK.maxListenMs, stopListening);
      try {
        made.start();
      } catch {
        finish({ kind: 'failed' });
      }
    },
    release: stopListening,
    cancel(): void {
      const current: Session | null = session;
      if (current === null) return;
      session = null;
      current.stopTimer();
      current.recognition.abort();
      set('idle');
    },
    state: (): TalkState => state,
    blocked: (): boolean => refused,
  };
}

export interface TalkPress {
  readonly code: string;
  readonly down: boolean;
  readonly repeat: boolean;
  readonly typing: boolean;
}

export type TalkKey = 'press' | 'release' | null;

export function talkKey(press: TalkPress, usable: boolean, state: TalkState): TalkKey {
  if (press.code !== PUSH_TO_TALK.key) return null;
  if (!press.down) return state === 'listening' ? 'release' : null;
  if (press.repeat || press.typing || !usable || state !== 'idle') return null;
  return 'press';
}
