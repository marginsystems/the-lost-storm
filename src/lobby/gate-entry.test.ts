import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GatePass } from '../title-gate.ts';
import { enterThroughGate } from './gate-entry.ts';

interface Rig {
  readonly did: string[];
  readonly pass: GatePass;
  readonly open: () => void;
  readonly draw: (drawn: boolean) => void;
  readonly fail: () => void;
  readonly entered: Promise<void>;
}

const settle = async (turns: number = 12): Promise<void> => {
  if (turns === 0) return;
  await Promise.resolve();
  await settle(turns - 1);
};

interface Later<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (reason: Error) => void;
}

function unset(): void {
  assert.fail('not settled yet');
}

function later<T>(): Later<T> {
  let finish: (value: T) => void = unset;
  let refuse: (reason: Error) => void = unset;
  const promise: Promise<T> = new Promise<T>((resolve: (value: T) => void, reject: (reason: Error) => void): void => {
    finish = resolve;
    refuse = reject;
  });
  return { promise, resolve: (value: T): void => finish(value), reject: (reason: Error): void => refuse(reason) };
}

function rig(): Rig {
  const did: string[] = [];
  const opened: Later<void> = later<void>();
  const ready: Later<boolean> = later<boolean>();
  const pass: GatePass = { opened: opened.promise, cross: (): Promise<void> => Promise.resolve(void did.push('cross')) };
  const entered: Promise<void> = enterThroughGate(pass, {
    ready: (): Promise<boolean> => {
      did.push('get ready');
      return ready.promise;
    },
    hold: async (wait: Promise<boolean>): Promise<void> => {
      did.push('hold');
      await wait;
    },
    approach: (): void => void did.push('approach'),
    reveal: (): void => void did.push('reveal'),
    covered: (): Promise<void> => Promise.resolve(void did.push('covered')),
  });
  return { did, pass, entered, open: opened.resolve, draw: ready.resolve, fail: (): void => ready.reject(new Error('lost')) };
}

void test('the lobby gets ready beside the swing, and the title leaves only after the lobby has drawn', async (): Promise<void> => {
  const made: Rig = rig();
  assert.deepEqual(made.did, ['get ready']);
  made.open();
  await settle();
  assert.deepEqual(made.did, ['get ready', 'hold']);
  made.draw(true);
  await made.entered;
  assert.deepEqual(made.did, ['get ready', 'hold', 'approach', 'cross', 'reveal']);
});

void test('a lobby that is ready first still waits for the gate to open', async (): Promise<void> => {
  const made: Rig = rig();
  made.draw(true);
  await settle();
  assert.deepEqual(made.did, ['get ready']);
  made.open();
  await made.entered;
  assert.equal(made.did.at(-1), 'reveal');
});

async function lost(lose: (made: Rig) => void): Promise<void> {
  const made: Rig = rig();
  made.open();
  lose(made);
  await made.entered;
  assert.deepEqual(made.did, ['get ready', 'hold', 'covered']);
}

void test('a lobby that never draws goes in under the cover instead of showing an empty scene', async (): Promise<void> => {
  await lost((made: Rig): void => made.draw(false));
  await lost((made: Rig): void => made.fail());
});
