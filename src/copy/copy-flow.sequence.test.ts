import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LiveListener } from '../backend/live.ts';
import type { CopyFlow } from './copy-flow.ts';
import { createCopyFlow } from './copy-flow.ts';

void test('a missing snapshot requests a fresh baseline and suppresses later deltas until entry', async (): Promise<void> => {
  const sent: string[] = [];
  const listeners: LiveListener[] = [];
  const flow: CopyFlow = createCopyFlow({
    live: {
      canCopy: (): boolean => true,
      copy: (text: string): boolean => sent.push(text) > 0,
      subscribe: (listener: LiveListener): (() => void) => {
        listeners.push(listener);
        return (): void => undefined;
      },
    },
    inParty: (): boolean => true,
    save: (): Promise<boolean> => Promise.resolve(true),
  });
  await flow.enter();
  const receive: LiveListener | undefined = listeners[0];
  assert.ok(receive);
  const enter = (): void => receive({ type: 'copy', frame: { type: 'copy_enter', zone: 'under_hall', hero: 3 } });
  const step = (frameSeq: number): void => receive({ type: 'copy', frame: { type: 'copy_frame', frameSeq, frame: { hero: 3, section: {}, self: {}, lists: {}, cells: null }, events: [], ack: null } });
  enter();
  step(1);
  step(3);
  step(4);
  assert.deepEqual(flow.take(), []);
  assert.deepEqual(sent, ['{"type":"copy_enter"}', '{"type":"copy_enter"}']);
  enter();
  step(1);
  assert.equal(flow.take().length, 2);
  flow.correction?.(4.5);
  flow.leave();
  assert.match(sent.at(-1) ?? '', /"type":"copy_leave","quality":.*"correction":450/);
});
