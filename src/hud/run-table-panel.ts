import { startPane, guidePane } from './descent-start.ts';
import { routeCards, forgeSummary } from './forge-routes.ts';
import { forgeOpen } from '../../sim/world/clockforge.ts';
import type { TemperPillar } from '../../sim/content/run-table-types.ts';
import type { World } from '../../sim/world/types.ts';
import type { HudContext, PanelView } from './context.ts';
import { el, label, retrigger, setClass, setText } from './dom.ts';
import { isShort } from './gold-short.ts';
import { iconSvg } from './icons.ts';
import type { ActTabGroup, ConditionCategory, ConditionRow, GroundChainCard, GroundFloorChip, KindChip, PresetChip, TableAction, TablePick, TableView, TemperPillarRow } from './run-table-model.ts';
import { applyPreset, chooseDepth, chooseLevel, choosePick, firstPick, tableView, togglePin } from './run-table-model.ts';
import { key, t, tn } from '../../sim/text/translate.ts';

type PanelTab = 'chart' | 'temper' | 'start' | 'help';

const RUN_TABLE = {
  title: key('Descent Table'),
  chartTab: key('Customize'),
  temperTab: key('Storm Temper'),
  depthHeading: key('Depth'),
  groundHeading: key('Ground'),
  conditionsHeading: key('Conditions'),
  quickHeading: key('Quick setup'),
  temperIntro: key('Clear Depths to earn Storm Marks. Respec freely anytime.'),
  resetMarks: key('Reset all Marks'),
} as const;

const FILTER_TABS: readonly { readonly id: ConditionCategory; readonly label: string }[] = [
  { id: 'all', label: key('All') },
  { id: 'packs', label: key('Packs') },
  { id: 'traits', label: key('Traits') },
  { id: 'spoils', label: key('Spoils') },
];

interface ConditionView {
  readonly row: HTMLButtonElement;
  readonly price: HTMLElement;
  readonly danger: HTMLElement;
  readonly kinds: HTMLElement;
  key: string;
}

interface ActionView {
  readonly button: HTMLButtonElement;
  readonly note: HTMLElement;
}

interface TemperCardView {
  readonly id: TemperPillar;
  readonly rank: HTMLElement;
  readonly current: HTMLElement;
  readonly next: HTMLElement;
  readonly pips: readonly HTMLElement[];
  readonly minus: HTMLButtonElement;
  readonly plus: HTMLButtonElement;
}

function actionView(parent: HTMLElement, className: string): ActionView {
  const holder: HTMLDivElement = el('div', `rt-action ${className}`, parent);
  const button: HTMLButtonElement = el('button', 'rt-go', holder);
  button.type = 'button';
  const note: HTMLDivElement = label('rt-note', '', holder);
  return { button, note };
}

function showAction(view: ActionView, action: TableAction): void {
  setText(view.button, action.label, true);
  setClass(view.button, 'off', action.command === null);
  setClass(view.button, 'short', action.short);
  setText(view.note, action.note, true);
  setClass(view.note, 'shown', action.note !== '');
}

function pinsCounter(used: number, max: number): string {
  return t('{used}/{max} pinned', { used, max });
}

function marksLine(available: number, earned: number, max: number): string {
  return t('{available} available · {earned}/{max} earned', { available, earned, max });
}

