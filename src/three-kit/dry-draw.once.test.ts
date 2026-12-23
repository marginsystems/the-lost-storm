import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { PerspectiveCamera, Scene } from 'three';
import type { DryRenderer } from './dry-draw.ts';
import { compileWhatDraws, isDryRun } from './dry-draw.ts';

function skipNothing(): boolean {
  return false;
}

function fail(): void {
  throw new Error('the pass failed');
}

function counting(): { readonly renderer: DryRenderer; readonly drawn: () => number } {
  let drawn: number = 0;
  return {
    drawn: (): number => drawn,
    renderer: {
      render: (): void => {
        drawn += 1;
      },
      clear: (): void => undefined,
      compileAsync: (scene: Object3D): Promise<Object3D> => Promise.resolve(scene),
    },
  };
}

void test('a step that draws only once is still to do after a rehearsal, and done after its real draw', async (): Promise<void> => {
  const { renderer, drawn } = counting();
  const camera: PerspectiveCamera = new PerspectiveCamera();
  let stale: boolean = true;
  const once = (): void => {
    if (!stale) return;
    renderer.render(new Scene(), camera);
    stale = isDryRun(renderer);
  };
  await compileWhatDraws(renderer, skipNothing, once);
  assert.deepEqual([stale, drawn()], [true, 0]);
  once();
  once();
  assert.deepEqual([stale, drawn()], [false, 1]);
});

void test('only the renderer that rehearses is in a rehearsal, and a failed one leaves it', (): void => {
  const { renderer } = counting();
  const other: DryRenderer = counting().renderer;
  const seen: boolean[] = [];
  void compileWhatDraws(renderer, skipNothing, (): void => void seen.push(isDryRun(renderer), isDryRun(other)));
  assert.deepEqual(seen, [true, false]);
  assert.throws((): void => void compileWhatDraws(renderer, skipNothing, fail));
  assert.equal(isDryRun(renderer), false);
});
