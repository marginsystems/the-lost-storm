import { t } from '../../sim/text/translate.ts';

export const DPS_METER = {
  shortMs: 5_000,
  mediumMs: 30_000,
  msPerSecond: 1_000,
  minMapSeconds: 1,
  compactAt: 1_000,
  wholeCompactAt: 100_000,
  compactHead: 256,
} as const;

export interface DpsReading {
  readonly short: number;
  readonly medium: number;
  readonly map: number;
}

export interface DpsMeter {
  record(now: number, amount: number): void;
  reset(): void;
  reading(now: number): DpsReading | null;
}

interface Sample {
  readonly at: number;
  amount: number;
}

export function formatDps(value: number): string {
  if (!(value > 0) || !Number.isFinite(value)) return '0';
  if (value >= DPS_METER.wholeCompactAt) return `${String(Math.round(value / DPS_METER.compactAt))}k`;
  if (value >= DPS_METER.compactAt) return `${(value / DPS_METER.compactAt).toFixed(1)}k`;
  return String(Math.round(value));
}

export function describeDps(reading: DpsReading): string {
  return t('DPS {short} / {medium} / {map}', {
    short: formatDps(reading.short),
    medium: formatDps(reading.medium),
    map: formatDps(reading.map),
  });
}

export function createDpsMeter(): DpsMeter {
  const samples: Sample[] = [];
  let head: number = 0;
  let mapTotal: number = 0;
  let mapStartedAt: number | null = null;

  const prune = (now: number): void => {
    const cutoff: number = now - DPS_METER.mediumMs;
    while (head < samples.length) {
      const sample: Sample | undefined = samples[head];
      if (sample === undefined || sample.at >= cutoff) break;
      head += 1;
    }
    if (head === samples.length) {
      samples.length = 0;
      head = 0;
    } else if (head >= DPS_METER.compactHead && head * 2 >= samples.length) {
      const remaining: number = samples.length - head;
      for (let index: number = 0; index < remaining; index += 1) {
        const moved: Sample | undefined = samples[head + index];
        if (moved !== undefined) samples[index] = moved;
      }
      samples.length = remaining;
      head = 0;
    }
  };

  return {
    record(now: number, amount: number): void {
      if (!(amount > 0) || !Number.isFinite(amount)) return;
      mapStartedAt ??= now;
      mapTotal += amount;
      const last: Sample | undefined = samples.length > head ? samples[samples.length - 1] : undefined;
      if (last !== undefined && last.at === now) last.amount += amount;
      else samples.push({ at: now, amount });
      prune(now);
    },
    reset(): void {
      samples.length = 0;
      head = 0;
      mapTotal = 0;
      mapStartedAt = null;
    },
    reading(now: number): DpsReading | null {
      if (mapStartedAt === null || mapTotal <= 0) return null;
      prune(now);
      const shortCutoff: number = now - DPS_METER.shortMs;
      let shortSum: number = 0;
      let mediumSum: number = 0;
      for (let index: number = head; index < samples.length; index += 1) {
        const sample: Sample | undefined = samples[index];
        if (sample === undefined) continue;
        mediumSum += sample.amount;
        if (sample.at >= shortCutoff) shortSum += sample.amount;
      }
      const elapsedSeconds: number = Math.max(DPS_METER.minMapSeconds, (now - mapStartedAt) / DPS_METER.msPerSecond);
      return {
        short: shortSum / (DPS_METER.shortMs / DPS_METER.msPerSecond),
        medium: mediumSum / (DPS_METER.mediumMs / DPS_METER.msPerSecond),
        map: mapTotal / elapsedSeconds,
      };
    },
  };
}
