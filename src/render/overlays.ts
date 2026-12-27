import type { HoveredLabel, LeavingLabel, NpcLabel, PendingTag } from './overlay-labels.ts';
import { Vector2 } from 'three';
import { shownTitle } from '../hud/npc-title.ts';
import { anyUpgradeReady } from '../../sim/world/flask-tiers.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { questPins } from '../../sim/world/quest-pins.ts';
import type { TargetSource } from '../../sim/world/objective.ts';
import { LIVE_TARGETS } from '../../sim/world/objective.ts';
import type { GroundItem, ItemInstance, NpcState, World, WorldEvent } from '../../sim/world/types.ts';
import { createTargetBar, type TargetBar } from '../hud/target-bar.ts';
import { createHealthBars, type HealthBars } from './health-bars.ts';
import type { IsoCamera } from './iso-camera.ts';
import { floorUp } from './terrain-lift.ts';
import { anchorInView, type EdgeStack, type EdgeTag, gapToName, heldReach, keepApart, keepTagInView, LABEL_EDGE, placeTag, stackAtEdges, strayName, type TagPlace, type ViewSize } from './label-edge.ts';
import { headTagRect, markEdge, plateSize, showHeadTag } from './head-tag.ts';
import type { ScreenRect } from './label-stack.ts';
import { notchBands, SMALL_CARDS, SPOKEN_LINES, textRoom } from './label-room.ts';
import { pageSafe } from '../mobile/safe-area.ts';
import { type ItemNames, createItemNames, ITEM_NAMES, sessionFlag, watchItemNames } from './item-names.ts';
import { type LabelGlide, createGlide, glideToward } from './label-glide.ts';
import type { TagSize, TagSizes } from './tag-sizes.ts';
import { createPanelCover, type PanelCover } from './panel-cover.ts';
import { browserTagMeasure, createTagSizes } from './tag-sizes.ts';
import { type TagBound, blockersIn, glideApart, glideAt, glidePlace, place } from './overlay-place.ts';
import type { WayLight } from './way-light.ts';
import type { WorldTag } from './world-tag.ts';
import type { Callout } from '../shade/company-voice.ts';
import { createCompany, type Company } from '../shade/company.ts';
import { heft } from './effect-kit.ts';
import { createFloatingNumbers, type FloatingNumbers } from './floating-numbers.ts';
import { createExitLabels, EXIT_LABELS, type ExitLabels } from './exit-labels.ts';
import { ownAge, type TossAge } from './drop-toss.ts';
import { createLootLabels, type LootLabels } from './loot-labels.ts';
import type { NumberKind } from './number-crowd.ts';

export const OVERLAYS = {
  pinGlyph: EXIT_LABELS.pinGlyph,
  goldHeight: 1.2,
  numberHeight: 0.75,
  npcLeave: 0.52,
  staticHudBlockers: ['.hud-bottom', '.hud-volume-wrap', '.hud-globe-group', '.hud-gold', '.hud-xp', '.tc-btn', '.tc-stick', '.tc-menu', '.minimap-corner'],
  textHudBlockers: ['.hud-quests'],
  combatHudBlockers: ['.hud-target.visible', '.hud-boss.visible', '.hud-dialogue.open', '.hud-hint.visible', '.tc-stick.intro:not(.on) .tc-stick-hint', '.hud > .hud-banners'],
  hudReadSeconds: 0.25,
} as const;

export interface OverlayHooks {
  nameKeys(): readonly string[];
  heightOf(actorId: number): number;
  labelRiseOf(actorId: number, dt: number): number;
  onPickup(groundId: number): void;
  onLootEnter(item: ItemInstance, x: number, y: number): void;
  onLootMove(x: number, y: number): void;
  onLootLeave(): void;
  onTravel(exit: string): void;
  onTalk(npcId: number): void;
  onWaypoint(): void;
  onPortal(): void;
  onUse(prop: number): void;
  wayLight(): WayLight | null;
}

