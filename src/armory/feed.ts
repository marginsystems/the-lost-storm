const FEED = { maxPages: 100, maxGold: 1000000, minuteMs: 60000, hourMinutes: 60, dayMinutes: 1440 } as const;

export interface Feed<T> {
  readonly rows: readonly T[];
  readonly page: number;
  readonly more: boolean;
}

export function extend<T extends { readonly id: string }>(feed: Feed<T>, next: Feed<T>): Feed<T> {
  const known: Set<string> = new Set<string>(feed.rows.map((row: T): string => row.id));
  const added: T[] = [];
  for (const row of next.rows) {
    if (known.has(row.id)) continue;
    known.add(row.id);
    added.push(row);
  }
  return {
    rows: [...feed.rows, ...added],
    page: next.page,
    more: next.more && next.page < FEED.maxPages,
  };
}

export function goldLimit(text: string): number | null {
  const digits: string = text.replace(/\D/g, '');
  const value: number = Number(digits);
  return value === 0 ? null : Math.min(FEED.maxGold, value);
}

export function age(from: string, now: number): string {
  const minutes: number = Math.max(0, Math.floor((now - Date.parse(from)) / FEED.minuteMs));
  if (minutes < 1) return 'now';
  if (minutes < FEED.hourMinutes) return `${minutes}m`;
  if (minutes < FEED.dayMinutes) return `${Math.floor(minutes / FEED.hourMinutes)}h`;
  return `${Math.floor(minutes / FEED.dayMinutes)}d`;
}
