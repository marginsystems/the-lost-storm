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

export type RollState = { readonly kind: 'reading' } | { readonly kind: 'names'; readonly names: readonly string[] } | { readonly kind: 'unreachable' };

export interface PatronRoll {
  state(): RollState;
  read(now: number): void;
}

const NEEDED: SupporterTier = SUPPORTER_PERKS.roll;

export function carvedNames(entries: readonly SupporterWallEntry[]): readonly string[] {
  return entries.flatMap((entry: SupporterWallEntry): string[] => (tierReaches(entry.tier, NEEDED) ? [entry.displayName] : []));
}

export function createPatronRoll(api: Pick<SupporterApi, 'wall'>): PatronRoll {
  let state: RollState = { kind: 'reading' };
  let readAt: number | null = null;
  const ask = async (now: number): Promise<void> => {
    readAt = now;
    const wall: SupporterWallPayload = await api.wall(PATRON_ROLL.asked);
    if (wall.live) state = { kind: 'names', names: carvedNames(wall.supporters) };
    else if (state.kind === 'reading') state = { kind: 'unreachable' };
  };
  return {
    state: (): RollState => state,
    read(now: number): void {
      if (readAt !== null && now - readAt < PATRON_ROLL.freshMs) return;
      void ask(now);
    },
  };
}

export function patronRollFrom(serverUrl: string | undefined): PatronRoll | null {
  const server: ServerUrl = readServerUrl(serverUrl);
  return server.kind === 'ok' ? createPatronRoll(createSupporterApi(server.url)) : null;
}
