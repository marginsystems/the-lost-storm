import type { GpuBacklog } from './render/gpu-fence.ts';

export interface FramePressure {
  begin(inSquare: boolean): number;
  read(): number;
  drawDepth(inSquare: boolean): number;
}

export function framePressure(stage: { gpuQueued(backlog: GpuBacklog): number }): FramePressure {
  const backlog: GpuBacklog = { batches: 0 };
  let sampled: number | null = null;
  const read = (): number => {
    sampled ??= stage.gpuQueued(backlog);
    return sampled;
  };
  return {
    begin(inSquare: boolean): number {
      sampled = null;
      return inSquare ? 0 : read();
    },
    read,
    drawDepth(inSquare: boolean): number {
      const queued: number = read();
      return inSquare ? backlog.batches : queued;
    },
  };
}
