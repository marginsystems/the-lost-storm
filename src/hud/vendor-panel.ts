import type { TradeGood } from '../../sim/content/trade-types.ts';
import type { ItemSlot, NpcDef } from '../../sim/content/types.ts';
import { itemName, rarityOf, slotOf } from '../../sim/items.ts';
import { fits } from '../../sim/stacks.ts';
import { shownTitle } from './npc-title.ts';
import { buyPrice, goodItem, sellPrice } from '../../sim/world/trade.ts';
import type { FlaskDef } from '../../sim/content/flasks.ts';
import type { FlaskOffer } from '../../sim/world/flask-tiers.ts';
import { baseFlask, offerFor } from '../../sim/world/flask-tiers.ts';
import type { FlaskState, ItemInstance, VendorStock, World } from '../../sim/world/types.ts';
import type { FlaskOfferState, FlaskOfferView } from './flask-offer.ts';
import { flaskOfferView } from './flask-offer.ts';
import type { BuyRefusal } from './bag-card.ts';
import { buyRefusal } from './bag-card.ts';
import type { BagSheet } from './bag-sheet.ts';
import { createBagSheet } from './bag-sheet.ts';
import type { HudContext, PanelView } from './context.ts';
import { el, label, retrigger, setAttr, setClass, setText } from './dom.ts';
import { iconSvg } from './icons.ts';
import type { ItemCell } from './item-cell.ts';
import { createItemCell, showItem } from './item-cell.ts';
import { itemTooltip } from './item-tooltip.ts';
import { offerItem } from './item-travel.ts';
import { promptText, use } from './prompts.ts';
import type { PurseCount } from './purse-count.ts';
import { createPurseCount } from './purse-count.ts';
import type { JunkRarity } from './trade-actions.ts';
import { junkUids, offeredItem, SALE_WORDS, saleCommand, saleEmptyText } from './trade-actions.ts';
import { key, t, tn } from '../../sim/text/translate.ts';

const SALE_HINT: string = key('take back');

const PRICE_HINTS = {
  buy: key('buy for {price} gold'),
  buyBack: key('buy back for {price} gold'),
} as const;

interface BuyAction {
  readonly type: 'buy' | 'buy_back' | 'buy_good';
  readonly index: number;
}

const BUY_NAMES: Readonly<Record<BuyAction['type'], string>> = {
  buy: key('Buy · {price} gold'),
  buy_good: key('Buy · {price} gold'),
  buy_back: key('Buy back · {price} gold'),
};

const REFUSALS: Readonly<Record<BuyRefusal, string>> = {
  gold: key('Not enough gold'),
  room: key('Inventory is full'),
};

interface PricedCell {
  readonly view: ItemCell;
  readonly price: HTMLElement;
}

function pricedCell(context: HudContext, parent: HTMLElement, hint: string, priceOf: (item: ItemInstance) => number, onClick: (item: ItemInstance, view: ItemCell) => void): PricedCell {
  const view: ItemCell = createItemCell(context, parent, (item: ItemInstance): string => promptText(context.api.touch, use(t(hint, { price: priceOf(item) }))), (): boolean => context.api.touch);
  const price: HTMLDivElement = el('div', 'cell-price', view.cell);
  view.cell.addEventListener('click', (): void => {
    if (view.current === null) return;
    context.tooltip.hide();
    onClick(view.current, view);
  });
  return { view, price };
}

function showPriced(context: HudContext, cell: PricedCell, item: ItemInstance | null, price: number, gold: number): boolean {
  const changed: boolean = showItem(context, cell.view, item);
  setText(cell.price, item === null ? '' : String(price), changed);
  cell.price.classList.toggle('short', item !== null && price > gold);
  return changed;
}

interface FlaskRow {
  readonly id: string;
  readonly root: HTMLDivElement;
  readonly tier: HTMLSpanElement;
  readonly next: HTMLDivElement;
  readonly need: HTMLDivElement;
  readonly buy: HTMLButtonElement;
  readonly price: HTMLSpanElement;
}

