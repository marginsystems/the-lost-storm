import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGateStage, TITLE_GATE, type GateStage } from './title-gate.ts';

interface Rig {
  readonly stage: GateStage;
  readonly did: string[];
  readonly pass: (ms: number) => void;
}

function rig(): Rig {
  const did: string[] = [];
  const due: Map<number, { readonly at: number; readonly task: () => void }> = new Map();
  let now: number = 0;
  let next: number = 0;
  const stage: GateStage = createGateStage({
    put: (away: boolean): void => void did.push(away ? 'away' : 'back'),
    raise: (): void => void did.push('raise'),
    decode: (): Promise<void> => Promise.resolve(void did.push('decode')),
    stand: (): void => void did.push('stand'),
    timers: {
      after: (ms: number, task: () => void): (() => void) => {
        next += 1;
        const id: number = next;
        due.set(id, { at: now + ms, task });
        return (): void => void due.delete(id);
      },
    },
  });
  const pass = (ms: number): void => {
    now += ms;
    for (const [id, wait] of due) {
      if (wait.at > now) continue;
      due.delete(id);
      wait.task();
    }
  };
  return { stage, did, pass };
}

void test('the gate scene is put away only after the title has finished leaving', (): void => {
  const made: Rig = rig();
  made.stage.left();
  made.pass(TITLE_GATE.awayMs - 1);
  assert.deepEqual(made.did, []);
  made.pass(1);
  assert.deepEqual(made.did, ['away']);
});

void test('a title that comes back first keeps its scene as it is', (): void => {
  const made: Rig = rig();
  made.stage.left();
  made.pass(TITLE_GATE.awayMs / 2);
  made.stage.returned();
  made.pass(TITLE_GATE.awayMs);
  assert.deepEqual(made.did, []);
});

void test('a scene that was put away comes back and is raised again, every time', (): void => {
  const made: Rig = rig();
  for (let round: number = 0; round < 2; round += 1) {
    made.stage.left();
    made.pass(TITLE_GATE.awayMs);
    made.stage.returned();
  }
  assert.deepEqual(made.did, ['away', 'back', 'raise', 'away', 'back', 'raise']);
});

void test('a scene asked for before the title shows is decoded first, stands whole, and is not raised a second time', async (): Promise<void> => {
  const made: Rig = rig();
  made.stage.left();
  made.pass(TITLE_GATE.awayMs);
  await made.stage.prepare();
  made.stage.returned();
  assert.deepEqual(made.did, ['away', 'decode', 'back', 'stand']);
});

void test('asking for a scene that is still in the page only keeps it there', async (): Promise<void> => {
  const made: Rig = rig();
  made.stage.left();
  await made.stage.prepare();
  made.pass(TITLE_GATE.awayMs);
  assert.deepEqual(made.did, []);
});
