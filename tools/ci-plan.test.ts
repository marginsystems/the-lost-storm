import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AFFECTED, readRepository, selectTests } from './affected.ts';
import type { Selection } from './affected.ts';
import { movesFrames, outputsOf, partsFor, planOf, readSuite } from './ci-plan.ts';
import type { CiPlan, Suite } from './ci-plan.ts';

const { graph, testFiles } = readRepository('.', AFFECTED);

const PLAN_TEST = { files: 9000 } as const;

const NEVER = (): boolean => assert.fail('the fingerprint was not needed');

function planFor(suite: Suite, changed: readonly string[], moved: () => boolean = NEVER): CiPlan {
  const selection: Selection = selectTests(changed, graph, testFiles, AFFECTED);
  return planOf(suite, selection, changed, graph, testFiles, moved);
}

void test('a short set of tests stays in the one job, a long one is split over at most four', (): void => {
  assert.deepEqual(partsFor(5), []);
  assert.deepEqual(partsFor(600), []);
  assert.deepEqual(partsFor(601), [1, 2]);
  assert.deepEqual(partsFor(1600), [1, 2, 3]);
  assert.deepEqual(partsFor(9000), [1, 2, 3, 4]);
});

void test('a change to one screen starts no job besides the first', (): void => {
  assert.deepEqual(planFor('affected', ['src/hideout/chat-dock.css']), { here: true, parts: [], frames: false, balance: false });
  assert.deepEqual(planFor('affected', ['README.md']), { here: true, parts: [], frames: false, balance: false });
});

void test('the frame budgets run for the skill tree and the styles it is drawn under', (): void => {
  assert.equal(movesFrames(['src/hud/tree-panel.ts'], graph), true);
  assert.equal(movesFrames(['src/hud/tree.css'], graph), true);
  assert.equal(movesFrames(['data/skill-tree.json'], graph), true);
  assert.equal(movesFrames(['src/tokens.css'], graph), true);
  assert.equal(movesFrames(['src/render/ground.ts', 'data/monsters.json', 'sim/world/skills.ts'], graph), false);
  assert.equal(movesFrames(['src/hud/tree-panel.pause.test.ts'], graph), false);
});

void test('data that leaves the balance fingerprint alone starts no search', (): void => {
  assert.equal(planFor('affected', ['data/attachments.json'], (): boolean => false).balance, false);
  assert.equal(planFor('affected', ['data/skills.json'], (): boolean => true).balance, true);
  assert.equal(planFor('affected', ['sim/world/skills.ts']).balance, true);
});

void test('a change that can affect every test checks the frames too', (): void => {
  const plan: CiPlan = planFor('affected', ['package.json']);
  assert.equal(plan.here, false);
  assert.equal(plan.frames, true);
  assert.ok(plan.parts.length > 1);
});

void test('a diff git cannot make checks everything, the balance search too', (): void => {
  const many: readonly string[] = Array.from({ length: PLAN_TEST.files }, (_value: unknown, index: number): string => `sim/made-up-${index}.test.ts`);
  const plan: CiPlan = planOf('affected', { kind: 'everything', reason: 'no diff' }, null, graph, many, NEVER);
  assert.deepEqual(plan, { here: false, parts: [1, 2, 3, 4], frames: true, balance: true });
});

void test('the queue always checks the frames and leaves the tests to its own four jobs', (): void => {
  assert.deepEqual(planFor('queue', []), { here: false, parts: [], frames: true, balance: false });
});

void test('a tree nobody has proven runs in four parts, and the scheduled run searches the balance too', (): void => {
  assert.deepEqual(planFor('full', []), { here: false, parts: [1, 2, 3, 4], frames: true, balance: false });
  assert.deepEqual(planFor('isolated', []), { here: false, parts: [1, 2, 3, 4], frames: true, balance: true });
});

void test('the plan is written as one step output per line', (): void => {
  assert.equal(outputsOf({ here: false, parts: [1, 2], frames: true, balance: false }), 'here=false\nparts=[1,2]\nframes=true\nbalance=false');
});

void test('an unknown suite is refused', (): void => {
  assert.equal(readSuite('queue'), 'queue');
  assert.throws((): unknown => readSuite('done'), /not affected, queue, full or isolated/);
  assert.throws((): unknown => readSuite(undefined), /missing/);
});
