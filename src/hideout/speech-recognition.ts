import type { Heard, Recognition, RecognitionHandlers, RecognitionMaker } from './push-to-talk.ts';
import { LIVE_LIMITS } from '../backend/live-protocol.ts';
import { faultOf } from './push-to-talk.ts';

export const RECOGNITION = {
  names: ['SpeechRecognition', 'webkitSpeechRecognition'],
  policies: ['permissionsPolicy', 'featurePolicy'],
  feature: 'microphone',
  maxResults: 2000,
} as const;

export interface PageFacts {
  readonly global: object;
  readonly document: object | null;
  readonly secure: boolean;
  readonly framed: boolean;
}

function recognitionClass(global: object): object | null {
  for (const name of RECOGNITION.names) {
    const found: unknown = Reflect.get(global, name);
    if (typeof found === 'function') return found;
  }
  return null;
}

function method(target: object, name: string): ((...args: readonly unknown[]) => unknown) | null {
  const found: unknown = Reflect.get(target, name);
  if (typeof found !== 'function') return null;
  return (...args: readonly unknown[]): unknown => Reflect.apply(found, target, args);
}

export function policyAllows(document: object | null): boolean | null {
  if (document === null) return null;
  for (const name of RECOGNITION.policies) {
    const policy: unknown = Reflect.get(document, name);
    if (typeof policy !== 'object' || policy === null) continue;
    const allows: ((...args: readonly unknown[]) => unknown) | null = method(policy, 'allowsFeature');
    if (allows === null) continue;
    try {
      return allows(RECOGNITION.feature) === true;
    } catch {
      return false;
    }
  }
  return null;
}

export function talkAvailable(page: PageFacts): boolean {
  if (!page.secure || recognitionClass(page.global) === null) return false;
  const policy: boolean | null = policyAllows(page.document);
  if (policy !== null) return policy;
  return !page.framed;
}

function field(value: unknown, key: string | number): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;
}

export function readHeard(event: unknown, mode: 'draft' | 'captions' = 'draft'): readonly Heard[] {
  const results: unknown = field(event, 'results');
  const length: unknown = field(results, 'length');
  if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0) return [];
  const heard: Heard[] = [];
  let chars: number = 0;
  for (let index: number = 0; index < Math.min(length, RECOGNITION.maxResults); index += 1) {
    if (mode === 'draft' && chars > LIVE_LIMITS.sayChars) break;
    const result: unknown = field(results, index);
    const transcript: unknown = field(field(result, 0), 'transcript');
    if (typeof transcript !== 'string') continue;
    heard.push({ transcript, final: field(result, 'isFinal') === true });
    chars += transcript.trim().length;
  }
  return heard;
}

export function browserRecognition(global: object, mode: 'draft' | 'captions' = 'draft'): RecognitionMaker {
  return (lang: string, handlers: RecognitionHandlers): Recognition | null => {
    const made: object | null = recognitionClass(global);
    if (made === null || typeof made !== 'function') return null;
    let raw: unknown;
    try {
      raw = Reflect.construct(made, []);
    } catch {
      return null;
    }
    if (typeof raw !== 'object' || raw === null) return null;
    const start: ((...args: readonly unknown[]) => unknown) | null = method(raw, 'start');
    const stop: ((...args: readonly unknown[]) => unknown) | null = method(raw, 'stop');
    const abort: ((...args: readonly unknown[]) => unknown) | null = method(raw, 'abort');
    if (start === null || stop === null || abort === null) return null;
    Reflect.set(raw, 'lang', lang);
    Reflect.set(raw, 'interimResults', true);
    Reflect.set(raw, 'continuous', true);
    Reflect.set(raw, 'maxAlternatives', 1);
    Reflect.set(raw, 'onresult', (event: unknown): void => handlers.heard(readHeard(event, mode)));
    Reflect.set(raw, 'onerror', (event: unknown): void => handlers.fault(faultOf(field(event, 'error'))));
    Reflect.set(raw, 'onend', (): void => handlers.ended());
    return {
      start: (): void => void start(),
      stop: (): void => void stop(),
      abort: (): void => void abort(),
    };
  };
}
