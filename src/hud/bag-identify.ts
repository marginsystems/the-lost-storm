import type { HeldUnidentified } from '../../sim/identify.ts';
import { bagUnidentified, totalCost } from '../../sim/identify.ts';
import { appraiserHere } from '../../sim/world/trade.ts';
import type { World } from '../../sim/world/types.ts';
import type { HudContext } from './context.ts';
import { el, label, retrigger, setClass, setText } from './dom.ts';
import { IDENTIFY_TEXT } from './identify-view.ts';

export interface BagIdentifyModel {
  readonly total: number;
  readonly short: number;
}

export function bagIdentifyModel(world: World): BagIdentifyModel | null {
  if (world.service?.kind === 'identify' || !appraiserHere(world)) return null;
  const held: readonly HeldUnidentified[] = bagUnidentified(world);
  const total: number = totalCost(held);
  return held.length === 0 ? null : { total, short: Math.max(0, total - world.player.gold) };
}

export interface BagIdentify {
  show(world: World): void;
}

export function createBagIdentify(foot: HTMLElement, context: HudContext, refuse: () => void): BagIdentify {
  const row: HTMLDivElement = el('div', 'bag-identify', foot);
  const body: HTMLDivElement = el('div', 'bag-identify-body', row);
  const button: HTMLButtonElement = el('button', 'appraise-all', body);
  button.type = 'button';
  button.tabIndex = -1;
  const missing: HTMLDivElement = label('appraise-short', '', body);
  button.addEventListener('click', (): void => {
    const model: BagIdentifyModel | null = bagIdentifyModel(context.api.world);
    if (model === null) return;
    if (model.short > 0) {
      retrigger(button, 'deny');
      refuse();
    }
    context.tooltip.hide();
    context.api.send({ type: 'trade', action: { type: 'identify_bag' } });
  });
  return {
    show(world: World): void {
      const model: BagIdentifyModel | null = bagIdentifyModel(world);
      setClass(row, 'shown', model !== null);
      button.tabIndex = model === null ? -1 : 0;
      if (model === null) return;
      setText(button, IDENTIFY_TEXT.all(model.total), true);
      setClass(button, 'short', model.short > 0);
      if (model.short > 0) setText(missing, IDENTIFY_TEXT.short(model.short), true);
      setClass(missing, 'shown', model.short > 0);
    },
  };
}
