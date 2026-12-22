import type { FramePacer } from './render/paced-work.ts';

export const CLEAR_OUT = {
  frames: 12,
  frameBytes: 32 * 1024 * 1024,
} as const;

export type Reserve = (bytes: number) => ArrayBuffer;

function reserveBuffer(bytes: number): ArrayBuffer {
  return new ArrayBuffer(bytes);
}

export async function clearOut(pacer: FramePacer, reserve: Reserve = reserveBuffer): Promise<void> {
  const held: ArrayBuffer[] = [];
  const hold = async (left: number): Promise<void> => {
    if (left === 0) return;
    try {
      held.push(reserve(CLEAR_OUT.frameBytes));
    } catch {
      return;
    }
    await pacer.next();
    await hold(left - 1);
  };
  await hold(CLEAR_OUT.frames);
  held.length = 0;
}
