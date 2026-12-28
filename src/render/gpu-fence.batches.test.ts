import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSceneDraw, type SceneDraw } from '../frame-gate.ts';
import type { FenceContext, GpuBacklog, GpuQueue } from './gpu-fence.ts';
import { createGpuQueue } from './gpu-fence.ts';

class PendingWork implements FenceContext {
  readonly SYNC_GPU_COMMANDS_COMPLETE = 1;
  readonly SYNC_STATUS = 2;
  readonly SIGNALED = 3;
  readonly UNSIGNALED = 4;
  readonly tickets: WebGLSync[] = [];
  completed: number = 0;
  lost: boolean = false;

  fenceSync(): WebGLSync {
    const sync: WebGLSync = {};
    this.tickets.push(sync);
    return sync;
  }

  getSyncParameter(sync: WebGLSync): number {
    return this.tickets.indexOf(sync) < this.completed ? this.SIGNALED : this.UNSIGNALED;
  }

  isContextLost(): boolean { return this.lost; }
  flush(): void {}
  deleteSync(): void {}
}

function batches(queue: GpuQueue): number {
  const backlog: GpuBacklog = { batches: -1 };
  queue.waiting(backlog);
  return backlog.batches;
}

void test('a burst of visitor preparation counts once and every queued scene still counts separately', (): void => {
  const context: PendingWork = new PendingWork();
  const queue: GpuQueue = createGpuQueue(context);
  const draw: SceneDraw = createSceneDraw();
  const first: number = queue.mark('present');
  for (let i: number = 0; i < 20; i += 1) queue.mark();
  assert.equal(queue.waiting(), 21);
  assert.equal(batches(queue), 2);
  assert.equal(draw(0, batches(queue), false), true);
  const last: number = queue.mark('flush');
  assert.equal(draw(16, batches(queue), false), false);
  context.completed = first;
  assert.equal(draw(32, batches(queue), false), true);
  context.completed = last - 2;
  assert.equal(queue.finished(last - 2), true);
  assert.equal(queue.finished(last - 1), false);
  assert.equal(batches(queue), 2);
  context.completed += 1;
  assert.equal(batches(queue), 1);
  context.completed = last;
  assert.equal(batches(queue), 0);
});

void test('draws and frame boundaries split preparation even while scenes are deferred', (): void => {
  const context: PendingWork = new PendingWork();
  const queue: GpuQueue = createGpuQueue(context);
  queue.mark();
  queue.mark();
  assert.equal(batches(queue), 1);
  queue.mark();
  queue.mark('present');
  queue.mark();
  queue.mark();
  assert.equal(batches(queue), 4);
  context.lost = true;
  assert.equal(batches(queue), 0);
  context.lost = false;
  queue.mark();
  assert.equal(batches(queue), 1);
  queue.mark('flush');
  queue.mark('present');
  assert.equal(batches(queue), 3);
});
