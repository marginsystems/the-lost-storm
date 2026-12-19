import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIVE_LIMITS } from '../backend/live-protocol.ts';
import type { Heard, Recognition, RecognitionFault } from './push-to-talk.ts';
import { spokenText } from './push-to-talk.ts';
import { browserRecognition, policyAllows, readHeard, talkAvailable } from './speech-recognition.ts';

class FakeSpeech {
  static last: FakeSpeech | null = null;
  lang: string = '';
  interimResults: boolean = false;
  continuous: boolean = false;
  maxAlternatives: number = 0;
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  readonly calls: string[] = [];

  constructor() {
    FakeSpeech.last = this;
  }

  start(): void {
    this.calls.push('start');
  }

  stop(): void {
    this.calls.push('stop');
  }

  abort(): void {
    this.calls.push('abort');
  }
}

function policy(allowed: boolean): object {
  return { allowsFeature: (feature: string): boolean => feature === 'microphone' && allowed };
}

void test('push-to-talk is offered only on a secure page that has recognition', (): void => {
  const global: object = { webkitSpeechRecognition: FakeSpeech };
  assert.equal(talkAvailable({ global, document: {}, secure: true, framed: false }), true);
  assert.equal(talkAvailable({ global, document: {}, secure: false, framed: false }), false);
  assert.equal(talkAvailable({ global: {}, document: {}, secure: true, framed: false }), false);
  assert.equal(talkAvailable({ global: { SpeechRecognition: 'not a class' }, document: {}, secure: true, framed: false }), false);
});

void test('a frame that does not grant the microphone hides push-to-talk', (): void => {
  const global: object = { SpeechRecognition: FakeSpeech };
  assert.equal(talkAvailable({ global, document: { permissionsPolicy: policy(false) }, secure: true, framed: true }), false);
  assert.equal(talkAvailable({ global, document: { featurePolicy: policy(true) }, secure: true, framed: true }), true);
  assert.equal(talkAvailable({ global, document: {}, secure: true, framed: true }), false);
  assert.equal(policyAllows({ permissionsPolicy: { allowsFeature: (): never => { throw new Error('no'); } } }), false);
  assert.equal(policyAllows(null), null);
});

void test('the browser recognition is set up to listen in English and reports what it hears', (): void => {
  const heard: (readonly Heard[])[] = [];
  const faults: RecognitionFault[] = [];
  let ended: number = 0;
  const made: Recognition | null = browserRecognition({ SpeechRecognition: FakeSpeech })('en-US', {
    heard: (results: readonly Heard[]): void => void heard.push(results),
    fault: (fault: RecognitionFault): void => void faults.push(fault),
    ended: (): void => {
      ended += 1;
    },
  });
  const raw: FakeSpeech | null = FakeSpeech.last;
  assert.ok(made !== null && raw !== null);
  assert.equal(raw.lang, 'en-US');
  assert.equal(raw.interimResults, true);
  made.start();
  made.stop();
  made.abort();
  assert.deepEqual(raw.calls, ['start', 'stop', 'abort']);
  raw.onresult?.({ results: { length: 2, 0: Object.assign([{ transcript: 'well' }], { isFinal: true }), 1: Object.assign([{ transcript: ' met' }], { isFinal: false }) } });
  raw.onerror?.({ error: 'not-allowed' });
  raw.onend?.();
  assert.deepEqual(heard, [[{ transcript: 'well', final: true }, { transcript: ' met', final: false }]]);
  assert.deepEqual(faults, ['blocked']);
  assert.equal(ended, 1);
});

function resultList(transcripts: readonly string[]): Record<string, unknown> {
  const list: Record<string, unknown> = { length: transcripts.length };
  transcripts.forEach((transcript: string, index: number): void => {
    list[String(index)] = Object.assign([{ transcript }], { isFinal: true });
  });
  return list;
}

void test('a long session keeps reading chunks until a chat line is full, however many there are', (): void => {
  const words: readonly string[] = Array.from({ length: 40 }, (_unused: unknown, index: number): string => ` w${String(index)}`);
  const heard: readonly Heard[] = readHeard({ results: resultList(words) });
  assert.equal(heard.length, words.length);
  assert.equal(spokenText(heard), words.join('').trim());
  const longer: readonly string[] = Array.from({ length: 400 }, (_unused: unknown, index: number): string => ` w${String(index)}`);
  const kept: readonly Heard[] = readHeard({ results: resultList(longer) });
  assert.ok(kept.length < longer.length);
  const captions = readHeard({ results: resultList(longer) }, 'captions');
  assert.equal(captions.length, longer.length);
  assert.equal(captions.at(-1)?.transcript, longer.at(-1));
  assert.equal(spokenText(kept), spokenText(longer.map((transcript: string): Heard => ({ transcript, final: true }))));
  assert.ok(spokenText(kept).length > LIVE_LIMITS.sayChars - 6);
});

void test('malformed results read as nothing, and a page without recognition makes none', (): void => {
  assert.deepEqual(readHeard(null), []);
  assert.deepEqual(readHeard({ results: { length: -1 } }), []);
  assert.deepEqual(readHeard({ results: { length: 1, 0: [{ transcript: 4 }] } }), []);
  const nothing = { heard: (): void => undefined, fault: (): void => undefined, ended: (): void => undefined };
  assert.equal(browserRecognition({})('en-US', nothing), null);
});
