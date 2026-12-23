import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TITLE_LOAD, TITLE_PROGRESS, createTitleProgress } from './title-progress.ts';
import type { FileCounts, TitleProgress } from './title-progress.ts';

interface Rig {
  readonly progress: TitleProgress;
  readonly files: FileCounts;
  readonly seal: number[];
  readonly told: Map<string, string>;
  readonly marks: string[];
}

function rig(): Rig {
  const seal: number[] = [];
  const marks: string[] = [];
  const told: Map<string, string> = new Map<string, string>();
  const files: FileCounts = { onProgress: (): void => undefined };
  const progress: TitleProgress = createTitleProgress({
    line: { classList: { add: (token: string): void => void marks.push(token) }, style: { setProperty: (name: string, value: string): void => void told.set(name, value) }, setAttribute: (name: string, value: string): void => void told.set(name, value) },
    seal: (share: number): void => void seal.push(share),
    files,
  });
  return { progress, files, seal, told, marks };
}

void test('the weights of the load add up to the whole', (): void => {
  assert.ok(Math.abs(Object.values(TITLE_LOAD).reduce((sum: number, weight: number): number => sum + weight, 0) - 1) < 1e-9);
});

void test('the first files of a long load do not read as a finished one', (): void => {
  const made: Rig = rig();
  made.files.onProgress('a.glb', 1, 1);
  assert.ok((made.seal.at(-1) ?? 1) <= TITLE_LOAD.models / TITLE_PROGRESS.expectedFiles + 1e-9);
  made.files.onProgress('b.glb', 60, 120);
  assert.ok(Math.abs((made.seal.at(-1) ?? 0) - TITLE_LOAD.models / 2) < 1e-9);
});

void test('the line and the seal always tell the same share, and it only grows', (): void => {
  const made: Rig = rig();
  made.progress.report('settings', 1, 1);
  made.progress.report('scene', 1, 4);
  made.progress.report('scene', 0, 4);
  assert.deepEqual(made.seal, made.seal.toSorted((a: number, b: number): number => a - b));
  assert.equal(made.told.get('--share'), (made.seal.at(-1) ?? 0).toFixed(4));
  assert.equal(made.told.get('aria-valuenow'), String(Math.floor((made.seal.at(-1) ?? 0) * 100)));
});

void test('a finished load is full, hands its line over and stops counting files', (): void => {
  const made: Rig = rig();
  made.progress.finish();
  assert.equal(made.seal.at(-1), 1);
  assert.deepEqual(made.marks, [TITLE_PROGRESS.doneClass]);
  const told: number = made.seal.length;
  made.files.onProgress('late.glb', 1, 200);
  assert.equal(made.seal.length, told);
});
