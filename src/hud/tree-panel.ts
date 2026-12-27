import { holdingTrunk } from '../../sim/progression.ts';
import { createTreeDetail, type TreeDetail } from './tree-detail.ts';
import type { ChartPath, SkillTreeNodeDef } from '../../sim/content/types.ts';
import type { PlayerState } from '../../sim/world/types.ts';
import { toMap, toScreen } from './atlas-view.ts';
import type { ScreenPoint } from './atlas-view.ts';
import { createChartSky } from './chart-sky.ts';
import type { ChartSky, SkyArm } from './chart-sky.ts';
import { armShape, hexColour } from './chart-storm.ts';
import { chartBounds, chartHere, pathLabels, placeTint } from './chart-model.ts';
import { FRESH_RASTER, heldScale, stepRaster } from './chart-raster.ts';
import type { HeldRaster } from './chart-raster.ts';
import { artTransform, writeView } from './chart-frame.ts';
import type { FrameTargets } from './chart-frame.ts';
import { createFrameTargets, createNameView } from './chart-label.ts';
import { createSpecialtyNames, markSpecialtyNames } from './tree-specialty.ts';
import type { SpecialtyName } from './tree-specialty.ts';
import { reachable } from './chart-parts.ts';
import { heldGroup, placeBound, placeLive } from '../../sim/weapons.ts';
import { pathFamily } from './weapon-family.ts';
import type { NameView } from './chart-label.ts';
import { captionFoot, CHART_VIEW, easeFoot } from './chart-view.ts';
import type { LabelBox } from './chart-view.ts';
import type { ChartBounds, ChartPoint, PathLabel } from './chart-model.ts';
import type { HudContext, PanelView } from './context.ts';
import { el, retrigger, setText } from './dom.ts';
import { cardSpot, nodeAt, nodeDiameter, nodeFace, TREE_NODES } from './tree-nodes.ts';
import type { OverviewPlace, OverviewView } from './chart-overview.ts';
import { createTreeLight } from './tree-light.ts';
import type { TreeLight } from './tree-light.ts';
import { createTreeRoute } from './tree-route.ts';
import type { TreeRoute } from './tree-route.ts';
import { buildTreeLinks, showLinks } from './tree-links.ts';
import type { LinkView, TreeLinks } from './tree-links.ts';
import { treeContents, type ChartContents } from './tree-contents.ts';
import { wireTreeSearch } from './tree-search.ts';
import type { PlaceAdvice, SearchPlace, TreeSearch } from './tree-search.ts';
import { createTreeFar } from './tree-far.ts';
import { TREE_PICTURE } from './tree-picture.ts';
import { createTreeRest, type TreeRest } from './tree-rest.ts';
import { type QualityName, renderBudget } from '../mobile/quality.ts';
import type { FarChange, TreeFar } from './tree-far.ts';
import { createSocket, createTreeIcons } from './tree-sockets.ts';
import type { TreeIcons } from './tree-sockets.ts';
import type { CardSpot, NodeSpot } from './tree-nodes.ts';
import { pointsPrompt, treeNodeStatus, treeStateKey } from './tree-status.ts';
import type { TreeNodeStatus } from './tree-status.ts';
import { createTreeHead, type TreeHead } from './tree-head.ts';
import { createChartWatch, type ChartWatch } from './chart-watch.ts';
import { attachTreeShare } from './tree-share.ts';
import { bindNodes, createChartCard } from './tree-card-view.ts';
import type { ChartCard, NodeView } from './tree-card-view.ts';
import { createTreePreview, type TreePreview } from './tree-preview.ts';
import { placeChanges } from './skill-changes.ts';
import { createTreeCamera } from './tree-camera.ts';
import type { TakenLook, TreeTaking } from './tree-take.ts';
import { createTreeTaking } from './tree-take.ts';
import type { TreeBeginning } from './tree-beginning.ts';
import { createTreeBeginning } from './tree-beginning.ts';
import type { TreeCamera } from './tree-camera.ts';
import type { FirstSkill } from './first-skill.ts';
import { createFirstSkill } from './first-skill.ts';
import { createBrowserTimers } from '../browser-timers.ts';
import { nodePress } from './tree-press.ts';
import type { NodePress } from './tree-press.ts';
import { createTreeRestart } from './tree-restart.ts';
import type { TreeRestart } from './tree-restart.ts';
import { key, t, tn } from '../../sim/text/translate.ts';
const CHART = {
  unit: TREE_NODES.unit,
  margin: 4,
  zoomStep: 360,
  hitFloor: 6,
  cardGap: 12,
  cardEdge: 10,
  warmFrames: 3,
  restMs: 4000,
  svgNamespace: 'http://www.w3.org/2000/svg',
  overlaysId: 'overlays',
  overlaysPaused: 'chart-paused',
  emptyLine: key('No points yet. Moments in the storm and each new level bring them.'),
} as const;
const STATUS_CLASSES: readonly TreeNodeStatus['kind'][] = ['allocated', 'available', 'no_points', 'locked', 'closed'];
export interface ChartPanel extends PanelView, ChartContents {
  readonly watch: ChartWatch;
}

