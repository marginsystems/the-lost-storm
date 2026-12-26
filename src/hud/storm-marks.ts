import type { KeyValueStore } from '../backend/backend.ts';
import { t } from '../../sim/text/translate.ts';
import type { MomentOutcome } from '../../sim/world/types.ts';

const MARK = { key: 'the-lost-storm.storm-marks', goal: 3 } as const;

interface Stamp {
  readonly day: number;
  readonly clears: number;
  readonly marks: number;
}

function readStamp(store: KeyValueStore, now: Date): Stamp {
  const today: number = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const [saved, progress, total] = (store.read(MARK.key) ?? '').split('/').map(Number);
  const marks: number = total !== undefined && Number.isSafeInteger(total) && total > 0 ? total : 0;
  const clears: number = progress !== undefined && Number.isInteger(progress) && progress > 0 && progress <= MARK.goal ? progress : 0;
  if (saved === today) return { day: saved, clears, marks };
  return { day: today, clears: 0, marks };
}

function progressLine(clears: number): string {
  return t('Daily Storm Mark · {clears}/{goal} moments', { clears, goal: MARK.goal });
}

export function markRecord(store: KeyValueStore, now: Date): string {
  const { clears, marks } = readStamp(store, now);
  return t('{daily} · Marks on this device: {marks}', { daily: progressLine(clears), marks });
}

export function earnMark(store: KeyValueStore, now: Date, outcome: MomentOutcome, heroes: readonly number[], hero: number): string | null {
  if (outcome !== 'resolved' || !heroes.includes(hero)) return null;
  const stamp: Stamp = readStamp(store, now);
  if (stamp.clears >= MARK.goal) return null;
  const clears: number = stamp.clears + 1;
  const done: boolean = clears === MARK.goal;
  const marks: number = stamp.marks + (done ? 1 : 0);
  if (!store.write(MARK.key, [stamp.day, clears, marks].join('/'))) return null;
  return done ? t('Storm Mark earned · Collect another tomorrow') : progressLine(clears);
}
