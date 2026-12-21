import { boonLegendaryWeight } from '../boons.ts';
import { veiled } from '../identify.ts';
import { rollLeaned } from '../items.ts';
import { createRng } from '../rng.ts';
import type { Rng } from '../rng.ts';
import { ITEM_SLOTS } from '../content/types.ts';
import { runLeanBoost } from './run-state.ts';
import type { Equipment, GroundItem, ItemInstance, PlayerState, RolledAffix, World } from './types.ts';

export type FightSource =
  | { readonly kind: 'monster'; readonly monster: string; readonly zone: string }
  | { readonly kind: 'boss'; readonly monster: string; readonly zone: string }
  | { readonly kind: 'moment'; readonly moment: string; readonly zone: string };

export type ItemSource =
  | FightSource
  | { readonly kind: 'forge'; readonly zone: string; readonly number: number }
  | { readonly kind: 'leader'; readonly monster: string; readonly zone: string; readonly rank: string }
  | { readonly kind: 'lifted'; readonly monster: string; readonly zone: string; readonly floor: string }
  | { readonly kind: 'first'; readonly base: string; readonly from: FightSource }
  | { readonly kind: 'find'; readonly find: string; readonly zone: string }
  | { readonly kind: 'cache'; readonly prop: string; readonly zone: string }
  | { readonly kind: 'start'; readonly base: string }
  | { readonly kind: 'trader'; readonly base: string; readonly rarity: string };

export interface LootTicket {
  readonly id: number;
  readonly seed: number;
}

export interface MintClaim {
  readonly uid: number;
  readonly ticket: number;
  readonly source: ItemSource;
  readonly level: number;
  readonly boost: number;
  readonly legendary?: number;
}

export interface LedgerItem {
  readonly id: string;
  readonly base: string;
  readonly rarity: string;
  readonly level: number;
  readonly affixes: readonly RolledAffix[];
  readonly unidentified?: true;
}

export type PurseKind = 'list' | 'cancel' | 'buy' | 'collect';

export type PurseDirection = 'in' | 'out';

export interface PurseEntry {
  readonly id: number;
  readonly kind: PurseKind;
  readonly gold: number;
  readonly item: LedgerItem | null;
  readonly direction: PurseDirection | null;
}

export interface PurseCommand {
  readonly type: 'purse';
  readonly entries: readonly PurseEntry[];
  readonly stripped: readonly string[];
  readonly unverified: readonly string[];
}

export interface WaitingClaim {
  readonly uid: number;
  readonly source: ItemSource;
  readonly level: number;
}

export interface LedgerState {
  tickets: LootTicket[];
  claims: MintClaim[];
  waiting: WaitingClaim[];
  readonly spent: Set<number>;
}

export const LEDGER_ID: RegExp = /^itm_[A-Za-z0-9_-]{22}$/;

export const LIFT: { readonly salt: number } = {
  salt: 0x5f3759df,
};

export function liftedBySeed(seed: number, chance: number): boolean {
  return createRng((seed ^ LIFT.salt) >>> 0).chance(chance);
}

export function liftsNext(world: World, chance: number): boolean {
  const ticket: LootTicket | undefined = world.ledger.tickets[0];
  return ticket === undefined ? world.rng.chance(chance) : liftedBySeed(ticket.seed, chance);
}

export function emptyLedger(): LedgerState {
  return { tickets: [], claims: [], waiting: [], spent: new Set<number>() };
}

function seedless(world: World, base: string | null, rarity: string | null): boolean {
  const def = base === null ? undefined : world.content.itemBases.get(base);
  const tier = world.content.rarities.find((candidate): boolean => candidate.id === rarity);
  return def !== undefined && def.power === null && tier !== undefined && tier.affixMax === 0;
}

export function sourceZone(source: ItemSource): string | null {
  switch (source.kind) {
    case 'start':
    case 'trader':
      return null;
    case 'first':
      return source.from.zone;
    case 'monster':
    case 'forge':
    case 'leader':
    case 'lifted':
    case 'boss':
    case 'moment':
    case 'find':
    case 'cache':
      return source.zone;
  }
  return null;
}

export function makeItem(world: World, level: number, base: string | null, rarity: string | null, source: ItemSource, fallback: Rng = world.rng, floor: string | null = null, finder: PlayerState = world.player): ItemInstance | null {
  const ticket: LootTicket | undefined = world.ledger.tickets.shift();
  const rng: Rng = ticket === undefined ? fallback : createRng(ticket.seed);
  const zone: string | null = sourceZone(source);
  const boost: number = zone === null || source.kind === 'forge' ? 1 : runLeanBoost(world);
  const legendary: number = zone === null || rarity !== null ? 1 : boonLegendaryWeight(world.content, finder.flags);
  const forge = source.kind === 'forge' ? world.run.forge?.find((record): boolean => record.number === source.number) : undefined;
  const rolled: ItemInstance | null = rollLeaned(world.content, rng, world.nextItemUid, level, { base, rarity, floor, zone, ...(forge === undefined ? {} : { forge }) }, boost, legendary);
  if (rolled === null) {
    if (ticket !== undefined) world.ledger.tickets.unshift(ticket);
    return null;
  }
  const found: boolean = source.kind !== 'start' && source.kind !== 'trader';
  const item: ItemInstance = found ? veiled(world.content, rolled) : rolled;
  world.nextItemUid += 1;
  if (found) world.events.push({ type: 'item_found', hero: finder.id, rarity: item.rarity });
  if (ticket === undefined && seedless(world, base, rarity)) world.ledger.waiting.push({ uid: item.uid, source, level: item.level });
  if (ticket !== undefined) {
    world.ledger.spent.add(ticket.id);
    world.ledger.claims.push({ uid: item.uid, ticket: ticket.id, source, level: item.level, boost, ...(legendary !== 1 ? { legendary } : {}) });
  }
  return item;
}

