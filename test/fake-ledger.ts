import type { Content, ItemBaseDef, MonsterDef, RarityDef } from '../sim/content/types.ts';
import type { MomentDef } from '../sim/content/moment-types.ts';
import { isFields } from '../sim/content/read.ts';
import { rollLeaned } from '../sim/items.ts';
import { createRng } from '../sim/rng.ts';
import type { ItemInstance } from '../sim/world/types.ts';

export interface FakeTicket {
  readonly id: number;
  readonly accountId: string;
  readonly seed: number;
  readonly issuedAt: number;
  state: 'open' | 'minted' | 'refused' | 'expired';
  itemId: string | null;
}

export interface FakeLedgerItem {
  readonly id: string;
  readonly accountId: string;
  readonly base: string;
  readonly rarity: string;
  readonly level: number;
  readonly affixes: ItemInstance['affixes'];
}

export interface FakeLedgerAnswer {
  readonly status: number;
  readonly body: unknown;
}

export interface FakeLedger {
  readonly tickets: FakeTicket[];
  readonly items: FakeLedgerItem[];
  answer(accountId: string, method: string, path: string, body: unknown, now: number): FakeLedgerAnswer | null;
}

interface Plan {
  readonly level: number;
  readonly base: string | null;
  readonly rarity: string | null;
  readonly floor: string | null;
  readonly zone: string | null;
}

export const FAKE_TICKETS: { readonly outstanding: number; readonly lifeMs: number } = { outstanding: 16, lifeMs: 900_000 };

const ID_CHARS: number = 22;

function refused(status: number, code: string): FakeLedgerAnswer {
  return { status, body: { error: { code, message: code } } };
}

function text(source: unknown, key: string): string | null {
  const value: unknown = isFields(source) ? source[key] : null;
  return typeof value === 'string' && value !== '' ? value : null;
}

function rankOf(content: Content, rarity: string | null): number {
  return rarity === null ? -1 : content.rarities.findIndex((candidate: RarityDef): boolean => candidate.id === rarity);
}

function fightPlanFor(content: Content, source: unknown, level: number): Plan | null {
  const kind: string | null = text(source, 'kind');
  const monster: MonsterDef | undefined = content.monsters.get(text(source, 'monster') ?? '');
  const moment: MomentDef | undefined = content.moments.defs.get(text(source, 'moment') ?? '');
  const zone: string | null = text(source, 'zone');
  switch (kind ?? '') {
    case 'monster':
      return monster === undefined || monster.boss !== null || monster.loot.itemChance <= 0 ? null : { level, base: null, rarity: null, floor: null, zone };
    case 'boss':
      return monster?.boss === undefined || monster.boss === null || monster.boss.drop.items <= 0 ? null : content.leaning ? { level, base: null, rarity: null, floor: monster.boss.drop.floor, zone } : { level, base: null, rarity: monster.boss.drop.floor, floor: null, zone };
    case 'moment':
      return moment === undefined ? null : { level, base: null, rarity: moment.reward.rarity, floor: null, zone };
    default:
      return null;
  }
}

function planFor(content: Content, source: unknown, level: number): Plan | null {
  const fight: Plan | null = fightPlanFor(content, source, level);
  if (fight !== null) return fight;
  const kind: string | null = text(source, 'kind');
  const common: string | null = content.rarities[0]?.id ?? null;
  const zone: string | null = text(source, 'zone');
  switch (kind ?? '') {
    case 'first': {
      const inner: Plan | null = fightPlanFor(content, isFields(source) ? source['from'] : null, level);
      if (inner === null || inner.floor !== null) return null;
      const baseId: string | null = text(source, 'base');
      const base: ItemBaseDef | undefined = baseId === null ? undefined : content.itemBases.get(baseId);
      if (base === undefined || base.dropWeight <= 0 || base.power !== null || base.slot === null || base.minLevel > inner.level) return null;
      const floor: string = content.player.firstDrop.rarity;
      const rarity: string = inner.rarity !== null && rankOf(content, inner.rarity) > rankOf(content, floor) ? inner.rarity : floor;
      return { ...inner, base: base.id, rarity, floor: null };
    }
    case 'find': {
      const find: string | null = text(source, 'find');
      const place = content.zones.get(zone ?? '');
      const met = place?.void?.encounters.find((encounter): boolean => encounter.id === find);
      return met === undefined || met.find.type !== 'item' ? null : { level: 1, base: met.find.item, rarity: common, floor: null, zone };
    }
    case 'start': {
      const base: string | null = text(source, 'base');
      return base === null || !content.player.startingItems.includes(base) ? null : { level: 1, base, rarity: common, floor: null, zone: null };
    }
    case 'trader':
      return { level, base: text(source, 'base'), rarity: text(source, 'rarity'), floor: null, zone: null };
    default:
      return null;
  }
}

