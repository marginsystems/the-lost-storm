import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GateBeat, GateOrder } from './title-gate/orders.ts';
import { createTitleGate, LOBBY_WAY, mistWay, type GateMark, type GatePass, type TitleGate } from './title-gate.ts';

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

function told(order: GateOrder): string {
  if (order.kind === 'attend') return order.held ? 'lean' : 'stand';
  return order.kind === 'press' ? `press ${order.ending}` : order.kind;
}

function rig(): Rig {
  const did: string[] = [];
  const waits: { readonly beat: GateBeat; readonly done: (heard: boolean) => void }[] = [];
  const state = { gone: false, live: true };
  const gate: TitleGate = createTitleGate({
    live: (): boolean => state.live,
    send: (order: GateOrder): void => void did.push(told(order)),
    heard: (beat: GateBeat): Promise<boolean> => new Promise<boolean>((done: (heard: boolean) => void): void => void waits.push({ beat, done })),
    mark: (mark: GateMark, on: boolean): void => void did.push(`${on ? '+' : '-'}${mark}`),
    stand: (): Promise<void> => Promise.resolve(void did.push('raise')),
    left: (): boolean => state.gone,
  });
  const say = async (beat: GateBeat): Promise<void> => {
    await settle();
    waits.splice(0).forEach((wait: (typeof waits)[number]): void => {
      if (wait.beat === beat) wait.done(true);
      else waits.push(wait);
    });
    await settle();
  };
  return Object.assign(state, { gate, did, say });
}

const through = (made: Rig): Promise<void> => made.gate.through(async (pass: GatePass): Promise<void> => {
  made.did.push('get ready');
  await pass.opened;
  made.did.push('strained');
  await pass.cross((): void => void made.did.push('in sight'));
  made.did.push('handed over');
  made.gone = true;
}, LOBBY_WAY);

void test('the gate leans on its lock while the button is hovered or focused and stands after', (): void => {
  const made: Rig = rig();
  made.gate.attend({ hovered: true });
  made.gate.attend({ focused: true });
  made.gate.attend({ hovered: false });
  made.gate.attend({ focused: false });
  assert.deepEqual(made.did, ['lean', 'lean', 'lean', 'stand']);
});

void test('a press works the locks at once, and the leaves swing only when they are asked to', async (): Promise<void> => {
  const made: Rig = rig();
  const passed: Promise<void> = through(made);
  assert.deepEqual(made.did, ['+opening', 'press lobby', 'get ready']);
  await settle();
  assert.equal(made.did.at(-1), 'get ready');
  await made.say('strained');
  assert.deepEqual(made.did.slice(3), ['strained', '+clear', 'part']);
  await made.say('passing');
  assert.equal(made.did.at(-1), 'in sight');
  await made.say('passed');
  await passed;
  assert.deepEqual(made.did.slice(6), ['in sight', 'handed over']);
});

void test('a second press while the gate is moving does nothing', async (): Promise<void> => {
  const made: Rig = rig();
  void through(made);
  const before: number = made.did.length;
  await through(made);
  made.gate.attend({ hovered: true });
  assert.equal(made.did.length, before);
});

void test('a gate that is not drawn goes on at once and clears nothing', async (): Promise<void> => {
  const made: Rig = rig();
  made.live = false;
  await through(made);
  assert.deepEqual(made.did, ['+opening', 'get ready', 'strained', 'in sight', 'handed over']);
});

void test('the gate shuts again when the way on never left it', async (): Promise<void> => {
  const made: Rig = rig();
  await assert.rejects(made.gate.through((): Promise<void> => Promise.reject(new Error('lost')), LOBBY_WAY));
  assert.deepEqual(made.did, ['+opening', 'press lobby', '-opening', '-misty', '-clear', 'rest', 'stand']);
});

void test('the way into play ends in mist that stays until it is told to thin', async (): Promise<void> => {
  const made: Rig = rig();
  assert.deepEqual(mistWay('#101925'), { ending: 'mist', colour: [16 / 255, 25 / 255, 37 / 255] });
  const passed: Promise<void> = made.gate.through(async (pass: GatePass): Promise<void> => {
    await pass.opened;
    await pass.cross((): void => undefined);
    made.gone = true;
    made.did.push('playing');
    await pass.clear();
  }, mistWay('#101925'));
  await made.say('strained');
  await made.say('passed');
  assert.deepEqual(made.did, ['+opening', 'press mist', '+clear', '+misty', 'part', 'playing', 'thin']);
  await made.say('settled');
  await passed;
  assert.equal(made.did.at(-1), '-misty');
});