export function giveTickets(world: World, tickets: readonly LootTicket[]): void {
  const held: Set<number> = new Set<number>(world.ledger.tickets.map((ticket: LootTicket): number => ticket.id));
  const fresh: LootTicket[] = [];
  for (const ticket of tickets) {
    if (held.has(ticket.id) || world.ledger.spent.has(ticket.id)) continue;
    held.add(ticket.id);
    fresh.push(ticket);
  }
  world.ledger.tickets = [...world.ledger.tickets, ...fresh];
  for (const late of world.ledger.waiting.splice(0, world.ledger.waiting.length)) {
    const ticket: LootTicket | undefined = world.ledger.tickets.shift();
    if (ticket === undefined) {
      world.ledger.waiting.push(late);
      continue;
    }
    world.ledger.spent.add(ticket.id);
    world.ledger.claims.push({ uid: late.uid, ticket: ticket.id, source: late.source, level: late.level, boost: 1 });
  }
}

export function keepTickets(world: World, keep: (ticket: LootTicket) => boolean): void {
  world.ledger.tickets = world.ledger.tickets.filter(keep);
}

export function takeClaims(world: World): readonly MintClaim[] {
  const claims: readonly MintClaim[] = world.ledger.claims;
  world.ledger.claims = [];
  return claims;
}

function sameRoll(item: ItemInstance, minted: LedgerItem): boolean {
  if (item.base !== minted.base || item.rarity !== minted.rarity || item.level !== minted.level || item.affixes.length !== minted.affixes.length) return false;
  return item.affixes.every((affix: RolledAffix, index: number): boolean => {
    const other: RolledAffix | undefined = minted.affixes[index];
    return other !== undefined && affix.affix === other.affix && affix.value === other.value && affix.slotVersion === other.slotVersion;
  });
}

type Change = (item: ItemInstance) => ItemInstance | null;

function withoutTicket(item: ItemInstance): ItemInstance {
  const { pendingTicket: _ticket, ...rest } = item;
  return rest;
}

function settleList(list: (ItemInstance | null)[], uid: number, change: Change): boolean | null {
  const index: number = list.findIndex((item: ItemInstance | null): boolean => item !== null && item.uid === uid);
  const item: ItemInstance | null | undefined = list[index];
  if (item === undefined || item === null) return null;
  const next: ItemInstance | null = change(item);
  if (next !== null) list[index] = next;
  return next !== null;
}

function settleWorn(world: World, uid: number, change: Change): boolean | null {
  for (const equipped of [world.player.equipped, ...world.player.company.map((member): Equipment => member.gear)]) {
    for (const slot of ITEM_SLOTS) {
      const item: ItemInstance | null = equipped[slot];
      if (item === null || item.uid !== uid) continue;
      const next: ItemInstance | null = change(item);
      if (next !== null) equipped[slot] = next;
      return next !== null;
    }
  }
  return null;
}

function settleGround(world: World, uid: number, change: Change): boolean | null {
  const parked: readonly GroundItem[] = world.portal?.kept?.type === 'live' ? world.portal.kept.ground : [];
  for (const ground of [...world.ground, ...parked]) {
    if (ground.content.kind !== 'item' || ground.content.item.uid !== uid) continue;
    const next: ItemInstance | null = change(ground.content.item);
    if (next !== null) ground.content = { kind: 'item', item: next };
    return next !== null;
  }
  return null;
}

function settleVendors(world: World, uid: number, change: Change): boolean | null {
  for (const vendor of Object.values(world.vendors)) {
    const found: boolean | null = settleList(vendor.stock, uid, change) ?? settleList(vendor.buyback, uid, change);
    if (found !== null) return found;
  }
  return null;
}

function changeItem(world: World, uid: number, change: Change): boolean {
  return settleGround(world, uid, change) ?? settleList(world.player.inventory, uid, change) ?? settleWorn(world, uid, change) ?? settleList(world.satchel, uid, change) ?? settleList(world.stash, uid, change) ?? settleVendors(world, uid, change) ?? false;
}

export function reserveItem(world: World, uid: number, ticket: number, clear: boolean): boolean {
  return changeItem(world, uid, (item: ItemInstance): ItemInstance | null => {
    if (item.ledger !== null) return null;
    if (clear) return item.pendingTicket === ticket ? withoutTicket(item) : null;
    return item.pendingTicket === undefined ? { ...item, pendingTicket: ticket } : null;
  });
}

export function confirmItem(world: World, uid: number, minted: LedgerItem, reserved?: number): boolean {
  if (!LEDGER_ID.test(minted.id)) return false;
  return changeItem(world, uid, (item: ItemInstance): ItemInstance | null => {
    if (reserved !== undefined && (item.pendingTicket !== reserved || item.ledger !== null)) return null;
    return sameRoll(item, minted) ? { ...withoutTicket(item), ledger: minted.id } : null;
  });
}
