import type { SupporterTier } from '../backend/api.ts';
import type { SupporterOrderView, SupporterPacksPayload } from '../backend/supporter-api.ts';
import { tierReaches } from '../../sim/content/supporter.ts';

export type PackAction = 'loading' | 'unreachable' | 'soon' | 'restricted' | 'open' | 'busy' | 'waiting' | 'owned';

export type Supporter =
  | { readonly kind: 'guest' }
  | { readonly kind: 'unread' }
  | { readonly kind: 'unknown' }
  | { readonly kind: 'known'; readonly highestTier: SupporterTier | null; readonly canCheckout: boolean };

export interface PackShop {
  readonly loaded: boolean;
  readonly packs: SupporterPacksPayload;
  readonly supporter: Supporter;
  readonly busyWith: SupporterTier | null;
}

export function packAction(shop: PackShop, pack: SupporterTier): PackAction {
  const { supporter } = shop;
  if (supporter.kind === 'known' && tierReaches(supporter.highestTier, pack)) return 'owned';
  if (!shop.loaded || supporter.kind === 'unread') return 'loading';
  if (!shop.packs.live) return 'unreachable';
  if (!shop.packs.enabled) return 'soon';
  if (supporter.kind === 'known' && !supporter.canCheckout) return 'restricted';
  if (supporter.kind === 'unknown' && shop.packs.testMode) return 'restricted';
  if (shop.busyWith === pack) return 'busy';
  return shop.busyWith === null ? 'open' : 'waiting';
}

export function packActionLabel(action: PackAction, name: string): string {
  const support: string = `Support as ${name}`;
  const labels: Readonly<Record<PackAction, string>> = {
    loading: support,
    open: support,
    waiting: support,
    unreachable: 'Not reachable right now',
    soon: 'Opening soon',
    restricted: 'Not open to this account yet',
    busy: 'Opening Stripe…',
    owned: 'Yours, thank you',
  };
  return labels[action];
}

export function receipts(orders: readonly SupporterOrderView[]): readonly SupporterOrderView[] {
  return orders.filter((order: SupporterOrderView): boolean => order.status === 'paid' || order.status === 'refunded');
}

export function unpaidLine(status: SupporterOrderView['status']): string {
  return status === 'pending' ? 'Stripe has not finished this payment yet. Your crest turns on by itself as soon as it does.' : 'This payment did not go through.';
}

export function wallLine(total: number, named: number): string {
  if (total === 0) return 'Nobody has backed the game yet. The first name here could be yours.';
  const backed: string = `${total.toLocaleString('en-US')} ${total === 1 ? 'player has' : 'players have'} backed the game.`;
  return named === 0 ? `${backed} None of them has put a name here yet.` : backed;
}
