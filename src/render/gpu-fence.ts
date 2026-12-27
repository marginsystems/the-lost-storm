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

export interface GpuQueue {
  mark(submit?: 'flush' | 'present'): number;
  finished(ticket: number): boolean;
  waiting(): number;
}

export function createGpuQueue(context: FenceContext | null): GpuQueue {
  const generation: ContextGeneration = generationOf(context?.canvas);
  let current: number = generation.value;
  const open: WebGLSync[] = [];
  let placed: number = 0;
  let completed: number = 0;
  const ready = (gl: FenceContext): boolean => {
    const lost: boolean = gl.isContextLost();
    if (lost || current !== generation.value) {
      open.length = 0;
      completed = placed;
      current = generation.value;
    }
    return !lost;
  };
  const drain = (): void => {
    if (context === null || !ready(context)) return;
    while (open.length > 0) {
      const oldest: WebGLSync | undefined = open[0];
      if (oldest === undefined) break;
      const status: unknown = context.getSyncParameter(oldest, context.SYNC_STATUS);
      if (status === context.UNSIGNALED) break;
      if (status === context.SIGNALED) context.deleteSync(oldest);
      else if (!ready(context) || open.length === 0) return;
      open.shift();
      completed += 1;
    }
  };
  return {
    mark(submit: 'flush' | 'present' = 'flush'): number {
      if (context === null || !ready(context)) return completed;
      const sync: WebGLSync | null = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync === null || current !== generation.value || context.isContextLost()) {
        drain();
        return completed;
      }
      open.push(sync);
      placed += 1;
      if (submit === 'flush') context.flush();
      return placed;
    },
    finished(ticket: number): boolean {
      drain();
      return completed >= ticket;
    },
    waiting(): number {
      drain();
      return open.length;
    },
  };
}
