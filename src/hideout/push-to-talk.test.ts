import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeClock, createFakeTimers } from '../../test/backend-support.ts';
import type { FakeClock, FakeTimers } from '../../test/backend-support.ts';
import { LIVE_LIMITS, sayable } from '../backend/live-protocol.ts';
import type { Heard, PushToTalk, Recognition, RecognitionHandlers, TalkOutcome, TalkState } from './push-to-talk.ts';
import { createPushToTalk, draftWithSpoken, faultOf, PUSH_TO_TALK, spokenText, talkKey } from './push-to-talk.ts';

interface FakeRecognition {
  readonly made: { lang: string; handlers: RecognitionHandlers; calls: string[] }[];
  failMake: boolean;
  throwOnStart: boolean;
  last(): { lang: string; handlers: RecognitionHandlers; calls: string[] };
}

function fakeRecognition(): FakeRecognition {
  const fake: FakeRecognition = {
    made: [],
    failMake: false,
    throwOnStart: false,
    last() {
      const found: { lang: string; handlers: RecognitionHandlers; calls: string[] } | undefined = fake.made.at(-1);
      assert.ok(found !== undefined);
      return found;
    },
  };
  return fake;
}

interface Rig {
  readonly talk: PushToTalk;
  readonly fake: FakeRecognition;
  readonly states: TalkState[];
  readonly outcomes: TalkOutcome[];
  readonly timers: FakeTimers;
}

function rig(language?: () => string): Rig {
  const fake: FakeRecognition = fakeRecognition();
  const clock: FakeClock = createFakeClock();
  const timers: FakeTimers = createFakeTimers(clock);
  const states: TalkState[] = [];
  const outcomes: TalkOutcome[] = [];
  const talk: PushToTalk = createPushToTalk({
    ...(language === undefined ? {} : { language }),
    make: (lang: string, handlers: RecognitionHandlers): Recognition | null => {
      if (fake.failMake) return null;
      const entry: { lang: string; handlers: RecognitionHandlers; calls: string[] } = { lang, handlers, calls: [] };
      fake.made.push(entry);
      return {
        start: (): void => {
          entry.calls.push('start');
          if (fake.throwOnStart) throw new Error('busy');
        },
        stop: (): void => void entry.calls.push('stop'),
        abort: (): void => void entry.calls.push('abort'),
      };
    },
    timers: timers.timers,
    changed: (state: TalkState): void => void states.push(state),
    done: (outcome: TalkOutcome): void => void outcomes.push(outcome),
  });
  return { talk, fake, states, outcomes, timers };
}

const HELLO: readonly Heard[] = [
  { transcript: 'well met', final: true },
  { transcript: '  stranger ', final: true },
];

void test('holding the key listens, letting go turns what was said into the chat line', (): void => {
  const { talk, fake, states, outcomes } = rig();
  talk.press();
  assert.equal(talk.state(), 'listening');
  assert.equal(fake.last().lang, PUSH_TO_TALK.lang);
  assert.deepEqual(fake.last().calls, ['start']);
  fake.last().handlers.heard(HELLO);
  talk.release();
  assert.equal(talk.state(), 'finishing');
  assert.deepEqual(fake.last().calls, ['start', 'stop']);
  fake.last().handlers.ended();
  assert.deepEqual(outcomes, [{ kind: 'heard', text: 'well met stranger' }]);
  assert.deepEqual(states, ['listening', 'finishing', 'idle']);
});

void test('a second press while listening starts nothing new', (): void => {
  const { talk, fake } = rig();
  talk.press();
  talk.press();
  assert.equal(fake.made.length, 1);
});

void test('every chunk counts, the unfinished tail after the finished ones too, and silence says nothing was heard', (): void => {
  assert.equal(spokenText([{ transcript: 'well met', final: true }, { transcript: ' at the', final: false }, { transcript: ' gate', final: false }]), 'well met at the gate');
  assert.equal(spokenText([]), '');
  const { talk, fake, outcomes } = rig();
  talk.press();
  fake.last().handlers.fault('nothing');
  fake.last().handlers.ended();
  assert.deepEqual(outcomes, [{ kind: 'nothing' }]);
});

void test('a heard line is cut to what one chat line may hold', (): void => {
  assert.equal(spokenText([{ transcript: 'a'.repeat(LIVE_LIMITS.sayChars + 40), final: true }]).length, LIVE_LIMITS.sayChars);
});

