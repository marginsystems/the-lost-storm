import type { SupporterTier } from '../../sim/content/supporter.ts';
import { SUPPORTER_PERKS, tierReaches } from '../../sim/content/supporter.ts';
import type { SupporterApi, SupporterWallEntry, SupporterWallPayload } from '../backend/supporter-api.ts';
import { createSupporterApi } from '../backend/supporter-api.ts';
import { readServerUrl } from '../backend/server-url.ts';
import type { ServerUrl } from '../backend/server-url.ts';

export const PATRON_ROLL = {
  freshMs: 60_000,
  asked: 200,
} as const;

export const PATRON_TIER_ORDER: readonly SupporterTier[] = ['warden', 'stormkeeper', 'wayfarer'];

export interface PatronEntry {
  readonly displayName: string;
  readonly tier: SupporterTier;
}

export type RollState =
  | { readonly kind: 'reading' }
  | { readonly kind: 'names'; readonly entries: readonly PatronEntry[] }
  | { readonly kind: 'unreachable' };

export interface PatronRoll {
  state(): RollState;
  read(now: number): void;
  subscribe(listener: () => void): () => void;
}

const NEEDED: SupporterTier = SUPPORTER_PERKS.roll;

export function carvedEntries(entries: readonly SupporterWallEntry[]): readonly PatronEntry[] {
  const carved: PatronEntry[] = [];
  for (const tier of PATRON_TIER_ORDER) {
    if (!tierReaches(tier, NEEDED)) continue;
    for (const entry of entries) {
      if (entry.tier === tier) carved.push({ displayName: entry.displayName, tier: entry.tier });
    }
  }
  return carved;
}

export function carvedNames(entries: readonly SupporterWallEntry[]): readonly string[] {
  return carvedEntries(entries).map((entry: PatronEntry): string => entry.displayName);
}

export function createPatronRoll(api: Pick<SupporterApi, 'wall'>): PatronRoll {
  let state: RollState = { kind: 'reading' };
  let readAt: number | null = null;
  const listeners: Set<() => void> = new Set<() => void>();
  const notify = (): void => {
    for (const listener of listeners) listener();
  };
  const ask = async (now: number): Promise<void> => {
    readAt = now;
    const wall: SupporterWallPayload = await api.wall(PATRON_ROLL.asked);
    if (wall.live) {
      state = { kind: 'names', entries: carvedEntries(wall.supporters) };
      notify();
    } else if (state.kind === 'reading') {
      state = { kind: 'unreachable' };
      notify();
    }
  };
  return {
    state: (): RollState => state,
    read(now: number): void {
      if (readAt !== null && now - readAt < PATRON_ROLL.freshMs) return;
      void ask(now);
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
  };
}

export function patronRollFrom(serverUrl: string | undefined): PatronRoll | null {
  const server: ServerUrl = readServerUrl(serverUrl);
  return server.kind === 'ok' ? createPatronRoll(createSupporterApi(server.url)) : null;
}
