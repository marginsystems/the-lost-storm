import type { Hud, HudPanel } from '../hud/hud-api.ts';
import { ASK_FOR_BAG } from '../hud/ask-for-bag.ts';
import { el, setText } from '../hud/dom.ts';
import { panelPart, tagPart } from '../hud/hud-gate.ts';
import { createTouchPoints } from './touch-points.ts';
import type { TouchPoints } from './touch-points.ts';
import { iconSvg } from '../hud/icons.ts';
import { PANEL_ICONS, TOUCH_NAMES } from '../hud/key-labels.ts';
import type { ItemNames } from '../render/item-names.ts';
import { key, t } from '../../sim/text/translate.ts';
import { TOUCH } from './touch-map.ts';

const MENU: readonly { readonly panel: HudPanel; readonly label: string; readonly icon: string }[] = [
  { panel: 'inventory', label: key('Inventory'), icon: PANEL_ICONS.inventory },
  { panel: 'character', label: key('Character'), icon: PANEL_ICONS.character },
  { panel: 'tree', label: key('Skill Tree'), icon: PANEL_ICONS.tree },
  { panel: 'map', label: key('Map'), icon: PANEL_ICONS.map },
];

const MENU_HTML: string = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14"/></svg>';
const FEEDBACK_HTML: string = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 5.5h15a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8.2L7 20v-3.5H4.5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z"/></svg>';
const CLOSE_HTML: string = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

export interface TouchMenuSetup {
  readonly hudRoot: HTMLElement;
  readonly hud: Hud;
  readonly itemNames: ItemNames;
  readonly feedback: (() => void) | null;
  openMenu(): void;
}

export interface TouchMenu {
  readonly menu: HTMLElement;
  readonly points: TouchPoints;
}

export function createTouchMenu(setup: TouchMenuSetup, reset: () => void): TouchMenu {
  const { hudRoot, hud } = setup;
  const menu: HTMLDivElement = el('div', 'tc-menu', hudRoot);
  const points: TouchPoints = createTouchPoints(hudRoot);
  for (const item of MENU) {
    const button: HTMLButtonElement = el('button', 'tc-menu-btn', menu);
    tagPart(button, panelPart(item.panel));
    button.type = 'button';
    button.setAttribute('aria-label', t(item.label));
    button.innerHTML = iconSvg(item.icon);
    button.addEventListener('click', (): void => hud.togglePanel(item.panel));
    if (item.panel === 'tree') points.dress(button);
  }
  const feedback: (() => void) | null = setup.feedback;
  if (feedback !== null) {
    const send: HTMLButtonElement = el('button', 'tc-menu-btn tc-feedback', menu);
    send.type = 'button';
    send.setAttribute('aria-label', t('Send feedback'));
    send.innerHTML = FEEDBACK_HTML;
    send.addEventListener('click', (): void => {
      reset();
      feedback();
    });
  }
  const names: HTMLButtonElement = el('button', 'tc-menu-btn tc-names', menu);
  tagPart(names, 'inventory');
  names.type = 'button';
  names.setAttribute('aria-label', t(TOUCH_NAMES.name));
  names.innerHTML = iconSvg(TOUCH_NAMES.icon);
  const showNames = (): void => {
    const on: boolean = setup.itemNames.toggled();
    names.classList.toggle('on', on);
    names.setAttribute('aria-pressed', on ? 'true' : 'false');
  };
  showNames();
  names.addEventListener('click', (): void => {
    setup.itemNames.setToggled(!setup.itemNames.toggled());
    showNames();
  });
  const pause: HTMLButtonElement = el('button', 'tc-menu-btn tc-pause', menu);
  pause.type = 'button';
  pause.setAttribute('aria-label', t('Menu'));
  pause.innerHTML = MENU_HTML;
  pause.addEventListener('click', (): void => {
    reset();
    setup.openMenu();
  });
  const close: HTMLButtonElement = el('button', 'tc-close', hudRoot);
  close.type = 'button';
  close.setAttribute('aria-label', t('Close'));
  close.innerHTML = CLOSE_HTML;
  close.addEventListener('click', (): void => {
    hud.closePanels();
  });
  const tabs: HTMLDivElement = el('div', 'tc-tabs', hudRoot);
  const tradeTab: HTMLButtonElement = el('button', 'tc-tab', tabs);
  tradeTab.type = 'button';
  tradeTab.dataset['tabOf'] = 'trade';
  const bagTab: HTMLButtonElement = el('button', 'tc-tab', tabs);
  bagTab.type = 'button';
  bagTab.dataset['tabOf'] = 'bag';
  bagTab.textContent = t(TOUCH.bagTab);
  let bagShown: boolean = false;
  const syncTabs = (): void => {
    const trade: HTMLElement | null = hudRoot.querySelector<HTMLElement>('.hud-panel.trade-panel.open');
    const paired: boolean = trade !== null && hudRoot.querySelector('.hud-panel.inventory-panel.open') !== null;
    if (!paired) bagShown = false;
    const label: string = trade?.dataset['tab'] ?? '';
    if (label !== '') setText(tradeTab, label, tabs.classList.contains('on'));
    tabs.classList.toggle('on', paired);
    hudRoot.classList.toggle('tc-trade', paired && !bagShown);
    hudRoot.classList.toggle('tc-bag', paired && bagShown);
    tradeTab.classList.toggle('active', !bagShown);
    bagTab.classList.toggle('active', bagShown);
  };
  tradeTab.addEventListener('click', (): void => {
    bagShown = false;
    syncTabs();
  });
  const showBag = (): void => {
    bagShown = true;
    syncTabs();
  };
  bagTab.addEventListener('click', showBag);
  hudRoot.addEventListener(ASK_FOR_BAG, showBag);
  const syncClose = (): void => {
    close.classList.toggle('on', hudRoot.querySelector('.hud-panel.open, .atlas.open') !== null);
    syncTabs();
  };
  new MutationObserver(syncClose).observe(hudRoot, { attributes: true, attributeFilter: ['class', 'data-tab'], subtree: true });
  return { menu, points };
}