export function createFakeLedger(content: Content): FakeLedger {
  const tickets: FakeTicket[] = [];
  const items: FakeLedgerItem[] = [];
  const firstTaken: Set<string> = new Set<string>();
  let nextTicket: number = 1;
  let nextItem: number = 1;
  const view = (item: FakeLedgerItem): unknown => ({ id: item.id, base: item.base, rarity: item.rarity, level: item.level, affixes: item.affixes });
  const issue = (accountId: string, now: number): FakeLedgerAnswer => {
    for (const ticket of tickets) if (ticket.accountId === accountId && ticket.state === 'open' && ticket.issuedAt <= now - FAKE_TICKETS.lifeMs) ticket.state = 'expired';
    const open = (): FakeTicket[] => tickets.filter((ticket: FakeTicket): boolean => ticket.accountId === accountId && ticket.state === 'open');
    while (open().length < FAKE_TICKETS.outstanding) {
      tickets.push({ id: nextTicket, accountId, seed: nextTicket * 7919, issuedAt: now, state: 'open', itemId: null });
      nextTicket += 1;
    }
    return { status: 200, body: { tickets: open().map((ticket: FakeTicket): unknown => ({ id: ticket.id, seed: ticket.seed })), lifeMs: FAKE_TICKETS.lifeMs } };
  };
  const mint = (accountId: string, body: unknown, now: number): FakeLedgerAnswer => {
    const ticketId: unknown = isFields(body) ? body['ticket'] : null;
    const level: unknown = isFields(body) ? body['level'] : null;
    const boostRaw: unknown = isFields(body) && body['boost'] !== undefined ? body['boost'] : 1;
    const boost: number = typeof boostRaw === 'number' && Number.isFinite(boostRaw) && boostRaw >= 1 ? boostRaw : 1;
    const legendaryRaw: unknown = isFields(body) && body['legendary'] !== undefined ? body['legendary'] : 1;
    const legendary: number = typeof legendaryRaw === 'number' && Number.isFinite(legendaryRaw) && legendaryRaw >= 1 ? legendaryRaw : 1;
    if (typeof ticketId !== 'number' || typeof level !== 'number' || !Number.isSafeInteger(level) || level < 1) return refused(400, 'bad_request');
    const ticket: FakeTicket | undefined = tickets.find((entry: FakeTicket): boolean => entry.id === ticketId && entry.accountId === accountId);
    const earlier: FakeLedgerItem | undefined = items.find((item: FakeLedgerItem): boolean => item.id === ticket?.itemId);
    if (ticket !== undefined && ticket.state === 'minted' && earlier !== undefined) return { status: 200, body: { item: view(earlier), ticket: ticket.id } };
    if (ticket === undefined || ticket.state !== 'open' || ticket.issuedAt <= now - FAKE_TICKETS.lifeMs) return refused(410, 'ticket_gone');
    const source: unknown = isFields(body) ? body['source'] : null;
    const isFirst: boolean = isFields(source) && source['kind'] === 'first';
    if (isFirst && firstTaken.has(accountId)) {
      ticket.state = 'refused';
      return refused(422, 'implausible_source');
    }
    const plan: Plan | null = planFor(content, source, level);
    const rolled: ItemInstance | null = plan === null ? null : rollLeaned(content, createRng(ticket.seed), 0, plan.level, plan, boost, legendary);
    if (rolled === null) {
      ticket.state = 'refused';
      return refused(422, 'implausible_source');
    }
    if (isFirst) firstTaken.add(accountId);
    const item: FakeLedgerItem = { id: `itm_${String(nextItem).padStart(ID_CHARS, '0')}`, accountId, base: rolled.base, rarity: rolled.rarity, level: rolled.level, affixes: rolled.affixes };
    nextItem += 1;
    items.push(item);
    ticket.state = 'minted';
    ticket.itemId = item.id;
    return { status: 201, body: { item: view(item), ticket: ticket.id } };
  };
  return {
    tickets,
    items,
    answer: (accountId: string, method: string, path: string, body: unknown, now: number): FakeLedgerAnswer | null => {
      if (method === 'POST' && path === '/v1/items/tickets') return issue(accountId, now);
      if (method === 'POST' && path === '/v1/items/mint') return mint(accountId, body, now);
      return null;
    },
  };
}