void test('a microphone the page may not use blocks push-to-talk for good', (): void => {
  const { talk, fake, outcomes } = rig();
  talk.press();
  fake.last().handlers.fault(faultOf('not-allowed'));
  fake.last().handlers.ended();
  assert.deepEqual(outcomes, [{ kind: 'blocked' }]);
  assert.equal(talk.blocked(), true);
  talk.press();
  assert.equal(fake.made.length, 1);
});

void test('errors read from the browser map onto what the player is told', (): void => {
  assert.equal(faultOf('service-not-allowed'), 'blocked');
  assert.equal(faultOf('audio-capture'), 'failed');
  assert.equal(faultOf('no-speech'), 'nothing');
  assert.equal(faultOf('network'), 'failed');
  assert.equal(faultOf(undefined), 'failed');
});

void test('listening stops by itself after the longest hold, and a stop that never ends still finishes', async (): Promise<void> => {
  const { talk, fake, outcomes, timers } = rig();
  talk.press();
  fake.last().handlers.heard([{ transcript: 'still talking', final: false }]);
  await timers.advance(PUSH_TO_TALK.maxListenMs);
  assert.equal(talk.state(), 'finishing');
  await timers.advance(PUSH_TO_TALK.finishMs);
  assert.deepEqual(fake.last().calls, ['start', 'stop', 'abort']);
  assert.deepEqual(outcomes, [{ kind: 'heard', text: 'still talking' }]);
  assert.equal(talk.state(), 'idle');
  assert.equal(timers.pending(), 0);
});

void test('cancelling drops what was heard, and late events from it are ignored', (): void => {
  const { talk, fake, outcomes } = rig();
  talk.press();
  const first: RecognitionHandlers = fake.last().handlers;
  first.heard(HELLO);
  talk.cancel();
  assert.deepEqual(fake.last().calls, ['start', 'abort']);
  first.ended();
  assert.deepEqual(outcomes, []);
  talk.press();
  first.heard([{ transcript: 'stale', final: true }]);
  fake.last().handlers.heard([{ transcript: 'fresh', final: true }]);
  talk.release();
  fake.last().handlers.ended();
  assert.deepEqual(outcomes, [{ kind: 'heard', text: 'fresh' }]);
});

void test('a recognition that cannot be made or started reports a failure and stays idle', (): void => {
  const { talk, fake, outcomes } = rig();
  fake.failMake = true;
  talk.press();
  assert.equal(talk.state(), 'idle');
  fake.failMake = false;
  fake.throwOnStart = true;
  talk.press();
  assert.equal(talk.state(), 'idle');
  assert.deepEqual(outcomes, [{ kind: 'failed' }, { kind: 'failed' }]);
});

void test('the talk key starts listening only when the Hideout chat can take a line, and its release ends it', (): void => {
  const down: { code: string; down: boolean; repeat: boolean; typing: boolean } = { code: PUSH_TO_TALK.key, down: true, repeat: false, typing: false };
  assert.equal(talkKey(down, true, 'idle'), 'press');
  assert.equal(talkKey(down, false, 'idle'), null);
  assert.equal(talkKey({ ...down, typing: true }, true, 'idle'), null);
  assert.equal(talkKey({ ...down, repeat: true }, true, 'idle'), null);
  assert.equal(talkKey(down, true, 'finishing'), null);
  assert.equal(talkKey({ ...down, code: 'KeyQ' }, true, 'idle'), null);
  assert.equal(talkKey({ ...down, down: false, typing: true }, false, 'listening'), 'release');
  assert.equal(talkKey({ ...down, down: false }, true, 'idle'), null);
});

void test('a spoken line joins what the player already typed instead of replacing it', (): void => {
  assert.equal(draftWithSpoken('', 'well met'), 'well met');
  assert.equal(draftWithSpoken('meet at the gate  ', 'well met'), 'meet at the gate well met');
  assert.equal(draftWithSpoken('   ', 'well met'), 'well met');
  const typed: string = 'a'.repeat(150);
  const joined: string = draftWithSpoken(typed, 'b'.repeat(100));
  assert.equal(joined.length, LIVE_LIMITS.sayChars);
  assert.ok(joined.startsWith(`${typed} b`));
  assert.equal(sayable(joined), joined);
  assert.equal(sayable(draftWithSpoken('😀'.repeat(150), '😀'.repeat(100))) === null, false);
});

void test('each hold reads the current spoken language independently of the draft target', (): void => {
  let language = 'es';
  const { talk, fake } = rig((): string => language);
  talk.press();
  assert.equal(fake.last().lang, 'es');
  talk.cancel();
  language = 'zh';
  talk.press();
  assert.equal(fake.last().lang, 'zh');
});