export interface Overlays {
  readonly itemNames: ItemNames;
  handle(events: readonly WorldEvent[], world: World): void;
  readHud(dt: number): void;
  update(dt: number, world: World, hoveredId: number | null, tags?: readonly WorldTag[], extraGround?: readonly GroundItem[], tossAge?: TossAge): void;
  aimExit(exit: string | null): void;
  aimItem(groundId: number | null): void;
  labelHover(): number | null;
  readonly itemNameRects: () => readonly ScreenRect[];
}

export function createOverlays(root: HTMLElement, camera: IsoCamera, hooks: OverlayHooks, targets: TargetSource = LIVE_TARGETS, callout?: Callout): Overlays {
  let hudRects: ScreenRect[] = [];
  let notch: readonly ScreenRect[] = [];
  let lootRects: readonly ScreenRect[] = [];
  let sinceHudRead: number = Infinity;
  let view: ViewSize = { width: root.clientWidth, height: root.clientHeight };
  new ResizeObserver((entries: ResizeObserverEntry[]): void => {
    for (const entry of entries) view = entry.contentRect;
  }).observe(root);
  let labelHovered: HoveredLabel | null = null;
  let people: NpcLabel[] = [];
  let peopleOf: readonly NpcState[] | null = null;
  let peopleZone: ZoneDef | null = null;
  let leaving: LeavingLabel[] = [];
  const point: Vector2 = new Vector2();
  const anchor: Vector2 = new Vector2();
  const tagSizes: TagSizes<HTMLElement> = createTagSizes(browserTagMeasure());
  const tagRects: ScreenRect[] = [];
  const keepClear = (element: HTMLElement): TagBound | null => {
    const size: TagSize | null = plateSize(element, tagSizes);
    if (size === null) return null;
    const spot: TagPlace = placeTag(point.x, point.y, size.width, size.height, view, tagRects);
    point.set(spot.x, spot.y);
    tagRects.push(headTagRect(spot.x, spot.y, size.width, size.height));
    return { size, view };
  };
  const pending: PendingTag[] = [];
  const pinnedExits: Set<string> = new Set<string>();
  const pinnedNpcs: Set<number> = new Set<number>();
  const reaches: WeakMap<HTMLElement, number> = new WeakMap<HTMLElement, number>();
  const settleTag = (element: HTMLElement, glide: LabelGlide, stack: LabelGlide, dt: number, shown: boolean): void => {
    const bound: TagBound | null = shown ? keepClear(element) : null;
    glideAt(glide, anchor, point, dt, bound);
    if (bound === null || !shown) {
      element.classList.remove('quiet', 'astray');
      const plate: Element | null = element.firstElementChild;
      if (plate instanceof HTMLElement) plate.style.scale = '';
      place(element, point);
      return;
    }
    const reach: number = heldReach(reaches.get(element), Math.hypot(point.x - anchor.x, point.y - anchor.y));
    reaches.set(element, reach);
    pending.push({ element, stack, x: point.x, y: point.y, home: anchor.y, homeX: anchor.x, width: bound.size.width, height: bound.size.height, reach, offscreen: !anchorInView(anchor.x, anchor.y, view) });
  };
  const stackTags = (dt: number): void => {
    const stacked: EdgeStack = stackAtEdges(pending.map((tag: PendingTag, id: number): EdgeTag => ({ id, x: tag.x, y: tag.y, home: tag.home, width: tag.width, height: tag.height, reach: tag.reach, offscreen: tag.offscreen })), view);
    const shown: EdgeTag[] = pending.map((tag: PendingTag, id: number): EdgeTag => {
      glideToward(tag.stack, 0, stacked.lift.get(id) ?? 0, dt);
      const quiet: boolean = stacked.quiet.has(id);
      tag.element.classList.toggle('quiet', quiet);
      const plate: Element | null = tag.element.firstElementChild;
      if (plate instanceof HTMLElement) plate.style.scale = quiet ? String(LABEL_EDGE.quietScale) : '';
      const scale: number = quiet ? LABEL_EDGE.quietScale : 1;
      return { id, x: tag.x, y: tag.y + tag.stack.y, home: tag.home, width: tag.width * scale, height: tag.height * scale, reach: tag.reach, offscreen: tag.offscreen };
    });
    const apart: ReadonlyMap<number, number> = keepApart(shown, hudRects, view);
    for (const tag of shown) {
      const owner: PendingTag | undefined = pending[tag.id];
      if (owner === undefined) continue;
      const element: HTMLElement = owner.element;
      const [x, y] = keepTagInView(tag.x, tag.y + glideApart(element, apart.get(tag.id) ?? 0, dt), tag.width, tag.height, view);
      element.classList.toggle('astray', strayName(gapToName(owner.homeX, owner.home, x, y, tag.width, tag.height), owner.offscreen || element.classList.contains('pinned'), element.classList.contains('astray')));
      point.set(x, y);
      place(element, point);
    }
    pending.length = 0;
  };
  const labelLayer: HTMLDivElement = document.createElement('div');
  const numberLayer: HTMLDivElement = document.createElement('div');
  for (const layer of [labelLayer, numberLayer]) {
    layer.className = 'world-layer';
    root.append(layer);
  }
  const itemNames: ItemNames = createItemNames((): readonly string[] => hooks.nameKeys(), sessionFlag(ITEM_NAMES.sessionKey));
  const lootLabels: LootLabels = createLootLabels(labelLayer, camera, hooks, itemNames, tagSizes);
  const exitLabels: ExitLabels = createExitLabels(labelLayer, hooks);
  watchItemNames(itemNames, window);
  const healthBars: HealthBars = createHealthBars(root, camera);
  const panelCover: PanelCover = createPanelCover(root, tagSizes);
  const targetBar: TargetBar = createTargetBar(root);
  const company: Company = createCompany(labelLayer, callout);
  const floating: FloatingNumbers = createFloatingNumbers(numberLayer, camera);

  const showPeople = (world: World): void => {
    const sameZone: boolean = peopleZone === world.zone;
    if (!sameZone) {
      for (const label of leaving) label.element.remove();
      leaving = [];
      labelHovered = null;
    }
    for (const label of people) {
      if (world.npcs.includes(label.npc)) continue;
      if (!sameZone) {
        label.element.remove();
        continue;
      }
      label.element.classList.add('leaving');
      leaving.push({ element: label.element, x: label.npc.pos.x, y: floorUp(label.npc.pos.x, hooks.labelRiseOf(label.npc.id, 0), label.npc.pos.z), z: label.npc.pos.z, left: OVERLAYS.npcLeave, glide: label.glide });
    }
    const staying: NpcLabel[] = people.filter((label: NpcLabel): boolean => world.npcs.includes(label.npc));
    peopleOf = world.npcs;
    peopleZone = world.zone;
    people = world.npcs.map((npc: NpcState): NpcLabel => {
      const kept: NpcLabel | undefined = staying.find((label: NpcLabel): boolean => label.npc === npc);
      if (kept !== undefined) return kept;
      const element: HTMLDivElement = document.createElement('div');
      element.className = 'npc-label';
      const inner: HTMLSpanElement = document.createElement('span');
      const pin: HTMLElement = document.createElement('i');
      pin.textContent = OVERLAYS.pinGlyph;
      const name: HTMLElement = document.createElement('b');
      name.textContent = npc.def.name;
      const mark: HTMLElement = document.createElement('em');
      mark.textContent = OVERLAYS.pinGlyph;
      mark.setAttribute('aria-hidden', 'true');
      name.append(mark);
      const title: HTMLElement = document.createElement('small');
      title.textContent = shownTitle(npc.def);
      inner.append(pin, name, title);
      element.append(inner);
      element.addEventListener('pointerenter', (): void => {
        labelHovered = { id: npc.id, element };
      });
      element.addEventListener('pointerleave', (): void => {
        if (labelHovered?.element === element) labelHovered = null;
      });
      element.addEventListener('pointerdown', (event: PointerEvent): void => {
        event.preventDefault();
        event.stopPropagation();
        if (event.button === 0) hooks.onTalk(npc.id);
      });
      labelLayer.append(element);
      return { element, npc, pinned: null, upgrade: null, glide: createGlide(), stack: createGlide() };
    });
  };

  return {
    itemNames,
    aimItem(groundId: number | null): void {
      lootLabels.aim(groundId);
    },
    aimExit(exit: string | null): void {
      exitLabels.aim(exit);
    },
    handle(events: readonly WorldEvent[], world: World): void {
      company.hear(events, world);
      for (const event of events) {
        switch (event.type) {
          case 'damage': {
            if (event.targetTeam !== 'player') targetBar.hit(event.targetId);
            if (event.amount === 0 && event.targetTeam === 'monster') break;
            const y: number = floorUp(event.pos.x, hooks.heightOf(event.targetId) * OVERLAYS.numberHeight, event.pos.z);
            const kind: NumberKind = event.burn ? (event.skill.burn?.kind === 'venom' ? 'venom' : 'burn') : event.targetId === world.player.id ? 'hurt' : event.crit ? 'crit' : 'plain';
            floating.show({ amount: event.amount, kind, key: event.targetId, x: event.pos.x, y, z: event.pos.z, blow: { x: event.direction.x, z: event.direction.z, weight: heft(event.skill.shake) } });
            break;
          }
          case 'heal': {
            const y: number = floorUp(event.pos.x, hooks.heightOf(event.targetId) * OVERLAYS.numberHeight, event.pos.z);
            floating.show({ amount: Math.max(1, Math.round(event.amount)), kind: 'heal', key: event.targetId, x: event.pos.x, y, z: event.pos.z });
            break;
          }
          case 'drop':
            lootLabels.add(world, event.ground);
            break;
          case 'pickup': {
            lootLabels.take(event.ground.id);
            if (event.ground.content.kind === 'gold') floating.show({ amount: event.ground.content.amount, kind: 'gold', key: null, x: event.ground.pos.x, y: OVERLAYS.goldHeight, z: event.ground.pos.z });
            break;
          }
          case 'area':
          case 'chain':
          case 'beam':
          case 'blink':
          case 'burn':
          case 'soak':
          case 'stun':
          case 'mend':
          case 'brand':
          case 'tailwind_rise':
          case 'tailwind_end':
          case 'skill_unlocked':
          case 'chart_point':
          case 'xp':
          case 'skill_start':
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
          case 'level_up':
          case 'surge':
          case 'surge_cleared':
          case 'player_respawn':
          case 'armed':
          case 'notice':
          case 'portal':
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
          case 'cache_opened':
          case 'run_set':
          case 'descent_warden':
          case 'run_ended':
          case 'stair_opened':
          case 'hoard_lost':
          case 'hoard_won':
          case 'path_marked':
          case 'character_changed':
          case 'powers_changed':
          case 'zone_changed':
          case 'checkpoint':
          case 'hero_step':
          case 'wake':
          case 'flash_seam':
          case 'encounter_nearing':
          case 'encounter_shown':
          case 'explored':
          case 'dialogue_line':
          case 'dialogue_closed':
          case 'quest_started':
          case 'quest_advanced':
          case 'act_ended':
          case 'flags_changed':
          case 'triggered':
          case 'quest_completed':
          case 'waypoint_unlocked':
          case 'exit_locked':
          case 'boss_phase':
          case 'boss_defeated':
          case 'bark':
          case 'scene_lead':
          case 'scene_ward':
          case 'flask_used':
          case 'revive':
          case 'boss_held':
          case 'count_broken':
          case 'piece_unsealed':
          case 'flask_upgraded':
          case 'flasks_refilled': case 'empowered': case 'stood_again':
            break;
        }
      }
    },
    itemNameRects: lootLabels.rects,
    labelHover(): number | null {
      if (labelHovered === null) return null;
      if (labelHovered.element.isConnected && labelHovered.element.matches(':hover')) return labelHovered.id;
      labelHovered = null;
      return null;
    },
    readHud(dt: number): void {
      sinceHudRead += dt;
      const due: boolean = sinceHudRead >= OVERLAYS.hudReadSeconds;
      panelCover.read(due);
      if (!due) return;
      const text: ScreenRect[] = blockersIn(root, OVERLAYS.textHudBlockers).map(textRoom);
      const staticHudRects: readonly ScreenRect[] = [...blockersIn(root, OVERLAYS.staticHudBlockers), ...text];
      notch = notchBands(pageSafe(), view);
      lootRects = [...staticHudRects, ...notch];
      hudRects = [...staticHudRects, ...blockersIn(root, [...OVERLAYS.combatHudBlockers, ...SMALL_CARDS]), ...blockersIn(root, SPOKEN_LINES).map(textRoom)];
      sinceHudRead = 0;
    },
    update(dt: number, world: World, hoveredId: number | null, tags: readonly WorldTag[] = [], extraGround: readonly GroundItem[] = [], tossAge: TossAge = ownAge): void {
      exitLabels.sync(world, hooks.wayLight());
      tagRects.length = 0;
      for (const rect of hudRects) tagRects.push(rect);
      for (const rect of notch) tagRects.push(rect);
      pinnedExits.clear();
      pinnedNpcs.clear();
      for (const pin of questPins(world, targets.objective(world))) {
        switch (pin.kind) {
          case 'exit':
            pinnedExits.add(pin.exit);
            break;
          case 'npc':
            pinnedNpcs.add(pin.npcId);
            break;
        }
      }
      for (const tag of [...tags, ...company.tags(world)]) {
        const front: boolean = camera.project(tag.x, tag.y, tag.z, point);
        place(tag.element, point);
        showHeadTag(tag.element, { x: point.x, y: point.y, front }, tag.shown, view, tagSizes, tagRects);
      }
      exitLabels.addWayHome(world);
      for (const label of exitLabels.list()) {
        const pinned: boolean = pinnedExits.has(label.id);
        if (pinned !== label.pinned) {
          label.pinned = pinned;
          label.element.classList.toggle('pinned', pinned);
        }
        const open: boolean = label.open(world);
        label.element.classList.toggle('locked', !open);
        label.element.classList.toggle('secret', label.dark || (!open && label.secret));
        camera.project(label.x, floorUp(label.x, label.lift, label.z), label.z, point);
        anchor.copy(point);
        const edge: boolean = markEdge(label.element, point.x, point.y, view);
        settleTag(label.element, label.glide, label.stack, dt, !edge && !label.dark && (open || !label.secret));
      }
      if (peopleOf !== world.npcs) showPeople(world);
      const upgradeReady: boolean = anyUpgradeReady(world.content, world.player);
      for (const label of people) {
        const pinned: boolean = pinnedNpcs.has(label.npc.id);
        if (pinned !== label.pinned) {
          label.pinned = pinned;
          label.element.classList.toggle('pinned', pinned);
        }
        const upgrade: boolean = upgradeReady && label.npc.def.service === 'vendor';
        if (upgrade !== label.upgrade) {
          label.upgrade = upgrade;
          label.element.classList.toggle('upgrade', upgrade);
        }
        label.element.classList.toggle('aimed', label.npc.id === hoveredId);
        camera.project(label.npc.pos.x, floorUp(label.npc.pos.x, hooks.labelRiseOf(label.npc.id, dt), label.npc.pos.z), label.npc.pos.z, point);
        anchor.copy(point);
        const edge: boolean = markEdge(label.element, point.x, point.y, view);
        settleTag(label.element, label.glide, label.stack, dt, !edge);
      }
      stackTags(dt);
      for (const label of leaving) {
        label.left -= dt;
        if (label.left <= 0) {
          label.element.remove();
          continue;
        }
        camera.project(label.x, label.y, label.z, point);
        anchor.copy(point);
        glidePlace(label.element, label.glide, anchor, point, dt);
      }
      if (leaving.some((label: LeavingLabel): boolean => label.left <= 0)) leaving = leaving.filter((label: LeavingLabel): boolean => label.left > 0);

      lootLabels.update(dt, world, extraGround, view, lootRects, tossAge);

      floating.update(dt);

      healthBars.update(dt, world, (actorId: number): number => hooks.heightOf(actorId));
      targetBar.update(dt, world, hoveredId);

      panelCover.cover();
    },
  };
}
