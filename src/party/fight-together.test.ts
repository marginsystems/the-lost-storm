import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LiveListener } from '../backend/live.ts';
import type { ToastAskOptions } from '../hideout/social-toasts.ts';
import { NO_PARTY } from './party-model.ts';
import { startFightTogether } from './fight-together.ts';

const stop = (): void => undefined;

void test('the join prompt asks once and a disconnected party cannot accept it', (): void => {
  const listeners: LiveListener[] = [];
  const prompts: ToastAskOptions[] = [];
  let now: number = 0;
  let entered: number = 0;
  startFightTogether({
    subscribe: (listener: LiveListener): (() => void) => {
      listeners.push(listener);
      return stop;
    },
  }, { state: () => ({ ...NO_PARTY, members: [{ name: 'Bo', leader: false, online: true, you: false, zone: null, level: 5 }, { name: 'Ada', leader: true, online: true, you: false, zone: null, level: 4 }] }) },
  { available: (): boolean => true, phase: () => ({ kind: 'off' }), enter: (): Promise<boolean> => { entered += 1; return Promise.resolve(true); }, subscribe: (): (() => void) => stop },
  { ask: (options: ToastAskOptions): void => void prompts.push(options), dismiss: stop }, (): number => now);
  const hear: LiveListener | undefined = listeners[0];
  assert.ok(hear);
  const join = (): void => hear({ type: 'party', frame: { type: 'party_note', kind: 'joined', name: 'Ada' } });
  join();
  join();
  assert.equal(prompts.length, 1);
  assert.equal(entered, 0);
  assert.match(prompts[0]?.detail ?? '', /Ada/);
  prompts[0]?.onAccept();
  prompts[0]?.onAccept();
  assert.equal(entered, 1);
  join();
  now = 31_000;
  join();
  assert.equal(prompts.length, 3);
  prompts[1]?.onAccept();
  hear({ type: 'gone' });
  prompts[2]?.onAccept();
  assert.equal(entered, 1);
});