export function createRunTablePanel(parent: HTMLElement, context: HudContext): PanelView {
  const element: HTMLDivElement = el('div', 'hud-panel right beside trade-panel run-table-panel', parent);
  element.dataset['tab'] = t('Descent');
  element.addEventListener('contextmenu', (event: MouseEvent): void => {
    event.preventDefault();
  });

  const head: HTMLDivElement = el('div', 'trade-head', element);
  const naming: HTMLDivElement = el('div', 'trade-naming', head);
  label('panel-title', t(RUN_TABLE.title), naming);
  const role: HTMLDivElement = label('trade-role', '', naming);
  const purse: HTMLDivElement = el('div', 'trade-gold', head);
  el('span', 'gold-icon', purse).innerHTML = iconSvg('coin');
  const gold: HTMLSpanElement = el('span', 'gold-text', purse);

  const tabs: HTMLDivElement = el('div', 'rt-tabs', element);
  tabs.classList.add('path-tabs');
  const startBtn = el('button', 'rt-tab', tabs);
  startBtn.type = 'button';
  startBtn.textContent = t('Start');
  const chartTabBtn: HTMLButtonElement = el('button', 'rt-tab chosen', tabs);
  chartTabBtn.type = 'button';
  label('rt-tab-label', t(RUN_TABLE.chartTab), chartTabBtn);
  const temperTabBtn: HTMLButtonElement = el('button', 'rt-tab', tabs);
  temperTabBtn.type = 'button';
  label('rt-tab-label', t(RUN_TABLE.temperTab), temperTabBtn);
  const marksBadge: HTMLSpanElement = el('span', 'rt-marks-badge', temperTabBtn);

  const helpBtn = el('button', 'rt-tab', tabs);
  helpBtn.type = 'button';
  helpBtn.textContent = t('Help');
  const lockBanner: HTMLDivElement = el('div', 'rt-lock-banner', element);
  const lockTitle: HTMLDivElement = label('rt-lock-title', '', lockBanner);
  label('rt-lock-sub', t('Every ground scales to Level 60 and beyond. Clear a Depth to summon its Warden, unlock deeper trials, and earn Storm Marks.'), lockBanner);

  const starter = startPane(element, context, (): void => setTab('temper'), (): void => setTab('help'));
  const guide = guidePane(element, context, (): void => setTab('start'));
  const chartPane: HTMLDivElement = el('div', 'rt-pane', element);

  const depthCard: HTMLDivElement = el('div', 'rt-depth-card', chartPane);
  const depthTop: HTMLDivElement = el('div', 'rt-depth-top', depthCard);
  label('rt-section-tag', t(RUN_TABLE.depthHeading), depthTop);
  const depthNext: HTMLDivElement = label('rt-depth-next', '', depthTop);
  const depthBar: HTMLDivElement = el('div', 'rt-depth-bar', depthCard);
  const depthDown: HTMLButtonElement = el('button', 'rt-step', depthBar);
  depthDown.type = 'button';
  depthDown.textContent = '‹';
  const depthReadout: HTMLDivElement = el('div', 'rt-depth-readout', depthBar);
  const depthTitle: HTMLDivElement = label('rt-depth-title', '', depthReadout);
  const depthCap: HTMLDivElement = label('rt-depth-cap', '', depthReadout);
  const depthUp: HTMLButtonElement = el('button', 'rt-step', depthBar);
  depthUp.type = 'button';
  depthUp.textContent = '›';
  const depthScaling: HTMLDivElement = label('rt-depth-scaling', '', depthCard);
  const depthGains: HTMLDivElement = label('rt-depth-gains', '', depthCard);

  const showRoutes = routeCards(chartPane, (zone: string): void => {
    if (pick === null) return;
    const world: World = context.api.world;
    activeAct = null;
    actKey = '';
    const forge: string = world.content.runTable.forge.condition;
    const next: TablePick = chooseLevel(world, pick, zone);
    const pinned: boolean = next.pins.some((pin): boolean => pin.condition === forge);
    if (!pinned && next.pins.length >= world.content.runTable.pins) return;
    change(pinned && pick.zone !== zone ? next : togglePin(world, next, forge));
  });

  const groundHead: HTMLDivElement = el('div', 'rt-subhead', chartPane);
  label('panel-subtitle', t(RUN_TABLE.groundHeading), groundHead);
  const actTabs: HTMLDivElement = el('div', 'rt-act-tabs', groundHead);
  const chainGrid: HTMLDivElement = el('div', 'rt-chains', chartPane);

  const condHead: HTMLDivElement = el('div', 'rt-subhead', chartPane);
  label('panel-subtitle', t(RUN_TABLE.conditionsHeading), condHead);
  const pinCount: HTMLDivElement = label('rt-left', '', condHead);

  const presetStrip: HTMLDivElement = el('div', 'rt-presets', chartPane);
  const filterStrip: HTMLDivElement = el('div', 'rt-filters', chartPane);
  const filterButtons: Map<ConditionCategory, HTMLButtonElement> = new Map<ConditionCategory, HTMLButtonElement>();
  for (const filter of FILTER_TABS) {
    const button: HTMLButtonElement = el('button', 'rt-filter', filterStrip);
    button.type = 'button';
    button.textContent = t(filter.label);
    button.addEventListener('click', (): void => {
      activeFilter = filter.id;
      if (view !== null) renderConditions(view);
    });
    filterButtons.set(filter.id, button);
  }
  const condList: HTMLDivElement = el('div', 'rt-conditions', chartPane);

  const foot: HTMLDivElement = el('div', 'rt-foot', chartPane);
  const totals: HTMLDivElement = el('div', 'rt-totals', foot);
  const destLine: HTMLDivElement = label('rt-dest', '', totals);
  const totalMeta: HTMLDivElement = el('div', 'rt-total-meta', totals);
  const totalDanger: HTMLDivElement = label('rt-danger', '', totalMeta);
  const totalReward: HTMLDivElement = label('rt-reward', '', totalMeta);
  const actions: HTMLDivElement = el('div', 'rt-actions', foot);
  const setOut: ActionView = actionView(actions, 'rt-set-out');
  const again: ActionView = actionView(actions, 'rt-again');

  const temperPane: HTMLDivElement = el('div', 'rt-pane rt-temper-pane', element);
  const temperSummary: HTMLDivElement = el('div', 'rt-temper-summary', temperPane);
  const temperHeadline: HTMLDivElement = label('rt-temper-headline', '', temperSummary);
  label('rt-temper-intro', t(RUN_TABLE.temperIntro), temperSummary);
  const temperList: HTMLDivElement = el('div', 'rt-temper-list', temperPane);
  const resetBtn: HTMLButtonElement = el('button', 'rt-reset', temperPane);
  resetBtn.type = 'button';
  resetBtn.textContent = t(RUN_TABLE.resetMarks);

  let activeAct: string | null = null;
  let activeFilter: ConditionCategory = 'all';
  let visit: World['service'] = null;
  let pick: TablePick | null = null;
  let view: TableView | null = null;
  let actKey: string = '';
  let presetKey: string = '';
  const conditions: Map<string, ConditionView> = new Map<string, ConditionView>();
  const temperCards: Map<TemperPillar, TemperCardView> = new Map<TemperPillar, TemperCardView>();

  const setTab = (next: PanelTab): void => {
    element.dataset['section'] = next;
    element.scrollTop = 0;
    if (next === 'help') guide();
    setClass(startBtn, 'chosen', next === 'start');
    setClass(helpBtn, 'chosen', next === 'help');
    for (const tab of [startBtn, chartTabBtn, temperTabBtn, helpBtn]) tab.setAttribute('aria-pressed', String(tab === (next === 'help' ? helpBtn : next === 'start' ? startBtn : next === 'chart' ? chartTabBtn : temperTabBtn)));
    setClass(chartTabBtn, 'chosen', next === 'chart');
    setClass(temperTabBtn, 'chosen', next === 'temper');
    setClass(chartPane, 'hidden', next !== 'chart');
    setClass(temperPane, 'hidden', next !== 'temper');
  };

  chartTabBtn.addEventListener('click', (): void => setTab('chart'));
  temperTabBtn.addEventListener('click', (): void => setTab('temper'));
  startBtn.addEventListener('click', (): void => setTab('start'));
  helpBtn.addEventListener('click', (): void => setTab('help'));
  setTab('start');

  const refresh = (): void => {
    const world: World = context.api.world;
    if (world.service?.kind !== 'descent') {
      pick = null;
      activeAct = null;
      return;
    }
    if (pick === null || visit !== world.service) {
      visit = world.service;
      starter.reset();
      setTab('start');
      pick = firstPick(world);
    }
    view = tableView(world, pick);
    if (activeAct === null || !view.acts.some((act: ActTabGroup): boolean => act.id === activeAct)) {
      activeAct = view.acts.find((act: ActTabGroup): boolean => act.hasChosen)?.id ?? view.acts[0]?.id ?? null;
    }
    render(view);
  };

  const change = (next: TablePick): void => {
    pick = next;
    refresh();
  };

  depthDown.addEventListener('click', (): void => {
    if (pick === null || view === null || !view.depth.canLower) {
      retrigger(depthDown, 'deny');
      return;
    }
    change(chooseDepth(context.api.world, pick, pick.depth - 1));
  });

  depthUp.addEventListener('click', (): void => {
    if (pick === null || view === null || !view.depth.canRaise) {
      retrigger(depthUp, 'deny');
      return;
    }
    change(chooseDepth(context.api.world, pick, pick.depth + 1));
  });

  resetBtn.addEventListener('click', (): void => {
    if (view === null || !view.temper.canReset) return;
    context.api.send({ type: 'temper_reset' });
    refresh();
  });

  const conditionRow = (row: ConditionRow): ConditionView => {
    const button: HTMLButtonElement = el('button', 'rt-condition', condList);
    button.type = 'button';
    const top: HTMLDivElement = el('div', 'rt-condition-top', button);
    el('span', 'rt-pin', top);
    label('rt-condition-name', row.name, top);
    const price: HTMLDivElement = label('rt-price', '', top);
    label('rt-condition-text', row.text, button);
    const meta: HTMLDivElement = el('div', 'rt-condition-meta', button);
    label('rt-condition-reward', row.reward, meta);
    const danger: HTMLDivElement = label('rt-condition-danger', row.danger, meta);
    const kinds: HTMLDivElement = el('div', 'rt-kinds', button);
    button.addEventListener('click', (event: MouseEvent): void => {
      if (pick === null) return;
      if (event.target instanceof Element && event.target.closest('.rt-kind') !== null) return;
      const next: TablePick = togglePin(context.api.world, pick, row.id);
      if (next === pick) retrigger(button, 'deny');
      change(next);
    });
    return { row: button, price, danger, kinds, key: '' };
  };

  const showKinds = (holder: ConditionView, id: string, chips: readonly KindChip[]): void => {
    const chipIds: string = chips.map((chip: KindChip): string => chip.id).join('|');
    if (chipIds !== holder.key) {
      holder.key = chipIds;
      holder.kinds.replaceChildren(
        ...chips.map((chip: KindChip): HTMLElement => {
          const button: HTMLButtonElement = el('button', 'rt-kind', null);
          button.type = 'button';
          button.textContent = chip.name;
          button.dataset['kind'] = chip.id;
          button.addEventListener('click', (): void => {
            if (pick !== null) change(choosePick(pick, id, chip.id));
          });
          return button;
        }),
      );
    }
    for (const child of holder.kinds.children) {
      if (child instanceof HTMLElement) setClass(child, 'chosen', chips.some((chip: KindChip): boolean => chip.chosen && chip.id === child.dataset['kind']));
    }
    setClass(holder.kinds, 'shown', chips.length > 0);
  };

  const buildChainCard = (chain: GroundChainCard): HTMLElement => {
    const card: HTMLDivElement = el('div', 'rt-chain', null);
    setClass(card, 'chosen', chain.chosen);
    setClass(card, 'unreached', !chain.reached);
    const top: HTMLDivElement = el('div', 'rt-chain-top', card);
    label('rt-chain-name', chain.name, top);
    const floors: HTMLDivElement = el('div', 'rt-floors', top);
    for (const floor of chain.floors) {
      const btn: HTMLButtonElement = el('button', 'rt-floor', floors);
      btn.type = 'button';
      btn.textContent = floor.label;
      setClass(btn, 'chosen', floor.chosen);
      setClass(btn, 'locked', !floor.reached);
      btn.addEventListener('click', (): void => {
        if (!floor.reached || pick === null) {
          retrigger(btn, 'deny');
          return;
        }
        change(chooseLevel(context.api.world, pick, floor.id));
      });
    }
    if (chain.lean !== '') label('rt-chain-lean', chain.lean, card);
    return card;
  };

  const renderGrounds = (shown: TableView): void => {
    const nextKey: string = `${activeAct ?? ''}|${shown.acts.map((act: ActTabGroup): string => `${act.id}:${act.reachedCount}:${act.chains.map((chain: GroundChainCard): string => chain.floors.map((floor: GroundFloorChip): string => `${floor.id}${floor.reached ? 1 : 0}${floor.chosen ? 1 : 0}`).join(',')).join(';')}`).join('|')}`;
    if (nextKey === actKey) return;
    actKey = nextKey;
    actTabs.replaceChildren(
      ...shown.acts.map((act: ActTabGroup): HTMLElement => {
        const btn: HTMLButtonElement = el('button', 'rt-act-tab', null);
        btn.type = 'button';
        btn.textContent = act.title;
        setClass(btn, 'chosen', act.id === activeAct);
        setClass(btn, 'empty', act.reachedCount === 0);
        btn.addEventListener('click', (): void => {
          activeAct = act.id;
          actKey = '';
          if (view !== null) renderGrounds(view);
        });
        return btn;
      }),
    );
    const current: ActTabGroup | undefined = shown.acts.find((act: ActTabGroup): boolean => act.id === activeAct) ?? shown.acts[0];
    if (current === undefined) {
      chainGrid.replaceChildren();
      return;
    }
    chainGrid.replaceChildren(...current.chains.map(buildChainCard));
  };

  const renderPresets = (shown: TableView): void => {
    const nextKey: string = shown.presets.map((preset: PresetChip): string => `${preset.id}:${preset.active ? 1 : 0}`).join('|');
    if (nextKey === presetKey) return;
    presetKey = nextKey;
    presetStrip.replaceChildren(
      ...shown.presets.map((preset: PresetChip): HTMLElement => {
        const btn: HTMLButtonElement = el('button', 'rt-preset', null);
        btn.type = 'button';
        setClass(btn, 'chosen', preset.active);
        label('rt-preset-name', preset.name, btn);
        label('rt-preset-note', preset.note, btn);
        btn.addEventListener('click', (): void => {
          if (pick !== null) change(applyPreset(context.api.world, pick, preset.id));
        });
        return btn;
      }),
    );
  };

  const renderConditions = (shown: TableView): void => {
    for (const [id, button] of filterButtons) setClass(button, 'chosen', id === activeFilter);
    for (const [id, entry] of conditions) if (!shown.conditions.some((row: ConditionRow): boolean => row.id === id)) setClass(entry.row, 'hidden', true);
    for (const row of shown.conditions) {
      const entry: ConditionView = conditions.get(row.id) ?? conditionRow(row);
      conditions.set(row.id, entry);
      const visible: boolean = activeFilter === 'all' || row.category === activeFilter || row.pinned;
      setClass(entry.row, 'hidden', !visible);
      setClass(entry.row, 'pinned', row.pinned);
      setClass(entry.row, 'closed', !row.open);
      setText(entry.price, t('{gold} gold', { gold: row.price }), true);
      setText(entry.danger, row.danger, true);
      setClass(entry.price, 'short', !row.pinned && isShort(row.price, context.api.world.player.gold));
      showKinds(entry, row.id, row.kinds);
    }
  };

  const ensureTemperCard = (row: TemperPillarRow): TemperCardView => {
    const existing: TemperCardView | undefined = temperCards.get(row.id);
    if (existing !== undefined) return existing;
    const card: HTMLDivElement = el('div', 'rt-temper-card', temperList);
    const top: HTMLDivElement = el('div', 'rt-temper-top', card);
    label('rt-temper-name', row.name, top);
    const controls: HTMLDivElement = el('div', 'rt-temper-controls', top);
    const minus: HTMLButtonElement = el('button', 'rt-temper-btn', controls);
    minus.type = 'button';
    minus.textContent = '−';
    const rank: HTMLDivElement = label('rt-temper-rank', '', controls);
    const plus: HTMLButtonElement = el('button', 'rt-temper-btn', controls);
    plus.type = 'button';
    plus.textContent = '+';
    const pipsHolder: HTMLDivElement = el('div', 'rt-temper-pips', card);
    const pips: HTMLElement[] = Array.from({ length: row.max }, (): HTMLElement => el('span', 'rt-pip', pipsHolder));
    const current: HTMLDivElement = label('rt-temper-current', '', card);
    const next: HTMLDivElement = label('rt-temper-next', '', card);
    minus.addEventListener('click', (): void => {
      context.api.send({ type: 'temper', pillar: row.id, delta: -1 });
      refresh();
    });
    plus.addEventListener('click', (): void => {
      context.api.send({ type: 'temper', pillar: row.id, delta: 1 });
      refresh();
    });
    const built: TemperCardView = { id: row.id, rank, current, next, pips, minus, plus };
    temperCards.set(row.id, built);
    return built;
  };

  const renderTemper = (shown: TableView): void => {
    const info = shown.temper;
    setText(marksBadge, info.available > 0 ? String(info.available) : '', true);
    setClass(marksBadge, 'shown', info.available > 0);
    setText(temperHeadline, marksLine(info.available, info.earned, info.maxMarks), true);
    setClass(resetBtn, 'off', !info.canReset);
    for (const row of info.pillars) {
      const card: TemperCardView = ensureTemperCard(row);
      setText(card.rank, `${row.rank}/${row.max}`, true);
      setText(card.current, row.current, false);
      setText(card.next, row.next, false);
      setClass(card.minus, 'off', !row.canRemove);
      setClass(card.plus, 'off', !row.canAdd);
      card.pips.forEach((pip: HTMLElement, index: number): void => {
        setClass(pip, 'filled', index < row.rank);
      });
    }
  };

  const render = (shown: TableView): void => {
    setText(gold, String(context.api.world.player.gold), true);
    setText(role, shown.summary, false);
    setClass(lockBanner, 'shown', shown.lockBanner !== null);
    setText(lockTitle, shown.lockBanner ?? '', false);
    setText(depthTitle, t('Depth {depth} · Level {level}', { depth: shown.depth.roman, level: shown.depth.level }), true);
    setText(depthCap, tn('{count} of {max} unlocked', '{count} of {max} unlocked', shown.depth.maxUnlocked, { max: shown.depth.maxDepth }), false);
    setText(depthNext, shown.depth.nextHint, false);
    setText(depthScaling, shown.depth.scaling, false);
    setText(depthGains, shown.depth.gains, false);
    setClass(depthDown, 'off', !shown.depth.canLower);
    setClass(depthUp, 'off', !shown.depth.canRaise);
    if (pick !== null) showRoutes(context.api.world, pick);
    renderGrounds(shown);
    setText(pinCount, pinsCounter(shown.pinsUsed, shown.maxPins), true);
    renderPresets(shown);
    renderConditions(shown);
    const world: World = context.api.world;
    const againZone: string | undefined = world.run.last?.zone;
    const repeatHunt: boolean = forgeOpen(world) && world.run.last?.pins.some((pin): boolean => pin.condition === world.content.runTable.forge.condition) === true;
    setText(destLine, shown.destination, true);
    setText(totalDanger, shown.danger, true);
    setText(totalReward, shown.reward === '' ? t('Baseline rewards') : shown.reward, true);
    showAction(setOut, shown.setOut);
    showAction(again, shown.again);
    if (repeatHunt && againZone !== undefined && shown.again.command !== null) setText(again.note, forgeSummary(world, againZone), false);
    starter.render(shown.temper.available);
    renderTemper(shown);
  };

  const send = (action: ActionView, read: (shown: TableView) => TableAction): void => {
    action.button.addEventListener('click', (): void => {
      const command = view === null ? null : read(view).command;
      if (command === null) {
        retrigger(action.button, 'deny');
        return;
      }
      context.api.send(command);
    });
  };
  send(setOut, (shown: TableView): TableAction => shown.setOut);
  send(again, (shown: TableView): TableAction => shown.again);

  return { element, refresh };
}
