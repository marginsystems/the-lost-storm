import type { FlaskResource } from '../../sim/content/flasks.ts';
import type { ActDef, ItemSlot, MonsterDef } from '../../sim/content/types.ts';
import { slotOf } from '../../sim/items.ts';
import type { Command, ItemInstance, WorldEvent } from '../../sim/world/types.ts';
import { rowPress } from './row-press.ts';
import { HINT_PANELS, loadHints } from '../../sim/content/hints.ts';
import { createBrowserStore } from '../storage.ts';
import { createHintStore } from '../hints-store.ts';
import type { HintPanel } from '../../sim/content/hints.ts';
import { onWaypoint } from '../../sim/world/waypoints.ts';
import atlasCss from './atlas.css?inline';
import atlasActsCss from './atlas-acts.css?inline';
import { createBanners } from './banners.ts';
import { createProgressRise } from './progress-rise.ts';
import type { ProgressRise } from './progress-rise.ts';
import { armedLine } from './armed-line.ts';
import type { ArmedLine } from './armed-line.ts';
import { createBarkStrip } from './bark-strip.ts';
import type { BarkStrip } from './bark-strip.ts';
import { createBossBar, plateTitle } from './boss-bar.ts';
import type { BossBar } from './boss-bar.ts';
import bossCss from './boss.css?inline';
import bossPiecesCss from './boss-pieces.css?inline';
import bannersCss from './banners.css?inline';
import fpsCss from './fps.css?inline';
import globesCss from './globes.css?inline';
import type { Banners } from './banners.ts';
import type { ActionId } from '../settings/bindings.ts';
import { flaskAction } from '../settings/bindings.ts';
import characterCss from './character.css?inline';
import contextCss from './context-notice.css?inline';
import bagFullCss from './bag-full.css?inline';
import bagDragCss from './bag-drag.css?inline';
import bagHoldCss from './bag-hold.css?inline';
import { createBagFull } from './bag-full.ts';
import type { BagFull } from './bag-full.ts';
import stallCss from './stall-notice.css?inline';
import saveNoticeCss from './save-notice.css?inline';
import updateNoticeCss from './update-notice.css?inline';
import elsewhereCss from './elsewhere-card.css?inline';
import { createCharacterPanel } from './character-panel.ts';
import type { CharacterPanel } from './character-panel.ts';
import type { HudContext, PanelView } from './context.ts';
import { createDeathPanel } from './death-panel.ts';
import deathCss from './death.css?inline';
import { createDialogueBox } from './dialogue-box.ts';
import dialogueCss from './dialogue.css?inline';
import type { DialogueBox } from './dialogue-box.ts';
import { el } from './dom.ts';
import type { FpsReadout } from './fps.ts';
import { createFpsReadout } from './fps.ts';
import type { FrameView } from './frame-meter.ts';
import { createFlaskBelt } from './flask-belt.ts';
import type { FlaskBelt } from './flask-belt.ts';
import flasksCss from './flasks.css?inline';
import { createGlobes } from './globes.ts';
import { createHudCluster, createPhonePlate } from './hud-cluster.ts';
import type { HudCluster } from './hud-cluster.ts';
import clusterCss from './hud-cluster.css?inline';
import type { Globes } from './globes.ts';
import type { TailwindMeter } from './tailwind-meter.ts';
import { createTailwindView } from './tailwind-meter.ts';
import hudCss from './hud.css?inline';
import auraSignCss from './aura-sign.css?inline';
import { createAuraSign } from './aura-sign.ts';
import type { AuraSign } from './aura-sign.ts';
import type { Hud, HudApi, HudPanel } from './hud-api.ts';
import { itemTooltip } from './item-tooltip.ts';
import type { ResolvedKeys } from '../settings/bindings.ts';
import { createBrowserTimers } from '../browser-timers.ts';
import { createKeyMoveLine } from './key-move-line.ts';
import type { KeyMoveLine } from './key-move-line.ts';
import { createHints } from './hints.ts';
import type { Hints } from './hints.ts';
import { createInventoryPanel } from './inventory-panel.ts';
import { createMapPanel } from './map-panel.ts';
import type { MapPanel } from './map-panel.ts';
import { watchFit } from './fit-view.ts';
import { createMenuButton, nextCalling } from './menu.ts';
import menuCss from './menu.css?inline';
import { PICKUP_NOTE, pickupLine } from './pickup-notes.ts';
import type { MenuButton } from './menu.ts';
import panelsCss from './panels.css?inline';
import itemPlateCss from './item-plate.css?inline';
import { createQuestTracker } from './quest-tracker.ts';
import type { FrameTargets } from '../../sim/world/objective.ts';
import { createFrameTargets } from '../../sim/world/objective.ts';
import type { QuestTracker } from './quest-tracker.ts';
import questsCss from './quests.css?inline';
import { createSkillBar } from './skill-bar.ts';
import type { SkillBar } from './skill-bar.ts';
import { createNotices, createSurgeStatus, createXpBar } from './status.ts';
import type { Notices, WorldStatus, XpBar } from './status.ts';
import { createDescentStatus, descentClearSubtitle, descentWardenSubtitle } from './descent-status.ts';
import descentStatusCss from './descent-status.css?inline';
import { zoneBannerLine } from './zone-banner-line.ts';
import { createSaleOffer } from './sale-offer.ts';
import { createTooltip } from './tooltip.ts';
import type { Tooltip } from './tooltip.ts';
import treeCss from './tree.css?inline';
import chartPlacesCss from './chart-places.css?inline';
import chartStormCss from './chart-storm.css?inline';
import chartOverviewCss from './chart-overview.css?inline';
import treeSpecialtyCss from './tree-specialty.css?inline';
import treeShapeCss from './tree-shape.css?inline';
import treeCapstoneCss from './tree-capstone.css?inline';
import treeCardCss from './tree-card.css?inline';
import pickerCss from './skill-picker.css?inline';
import skillArtCss from './skill-art.css?inline';
import { sceneCovered } from './scene-cover.ts';
import { createTreePanel } from './tree-panel.ts';
import type { ChartPanel } from './tree-panel.ts';
import { applyCover, coverOf, HUD_PANELS } from './panel-cover.ts';
import type { CoverState } from './panel-cover.ts';
import { chromeHidden } from './overlay-core.ts';
import { createCloseButton } from './close-button.ts';
import type { OverlayId } from './overlay-table.ts';
import type { OverlayManager } from './overlays.ts';
import { promptText, use } from './prompts.ts';
import { key, t } from '../../sim/text/translate.ts';
import tradeCss from './trade.css?inline';
import gearFocusCss from './gear-focus.css?inline';
import descentStartCss from './descent-start.css?inline';
import forgeRoutesCss from './forge-routes.css?inline';
import stashToolsCss from './stash-tools.css?inline';
import runTableCss from './run-table.css?inline';
import runTemperCss from './run-temper.css?inline';
import auctionCss from './auction.css?inline';
import playerTradeCss from './player-trade.css?inline';
import partyCss from './party.css?inline';
import partyCopyCss from './party-copy.css?inline';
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
import dropdownCss from './dropdown.css?inline';
import weaponHudCss from './weapon-hud.css?inline';
import { createTradeHud } from './trade-hud.ts';
import { waitingCue } from '../auction/auction-model.ts';
import type { TradeHud } from './trade-hud.ts';
import volumeCss from './volume.css?inline';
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


