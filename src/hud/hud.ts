import type { FlaskResource } from '../../sim/content/flasks.ts';
import type { ItemSlot } from '../../sim/content/types.ts';
import { slotOf } from '../../sim/items.ts';
import { partShown } from '../../sim/world/hud.ts';
import { panelPart } from './hud-gate.ts';
import type { Command, ItemInstance, World, WorldEvent } from '../../sim/world/types.ts';
import { rowPress } from './row-press.ts';
import { HINT_PANELS, loadHints } from '../../sim/content/hints.ts';
import { createBrowserStore } from '../storage.ts';
import { renderBudget } from '../mobile/quality.ts';
import { createHintStore } from '../hints-store.ts';
import type { HintPanel } from '../../sim/content/hints.ts';
import { onWaypoint } from '../../sim/world/waypoints.ts';
import { createBanners } from './banners.ts';
import { createProgressRise } from './progress-rise.ts';
import type { ProgressRise } from './progress-rise.ts';
import { createBarkStrip } from './bark-strip.ts';
import type { BarkStrip } from './bark-strip.ts';
import { createBossBar } from './boss-bar.ts';
import type { BossBar } from './boss-bar.ts';
import type { Banners } from './banners.ts';
import { noticesHeld } from './notice-hold.ts';
import { createFirstSight, FIRST_SIGHT } from './first-sight.ts';
import type { FirstSight } from './first-sight.ts';
import { TITLE_ROOM, titleDue } from './title-room.ts';
import { CALM, createCalmWatch } from './calm.ts';
import type { CalmWatch } from './calm.ts';
import type { ActionId } from '../settings/bindings.ts';
import { flaskAction } from '../settings/bindings.ts';
import { createBagFull } from './bag-full.ts';
import type { BagFull } from './bag-full.ts';
import { createCharacterPanel } from './character-panel.ts';
import type { CharacterPanel } from './character-panel.ts';
import type { HudContext, PanelView } from './context.ts';
import { createDeathPanel } from './death-panel.ts';
import { createDialogueBox } from './dialogue-box.ts';
import type { DialogueBox } from './dialogue-box.ts';
import { el } from './dom.ts';
import type { FpsReadout } from './fps.ts';
import { createFpsReadout } from './fps.ts';
import type { FrameView } from './frame-meter.ts';
import { createFlaskBelt } from './flask-belt.ts';
import type { FlaskBelt } from './flask-belt.ts';
import { createGlobes } from './globes.ts';
import { createHudCluster, createPhonePlate } from './hud-cluster.ts';
import type { HudCluster } from './hud-cluster.ts';
import type { Globes } from './globes.ts';
import type { TailwindMeter } from './tailwind-meter.ts';
import { createTailwindView } from './tailwind-meter.ts';
import { createAuraSign } from './aura-sign.ts';
import type { AuraSign } from './aura-sign.ts';
import type { ChartWatch } from './chart-watch.ts';
import type { Hud, HudApi, HudPanel } from './hud-api.ts';
import { createHudEvents } from './hud-events.ts';
import type { HudEvents } from './hud-events.ts';
import { createSkillArrival } from './skill-arrival.ts';
import type { SkillArrival } from './skill-arrival.ts';
import { HUD_STYLES } from './hud-styles.ts';
import { warmPlates } from './item-art/plate.ts';
import { bakeSkillArt } from './skill-art/index.ts';
import { itemTooltip } from './item-tooltip.ts';
import type { ResolvedKeys } from '../settings/bindings.ts';
import { createBrowserTimers } from '../browser-timers.ts';
import { createKeyMoveLine } from './key-move-line.ts';
import type { KeyMoveLine } from './key-move-line.ts';
import { createHints } from './hints.ts';
import type { Hints } from './hints.ts';
import { createInventoryPanel } from './inventory-panel.ts';
import type { InventoryPanel } from './inventory-panel.ts';
import { createMapPanel } from './map-panel.ts';
import type { MapPanel } from './map-panel.ts';
import { watchFit } from './fit-view.ts';
import { createMenuButton, nextCalling } from './menu.ts';
import { PICKUP_NOTE } from './pickup-notes.ts';
import type { MenuButton } from './menu.ts';
import { createQuestTracker } from './quest-tracker.ts';
import type { FrameTargets } from '../../sim/world/objective.ts';
import { createFrameTargets } from '../../sim/world/objective.ts';
import type { QuestTracker } from './quest-tracker.ts';
import { createSkillBar } from './skill-bar.ts';
import type { SkillBar } from './skill-bar.ts';
import { createNotices, createSurgeStatus, createXpBar } from './status.ts';
import type { Notices, WorldStatus, XpBar } from './status.ts';
import { createDescentStatus } from './descent-status.ts';
import { createSaleOffer } from './sale-offer.ts';
import { createTipRehearsal, createTipStage, rehearsalItems } from './tip-rehearsal.ts';
import type { TipRehearsal, TipStage } from './tip-rehearsal.ts';
import { createPaintRehearsal, createPaintStage } from './paint-rehearsal.ts';
import type { FrameTicks, PaintRehearsal, RehearsalTally } from './paint-rehearsal.ts';
import { createTooltip } from './tooltip.ts';
import type { Tooltip } from './tooltip.ts';
import { heroHidden, sceneCovered } from './scene-cover.ts';
import { createTreePanel } from './tree-panel.ts';
import type { ChartPanel } from './tree-panel.ts';
import { applyCover, coverOf, HUD_PANELS } from './panel-cover.ts';
import type { CoverState } from './panel-cover.ts';
import { chromeHidden } from './overlay-core.ts';
import type { OverlayOutcome } from './overlay-core.ts';
import type { PlaceAdvice } from './tree-search.ts';
import { createItemFinder } from './item-finder.ts';
import type { ItemShown } from './item-finder.ts';
import { createCloseButton } from './close-button.ts';
import type { OverlayId } from './overlay-table.ts';
import type { OverlayManager } from './overlays.ts';
import { promptText, use } from './prompts.ts';
import { key, t } from '../../sim/text/translate.ts';
import type { PlayerTradeMount } from './player-trade-panel.ts';
import { mountPlayerTrade } from './player-trade-panel.ts';
import type { PartyMount } from './party-panel.ts';
import { mountParty } from './party-panel.ts';
import type { PartyCopy } from '../copy/copy-flow.ts';
import type { PartyFlow } from '../party/party-flow.ts';
import type { TeleportFlow } from '../party/teleport-flow.ts';
import type { SocialPanel, SocialPanelDeps } from '../social/social-panel.ts';
import { mountSocial } from '../social/social-panel.ts';
import type { PlayerTrade } from '../player-trade/trade-flow.ts';
import { createTradeHud } from './trade-hud.ts';
import { waitingCue } from '../auction/auction-model.ts';
import type { TradeHud } from './trade-hud.ts';
import { createFeedbackButton } from './feedback-button.ts';
import { createVolumeButton } from './volume-panel.ts';

