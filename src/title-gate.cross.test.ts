import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GateBeat, GateOrder } from './title-gate/orders.ts';
import { createTitleGate, type GateMark, type TitleGate } from './title-gate.ts';

interface Rig {
  readonly gate: TitleGate;
  readonly did: string[];
  readonly say: (beat: GateBeat) => Promise<void>;
  gone: boolean;
  live: boolean;
}

const settle = async (turns: number = 8): Promise<void> => {
  if (turns === 0) return;
  await Promise.resolve();
  await settle(turns - 1);
};

function rig(): Rig {
  const did: string[] = [];
  const waits: Map<GateBeat, (heard: boolean) => void> = new Map();
  const state = { gone: true, live: true };
  const gate: TitleGate = createTitleGate({
    live: (): boolean => state.live,
    send: (order: GateOrder): void => void did.push(order.kind),
    heard: (beat: GateBeat): Promise<boolean> => new Promise<boolean>((done: (heard: boolean) => void): void => void waits.set(beat, done)),
    mark: (mark: GateMark, on: boolean): void => void did.push(`${on ? '+' : '-'}${mark}`),
    stand: (): Promise<void> => Promise.resolve(void did.push('raise')),
    left: (): boolean => state.gone,
  });
  const say = async (beat: GateBeat): Promise<void> => {
    await settle();
    waits.get(beat)?.(true);
    await settle();
  };
  return Object.assign(state, { gate, did, say });
}

function comeBack(made: Rig): Promise<void> {
  return made.gate.back((): void => {
    made.gone = false;
    made.did.push('shown');
    made.gate.returned({ hovered: false, focused: false });
  });
}

void test('coming back shows the title only once the open gate is drawn, and stays clear until it has shut', async (): Promise<void> => {
  const made: Rig = rig();
  const back: Promise<void> = comeBack(made);
  await settle();
  assert.deepEqual(made.did, ['raise', 'back', '+clear']);
  await made.say('turned');
  assert.deepEqual(made.did.slice(3), ['shown', '-opening', '-misty']);
  assert.ok(made.gate.moving());
  await made.say('settled');
  await back;
  assert.deepEqual(made.did.slice(6), ['-clear', 'attend']);
  assert.ok(!made.gate.moving());
});

void test('coming back to a gate that cannot be drawn shows the still picture at once', async (): Promise<void> => {
  const made: Rig = rig();
  made.live = false;
  await comeBack(made);
  assert.deepEqual(made.did, ['raise', 'shown', '-opening', '-misty', '-clear', 'attend']);
});

void test('a title brought back any other way is solid at once', (): void => {
  const made: Rig = rig();
  made.gate.returned({ hovered: false, focused: false });
  assert.deepEqual(made.did, ['-opening', '-misty', '-clear', 'rest', 'attend']);
});
