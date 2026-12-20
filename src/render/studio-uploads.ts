import type { GpuQueue } from './gpu-fence.ts';
import { createGpuQueue } from './gpu-fence.ts';
import type { FramePacer } from './paced-work.ts';
import { gpuPaced } from './paced-work.ts';

export const STUDIO_UPLOADS = {
  bytesPerFrame: 6 * 1024 * 1024,
} as const;

export function studioQueue(context: unknown): GpuQueue {
  return createGpuQueue(context instanceof WebGL2RenderingContext ? context : null);
}

export function studioPacer(pacer: FramePacer, queue: GpuQueue): FramePacer {
  return gpuPaced(pacer, queue);
}
