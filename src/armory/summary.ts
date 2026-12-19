import { isFields } from '../../sim/content/read.ts';

const HISTORY = { limit: 3 } as const;

interface Sale {
  readonly price: number;
  readonly level: number;
  readonly rarity: string;
  readonly soldAt: string;
}

export interface Summary {
  readonly listed: number;
  readonly sales: readonly Sale[];
}

function whole(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function readSummary(body: unknown): Summary | null {
  if (!isFields(body) || !whole(body['listed']) || !Array.isArray(body['sales']) || body['sales'].length > HISTORY.limit) return null;
  const rows: readonly unknown[] = body['sales'];
  const sales: Sale[] = [];
  for (const row of rows) {
    if (!isFields(row)) return null;
    const { price, level, rarity, soldAt } = row;
    if (!whole(price) || price === 0 || !whole(level) || level === 0 || typeof rarity !== 'string' ||
      typeof soldAt !== 'string' || !Number.isFinite(Date.parse(soldAt))) return null;
    sales.push({ price, level, rarity, soldAt });
  }
  return { listed: body['listed'], sales };
}