function flaskRow(context: HudContext, parent: HTMLElement, base: FlaskDef, refuse: () => void): FlaskRow {
  const root: HTMLDivElement = el('div', `flask-offer ${base.resource}`, parent);
  const side: HTMLDivElement = el('div', 'fo-side', root);
  const head: HTMLDivElement = el('div', 'fo-head', side);
  label('fo-name', base.name, head);
  const tier: HTMLSpanElement = el('span', 'fo-tier', head);
  const next: HTMLDivElement = label('fo-next', '', side);
  const need: HTMLDivElement = label('fo-need', '', side);
  const buy: HTMLButtonElement = el('button', 'fo-buy', root);
  buy.type = 'button';
  el('span', 'gold-icon', buy).innerHTML = iconSvg('coin');
  const price: HTMLSpanElement = el('span', 'fo-price', buy);
  buy.addEventListener('click', (event: MouseEvent): void => {
    event.stopPropagation();
    const world: World = context.api.world;
    const flask: FlaskState | undefined = world.player.flasks.find((entry: FlaskState): boolean => entry.def.id === base.id);
    if (flask === undefined) return;
    const offer: FlaskOffer = offerFor(world.content, world.player, flask);
    if (offer.kind !== 'ready') retrigger(buy, 'deny');
    if (offer.kind === 'short') refuse();
    context.api.send({ type: 'trade', action: { type: 'upgrade_flask', flask: base.id } });
  });
  return { id: base.id, root, tier, next, need, buy, price };
}

function showFlaskRow(row: FlaskRow, world: World): void {
  const flask: FlaskState | undefined = world.player.flasks.find((entry: FlaskState): boolean => entry.def.id === row.id);
  const base: FlaskDef | null = baseFlask(world.content, row.id);
  if (flask === undefined || base === null) return;
  const maximum: number = flask.def.resource === 'life' ? world.player.maxLife : world.player.stats.maxMana;
  const view: FlaskOfferView = flaskOfferView(base, offerFor(world.content, world.player, flask), maximum, world.player.gold);
  for (const state of FLASK_STATES) row.root.classList.toggle(state, state === view.state);
  setText(row.tier, view.tier, true);
  setText(row.next, view.next, true);
  setText(row.need, view.need, true);
  setText(row.price, view.price === null ? '' : String(view.price), true);
  row.buy.tabIndex = view.state === 'ready' || view.state === 'short' ? 0 : -1;
  row.buy.setAttribute('aria-label', view.price === null ? t('{flask} fully upgraded', { flask: base.name }) : t('Upgrade {flask} for {price} gold', { flask: base.name, price: view.price }));
}

const FLASK_STATES: readonly FlaskOfferState[] = ['top', 'locked', 'short', 'ready'];

