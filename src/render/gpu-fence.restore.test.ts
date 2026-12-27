import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { test } from 'node:test';
import { createGpuQueue, type FenceContext, type GpuQueue } from './gpu-fence.ts';

class RestoringContext implements FenceContext {
  readonly canvas: EventTarget = new EventTarget();
  readonly SYNC_GPU_COMMANDS_COMPLETE = 1;
  readonly SYNC_STATUS = 2;
  readonly SIGNALED = 3;
  readonly UNSIGNALED = 4;
  readonly live: Set<WebGLSync> = new Set<WebGLSync>();
  lost: boolean = false;
  loseOnMark: boolean = false;
  unreadable: boolean = false;
  signalled: boolean = false;
  flushes: number = 0;
  deletions: number = 0;

  isContextLost(): boolean {
    return this.lost;
  }

  lose(): void {
    this.lost = true;
    this.live.clear();
    this.canvas.dispatchEvent(new Event('webglcontextlost'));
  }

  restore(): void {
    this.lost = false;
    this.canvas.dispatchEvent(new Event('webglcontextrestored'));
  }

  fenceSync(): WebGLSync {
    assert.equal(this.lost, false);
    const sync: WebGLSync = {};
    this.live.add(sync);
    if (this.loseOnMark) this.lose();
    return sync;
  }

  getSyncParameter(sync: WebGLSync): number | null {
    assert.equal(this.live.has(sync), true);
    if (this.unreadable) {
      this.unreadable = false;
      this.live.delete(sync);
      return null;
    }
    return this.signalled ? this.SIGNALED : this.UNSIGNALED;
  }

  deleteSync(sync: WebGLSync | null): void {
    assert.ok(sync !== null && this.live.delete(sync));
    this.deletions += 1;
  }

  flush(): void {
    assert.equal(this.lost, false);
    this.flushes += 1;
  }
}

void test('restoring between polls retires old tickets without touching invalid fences or skipping a new frame', (): void => {
  const gl: RestoringContext = new RestoringContext();
  const frames: GpuQueue = createGpuQueue(gl);
  const links: GpuQueue = createGpuQueue(gl);
  const old: number = frames.mark('present');
  const link: number = links.mark();
  gl.lose();
  gl.restore();
  const fresh: number = frames.mark('present');
  assert.equal(frames.finished(old), true);
  assert.equal(frames.finished(fresh), false);
  assert.equal(frames.waiting(), 1);
  assert.equal(links.finished(link), true);
  assert.equal(links.waiting(), 0);
  gl.signalled = true;
  assert.equal(frames.finished(fresh), true);
  assert.equal(gl.deletions, 1);
  assert.equal(getEventListeners(gl.canvas, 'webglcontextrestored').length, 1);
});

void test('a lost context cannot accept or flush a fence, even if it returns a handle during loss', (): void => {
  const gl: RestoringContext = new RestoringContext();
  const queue: GpuQueue = createGpuQueue(gl);
  const old: number = queue.mark('present');
  gl.loseOnMark = true;
  const interrupted: number = queue.mark();
  const missed: number = queue.mark();
  assert.equal(gl.flushes, 0);
  gl.restore();
  assert.equal(queue.finished(old), true);
  assert.equal(queue.finished(interrupted), true);
  assert.equal(queue.finished(missed), true);
  assert.equal(queue.waiting(), 0);
});

void test('an unreadable status retires just that ticket without deleting an invalid handle', (): void => {
  const gl: RestoringContext = new RestoringContext();
  const queue: GpuQueue = createGpuQueue(gl);
  const old: number = queue.mark();
  const later: number = queue.mark();
  gl.unreadable = true;
  assert.equal(queue.finished(old), true);
  assert.equal(queue.finished(later), false);
  assert.equal(queue.waiting(), 1);
  gl.signalled = true;
  assert.equal(queue.waiting(), 0);
  assert.equal(gl.deletions, 1);
});
