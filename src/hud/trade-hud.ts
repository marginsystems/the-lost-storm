import type { ServiceKind } from '../../sim/content/trade-types.ts';
import type { NpcDef } from '../../sim/content/types.ts';
import { lineSeconds } from '../../sim/world/reading.ts';
import type { Bark } from './bark-strip.ts';
import { el } from './dom.ts';
import { createDialoguePortrait, type DialoguePortrait } from './dialogue-portrait.ts';
import type { HudContext, PanelView } from './context.ts';
import type { OverlayManager } from './overlays.ts';
import { createAuctionPanel } from './auction-panel.ts';
import { createIdentifyPanel } from './identify-panel.ts';
import { createPatronsPanel } from './patrons-panel.ts';
import { createStashPanel } from './stash-panel.ts';
import { createRunTablePanel } from './run-table-panel.ts';
import { createVendorPanel } from './vendor-panel.ts';

const TRADE_HUD = {
  gap: 10,
  edge: 16,
  msPerSecond: 1000,
} as const;

export interface TradeHud {
  readonly panels: readonly PanelView[];
  update(dt: number, bark: Bark | null, visible: boolean): void;
}

export function createTradeHud(root: HTMLElement, context: HudContext, track: (element: HTMLElement) => void, overlays: OverlayManager, inventory: HTMLElement): TradeHud {
  const panels: Record<ServiceKind, PanelView> = {
    porter: createStashPanel(root, context, 'porter'),
    vendor: createVendorPanel(root, context),
    stash: createStashPanel(root, context),
    auction: createAuctionPanel(root, context),
    identify: createIdentifyPanel(root, context),
    descent: createRunTablePanel(root, context),
    patrons: createPatronsPanel(root, context),
  };
  for (const panel of Object.values(panels)) track(panel.element);
  let kind: ServiceKind = 'vendor';
  let openedInventory: boolean = false;
  let closing: boolean = false;
  const cameo: HTMLDivElement = el('div', 'trade-portrait', null);
  const portrait: DialoguePortrait = createDialoguePortrait(cameo, context.api.speakerStudio, 'bark');
  let owner: NpcDef | undefined;
  let speaking: Bark | null = null;

  const release = (): void => {
    owner = undefined;
    speaking = null;
    portrait.close();
    cameo.remove();
  };

  const greet = (dt: number, bark: Bark | null): void => {
    const world = context.api.world;
    const npc: NpcDef | undefined = world.content.npcs.get(world.service?.owner ?? '');
    if (npc !== owner) {
      release();
      if (npc === undefined) return;
      const head: Element | null = panels[kind].element.querySelector('.trade-head');
      if (head === null) return;
      head.prepend(cameo);
      owner = npc;
      portrait.show(npc, '', 0);
    }
    if (npc === undefined) return;
    const current: Bark | null = bark?.speaker === npc.id ? bark : null;
    if (current !== speaking) {
      speaking = current;
      if (current !== null) portrait.show(npc, current.line.text, lineSeconds(current.line.text) * TRADE_HUD.msPerSecond, current.line.id);
    }
    portrait.update(dt, current === null);
  };

  const place = (next: ServiceKind): void => {
    if (next !== kind) {
      release();
      context.sale.clear();
      panels[kind].element.classList.remove('open');
    }
    kind = next;
    const view: PanelView = panels[kind];
    view.element.style.setProperty('--beside-right', `${TRADE_HUD.edge + inventory.offsetWidth + TRADE_HUD.gap}px`);
    view.refresh();
  };

  overlays.register('trade', {
    get element(): HTMLElement {
      return panels[kind].element;
    },
    show(): void {
      place(kind);
      panels[kind].element.classList.add('open');
    },
    hide(): void {
      release();
      panels[kind].element.classList.remove('open');
      context.tooltip.hide();
      context.sale.clear();
      if (kind === 'auction') context.api.auction?.close();
      if (context.api.world.service !== null) {
        closing = true;
        context.api.send({ type: 'trade', action: { type: 'close' } });
      }
      if (openedInventory) overlays.send({ type: 'close', id: 'inventory' });
      openedInventory = false;
    },
  });

  return {
    panels: Object.values(panels),
    update(dt: number, bark: Bark | null, visible: boolean): void {
      const next: ServiceKind | null = context.api.world.service?.kind ?? null;
      if (next === null) {
        closing = false;
        if (overlays.shown('trade')) overlays.send({ type: 'close', id: 'trade' });
        return;
      }
      if (closing) return;
      if (next === 'auction' && context.api.auction === null) {
        closing = true;
        context.api.send({ type: 'trade', action: { type: 'close' } });
        return;
      }
      if (!overlays.shown('trade')) {
        kind = next;
        openedInventory = !overlays.shown('inventory');
        if (overlays.send({ type: 'open', id: 'trade' }) === 'refused') {
          openedInventory = false;
          closing = true;
          context.api.send({ type: 'trade', action: { type: 'close' } });
          return;
        }
        if (next === 'auction') context.api.auction?.open();
        return;
      }
      if (next !== kind) {
        if (next === 'auction') context.api.auction?.open();
        place(next);
        panels[kind].element.classList.add('open');
      } else {
        panels[kind].refresh();
      }
      if (visible && !root.classList.contains('tc-bag') && !overlays.shown('pause')) greet(dt, bark);
    },
  };
}
