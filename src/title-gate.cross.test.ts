import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTitleGate, TITLE_GATE, type GatePass, type TitleGate } from './title-gate.ts';

interface Rig {
  readonly gate: TitleGate;
  readonly did: string[];
  readonly run: (ms: number) => Promise<void>;
  gone: boolean;
  painted: boolean;
}

const settle = async (turns: number = 8): Promise<void> => {
  if (turns === 0) return;
  await Promise.resolve();
  await settle(turns - 1);
};

function rig(): Rig {
  const did: string[] = [];
  const due: { readonly at: number; readonly task: () => void }[] = [];
  const state = { gone: false, painted: true };
  let now: number = 0;
  const gate: TitleGate = createTitleGate({
    show: (pose: string): void => void did.push(pose),
    push: (through: boolean): void => void did.push(through ? 'push' : 'rest'),
    clear: (clear: boolean): void => void did.push(clear ? 'clear' : 'solid'),
    painted: (): boolean => state.painted,
    prepare: (): Promise<void> => Promise.resolve(void did.push('prepare')),
    styled: (): Promise<void> => Promise.resolve(void did.push('styled')),
    left: (): boolean => state.gone,
    still: (): boolean => false,
    timers: {
      after: (ms: number, task: () => void): (() => void) => {
        due.push({ at: now + ms, task });
        return (): void => undefined;
      },
    },
  });
  const run = async (ms: number): Promise<void> => {
    await settle();
    now += ms;
    for (const wait of due.splice(0)) {
      if (wait.at <= now) wait.task();
      else due.push(wait);
    }
    await settle();
  };
  return Object.assign(state, { gate, did, run });
}

void test('crossing clears the view behind the gate and pushes through, and hands over while the push still runs', async (): Promise<void> => {
  const made: Rig = rig();
  const passed: Promise<void> = made.gate.through(async (pass: GatePass): Promise<void> => {
    await pass.opened;
    await pass.cross();
    made.did.push('handed over');
    made.gone = true;
  });
  await made.run(TITLE_GATE.passMs);
  assert.deepEqual(made.did, ['open', 'clear', 'push']);
  await made.run(TITLE_GATE.crossMs);
  await passed;
  assert.deepEqual(made.did, ['open', 'clear', 'push', 'handed over']);
});

void test('a gate whose pictures never came does not clear the view', async (): Promise<void> => {
  const made: Rig = rig();
  made.painted = false;
  const passed: Promise<void> = made.gate.through(async (pass: GatePass): Promise<void> => {
    await pass.opened;
    await pass.cross();
    made.gone = true;
  });
  await made.run(TITLE_GATE.passMs);
  await passed;
  assert.deepEqual(made.did, ['open']);
});

void test('coming back starts from past the open gate and keeps the view clear until the gate covers it again', async (): Promise<void> => {
  const made: Rig = rig();
  made.gone = true;
  const back: Promise<void> = made.gate.back((): void => {
    made.gone = false;
    made.did.push('shown');
    made.gate.returned({ hovered: false, focused: false });
  });
  await settle();
  assert.deepEqual(made.did, ['prepare', 'open', 'clear', 'push', 'styled', 'shown', 'rest', 'shut']);
  await made.run(TITLE_GATE.backMs);
  await back;
  assert.equal(made.did.at(-1), 'solid');
});

void test('a title brought back any other way is solid at once', (): void => {
  const made: Rig = rig();
  made.gate.returned({ hovered: false, focused: false });
  assert.deepEqual(made.did, ['rest', 'solid', 'shut']);
});
