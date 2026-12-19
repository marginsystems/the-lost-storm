import type { Content } from '../../sim/content/types.ts';
import type { AuctionFilters, PublicSale } from '../backend/auction-api.ts';

interface SaleFilters extends Pick<AuctionFilters, 'slot' | 'rarity' | 'maxPrice' | 'sort'> {
  readonly base: string | null;
}

export function filteredSales(content: Content, sales: readonly PublicSale[], filters: SaleFilters): PublicSale[] {
  const { base, slot, rarity, maxPrice, sort } = filters;
  const matches: PublicSale[] = sales.filter((sale): boolean =>
    (base === null || base === sale.item.base) &&
    (slot === null || content.itemBases.get(sale.item.base)?.slot === slot) &&
    (rarity === null || rarity === sale.item.rarity) &&
    (maxPrice === null || sale.price <= maxPrice));
  if (sort === 'price') matches.sort((a, b): number => a.price - b.price);
  return matches;
}
