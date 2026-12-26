import type { Fields } from '../content/read.ts';
import type { CopyFrame } from './frame.ts';
import { readCopyFrame } from './frame.ts';
import type { Command } from '../world/command-types.ts';

export const COPY_VERSION: number = 1;

export const COPY_LIMITS: {
  readonly zoneChars: number;
  readonly events: number;
} = {
  zoneChars: 64,
  events: 500,
};

export const COPY_LEFT_REASONS = ['left', 'closed', 'refused'] as const;

export type CopyLeft = (typeof COPY_LEFT_REASONS)[number];

export type CopyServerFrame =
  | { readonly type: 'copy_enter'; readonly zone: string; readonly hero: number }
  | { readonly type: 'copy_frame'; readonly frame: CopyFrame; readonly events: readonly unknown[]; readonly ack: number | null; readonly frameSeq?: number; readonly dropped?: number }
  | { readonly type: 'copy_left'; readonly reason: CopyLeft };

function readFrame(value: unknown): CopyFrame | null {
  try {
    return readCopyFrame(value);
  } catch {
    return null;
  }
}

export function readSeq(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function readReason(value: unknown): CopyLeft | null {
  return COPY_LEFT_REASONS.find((reason: CopyLeft): boolean => reason === value) ?? null;
}

export function readCopyServerFrame(source: Fields): CopyServerFrame | null {
  switch (source['type']) {
    case 'copy_enter': {
      const zone: unknown = source['zone'];
      const hero: unknown = source['hero'];
      if (typeof zone !== 'string' || zone === '' || zone.length > COPY_LIMITS.zoneChars || typeof hero !== 'number' || !Number.isSafeInteger(hero)) return null;
      return { type: 'copy_enter', zone, hero };
    }
    case 'copy_frame': {
      const frame: CopyFrame | null = readFrame(source['frame']);
      const events: unknown = source['events'];
      if (frame === null || !Array.isArray(events) || events.length > COPY_LIMITS.events) return null;
      const frameSeq: number | null = readSeq(source['frameSeq']);
      const dropped: number | null = readSeq(source['dropped']);
      return { type: 'copy_frame', frame, events, ack: readSeq(source['ack']), ...(frameSeq === null ? {} : { frameSeq }), ...(dropped === null ? {} : { dropped }) };
    }
    case 'copy_left': {
      const reason: CopyLeft | null = readReason(source['reason']);
      return reason === null ? null : { type: 'copy_left', reason };
    }
    default:
      return null;
  }
}

export function copyCommandFrame(command: Command, seq: number): string {
  return JSON.stringify({ type: 'copy_command', command, seq });
}

export function copyEnterFrame(): string {
  return JSON.stringify({ type: 'copy_enter' });
}

export interface CopyQuality {
  readonly type: 'copy_quality';
  readonly ages: readonly number[];
  readonly gap: number;
  readonly jitter: number;
  readonly correction: number;
  readonly recovery: number | null;
  readonly drops: number;
  readonly bytesPerSec: number;
}

export function copyLeaveFrame(quality?: CopyQuality): string {
  return JSON.stringify({ type: 'copy_leave', quality });
}
