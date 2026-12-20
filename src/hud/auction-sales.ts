import { itemName, rarityOf } from '../../sim/items.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import { key, t } from '../../sim/text/translate.ts';
import type { AuctionState } from '../auction/auction-flow.ts';
import type { SalesView, ShownItems } from '../auction/auction-model.ts';
import { agoLine, saleLine, tradeLine } from '../auction/auction-model.ts';
import type { PublicSale, Sale } from '../backend/auction-api.ts';
import { coins, leave, LOADING_TEXT, settleRow, shown } from './auction-rows.ts';
import type { HudContext } from './context.ts';
import { el, label, setText, setVar } from './dom.ts';
import type { ItemCell } from './item-cell.ts';
import { createItemCell, showItem } from './item-cell.ts';
import { domRows, placeRows } from './row-order.ts';

const SALES_TEXT: Readonly<Record<SalesView['kind'], string>> = { loading: LOADING_TEXT, missing: key('The sale history is not open yet.'), ready: key('Nothing has sold yet.') };

interface SaleRow {
  readonly element: HTMLElement;
  readonly cell: ItemCell;
  readonly name: HTMLElement;
  readonly sub: HTMLElement;
  readonly price: HTMLElement;
  sale: Sale;
}

interface PublicRow {
  readonly element: HTMLElement;
  readonly cell: ItemCell;
  readonly name: HTMLElement;
  readonly sub: HTMLElement;
  readonly price: HTMLElement;
  sale: PublicSale;
}

export interface SalesHistory {
  render(state: AuctionState, world: World): void;
}

export interface PublicSales {
  render(state: AuctionState, world: World): void;
  refreshAges(): void;
}

function publicSub(sale: PublicSale, now: number): string {
  return t('{trade} · {ago}', { trade: tradeLine(sale), ago: agoLine(sale.soldAt, now) });
}

export function createSalesHistory(context: HudContext, items: ShownItems, history: HTMLElement, historyRows: HTMLElement): SalesHistory {
  const salesKept: Map<string, SaleRow> = new Map<string, SaleRow>();

  const makeSale = (sale: Sale): SaleRow => {
    const row: HTMLDivElement = el('div', 'auction-row sale', historyRows);
    settleRow(row);
    const cell: ItemCell = createItemCell(context, row, (): string => '');
    const text: HTMLDivElement = el('div', 'auction-row-text', row);
    const name: HTMLDivElement = label('auction-row-name', '', text);
    const sub: HTMLDivElement = label('auction-row-sub', '', text);
    const cost: HTMLElement = coins(row, 'auction-row-price');
    return { element: row, cell, name, sub, price: cost, sale };
  };

  const renderSales = (state: AuctionState, world: World): void => {
    const sales: readonly Sale[] = state.history ?? [];
    const wanted: Set<string> = new Set<string>(sales.map((sale: Sale): string => sale.id));
    for (const [id, row] of salesKept) {
      if (wanted.has(id)) continue;
      salesKept.delete(id);
      leave(row);
    }
    const placed: HTMLElement[] = [];
    for (const sale of sales) {
      const row: SaleRow = salesKept.get(sale.id) ?? makeSale(sale);
      row.sale = sale;
      salesKept.set(sale.id, row);
      placed.push(row.element);
      const item: ItemInstance = items.shown(sale.item);
      showItem(context, row.cell, item);
      setText(row.name, itemName(world.content, item), false);
      setVar(row.name, '--rarity', rarityOf(world.content, item).color);
      setText(row.sub, saleLine(sale), true);
      setText(row.price, String(sale.price), true);
    }
    placeRows(domRows(historyRows, 'leaving'), placed);
    shown(history, sales.length > 0);
  };

  return { render: renderSales };
}

export function createPublicSales(context: HudContext, items: ShownItems, salesRows: HTMLElement, salesEmpty: HTMLElement): PublicSales {
  const publicKept: Map<string, PublicRow> = new Map<string, PublicRow>();

  const makePublic = (sale: PublicSale): PublicRow => {
    const row: HTMLDivElement = el('div', 'auction-row sale', salesRows);
    settleRow(row);
    const cell: ItemCell = createItemCell(context, row, (): string => '');
    const text: HTMLDivElement = el('div', 'auction-row-text', row);
    const name: HTMLDivElement = label('auction-row-name', '', text);
    const sub: HTMLDivElement = label('auction-row-sub', '', text);
    const cost: HTMLElement = coins(row, 'auction-row-price');
    return { element: row, cell, name, sub, price: cost, sale };
  };

  const renderPublic = (state: AuctionState, world: World): void => {
    const sales: readonly PublicSale[] = state.sales.kind === 'ready' ? state.sales.sales : [];
    const wanted: Set<string> = new Set<string>(sales.map((sale: PublicSale): string => sale.id));
    for (const [id, row] of publicKept) {
      if (wanted.has(id)) continue;
      publicKept.delete(id);
      leave(row);
    }
    const placed: HTMLElement[] = [];
    const now: number = Date.now();
    for (const sale of sales) {
      const row: PublicRow = publicKept.get(sale.id) ?? makePublic(sale);
      row.sale = sale;
      publicKept.set(sale.id, row);
      placed.push(row.element);
      const item: ItemInstance = items.shown(sale.item);
      showItem(context, row.cell, item);
      setText(row.name, itemName(world.content, item), false);
      setVar(row.name, '--rarity', rarityOf(world.content, item).color);
      row.element.classList.toggle('yours', sale.you !== null);
      setText(row.sub, publicSub(sale, now), false);
      setText(row.price, String(sale.price), true);
    }
    placeRows(domRows(salesRows, 'leaving'), placed);
    setText(salesEmpty, t(SALES_TEXT[state.sales.kind]), false);
    shown(salesEmpty, sales.length === 0);
  };

  return {
    render: renderPublic,
    refreshAges(): void {
      for (const row of publicKept.values()) setText(row.sub, publicSub(row.sale, Date.now()), false);
    },
  };
}