export function createTreePanel(parent: HTMLElement, context: HudContext, close: () => void, neverCast: (skill: string) => boolean = (): boolean => false): ChartPanel {
  const element: HTMLDivElement = el('div', 'hud-panel left tree-panel', parent);
  const tier: QualityName = renderBudget().name;
  const watch: ChartWatch = createChartWatch();
  return { element, watch, ...treeContents(tier, (): ChartContents => buildTreePanel(parent, element, context, close, neverCast, tier, watch)) };
}

function buildTreePanel(parent: HTMLElement, element: HTMLDivElement, context: HudContext, close: () => void, neverCast: (skill: string) => boolean, tier: QualityName, watch: ChartWatch): ChartContents {
  const content = context.api.world.content;
  const { head, points, pointCount, pointWord, search, zoomOut, zoomIn, recentre, restart }: TreeHead = createTreeHead(element, content.chart.title, close);
  points.after(watch.element);

  const nodes: readonly SkillTreeNodeDef[] = content.skillTree;
  const bounds: ChartBounds = chartBounds(nodes);
  const mapWidth: number = (bounds.right - bounds.left + CHART.margin * 2) * CHART.unit;
  const mapHeight: number = (bounds.bottom - bounds.top + CHART.margin * 2) * CHART.unit;
  const place = (point: ChartPoint): ChartPoint => ({ x: (point.x - bounds.left + CHART.margin) * CHART.unit, y: (point.y - bounds.top + CHART.margin) * CHART.unit });
  const centreOf = (node: SkillTreeNodeDef): ChartPoint => place({ x: node.column, y: node.row });
  const eye: ChartPoint = place({ x: 0, y: 0 });

  const viewport: HTMLDivElement = el('div', 'tree-viewport', element);
  const board: HTMLDivElement = el('div', 'tree-board', viewport);
  const art: HTMLDivElement = el('div', 'tree-board-art', board);
  art.style.width = `${mapWidth}px`;
  art.style.height = `${mapHeight}px`;
  const svg: SVGSVGElement = document.createElementNS(CHART.svgNamespace, 'svg');
  svg.setAttribute('class', 'tree-links');
  svg.setAttribute('viewBox', `0 0 ${mapWidth} ${mapHeight}`);
  const detail: TreeDetail = createTreeDetail(content, art, TREE_PICTURE.sizes[tier]);

  const sky: ChartSky | null = createChartSky(viewport, {
    eyeX: eye.x,
    eyeY: eye.y,
    unit: CHART.unit,
    twist: content.chart.twist,
    arms: content.chart.paths.map((arm: ChartPath): SkyArm => ({ shape: armShape(content, arm.id), tint: hexColour(arm.tint) })),
  });

  const byId: ReadonlyMap<string, SkillTreeNodeDef> = new Map<string, SkillTreeNodeDef>(nodes.map((node: SkillTreeNodeDef): [string, SkillTreeNodeDef] => [node.id, node]));
  const builtLinks: TreeLinks = buildTreeLinks(content, centreOf, eye, CHART.unit);

  const laid: readonly OverviewPlace[] = nodes.map((node: SkillTreeNodeDef): OverviewPlace => ({ id: node.id, ...centreOf(node), radius: nodeFace(node) / 2, tint: placeTint(content, node) }));
  const treeFar: TreeFar = createTreeFar(viewport, board, laid, builtLinks.far, detail);
  const treeLight: TreeLight | null = createTreeLight(viewport, board, laid);
  const links: readonly LinkView[] = treeFar.detailed() ? [] : builtLinks.mount(svg);
  if (!treeFar.detailed()) art.appendChild(svg);

  const specialtyNames: readonly SpecialtyName[] = createSpecialtyNames(content, viewport, place);
  const names: NameView[] = [...pathLabels(content).map((entry: PathLabel): NameView => createNameView(viewport, entry.path.name, entry.path.tint, place(entry.at), pathFamily(content, entry.path.id))), ...specialtyNames.map((entry: SpecialtyName): NameView => entry.view)];
  const prompt: HTMLDivElement = el('div', 'chart-prompt', viewport);
  const taking: TreeTaking = createTreeTaking(board, (id: string): SkillTreeNodeDef | undefined => byId.get(id), (node: string): void => context.api.send({ type: 'allocate', node }));
  const preview: TreePreview = createTreePreview(context.api, element, head);
  const beginning: TreeBeginning = createTreeBeginning({ panel: element, viewport, head, firstRow: search }, content, taking.spend, context.api.touch && context.api.skillPreview !== undefined, context.api.skillPreview === undefined ? undefined : preview.expand);
  const firstSkill: FirstSkill = createFirstSkill({ panel: element, timers: createBrowserTimers(), neverCast, close });
  const route: TreeRoute = createTreeRoute({ content, viewport, links, far: treeFar, held: (): readonly string[] => player().allocated, buttonOf: (id: string): HTMLElement | null => viewOf.get(id)?.button ?? null });
  const card: ChartCard = createChartCard(
    viewport,
    context,
    (id: string): NodeView | null => viewOf.get(id) ?? null,
    (id: string | null): number => route.show(camera.resting() && !viewport.classList.contains('dragging') ? id : null),
    (): void => placeCard(),
    (id: string): void => taking.spend(id),
  );

  const player = (): PlayerState => context.api.world.player;
  const statusOf = (node: SkillTreeNodeDef, trunk?: readonly string[]): TreeNodeStatus => treeNodeStatus(content, player().allocated, player().skillPoints, node, trunk);

  const treeRestart: TreeRestart = createTreeRestart(restart, context);

  let foot: number = CHART_VIEW.labelFoot;
  let raster: HeldRaster = FRESH_RASTER;
  let warmed: boolean = false;
  let pointerAt: ScreenPoint | null = null;
  let needsRehit: boolean = false;
  let pendingView: boolean = false;
  let remeasure: boolean = true;
  const camera: TreeCamera = createTreeCamera(
    viewport,
    { mapWidth, mapHeight },
    {
      grab: (): void => card.send({ type: 'clear' }),
      inside: (under: Node | null): boolean => card.element.contains(under),
      moved: (): void => {
        needsRehit = true;
        beginning.leave();
        route.show(null);
        card.moved();
      },
      render: (): void => { pendingView = true; },
    },
  );
  new ResizeObserver((): void => {
    camera.invalidate();
  }).observe(viewport);
  const onScreen = (spot: NodeSpot): NodeSpot => {
    const at: ScreenPoint = toScreen(camera.view(), camera.frame(), spot);
    return { id: spot.id, x: at.x, y: at.y, radius: spot.radius * camera.view().scale };
  };
  const measureNames = (): void => {
    for (const name of names) name.measure();
  };
  const drawBackground = (): void => {
    const corner: ScreenPoint = toScreen(camera.view(), camera.frame(), { x: 0, y: 0 });
    const seen: OverviewView = { cornerX: corner.x, cornerY: corner.y, scale: camera.view().scale };
    if (treeFar.detailed()) treeFar.move(seen);
    sky?.draw(seen, performance.now() / 1000);
    treeLight?.draw(seen);
  };
  let shownLabels: readonly LabelBox[] = [];
  const placeCard = (): void => {
    const shown: string | null = card.shown();
    if (shown === null) return;
    const own: NodeSpot | undefined = spots.find((spot: NodeSpot): boolean => spot.id === shown);
    if (own === undefined) return;
    const reach: number = TREE_NODES.neighbourReach * CHART.unit;
    const near: readonly NodeSpot[] = spots.filter((spot: NodeSpot): boolean => spot !== own && Math.hypot(spot.x - own.x, spot.y - own.y) <= reach).map(onScreen);
    const at: CardSpot = cardSpot(onScreen(own), card.size(), near, { width: camera.frame().width, height: camera.frame().height, edge: CHART.cardEdge, gap: CHART.cardGap }, shownLabels);
    card.element.style.translate = `${Math.round(at.x)}px ${Math.round(at.y)}px`;
  };
  let wantedFoot: number = CHART_VIEW.labelFoot;
  const measureFoot = (): void => {
    wantedFoot = captionFoot(prompt.offsetTop, prompt.offsetHeight, camera.frame().height);
    beginning.place();
  };
  const frameTargets: FrameTargets = createFrameTargets(board, names);
  let drawnArt: number = 0;
  const redraw = (resting: boolean): boolean => {
    if (treeFar.detailed()) return false;
    raster = stepRaster(raster, camera.view().scale, resting);
    const drawn: number = heldScale(raster, camera.view().scale);
    if (drawn === drawnArt) return false;
    drawnArt = drawn;
    art.style.transform = artTransform(drawn);
    return true;
  };
  const apply = (): void => {
    pendingView = false;
    if (!treeFar.detailed() && raster.phase === 'fresh') redraw(true);
    shownLabels = writeView(frameTargets, camera.view(), camera.frame(), foot, treeFar.detailed() ? 1 : heldScale(raster, camera.view().scale));
    placeCard();
    drawBackground();
    if (treeFar.detailed()) return;
    const corner: ScreenPoint = toScreen(camera.view(), camera.frame(), { x: 0, y: 0 });
    const change: FarChange = treeFar.move({ cornerX: corner.x, cornerY: corner.y, scale: camera.view().scale });
    if (change !== 'left') return;
    raster = FRESH_RASTER;
    redraw(true);
    shownLabels = writeView(frameTargets, camera.view(), camera.frame(), foot, heldScale(raster, camera.view().scale));
  };
  zoomIn.addEventListener('click', (): void => camera.zoomBy(-CHART.zoomStep));
  zoomOut.addEventListener('click', (): void => camera.zoomBy(CHART.zoomStep));
  recentre.addEventListener('click', (): void => {
    camera.frameOn(openingView());
    beginning.back();
  });

  const press = (view: NodeView): void => {
    const choosing: boolean = !context.api.touch && placeChanges(content, player(), view.def).length > 0;
    card.send({ type: choosing ? 'hold' : 'pin', node: view.def.id });
    const outcome: NodePress = nodePress(statusOf(view.def).kind, context.api.touch);
    if (outcome === 'take') taking.spend(view.def.id);
    if (outcome === 'refuse') for (const refused of [view.button, card.element]) retrigger(refused, 'deny');
    card.fill();
  };
  const takeBack = (view: NodeView): void => {
    if (!context.api.touch && statusOf(view.def).kind === 'allocated') card.giveBack(view.def.id, view.button);
  };

  const focusNode = (id: string): void => {
    if (beginning.preview() === null) card.send({ type: 'hold', node: id });
  };
  const icons: TreeIcons = createTreeIcons();
  const socket = (node: SkillTreeNodeDef): HTMLButtonElement => createSocket(art, content, node, centreOf(node), icons, treeFar.detailed() ? detail : null);
  const views: NodeView[] = bindNodes(nodes, socket, focusNode, press, takeBack);
  icons.bake();
  const spots: readonly NodeSpot[] = views.map((view: NodeView): NodeSpot => ({ id: view.def.id, ...centreOf(view.def), radius: nodeDiameter(view.def) / 2 }));
  const viewOf: ReadonlyMap<string, NodeView> = new Map<string, NodeView>(views.map((view: NodeView): [string, NodeView] => [view.def.id, view]));
  const hitAt = (at: ScreenPoint): string | null => nodeAt(spots, at.x, at.y, CHART.hitFloor / camera.view().scale);
  const rehit = (): void => {
    if (pointerAt === null || viewport.classList.contains('dragging')) return;
    const at: ScreenPoint = toMap(camera.view(), camera.frame(), pointerAt);
    card.send({ type: 'settle', node: hitAt(at) });
  };
  viewport.addEventListener('pointermove', (event: PointerEvent): void => {
    if (event.target instanceof Element && card.element.contains(event.target)) return;
    pointerAt = event.pointerType === 'touch' ? null : camera.local(event);
    if (pointerAt === null || viewport.classList.contains('dragging') || !camera.resting()) return;
    const at: ScreenPoint = toMap(camera.view(), camera.frame(), pointerAt);
    card.hover(hitAt(at));
  });
  const canvasHit = (event: MouseEvent): NodeView | null => {
    if (!treeFar.isFar() && !treeFar.detailed()) return null;
    if (event.target instanceof Element && (event.target.closest('button, input') !== null || card.element.contains(event.target))) return null;
    const id: string | null = hitAt(toMap(camera.view(), camera.frame(), camera.local(event)));
    return id === null ? null : (viewOf.get(id) ?? null);
  };
  viewport.addEventListener('click', (event: MouseEvent): void => {
    const clicked: EventTarget | null = event.target;
    if (clicked instanceof Element && (clicked.closest('button, input') !== null || card.element.contains(clicked))) return;
    const hit: NodeView | null = canvasHit(event);
    if (hit !== null) press(hit);
    else if (card.pinned() !== null) card.send({ type: 'clear' });
  });
  viewport.addEventListener('contextmenu', (event: MouseEvent): void => {
    const hit: NodeView | null = canvasHit(event);
    if (hit === null) return;
    event.preventDefault();
    takeBack(hit);
  });
  viewport.addEventListener('pointerleave', (event: PointerEvent): void => {
    pointerAt = null;
    if (event.pointerType !== 'touch') card.send({ type: 'point', node: null });
  });

  const treeShare = attachTreeShare(head, viewport, content, () => context.api.world, views.map((view: NodeView) => ({ id: view.def.id, button: view.button })));
  const treeSearch: TreeSearch = wireTreeSearch({
    search,
    viewport,
    api: context.api,
    places: views.map((view: NodeView): SearchPlace => ({ id: view.def.id, button: view.button })),
    light: treeLight,
    find: (id: string): void => {
      const node: SkillTreeNodeDef | undefined = byId.get(id);
      if (node === undefined) return;
      camera.centreOn(centreOf(node));
      card.send({ type: 'hold', node: id });
    },
    over: (): void => card.send({ type: 'point', node: null }),
  });
  let advised: PlaceAdvice | null = null;
  const follow = (): void => {
    if (advised !== null) treeSearch.mark(advised);
    advised = null;
  };

  const treeRest: TreeRest | null = tier === 'desktop' ? null : createTreeRest(CHART.restMs, (): void => {
    treeFar.rest();
    detail.rest();
  });
  let wasOpen: boolean = false;
  new MutationObserver((): void => {
    const open: boolean = element.classList.contains('open');
    parent.classList.toggle('chart-open', open);
    document.getElementById(CHART.overlaysId)?.classList.toggle(CHART.overlaysPaused, open);
    if (open) {
      if (!card.isOpen()) card.send({ type: 'open' });
      if (!wasOpen) opened();
      return;
    }
    if (wasOpen) {
      preview.close();
      beginning.reset();
      camera.remember();
      treeRest?.soon();
    }
    wasOpen = false;
    firstSkill.stay();
    card.send({ type: 'close' });
  }).observe(element, { attributes: true, attributeFilter: ['class'] });
  let accessible: ChartPoint[] = [];
  const openingView = (): ChartPoint[] => {
    const at: string | null = chartHere(content, player().allocated);
    const hereNode: SkillTreeNodeDef | undefined = at === null ? undefined : byId.get(at);
    const open: ChartPoint[] = accessible;
    if (hereNode === undefined) return open.length > 0 ? [eye, ...open] : [eye];
    return [centreOf(hereNode), ...open];
  };

  const opened = (): void => {
    wasOpen = true;
    treeRest?.wake();
    remeasure = true;
    head.classList.toggle('plain', player().allocated.length === 0);
    treeSearch.rest();
    camera.open(openingView());
    beginning.back();
    if (raster.phase !== 'held') redraw(true);
    measureNames();
    apply();
    follow();
  };

  const sync = (): void => {
    const you = player();
    setText(pointCount, String(you.skillPoints), true);
    setText(pointWord, tn('point', 'points', you.skillPoints), false);
    points.classList.toggle('spendable', you.skillPoints > 0);
    viewport.classList.toggle('choosing', you.skillPoints > 0);
    const fresh: boolean = you.skillPoints === 0 && you.allocated.length === 0;
    prompt.classList.toggle('shown', you.skillPoints > 0 || fresh);
    prompt.classList.toggle('empty', fresh);
    if (you.skillPoints > 0) setText(prompt, pointsPrompt(you.skillPoints, you.allocated.length), true);
    else if (fresh) setText(prompt, t(CHART.emptyLine), false);
    restart.classList.toggle('shown', you.allocated.length > 0);
    restart.classList.toggle('free', you.freeReset);
    treeRestart.sync();
    const begun: SkillTreeNodeDef | null = beginning.sync(you);
    taking.step(you.allocated, (node: SkillTreeNodeDef): TakenLook => ({ at: centreOf(node), diameter: nodeDiameter(node), tint: placeTint(content, node) }));
    syncNodes(you);
    if (begun !== null) {
      camera.settleOn(centreOf(begun));
      firstSkill.chosen(begun.unlock);
    }
    treeShare.refresh();
    measureFoot();
    card.fill();
  };

  let lastState: string | null = null;
  const syncNodes = (you: PlayerState): void => {
    const group: string | null = heldGroup(content, you.equipped);
    const state: string = treeStateKey(you.allocated, you.skillPoints, group);
    if (lastState === state) return;
    route.stale();
    const trunk: readonly string[] = holdingTrunk(content, you.allocated);
    accessible = [];
    const closed: Set<string> = new Set<string>();
    for (const view of views) {
      const status: TreeNodeStatus = statusOf(view.def, trunk);
      if (reachable(status)) accessible.push(centreOf(view.def));
      treeFar.status(view.def.id, status.kind);
      if (status.kind === 'closed') closed.add(view.def.id);
      for (const name of STATUS_CLASSES) view.button.classList.toggle(name, name === status.kind);
      view.button.classList.toggle('unheld', placeBound(view.def) && !placeLive(view.def, group));
    }
    markSpecialtyNames(content, specialtyNames, you.allocated);
    showLinks(links, you.allocated, closed);
    treeFar.remark();
    treeSearch.rest();
    lastState = state;
  };

  return {
    refresh(): void {
      sync();
    },
    point(advice: PlaceAdvice): void {
      advised = advice;
      if (wasOpen) follow();
    },
    warm(): void {
      if (warmed || element.classList.contains('open') || viewport.offsetWidth === 0) return;
      warmed = true;
      sync();
      camera.open(openingView());
      measureNames();
      card.measure();
      measureFoot();
      element.classList.add('warming');
      raster = FRESH_RASTER;
      redraw(true);
      apply();
      treeFar.prime();
      let left: number = CHART.warmFrames;
      const settle = (): void => {
        left -= 1;
        if (left > 0) {
          requestAnimationFrame(settle);
          return;
        }
        element.classList.remove('warming');
        if (!wasOpen) treeRest?.soon();
      };
      requestAnimationFrame(settle);
    },
    update(dt: number): void {
      if (treeRestart.due()) sync();
      const resized: boolean = camera.resize();
      if (remeasure || resized) {
        remeasure = false;
        if (resized) card.touch(performance.now());
        measureNames();
        card.measure();
        measureFoot();
        pendingView = true;
      }
      const shifting: boolean = foot !== wantedFoot;
      if (shifting) foot = easeFoot(foot, wantedFoot, dt);
      const resting: boolean = camera.resting();
      const clock: number = performance.now();
      if (!resting) card.touch(clock);
      const moving: boolean = card.moving(clock);
      if (!resting || resized) needsRehit = true;
      if (needsRehit && resting && !viewport.classList.contains('dragging')) {
        needsRehit = false;
        rehit();
      }
      card.tick();
      if (wasOpen) preview.update(dt, beginning.preview() ?? card.preview());
      if (resting) {
        const redrawn: boolean = !treeFar.isFar() && redraw(!moving);
        if (pendingView || shifting || redrawn) apply();
        else drawBackground();
        if (!moving && !treeFar.isFar() && treeFar.detailed() && (wasOpen || tier === 'desktop')) detail.settle();
      } else {
        camera.step(dt);
        if (!treeFar.isFar()) redraw(false);
        apply();
      }
      if (wasOpen && !treeFar.isFar()) detail.prepare();
    },
  };
}