export function createVendorPanel(parent: HTMLElement, context: HudContext): PanelView {
  const element: HTMLDivElement = el('div', 'hud-panel right beside trade-panel', parent);
  element.dataset['tab'] = t('Shop');
  element.addEventListener('contextmenu', (event: MouseEvent): void => {
    event.preventDefault();
  });
  const head: HTMLDivElement = el('div', 'trade-head', element);
  const naming: HTMLDivElement = el('div', 'trade-naming', head);
  const title: HTMLDivElement = label('panel-title', '', naming);
  const role: HTMLDivElement = label('trade-role', '', naming);
  const purse: HTMLDivElement = el('div', 'trade-gold', head);
  el('span', 'gold-icon', purse).innerHTML = iconSvg('coin');
  const gold: PurseCount = createPurseCount(purse, el('span', 'gold-text', purse), true);
  const sellHead: HTMLDivElement = el('div', 'trade-sell-head', element);
  label('panel-subtitle', t('Sell'), sellHead);
  const quickRow: HTMLDivElement = el('div', 'trade-quick-row', sellHead);
  const quickCommon: HTMLButtonElement = el('button', 'trade-quick common', quickRow);
  quickCommon.type = 'button';
  quickCommon.textContent = t('+ Common');
  const quickMagic: HTMLButtonElement = el('button', 'trade-quick magic', quickRow);
  quickMagic.type = 'button';
  quickMagic.textContent = t('+ Magic');
  const toggleJunk = (rarity: JunkRarity, button: HTMLButtonElement): void => {
    const uids: readonly number[] = junkUids(context.api.world, rarity);
    if (uids.length === 0) {
      retrigger(button, 'deny');
      return;
    }
    const current: readonly number[] = context.sale.uids();
    const missing: readonly number[] = uids.filter((uid: number): boolean => !current.includes(uid));
    const toToggle: readonly number[] = missing.length > 0 ? missing : uids;
    for (const uid of toToggle) context.sale.toggle(uid);
  };
  quickCommon.addEventListener('click', (event: MouseEvent): void => {
    event.stopPropagation();
    toggleJunk('common', quickCommon);
  });
  quickMagic.addEventListener('click', (event: MouseEvent): void => {
    event.stopPropagation();
    toggleJunk('magic', quickMagic);
  });
  const sale: HTMLDivElement = el('div', 'trade-sale', element);
  const saleCell: ItemCell = createItemCell(context, sale, (): string => promptText(context.api.touch, use(t(SALE_HINT))));
  const saleSide: HTMLDivElement = el('div', 'trade-sale-side', sale);
  const saleText: HTMLDivElement = label('trade-sale-text', '', saleSide);
  const sellButton: HTMLButtonElement = el('button', 'trade-sell', saleSide);
  sellButton.type = 'button';
  saleCell.cell.addEventListener('click', (): void => {
    if (saleCell.current === null) return;
    context.tooltip.hide();
    context.sale.toggle(saleCell.current.uid);
  });
  sellButton.addEventListener('click', (event: MouseEvent): void => {
    event.stopPropagation();
    const command = saleCommand(context.api.world, context.sale.uids());
    if (command === null) {
      retrigger(sellButton, 'deny');
      return;
    }
    context.sale.clear();
    context.api.send(command);
  });

  label('panel-subtitle', t('Flasks'), element);
  const flaskList: HTMLDivElement = el('div', 'flask-offers', element);
  const flaskRows: FlaskRow[] = context.api.world.content.flasks.map((base: FlaskDef): FlaskRow => flaskRow(context, flaskList, base, (): void => gold.refuse()));
  label('panel-subtitle', t('For sale'), element);
  const goodsGrid: HTMLDivElement = el('div', 'inv-grid trade-goods', element);
  const stockGrid: HTMLDivElement = el('div', 'inv-grid', element);
  label('panel-subtitle', t('Buy back'), element);
  const backShelf: HTMLDivElement = el('div', 'trade-shelf', element);
  const backGrid: HTMLDivElement = el('div', 'inv-grid', backShelf);
  const backEmpty: HTMLDivElement = label('shelf-empty', t('What you sell waits here'), backShelf);

  const content = context.api.world.content;
  let sheet: BagSheet | null = null;
  let read: { readonly view: ItemCell; readonly uid: number } | null = null;
  const refusalOf = (item: ItemInstance, price: number): BuyRefusal | null => {
    const { player } = context.api.world;
    return buyRefusal({ price, gold: player.gold, room: fits(content, player.inventory, item) });
  };
  const buy = (view: ItemCell, item: ItemInstance, price: number, action: BuyAction): void => {
    const refusal: BuyRefusal | null = refusalOf(item, price);
    if (refusal === 'gold') gold.refuse();
    if (refusal !== null) retrigger(view.cell, 'deny');
    else if (action.type === 'buy_good') offerItem(view.cell, item);
    context.api.send({ type: 'trade', action });
  };
  const send = (view: ItemCell, item: ItemInstance, price: number, action: BuyAction): void => {
    if (!context.api.touch || sheet === null) {
      buy(view, item, price, action);
      return;
    }
    const place: string = `${action.type}:${String(action.index)}`;
    if (sheet.shown() === place) {
      sheet.hide();
      return;
    }
    const slot: ItemSlot | null = slotOf(content, item);
    const refusal: BuyRefusal | null = refusalOf(item, price);
    read = { view, uid: item.uid };
    sheet.show(
      {
        key: place,
        card: itemTooltip(context.api, item, slot === null ? null : context.api.world.player.equipped[slot], null),
        main: {
          name: t(BUY_NAMES[action.type], { price }),
          ask: null,
          refusal: refusal === null ? null : t(REFUSALS[refusal]),
          run: (): void => {
            sheet?.hide();
            buy(view, item, price, action);
          },
        },
        other: null,
      },
      view.cell,
    );
  };
  const goods: readonly (ItemInstance | null)[] = content.trade.goods.map((_good: TradeGood, index: number): ItemInstance | null => goodItem(content, index));
  const goodCells: PricedCell[] = content.trade.goods.map((good: TradeGood, index: number): PricedCell => pricedCell(context, goodsGrid, PRICE_HINTS.buy, (): number => good.price, (item: ItemInstance, view: ItemCell): void => send(view, item, good.price, { type: 'buy_good', index })));
  const stockCells: PricedCell[] = Array.from({ length: content.trade.stockSize }, (_: unknown, index: number): PricedCell =>
    pricedCell(context, stockGrid, PRICE_HINTS.buy, (item: ItemInstance): number => buyPrice(content, item), (item: ItemInstance, view: ItemCell): void => send(view, item, buyPrice(content, item), { type: 'buy', index })),
  );
  const backCells: PricedCell[] = Array.from({ length: content.trade.buybackSize }, (_: unknown, index: number): PricedCell =>
    pricedCell(context, backGrid, PRICE_HINTS.buyBack, (item: ItemInstance): number => sellPrice(content, item), (item: ItemInstance, view: ItemCell): void => send(view, item, sellPrice(content, item), { type: 'buy_back', index })),
  );
  const card: BagSheet = createBagSheet(element);
  sheet = card;
  new MutationObserver((): void => {
    if (!element.classList.contains('open')) card.hide();
  }).observe(element, { attributes: true, attributeFilter: ['class'] });

  return {
    element,
    refresh(): void {
      const world: World = context.api.world;
      const owner: string | null = world.service?.kind === 'vendor' ? world.service.owner : null;
      const npc: NpcDef | null = owner === null ? null : (world.content.npcs.get(owner) ?? null);
      const stock: VendorStock | null = owner === null ? null : (world.vendors[owner] ?? null);
      if (npc !== null) {
        setText(title, npc.name, false);
        setText(role, shownTitle(npc), false);
      }
      const coins: number = world.player.gold;
      gold.show(coins, element.classList.contains('open'));
      for (const row of flaskRows) showFlaskRow(row, world);
      let changed: boolean = false;
      for (const [index, cell] of goodCells.entries()) {
        if (showPriced(context, cell, goods[index] ?? null, content.trade.goods[index]?.price ?? 0, coins)) changed = true;
      }
      for (const [index, cell] of stockCells.entries()) {
        const item: ItemInstance | null = stock?.stock[index] ?? null;
        if (showPriced(context, cell, item, item === null ? 0 : buyPrice(world.content, item), coins)) changed = true;
      }
      for (const [index, cell] of backCells.entries()) {
        const item: ItemInstance | null = stock?.buyback[index] ?? null;
        if (showPriced(context, cell, item, item === null ? 0 : sellPrice(world.content, item), coins)) changed = true;
      }
      if (read !== null && read.view.current?.uid !== read.uid) {
        read = null;
        card.hide();
      }
      setClass(backEmpty, 'shown', stock === null || stock.buyback.length === 0);
      const selected: ItemInstance[] = [];
      for (const uid of context.sale.uids()) {
        const item = offeredItem(world, uid);
        if (item === null) context.sale.toggle(uid);
        else selected.push(item);
      }
      const selectedUids: readonly number[] = context.sale.uids();
      const commonJunk: readonly number[] = junkUids(world, 'common');
      const magicJunk: readonly number[] = junkUids(world, 'magic');
      quickCommon.classList.toggle('empty', commonJunk.length === 0);
      quickCommon.classList.toggle('active', commonJunk.length > 0 && commonJunk.every((uid: number): boolean => selectedUids.includes(uid)));
      quickMagic.classList.toggle('empty', magicJunk.length === 0);
      quickMagic.classList.toggle('active', magicJunk.length > 0 && magicJunk.every((uid: number): boolean => selectedUids.includes(uid)));
      const offered: ItemInstance | null = selected.at(-1) ?? null;
      if (showItem(context, saleCell, offered)) changed = true;
      const total: string = SALE_WORDS.button(selected.reduce((sum: number, item: ItemInstance): number => sum + sellPrice(world.content, item), 0));
      setAttr(element, 'data-tab', offered === null ? t('Shop') : total);
      const wasShown: boolean = sellButton.classList.contains('shown');
      sale.classList.toggle('offering', offered !== null);
      sellButton.classList.toggle('shown', offered !== null);
      if (offered === null) {
        setText(saleText, saleEmptyText(context.api.touch), true);
        saleText.style.removeProperty('--rarity');
      } else {
        setText(saleText, selected.length === 1 ? itemName(world.content, offered) : tn('{count} item selected', '{count} items selected', selected.length), true);
        saleText.style.setProperty('--rarity', rarityOf(world.content, offered).color);
        setText(sellButton, total, wasShown);
      }
      if (changed) context.tooltip.hide();
    },
  };
}
