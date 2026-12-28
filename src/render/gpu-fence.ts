import { generationOf, type ContextGeneration } from './gpu-context.ts';

export interface FenceContext {
  readonly canvas?: EventTarget;
  readonly SYNC_GPU_COMMANDS_COMPLETE: number;
  readonly SYNC_STATUS: number;
  readonly SIGNALED: number;
  readonly UNSIGNALED: number;
  isContextLost(): boolean;
  fenceSync(condition: number, flags: number): WebGLSync | null;
  getSyncParameter(sync: WebGLSync, pname: number): unknown;
  deleteSync(sync: WebGLSync | null): void;
  flush(): void;
}

export interface GpuBacklog {
  batches: number;
}

export interface GpuQueue {
  mark(submit?: 'flush' | 'present' | 'prepare'): number;
  finished(ticket: number): boolean;
  waiting(backlog?: GpuBacklog): number;
}

interface PendingFence {
  readonly sync: WebGLSync;
  readonly batch: number;
}

export function createGpuQueue(context: FenceContext | null): GpuQueue {
  const generation: ContextGeneration = generationOf(context?.canvas);
  let current: number = generation.value;
  const open: PendingFence[] = [];
  let batch: number = 0;
  let preparing: boolean = false;
  let placed: number = 0;
  let completed: number = 0;
  const ready = (gl: FenceContext): boolean => {
    const lost: boolean = gl.isContextLost();
    if (lost || current !== generation.value) {
      open.length = 0;
      preparing = false;
      completed = placed;
      current = generation.value;
    }
    return !lost;
  };
  const drain = (): void => {
    if (context === null || !ready(context)) return;
    while (open.length > 0) {
      const oldest: PendingFence | undefined = open[0];
      if (oldest === undefined) break;
      const status: unknown = context.getSyncParameter(oldest.sync, context.SYNC_STATUS);
      if (status === context.UNSIGNALED) break;
      if (status === context.SIGNALED) context.deleteSync(oldest.sync);
      else if (!ready(context) || open.length === 0) return;
      open.shift();
      completed += 1;
    }
  };
  return {
    mark(submit: 'flush' | 'present' | 'prepare' = 'prepare'): number {
      if (context === null || !ready(context)) return completed;
      const sync: WebGLSync | null = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync === null || current !== generation.value || context.isContextLost()) {
        drain();
        return completed;
      }
      if (!preparing || submit !== 'prepare') batch += 1;
      preparing = submit === 'prepare';
      open.push({ sync, batch });
      placed += 1;
      if (submit !== 'present') context.flush();
      return placed;
    },
    finished(ticket: number): boolean {
      drain();
      return completed >= ticket;
    },
    waiting(backlog?: GpuBacklog): number {
      drain();
      preparing = false;
      if (backlog !== undefined) {
        const oldest: PendingFence | undefined = open[0];
        backlog.batches = oldest === undefined ? 0 : batch - oldest.batch + 1;
      }
      return open.length;
    },
  };
}
