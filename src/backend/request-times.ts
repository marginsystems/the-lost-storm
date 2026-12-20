import { exchange } from './api.ts';
import type { Answer, FetchFn, PlayerEventBody } from './api.ts';

export type Operation = 'load' | 'save' | 'tickets' | 'mint';

interface Totals {
  readonly zone: string;
  readonly operation: Operation;
  count: number;
  failed: number;
  total: number;
  worst: number;
  timed: number;
  server: number;
  paired: number;
}

export type TimedExchange = (operation: Operation, fetchFn: FetchFn, url: string, init: RequestInit) => Promise<Answer | null>;

export interface RequestTimes {
  request: TimedExchange;
  observeZone(read: () => string): void;
  drain(at: number): readonly PlayerEventBody[];
}

export function createRequestTimes(clock: () => number, play: () => string): RequestTimes {
  const totals: Map<string, Totals> = new Map<string, Totals>();
  let readZone: (() => string) | null = null;
  let session: string = play();
  const current = (): string => {
    const next: string = play();
    if (next !== session) totals.clear();
    session = next;
    return session;
  };
  return {
    observeZone(read: () => string): void {
      readZone = read;
    },
    async request(operation: Operation, fetchFn: FetchFn, url: string, init: RequestInit): Promise<Answer | null> {
      const owner: string = current();
      const zone: string = readZone?.() ?? 'boot';
      const key: string = `${operation}:${zone}`;
      const start: number = clock();
      const answer: Answer | null = await exchange(fetchFn, url, { ...init, priority: 'high' });
      if (owner !== current()) return answer;
      const elapsed: number = Math.max(0, Math.round(clock() - start));
      const row: Totals = totals.get(key) ?? { zone, operation, count: 0, failed: 0, total: 0, worst: 0, timed: 0, server: 0, paired: 0 };
      if (answer?.serverMs !== undefined && answer.status >= 200 && answer.status < 300 && answer.serverMs <= elapsed) {
        row.timed += 1;
        row.server += answer.serverMs;
        row.paired += elapsed;
      }
      row.count += 1;
      if (answer === null || answer.status < 200 || answer.status >= 300) row.failed += 1;
      row.total += elapsed;
      row.worst = Math.max(row.worst, elapsed);
      totals.set(key, row);
      return answer;
    },
    drain(at: number): readonly PlayerEventBody[] {
      current();
      const events: PlayerEventBody[] = [];
      for (const row of totals.values()) {
        const timing = row.timed === 0 ? {} : { server_count: row.timed, server_ms: Math.round(row.server / row.timed), paired_ms: Math.round(row.paired / row.timed) };
        events.push({ kind: 'network', at, zone: row.zone, fields: { operation: row.operation, count: row.count, failed: row.failed, mean_ms: Math.round(row.total / row.count), max_ms: row.worst, ...timing } });
      }
      totals.clear();
      return events;
    },
  };
}