const GROUND_HINT: string = key('pick up');
const LINKED_HINT: string = key('Linked in chat');

const PANEL_OVERLAY: Readonly<Record<HudPanel, OverlayId>> = {
  inventory: 'inventory',
  character: 'character',
  tree: 'chart',
  map: 'map',
};

const PANEL_NAME: Readonly<Record<HudPanel, string>> = {
  inventory: key('Inventory'),
  character: key('Character'),
  tree: key('Skill Tree'),
  map: key('Map'),
};


function groundTip(api: HudApi, item: ItemInstance): HTMLElement {
  const slot: ItemSlot | null = slotOf(api.world.content, item);
  const equipped: ItemInstance | null = slot === null ? null : api.world.player.equipped[slot];
  return itemTooltip(api, item, equipped, promptText(api.touch, use(t(GROUND_HINT))));
}

export function createHud(root: HTMLElement, labels: HTMLElement, api: HudApi): Hud {
  root.classList.add('hud');
  const style: HTMLStyleElement = el('style', '', root);
  watchFit(root);
  style.textContent = HUD_STYLES;
  const hovered: Set<HTMLElement> = new Set<HTMLElement>();
  const track = (element: HTMLElement): void => {
    element.addEventListener('pointerenter', (): void => {
      hovered.add(element);
    });
    element.addEventListener('pointerleave', (): void => {
      hovered.delete(element);
    });
  };

  const tooltip: Tooltip = createTooltip(root);
  const tipStage: TipStage = createTipStage(root);
  const sampleTip = (item: ItemInstance): HTMLElement => groundTip({ ...api, itemImage: (): null => null, unverified: (): boolean => false }, item);
  const rehearsal: TipRehearsal = createTipRehearsal(api.world.content.rarities.length, (at: number): void => {
    const item: ItemInstance | undefined = rehearsalItems(api.world.content, api.world.player.level)[at];
    if (item !== undefined) tipStage.lay(at, sampleTip(item));
  });
  const painted: PaintRehearsal = createPaintRehearsal(createPaintStage(root, (): readonly HTMLElement[] => rehearsalItems(api.world.content, api.world.player.level).map(sampleTip)));
  const context: HudContext = { api, tooltip, sale: createSaleOffer() };
  const cluster: HudCluster | null = api.touch ? null : createHudCluster();
  if (api.touch) createPhonePlate(root);
  const globes: Globes = createGlobes(cluster?.globes ?? { life: root, mana: root }, api.touch);
  const tailwind: TailwindMeter = createTailwindView(globes.group('life'));
  const flaskKey = (slot: number): string => {
    const action: ActionId | null = flaskAction(slot);
    return action === null ? '' : api.settings.keys().labelOf(action);
  };
  const flasks: FlaskBelt = createFlaskBelt(globes, api.world.content, api.world.player.flasks, flaskKey, (resource: FlaskResource, on: boolean): void => globes.setRestoring(resource, on));
  const fps: FpsReadout = createFpsReadout(root, (): string => api.qualityTier());
  const surge: WorldStatus = createSurgeStatus(root);
  const descentStatus: WorldStatus = createDescentStatus(root);
  const banners: Banners = createBanners(root, labels);
  const calm: CalmWatch = createCalmWatch();
  const firstSight: FirstSight = createFirstSight(api.world.player.visited.length);
  const death: WorldStatus = createDeathPanel(root, api);
  const targets: FrameTargets = createFrameTargets();
  const quests: QuestTracker = createQuestTracker(root, targets);

  const dialogue: DialogueBox = createDialogueBox(root, context);
  track(dialogue.element);
  const barks: BarkStrip = createBarkStrip(root, context);
  const bossBar: BossBar = createBossBar(root);

  const bottom: HTMLDivElement = el('div', 'hud-bottom', root);
  const auraSign: AuraSign = createAuraSign(api.touch ? bottom : root);
  const notices: Notices = createNotices(bottom);
  const bagFull: BagFull = createBagFull(root);
  let bagTimer: number | null = null;
  const acknowledgeBag = (): void => {
    if (bagTimer !== null) window.clearTimeout(bagTimer);
    root.classList.remove(PICKUP_NOTE.bagClass);
    bagTimer = window.setTimeout((): void => {
      root.classList.add(PICKUP_NOTE.bagClass);
      bagTimer = window.setTimeout((): void => root.classList.remove(PICKUP_NOTE.bagClass), PICKUP_NOTE.bagMs);
    }, PICKUP_NOTE.bagWaitMs);
  };
  if (cluster !== null) bottom.appendChild(cluster.element);
  const mid: HTMLElement = cluster?.mid ?? bottom;
  const xp: XpBar = createXpBar(mid);
  const progress: ProgressRise = createProgressRise(xp.element);
  const row: HTMLDivElement = el('div', 'hud-row', mid);
  const menu: HTMLDivElement = el('div', 'hud-menu', mid);

  const overlays: OverlayManager = api.overlays;
  const isOpen = (panel: HudPanel): boolean => overlays.shown(PANEL_OVERLAY[panel]);
  const isLive = (panel: HudPanel): boolean => overlays.live(PANEL_OVERLAY[panel]);
  const buttons: Record<HudPanel, MenuButton | null> = { inventory: null, character: null, tree: null, map: null };
  const map: MapPanel = createMapPanel(root, context, (): void => {
    overlays.send({ type: 'close', id: 'map' });
  });
  root.insertBefore(map.element, bottom);
  const inventoryPanel: InventoryPanel = createInventoryPanel(root, context);
  const characterPanel: CharacterPanel = createCharacterPanel(root, context, inventoryPanel.element);
  const chartPanel: ChartPanel = createTreePanel(root, context, (): void => {
    overlays.send({ type: 'close', id: 'chart' });
  }, (skill: string): boolean => {
    const slot: number = api.world.player.bar.indexOf(skill);
    return slot >= 0 && hints.neverCast(skill, slot);
  });
  const panels: Record<HudPanel, PanelView> = {
    inventory: inventoryPanel,
    character: characterPanel,
    tree: chartPanel,
    map,
  };
  let mapWanted: boolean = false;

  const keyMoveLine: KeyMoveLine = createKeyMoveLine(bottom, root, createBrowserTimers());
  const hints: Hints = createHints(bottom, loadHints(api.world.content), createHintStore(createBrowserStore()), (): ResolvedKeys => api.settings.keys(), (): ReadonlySet<HintPanel> => new Set<HintPanel>(HINT_PANELS.filter((id: HintPanel): boolean => isOpen(id))), api.touch, (): boolean => banners.busy());
  const pending: WorldEvent[] = [];

  const backdrop: HTMLDivElement = el('div', 'panel-backdrop', null);
  root.insertBefore(backdrop, root.firstChild);

  for (const panel of HUD_PANELS) {
    const view: PanelView = panels[panel];
    const id: OverlayId = PANEL_OVERLAY[panel];
    if (panel !== 'tree') {
      createCloseButton(view.element, t(PANEL_NAME[panel]), (): void => {
        overlays.send({ type: 'close', id });
      });
    }
    overlays.register(id, {
      element: view.element,
      show(): void {
        api.playUi('panel_open');
        view.refresh();
        view.element.classList.add('open');
        buttons[panel]?.setActive(true);
      },
      hide(): void {
        api.playUi('panel_close');
        view.element.classList.remove('open');
        buttons[panel]?.setActive(false);
        tooltip.hide();
        hovered.delete(view.element);
      },
    });
  }

  if (api.touch) overlays.send({ type: 'layout', narrow: true });

  overlays.subscribe((): void => {
    const live: Record<HudPanel, boolean> = { inventory: isLive('inventory'), character: isLive('character'), tree: isLive('tree'), map: isLive('map') };
    backdrop.classList.toggle('visible', overlays.live('social') || HUD_PANELS.some((panel: HudPanel): boolean => live[panel]));
    const cover: CoverState = coverOf(live);
    applyCover(root, { side: cover.side || overlays.live('social'), full: cover.full || chromeHidden(overlays.state()) });
  });

  const toggle = (panel: HudPanel): void => {
    if (!isLive(panel) && !partShown(api.world, panelPart(panel))) return;
    overlays.send({ type: 'toggle', id: PANEL_OVERLAY[panel] });
  };
  const openPanel = (panel: HudPanel): boolean => {
    if (!isLive(panel) && !partShown(api.world, panelPart(panel))) return false;
    const outcome: OverlayOutcome = overlays.send({ type: 'open', id: PANEL_OVERLAY[panel] });
    return outcome === 'shown' || outcome === 'waiting';
  };
  const findItem = createItemFinder({ world: (): World => api.world, pointed: api.pointed, send: (command: Command): void => api.send(command), openBag: (): boolean => openPanel('inventory') });
  const fromRow = (open: () => void): void => {
    const instead: Command | null = rowPress(api.world);
    if (instead === null) open();
    else api.send(instead);
  };

  for (const panel of HUD_PANELS) track(panels[panel].element);
  const trade: TradeHud = createTradeHud(root, context, track, overlays, panels.inventory.element);
  let playerTrade: PlayerTradeMount | null = null;
  let party: PartyMount | null = null;
  for (const view of trade.panels) {
    createCloseButton(view.element, t('Trade'), (): void => {
      overlays.send({ type: 'close', id: 'trade' });
    });
  }

  const keyOf = (action: ActionId): string => api.settings.keys().labelOf(action);
  buttons.inventory = createMenuButton(menu, 'inventory', t(PANEL_NAME.inventory), keyOf('inventory'), (): void => fromRow((): void => toggle('inventory')), track);
  buttons.character = createMenuButton(menu, 'character', t(PANEL_NAME.character), keyOf('character'), (): void => fromRow((): void => toggle('character')), track);
  const skillBar: SkillBar = createSkillBar(row, context, track);
  buttons.tree = createMenuButton(menu, 'tree', t(PANEL_NAME.tree), keyOf('tree'), (): void => fromRow((): void => toggle('tree')), track);
  buttons.map = createMenuButton(menu, 'map', t(PANEL_NAME.map), keyOf('map'), (): void => fromRow((): void => toggle('map')), track);
  const corner: HTMLDivElement = createVolumeButton(menu, api.audio, track, (): void => fromRow((): void => api.openSettings('sound')));
  const feedback: (() => void) | null = api.feedback;
  if (feedback !== null) createFeedbackButton(corner, track, (): void => fromRow(feedback));
  const showKeys = (): void => {
    buttons.inventory?.setKey(keyOf('inventory'));
    buttons.character?.setKey(keyOf('character'));
    buttons.tree?.setKey(keyOf('tree'));
    buttons.map?.setKey(keyOf('map'));
    skillBar.refreshKeys();
    flasks.refreshKeys();
    fps.setVisible(api.settings.get().graphics.showFps);
  };
  api.settings.subscribe(showKeys);
  fps.setVisible(api.settings.get().graphics.showFps);
  root.addEventListener('click', (event: MouseEvent): void => {
    const target: EventTarget | null = event.target;
    if (!(target instanceof Element)) return;
    const button: Element | null = target.closest('button');
    if (button !== null && !button.classList.contains('hud-menu-btn')) api.playUi('click');
  });

  const refreshOpen = (panel: HudPanel): void => {
    if (isOpen(panel)) panels[panel].refresh();
  };
  let alive: boolean = api.world.player.alive;
  let chartCalling: boolean = false;
  let chartPoints: number = 0;

  const arrival: SkillArrival = createSkillArrival();
  const hudEvents: HudEvents = createHudEvents({
    api,
    banners,
    notices,
    globes,
    tailwind,
    fps,
    skillBar,
    flasks,
    xp,
    progress,
    quests,
    dialogue,
    barks,
    bagFull,
    hints,
    overlays,
    now: (): number => performance.now(),
    keyOf,
    refreshOpen,
    acknowledgeBag,
    closeDialogue(): void {
      dialogue.close();
      hovered.delete(dialogue.element);
    },
    forgetMap(): void {
      mapWanted = false;
    },
  });

  return {
    targets,
    studyWatch(): ChartWatch | null {
      if (inventoryPanel.tryOn?.shown() === true) return inventoryPanel.tryOn.watch;
      return api.overlays.live('chart') ? chartPanel.watch : skillBar.pickerWatch();
    },
    refreshItems(): void {
      refreshOpen('inventory');
      refreshOpen('character');
    },
    rereadCharacter(): void {
      alive = api.world.player.alive;
      inventoryPanel.rereadCharacter();
      fps.resetDps();
      hints.reread();
      refreshOpen('inventory');
      refreshOpen('character');
    },
    warm(): void {
      chartPanel.warm();
      if (renderBudget().name === 'mobile') return;
      void warmPlates(api.world.content.rarities);
      void bakeSkillArt();
    },
    rehearse(): void {
      rehearsal.step(api.world.zone);
      painted.step();
    },
    rehearsePaint(ticks: FrameTicks, tally?: RehearsalTally): Promise<void> {
      return painted.run(ticks, tally);
    },
    coversScene(): boolean {
      return sceneCovered(overlays.state());
    },
    hidesHero: (): boolean => heroHidden(overlays.state()),
    readInput(source: () => string): void {
      fps.readInput(source);
    },
    measureFrame(view: FrameView): void {
      fps.frame(performance.now(), view);
    },
    update(dt: number, view: FrameView): void {
      if (view === 'shown') painted.clear();
      const world = api.world;
      playerTrade?.update(Date.now());
      party?.update(Date.now());
      globes.update(world.player, dt);
      tailwind.update(world.player.tailwind, world.content.tailwind, dt);
      api.auction?.watch(Date.now(), world.service?.kind === 'auction');
      globes.setWaiting(waitingCue(api.auction?.waitingGold() ?? 0));
      flasks.update(world.player);
      if (!world.player.alive || view === 'veiled' || chromeHidden(overlays.state())) skillBar.closePicker();
      skillBar.update(world.player, dt);
      hudEvents.handle(arrival.release(world.player, isLive('tree')));
      auraSign.update(world, world.player, dt);
      xp.update(world.player, world.content);
      surge.update(world);
      descentStatus.update(world);
      death.update(world);
      quests.update(world);
      const rested: boolean = calm.step(world, dt);
      banners.update({ shown: view === 'shown', calm: rested }, noticesHeld(overlays.state()));
      labels.classList.toggle(CALM.underFireClass, !rested);
      root.classList.toggle(CALM.underFireClass, !rested);
      root.classList.toggle(FIRST_SIGHT.hudClass, firstSight.step(world.player.visited.length, banners.naming(), view === 'shown' ? dt : 0));
      root.classList.toggle(TITLE_ROOM.hudClass, titleDue(view, banners.naming()));
      hints.update(world, pending.splice(0, pending.length), dt);
      bossBar.update(world);
      if (view === 'shown') dialogue.update(dt);
      buttons.tree?.setBadge(world.player.skillPoints);
      chartCalling = nextCalling(chartCalling, chartPoints, world.player.skillPoints, isLive('tree'));
      chartPoints = world.player.skillPoints;
      buttons.tree?.setCalling(chartCalling);
      if (isLive('map')) map.update(dt);
      if (isLive('tree')) chartPanel.update(dt);
      if (isLive('character')) characterPanel.update(dt);
      if (view === 'shown' && isOpen('inventory')) inventoryPanel.tryOn?.update(dt);
      if (world.player.alive !== alive) {
        alive = world.player.alive;
        if (alive || world.zone.duel === null) overlays.send({ type: alive ? 'respawn' : 'death' });
      }
      trade.update(dt, barks.current, view === 'shown');
      if (mapWanted && onWaypoint(world)) {
        mapWanted = false;
        if (world.dialogue === null && world.player.alive) overlays.send({ type: 'open', id: 'map' });
      } else if (mapWanted && (world.player.intent.type !== 'move' || world.player.action !== null)) {
        mapWanted = false;
      }
    },
    handleEvents(events: readonly WorldEvent[]): void {
      pending.push(...events);
      hudEvents.handle(arrival.pass(events, isLive('tree')));
    },
    showGroundItem(item: ItemInstance, x: number, y: number): void {
      tooltip.show(groundTip(api, item), x, y, null);
    },
    moveGroundItem(x: number, y: number): void {
      tooltip.move(x, y);
    },
    hideGroundItem(): void {
      tooltip.hide();
    },
    showLinkedItem(item: ItemInstance, x: number, y: number): void {
      const slot: ItemSlot | null = slotOf(api.world.content, item);
      const equipped: ItemInstance | null = slot === null ? null : api.world.player.equipped[slot];
      tooltip.show(itemTooltip(api, item, equipped, t(LINKED_HINT)), x, y, null);
    },
    moveLinkedItem(x: number, y: number): void {
      tooltip.move(x, y);
    },
    hideLinkedItem(): void {
      tooltip.hide();
    },
    attachPlayerTrade(flow: PlayerTrade): void {
      playerTrade ??= mountPlayerTrade(root, context, flow, track);
    },
    attachParty(flow: PartyFlow, copy: PartyCopy | null, teleport: Pick<TeleportFlow, 'available' | 'ask'> | null = null): void {
      party ??= mountParty(root, context, flow, copy, track, teleport);
    },
    attachSocial(deps: Omit<SocialPanelDeps, 'isToggleKey'>): SocialPanel {
      return mountSocial({ root, icons: api.touch ? null : corner, overlays, track, press: fromRow, sound: (action: 'panel_open' | 'panel_close'): void => api.playUi(action) }, { ...deps, isToggleKey: (code: string): boolean => api.settings.keys().actionOf(code) === 'social' });
    },
    track,
    isPointerOverUi(): boolean {
      return hovered.size > 0 || inventoryPanel.tryOn?.shown() === true;
    },
    togglePanel(panel: HudPanel): void {
      fromRow((): void => toggle(panel));
    },
    showPlaces(advice: PlaceAdvice): void {
      fromRow((): void => {
        if (openPanel('tree')) chartPanel.point(advice);
      });
    },
    showItem(uid: number): ItemShown {
      let shown: ItemShown = 'missed';
      fromRow((): void => {
        shown = findItem(uid);
      });
      return shown;
    },
    requestMap(wanted: boolean): void {
      mapWanted = wanted;
    },
    showKeyMoveLine(): void {
      keyMoveLine.show();
    },
    closePanels(): boolean {
      if (inventoryPanel.tryOn?.close() === true) return true;
      if (skillBar.closePicker()) return true;
      if (!overlays.hasTop() && !overlays.state().pending.includes('chart')) return false;
      overlays.send({ type: 'escape' });
      return true;
    },
  };
}