export function createHud(root: HTMLElement, api: HudApi): Hud {
  root.classList.add('hud');
  const style: HTMLStyleElement = el('style', '', root);
  watchFit(root);
  style.textContent = `${hudCss}\n${globesCss}\n${fpsCss}\n${bannersCss}\n${panelsCss}\n${itemPlateCss}\n${volumeCss}\n${dialogueCss}\n${questsCss}\n${bossCss}\n${bossPiecesCss}\n${treeCss}\n${chartPlacesCss}\n${chartStormCss}\n${chartOverviewCss}\n${treeShapeCss}\n${treeSpecialtyCss}\n${treeCapstoneCss}\n${treeCardCss}\n${atlasCss}\n${atlasActsCss}\n${characterCss}\n${deathCss}\n${flasksCss}\n${tradeCss}\n${stashToolsCss}\n${gearFocusCss}\n${forgeRoutesCss}\n${runTableCss}\n${descentStartCss}\n${runTemperCss}\n${descentStatusCss}\n${auctionCss}\n${playerTradeCss}\n${partyCss}\n${partyCopyCss}\n${dropdownCss}\n${contextCss}\n${bagFullCss}\n${bagDragCss}\n${bagHoldCss}\n${stallCss}\n${saveNoticeCss}\n${updateNoticeCss}\n${elsewhereCss}\n${pickerCss}\n${skillArtCss}\n${auraSignCss}\n${menuCss}\n${weaponHudCss}\n${clusterCss}`;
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
  const context: HudContext = { api, tooltip, sale: createSaleOffer() };
  const cluster: HudCluster | null = api.touch ? null : createHudCluster();
  if (api.touch) createPhonePlate(root);
  const globes: Globes = createGlobes(cluster?.globes ?? { life: root, mana: root });
  const tailwind: TailwindMeter = createTailwindView(globes.group('life'));
  const flaskKey = (slot: number): string => {
    const action: ActionId | null = flaskAction(slot);
    return action === null ? '' : api.settings.keys().labelOf(action);
  };
  const flasks: FlaskBelt = createFlaskBelt(globes, api.world.content, api.world.player.flasks, flaskKey, (resource: FlaskResource, on: boolean): void => globes.setRestoring(resource, on));
  const fps: FpsReadout = createFpsReadout(root, (): string => api.qualityTier());
  const surge: WorldStatus = createSurgeStatus(root);
  const descentStatus: WorldStatus = createDescentStatus(root);
  const banners: Banners = createBanners(root);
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
    root.classList.add(PICKUP_NOTE.bagClass);
    bagTimer = window.setTimeout((): void => {
      root.classList.remove(PICKUP_NOTE.bagClass);
      bagTimer = null;
    }, PICKUP_NOTE.bagMs);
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
  const inventoryPanel: PanelView = createInventoryPanel(root, context);
  const characterPanel: CharacterPanel = createCharacterPanel(root, context, inventoryPanel.element);
  const chartPanel: ChartPanel = createTreePanel(root, context, (): void => {
    overlays.send({ type: 'close', id: 'chart' });
  });
  const panels: Record<HudPanel, PanelView> = {
    inventory: inventoryPanel,
    character: characterPanel,
    tree: chartPanel,
    map,
  };
  let mapWanted: boolean = false;

  const keyMoveLine: KeyMoveLine = createKeyMoveLine(bottom, root, createBrowserTimers());
  const hints: Hints = createHints(bottom, loadHints(api.world.content), createHintStore(createBrowserStore()), (): ResolvedKeys => api.settings.keys(), (): ReadonlySet<HintPanel> => new Set<HintPanel>(HINT_PANELS.filter((id: HintPanel): boolean => isOpen(id))), api.touch);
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
    overlays.send({ type: 'toggle', id: PANEL_OVERLAY[panel] });
  };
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

  return {
    targets,
    refreshItems(): void {
      refreshOpen('inventory');
      refreshOpen('character');
    },
    rereadCharacter(): void {
      alive = api.world.player.alive;
      fps.resetDps();
      hints.reread();
      refreshOpen('inventory');
      refreshOpen('character');
    },
    warm(): void {
      chartPanel.warm();
    },
    coversScene(): boolean {
      return sceneCovered(overlays.state());
    },
    readInput(source: () => string): void {
      fps.readInput(source);
    },
    update(dt: number, view: FrameView): void {
      const world = api.world;
      playerTrade?.update(Date.now());
      party?.update(Date.now());
      fps.frame(performance.now(), view);
      globes.update(world.player, dt);
      tailwind.update(world.player.tailwind, world.content.tailwind, dt);
      api.auction?.watch(Date.now(), world.service?.kind === 'auction');
      globes.setWaiting(waitingCue(api.auction?.waitingGold() ?? 0));
      flasks.update(world.player);
      skillBar.update(world.player);
      auraSign.update(world, world.player, dt);
      xp.update(world.player, world.content);
      surge.update(world);
      descentStatus.update(world);
      death.update(world);
      quests.update(world);
      hints.update(world, pending.splice(0, pending.length));
      bossBar.update(world);
      buttons.tree?.setBadge(world.player.skillPoints);
      chartCalling = nextCalling(chartCalling, chartPoints, world.player.skillPoints, isLive('tree'));
      chartPoints = world.player.skillPoints;
      buttons.tree?.setCalling(chartCalling);
      if (isLive('map')) map.update(dt);
      if (isLive('tree')) chartPanel.update(dt);
      if (isLive('character')) characterPanel.update(dt);
      if (world.player.alive !== alive) {
        alive = world.player.alive;
        if (alive || world.zone.duel === null) overlays.send({ type: alive ? 'respawn' : 'death' });
      }
      trade.update();
      if (mapWanted && onWaypoint(world)) {
        mapWanted = false;
        if (world.dialogue === null && world.player.alive) overlays.send({ type: 'open', id: 'map' });
      } else if (mapWanted && (world.player.intent.type !== 'move' || world.player.action !== null)) {
        mapWanted = false;
      }
    },
    handleEvents(events: readonly WorldEvent[]): void {
      pending.push(...events);
      let characterChanged: boolean = false;
      for (const event of events) {
        switch (event.type) {
          case 'damage':
            if (event.targetId === api.world.player.id) globes.flashLife();
            if (event.sourceId === api.world.player.id && event.targetTeam === 'monster') fps.recordDamage(performance.now(), event.dealt ?? event.amount);
            break;
          case 'mend':
            if (event.actorId === api.world.player.id) globes.mendLife();
            break;
          case 'heal':
            if (event.targetId === api.world.player.id) globes.mendLife();
            break;
          case 'tailwind_end':
            if (event.hero === api.world.player.id) tailwind.spent(event.best, event.points, event.xp, event.gold);
            break;
          case 'skill_start':
            if (event.actorId === api.world.player.id) skillBar.press(event.skill.id);
            break;
          case 'surge':
            banners.show(`SURGE ${event.surge}`, null, 'surge');
            break;
          case 'zone_changed':
            banners.show(api.world.zone.name, zoneBannerLine(api.world), 'zone');
            overlays.send({ type: 'interrupt', cause: 'zone' });
            mapWanted = false;
            barks.clear();
            fps.resetDps();
            break;
          case 'checkpoint':
            if (event.hero === api.world.player.id) banners.show(t('Checkpoint'), null, 'checkpoint');
            break;
          case 'armed': {
            const armed: ArmedLine = armedLine(api.world.content, event.group, event.base, event.where);
            banners.show(armed.title, armed.subtitle, 'checkpoint');
            break;
          }
          case 'dialogue_line':
            if (event.index === 0) overlays.send({ type: 'interrupt', cause: 'dialogue' });
            dialogue.show(event);
            break;
          case 'dialogue_closed':
            dialogue.close();
            hovered.delete(dialogue.element);
            break;
          case 'quest_started':
          case 'quest_advanced':
          case 'quest_completed':
            if (event.hero === api.world.player.id) quests.handle(event, api.world);
            break;
          case 'act_ended': {
            if (event.hero !== api.world.player.id) break;
            const act: ActDef | undefined = api.world.content.world.acts.find((candidate: ActDef): boolean => candidate.id === event.act);
            if (act !== undefined) banners.show(t('{act} complete', { act: act.title }), act.end?.line ?? null, 'act');
            break;
          }
          case 'flags_changed':
          case 'triggered':
            break;
          case 'waypoint_unlocked':
            if (event.hero === api.world.player.id) banners.show(t('Waypoint'), api.touch ? t('Open the map from the top bar to travel between waypoints') : t('Open the map with {key} to travel between waypoints', { key: keyOf('map') }), 'checkpoint');
            break;
          case 'exit_locked':
            notices.say(event.hint);
            break;
          case 'boss_defeated': {
            const def: MonsterDef | undefined = api.world.content.monsters.get(event.monster);
            if (def !== undefined && event.heroes.includes(api.world.player.id)) banners.show(t('{boss} defeated', { boss: def.name }), event.firstFor.includes(api.world.player.id) ? t('First victory') : def.boss === null ? null : plateTitle(def.name, def.boss.title), 'boss');
            break;
          }
          case 'bark':
            barks.say(event.speaker, event.line);
            break;
          case 'scene_lead':
          case 'scene_ward':
          case 'flask_used':
            break;
          case 'skill_unlocked':
            if (event.hero !== api.world.player.id) break;
            if (event.slot !== null) skillBar.learned(event.slot);
            banners.show(api.world.content.skills.get(event.skill)?.name ?? event.skill, event.slot === null ? t('New skill · bar full') : t('New skill'), 'quest');
            break;
          case 'level_up':
            if (event.hero !== api.world.player.id) break;
            progress.level(event.level);
            refreshOpen('character');
            break;
          case 'chart_point':
            if (event.hero !== api.world.player.id) break;
            if (event.source !== 'level' && !hints.teaches('skill_point')) notices.say(api.touch ? t('Open the skill tree from the top bar to choose a place') : t('Open the skill tree with {key} to choose a place', { key: keyOf('tree') }));
            refreshOpen('tree');
            break;
          case 'notice':
            if (event.hero !== undefined && event.hero !== api.world.player.id) break;
            if (event.reason === 'inventory_full') bagFull.show();
            else notices.show(event.reason);
            if (event.reason === 'flask_empty') flasks.refused(api.world.player);
            break;
          case 'xp':
            if (event.hero !== api.world.player.id) break;
            xp.gained(event.reduced);
            progress.xp(event.amount);
            break;
          case 'character_changed':
            characterChanged = true;
            break;
          case 'pickup': {
            if (event.hero !== api.world.player.id) break;
            refreshOpen('inventory');
            const line: string | null = pickupLine(api.world.content, event.ground);
            if (line !== null) {
              notices.say(line);
              acknowledgeBag();
            }
            break;
          }

          case 'glitch_start':
          case 'glitch_end':
          case 'glitch_word':
          case 'unison_look':
          case 'unison_flinch':
          case 'moment_mark':
          case 'moment_strike':
          case 'moment_woke':
          case 'moment_ended':
          case 'item_found':
          case 'item_identified':
          case 'moment_gone':
          case 'moment_chest':
          case 'chest_opened':
            break;
          case 'cache_opened':
            if (event.note !== undefined) notices.say(event.note);
            break;
          case 'descent_warden':
            banners.show(t('DEPTH WARDEN'), descentWardenSubtitle(api.world, event.depth, event.name), 'surge');
            break;
          case 'run_ended':
            if (event.end === 'cleared') banners.show(t('DESCENT CLEARED'), descentClearSubtitle(api.world, event.depth, event.unlockedDepth, event.marksGained), 'level');
            break;
          case 'run_set':
          case 'path_marked':
          case 'skill_impact':
          case 'hazard':
          case 'guarded':
          case 'skill_interrupt':
          case 'channel_end':
          case 'projectile_spawn':
          case 'projectile_end':
          case 'death':
          case 'monster_spawn':
          case 'minion_rise':
          case 'minion_strike':
          case 'minion_fade':
          case 'monster_remove':
          case 'aggro':
          case 'drop':
          case 'area':
          case 'chain':
          case 'beam':
          case 'blink':
          case 'burn':
          case 'soak':
          case 'stun':
          case 'brand':
          case 'tailwind_rise':
          case 'surge_cleared':
          case 'portal':
          case 'player_respawn':
          case 'hero_step':
          case 'wake':
          case 'flash_seam':
          case 'encounter_nearing':
          case 'encounter_shown':
          case 'explored':
          case 'boss_phase':
          case 'revive':
          case 'boss_held':
          case 'count_broken':
          case 'piece_unsealed':
          case 'flask_upgraded':
          case 'flasks_refilled':
          case 'empowered':
            break;
        }
      }
      if (characterChanged) {
        refreshOpen('inventory');
        refreshOpen('character');
        refreshOpen('tree');
      }
    },
    showGroundItem(item: ItemInstance, x: number, y: number): void {
      const slot: ItemSlot | null = slotOf(api.world.content, item);
      const equipped: ItemInstance | null = slot === null ? null : api.world.player.equipped[slot];
      tooltip.show(itemTooltip(api, item, equipped, promptText(api.touch, use(t(GROUND_HINT)))), x, y, null);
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
      return hovered.size > 0;
    },
    togglePanel(panel: HudPanel): void {
      fromRow((): void => toggle(panel));
    },
    requestMap(wanted: boolean): void {
      mapWanted = wanted;
    },
    showKeyMoveLine(): void {
      keyMoveLine.show();
    },
    closePanels(): boolean {
      if (skillBar.closePicker()) return true;
      if (!overlays.hasTop()) return false;
      overlays.send({ type: 'escape' });
      return true;
    },
  };
}
