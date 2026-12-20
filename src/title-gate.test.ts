import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTitleGate, imageUrls, restPose, TITLE_GATE, type GatePass, type GatePose, type TitleGate } from './title-gate.ts';

interface Rig {
  readonly gate: TitleGate;
  readonly poses: GatePose[];
  readonly waits: { readonly ms: number; readonly task: () => void }[];
  readonly moves: string[];
  gone: boolean;
  still: boolean;
  painted: boolean;
}

function rig(): Rig {
  const poses: GatePose[] = [];
  const waits: { readonly ms: number; readonly task: () => void }[] = [];
  const moves: string[] = [];
  const state = { gone: false, still: false, painted: true };
  const gate: TitleGate = createTitleGate({
    show: (pose: GatePose): void => void poses.push(pose),
    push: (through: boolean): void => void moves.push(through ? 'push' : 'rest'),
    clear: (clear: boolean): void => void moves.push(clear ? 'clear' : 'solid'),
    painted: (): boolean => state.painted,
    prepare: (): Promise<void> => Promise.resolve(void moves.push('prepare')),
    styled: (): Promise<void> => Promise.resolve(void moves.push('styled')),
    left: (): boolean => state.gone,
    still: (): boolean => state.still,
    timers: {
      after: (ms: number, task: () => void): (() => void) => {
        waits.push({ ms, task });
        return (): void => undefined;
      },
    },
  });
  return Object.assign(state, { gate, poses, waits, moves });
}

void test('the gate stands ajar while the button is hovered or focused and shuts after', (): void => {
  assert.equal(restPose({ hovered: false, focused: false }), 'shut');
  const made: Rig = rig();
  made.gate.attend({ hovered: true });
  made.gate.attend({ focused: true });
  made.gate.attend({ hovered: false });
  made.gate.attend({ focused: false });
  assert.deepEqual(made.poses, ['ajar', 'ajar', 'ajar', 'shut']);
});

void test('a press opens the gate at once, starts the way on beside it and says when the leaves have swung', async (): Promise<void> => {
  const made: Rig = rig();
  let went: number = 0;
  let swung: boolean = false;
  const passed: Promise<void> = made.gate.through(async (pass: GatePass): Promise<void> => {
    went += 1;
    await pass.opened;
    swung = true;
    made.gone = true;
  });
  assert.deepEqual(made.poses, ['open']);
  assert.equal(went, 1);
  await Promise.resolve();
  assert.equal(swung, false);
  const wait: Rig['waits'][number] | undefined = made.waits[0];
  assert.ok(wait !== undefined);
  assert.equal(wait.ms, TITLE_GATE.passMs);
  made.gate.attend({ hovered: false });
  void made.gate.through((): Promise<void> => Promise.resolve(void (went += 1)));
  wait.task();
  await passed;
  assert.equal(went, 1);
  assert.ok(swung);
  assert.deepEqual(made.poses, ['open']);
});

void test('the gate shuts again when the title comes back, or when the way on never left it', async (): Promise<void> => {
  const made: Rig = rig();
  made.still = true;
  made.gate.attend({ hovered: true });
  await made.gate.through((): Promise<void> => Promise.resolve());
  assert.equal(made.poses.at(-1), 'ajar');
  await assert.rejects(made.gate.through((): Promise<void> => Promise.reject(new Error('lost'))));
  assert.equal(made.poses.at(-1), 'ajar');
  made.gate.returned({ hovered: false, focused: false });
  assert.equal(made.poses.at(-1), 'shut');
});

void test('the gate comes back ajar when the pointer or the focus is still on the button', (): void => {
  const made: Rig = rig();
  made.gate.returned({ hovered: true, focused: false });
  assert.equal(made.poses.at(-1), 'ajar');
  made.gate.attend({ hovered: false });
  assert.equal(made.poses.at(-1), 'shut');
  made.gate.returned({ hovered: false, focused: true });
  assert.equal(made.poses.at(-1), 'ajar');
});

void test('reduced motion goes on without waiting for a swing that is not drawn', async (): Promise<void> => {
  const made: Rig = rig();
  made.still = true;
  let went: boolean = false;
  await made.gate.through(async (pass: GatePass): Promise<void> => {
    await pass.opened;
    await pass.cross();
    went = true;
  });
  assert.ok(went);
  assert.equal(made.waits.length, 0);
  assert.ok(!made.moves.includes('push') && !made.moves.includes('clear'));
});

void test('the painted layers name the pictures to wait for', (): void => {
  assert.deepEqual(imageUrls('url("https://x.test/a.webp"), none, url("data:image/webp;base64,AA")'), ['https://x.test/a.webp', 'data:image/webp;base64,AA']);
  assert.deepEqual(imageUrls('none'), []);
});
