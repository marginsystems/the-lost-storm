import { countOf } from '../../sim/stacks.ts';
import type { ItemInstance, World } from '../../sim/world/types.ts';
import { key, t } from '../../sim/text/translate.ts';
import type { AuctionFlow } from '../auction/auction-flow.ts';
import { UNSELLABLE_HINT } from '../auction/auction-model.ts';
import type { GridMetrics } from './auction-layout.ts';
import { fitRows, gridColumns, rowsHeight, STASH_GRID, stashRows } from './auction-layout.ts';
import type { HudContext } from './context.ts';
import { el, setClass, setVar } from './dom.ts';
import type { ItemCell } from './item-cell.ts';
import { createItemCell, showItem } from './item-cell.ts';
import { promptText, use } from './prompts.ts';
import type { ScrollFade } from './scroll-fade.ts';
import { observePanelSize, watchScrollFade } from './scroll-fade.ts';
import { unsellable } from './trade-actions.ts';

const STASH = {
  stashHint: key('pick to sell'),
} as const;

const STASH_HASH = {
  seed: 0x811c9dc5,
  prime: 0x01000193,
} as const;

export interface AuctionStash {
  render(world: World, chosen: string | null): void;
}

export function createAuctionStash(parent: HTMLElement, panel: HTMLElement, context: HudContext, flow: AuctionFlow | null): AuctionStash {
  const stashBox: HTMLDivElement = el('div', 'auction-stash-box', parent);
  const stashScroll: HTMLDivElement = el('div', 'auction-stash-scroll', stashBox);
  const stashFade: ScrollFade = watchScrollFade(stashScroll);
  const stashGrid: HTMLDivElement = el('div', 'inv-grid stash-grid auction-stash', stashScroll);
  const stashCells: ItemCell[] = Array.from({ length: context.api.world.content.trade.stashSize }, (_: unknown, index: number): ItemCell => {
    const view: ItemCell = createItemCell(context, stashGrid, (item: ItemInstance): string => (unsellable(context.api.world, item, context.api.unverified(item)) ? t(UNSELLABLE_HINT) : item.ledger === null ? '' : promptText(context.api.touch, use(t(STASH.stashHint)))));
    view.cell.addEventListener('click', (): void => {
      if (view.current === null) return;
      context.tooltip.hide();
      flow?.pick({ place: 'stash', index });
    });
    return view;
  });

  let stashKey: number = 0;
  let stashColumns: number = 0;
  let stashShownRows: number = -1;
  let stashMetrics: GridMetrics = STASH_GRID;

  const stashSignature = (world: World, chosen: string | null): number => {
    let hash: number = STASH_HASH.seed;
    const mix = (value: number): void => {
      hash = Math.imul(hash ^ value, STASH_HASH.prime);
    };
    for (const [index, view] of stashCells.entries()) {
      const item: ItemInstance | null = world.stash[index] ?? null;
      if (item === null) continue;
      mix(index);
      mix(item.uid);
      mix(countOf(item));
      mix(item.ledger === null ? 1 : item.ledger === chosen ? 2 : 3);
      mix(view.current === item && view.image !== null ? 1 : 0);
    }
    return hash;
  };

  const placeStash = (world: World): void => {
    const rows: number = stashRows(world.stash, stashColumns);
    if (rows === stashShownRows) return;
    stashShownRows = rows;
    const visible: number = rows * stashColumns;
    for (const [index, view] of stashCells.entries()) setClass(view.cell, 'spare', index >= visible);
    setVar(stashBox, '--stash-h', `${rowsHeight(rows, stashMetrics)}px`);
    fitStash();
  };

  let stashMoving: boolean = false;

  const fitStash = (): void => {
    if (!panel.classList.contains('open')) return;
    const rows: number = fitRows(stashBox.clientHeight, Math.max(0, stashShownRows), stashMetrics);
    setVar(stashScroll, '--stash-fit', stashMoving ? '100%' : `${rowsHeight(rows, stashMetrics)}px`);
    stashFade.update();
  };

  const stashMoved = (moving: boolean): ((event: TransitionEvent) => void) => (event: TransitionEvent): void => {
    if (event.target !== stashBox || event.propertyName !== 'height') return;
    stashMoving = moving;
    fitStash();
  };
  stashBox.addEventListener('transitionrun', stashMoved(true));
  stashBox.addEventListener('transitionend', stashMoved(false));
  stashBox.addEventListener('transitioncancel', stashMoved(false));

  const measureStash = (): void => {
    const first: HTMLElement | undefined = stashCells[0]?.cell;
    const gap: number = Number.parseFloat(getComputedStyle(stashGrid).rowGap);
    stashMetrics = { cell: first?.offsetHeight ?? STASH_GRID.cell, gap: Number.isFinite(gap) ? gap : STASH_GRID.gap };
    const columns: number = gridColumns(stashGrid.clientWidth, stashMetrics);
    if (columns !== stashColumns) {
      stashColumns = columns;
      stashShownRows = -1;
      setVar(stashGrid, '--stash-cols', String(columns));
    }
    placeStash(context.api.world);
    fitStash();
  };
  observePanelSize(stashGrid, measureStash);
  observePanelSize(stashBox, fitStash);

  const renderStash = (world: World, chosen: string | null): void => {
    const signature: number = stashSignature(world, chosen);
    if (signature === stashKey) return;
    stashKey = signature;
    let changed: boolean = false;
    for (const [index, view] of stashCells.entries()) {
      if (showItem(context, view, world.stash[index] ?? null)) changed = true;
      setClass(view.cell, 'unpickable', view.current !== null && view.current.ledger === null);
      setClass(view.cell, 'picked', view.current !== null && view.current.ledger !== null && view.current.ledger === chosen);
    }
    if (stashColumns > 0) placeStash(world);
    if (changed) context.tooltip.hide();
  };

  return { render: renderStash };
}
