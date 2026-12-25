import type { Fields } from '../../sim/content/read.ts';
import { isFields } from '../../sim/content/read.ts';
import type { LootTicket } from '../../sim/world/ledger.ts';
import type { KeyValueStore } from './backend.ts';

export const TICKET_AGES_KEY: string = 'the-lost-storm.ticket-ages.v1';

export const TICKET_AGES: { readonly slackMs: number } = { slackMs: 60_000 };

export interface TicketAges {
  firstSeen(id: number): number | undefined;
  note(received: readonly LootTicket[], at: number, lifeMs: number): void;
}

function parsed(text: string | null): Fields {
  if (text === null) return {};
  try {
    const value: unknown = JSON.parse(text);
    return isFields(value) ? value : {};
  } catch {
    return {};
  }
}

export function readTicketAges(text: string | null): Map<number, number> {
  const ages: Map<number, number> = new Map<number, number>();
  for (const [key, at] of Object.entries(parsed(text))) {
    const id: number = Number(key);
    if (Number.isSafeInteger(id) && id >= 1 && typeof at === 'number' && Number.isFinite(at)) ages.set(id, at);
  }
  return ages;
}

function believable(first: number | undefined, at: number, lifeMs: number): boolean {
  return first !== undefined && first <= at && at - first < lifeMs + TICKET_AGES.slackMs;
}

export function createTicketAges(store: KeyValueStore): TicketAges {
  const seen: Map<number, number> = new Map<number, number>();
  return {
    firstSeen: (id: number): number | undefined => seen.get(id),
    note(received: readonly LootTicket[], at: number, lifeMs: number): void {
      for (const [id, first] of readTicketAges(store.read(TICKET_AGES_KEY))) seen.set(id, Math.min(first, seen.get(id) ?? first));
      const ids: ReadonlySet<number> = new Set<number>(received.map((ticket: LootTicket): number => ticket.id));
      let changed: boolean = false;
      for (const [id, first] of seen) {
        if (ids.has(id) || (first <= at && at - first < lifeMs)) continue;
        seen.delete(id);
        changed = true;
      }
      for (const { id } of received) {
        if (believable(seen.get(id), at, lifeMs)) continue;
        seen.set(id, at);
        changed = true;
      }
      if (changed) store.write(TICKET_AGES_KEY, JSON.stringify(Object.fromEntries(seen)));
    },
  };
}
