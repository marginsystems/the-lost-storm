import type { QualityTier } from './mobile/quality.ts';
import type { FramePacer } from './render/paced-work.ts';

export const CLEAR_OUT = {
  impossibleBytes: 16 * 1024 * 1024 * 1024,
} as const;

export type Reserve = (bytes: number) => ArrayBuffer;

function reserveBuffer(bytes: number): ArrayBuffer {
  return new ArrayBuffer(bytes);
}

function refused(reserve: Reserve): boolean {
  try {
    reserve(CLEAR_OUT.impossibleBytes);
    return false;
  } catch {
    return true;
  }
}

export async function clearOut(pacer: FramePacer, reserve: Reserve = reserveBuffer): Promise<boolean> {
  await pacer.next();
  const cleaned: boolean = refused(reserve);
  await pacer.next();
  return cleaned;
}

export async function clearOutOn(tier: Pick<QualityTier, 'releaseOtherZones'>, pacer: FramePacer, reserve: Reserve = reserveBuffer): Promise<void> {
  if (!tier.releaseOtherZones) await clearOut(pacer, reserve);
}
