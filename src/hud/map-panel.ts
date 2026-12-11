import { actOf } from '../../sim/content/atlas.ts';
import type { ActDef, AtlasChain, AtlasRoad, MapPlace, ZoneDef } from '../../sim/content/types.ts';
import { actHasTeleport, anyTeleportTarget, placeState, roadState, roadWalked, shownActs, shownPlaces, zoneMark } from '../../sim/world/atlas.ts';
import type { PlaceState, RoadState, ZoneMark } from '../../sim/world/atlas.ts';
import type { World } from '../../sim/world/types.ts';
import { canTeleport, onWaypoint } from '../../sim/world/waypoints.ts';
import { shapedLine } from './run-table-model.ts';
import { drawAtlasArt } from './atlas-art.ts';
import { smoothPath } from './atlas-geometry.ts';
import { labelOffset, placeLabels } from './atlas-labels.ts';
import type { LabelBox, LabelOffset, LabelSide, LabelSpot } from './atlas-labels.ts';
import { drawNode, NODE } from './atlas-nodes.ts';
import type { NodeParts } from './atlas-nodes.ts';
import { atRest, clampView, markerScale, openView, panBy, pinchTo, placeBox, settleView, stepMotion, still, toScreen, zoomAt } from './atlas-view.ts';
import type { AtlasMotion, AtlasView, MapFrame, Pinch, ScreenPoint } from './atlas-view.ts';
import { ATLAS_VIEW } from './atlas-view.ts';
import type { HudContext, PanelView } from './context.ts';
import { el, label, setAttr, setText } from './dom.ts';
import { svg } from './svg.ts';
import { key, t } from '../../sim/text/translate.ts';

const MAP = {
  fogRadius: 235,
  dragThreshold: 5,
  wheelLine: 16,
  velocityBlend: 0.35,
  tipGap: 10,
  legendSize: 44,
  townIconSize: 60,
  labelStroke: 2,
  labelMargin: 3,
  labelClear: 24,
  labelKeep: { here: 4, landmark: 3, named: 2, level: 1 },
  hintAway: key('Stand on a waypoint to travel'),
  hintReady: key('Choose a lit waypoint to travel'),
  hintNone: key('No other waypoint found yet'),
  ids: { fog: 'atlas-fog-mask', clear: 'atlas-fog-clear', grain: 'atlas-grain' },
  markNames: { town: key('Town'), wild: key('Wilds'), boss: key('Boss lair'), void: key('Void') },
  stateNames: { here: key('You are here'), travel: key('Travel here'), found: key('Waypoint found'), unfound: key('Waypoint not yet found'), none: key('No waypoint: reached on foot'), reachable: key('Unexplored'), locked: key('The way is barred'), unknown: key('Undiscovered') },
} as const;

const PLACE_STATES: readonly PlaceState[] = ['here', 'visited', 'reachable', 'locked', 'unknown'];
const ROAD_STATES: readonly RoadState[] = ['open', 'locked', 'hidden'];
const LEGEND: readonly { readonly mark: ZoneMark; readonly waypoint: boolean; readonly state: string; readonly text: string }[] = [
  { mark: 'town', waypoint: false, state: 'visited', text: key('Town') },
  { mark: 'wild', waypoint: false, state: 'visited', text: key('Wilds') },
  { mark: 'boss', waypoint: false, state: 'visited', text: key('Boss lair') },
  { mark: 'void', waypoint: false, state: 'visited', text: key('Void') },
  { mark: 'wild', waypoint: true, state: 'visited found', text: key('Waypoint') },
  { mark: 'wild', waypoint: false, state: 'here', text: key('You are here') },
  { mark: 'wild', waypoint: false, state: 'reachable', text: key('Unexplored') },
];

interface NodeView {
  readonly zone: ZoneDef;
  readonly place: MapPlace;
  readonly mark: ZoneMark;
  readonly parts: NodeParts;
  readonly clear: SVGCircleElement;
  state: PlaceState | null;
  side: LabelSide | null;
}

interface RoadView {
  readonly road: AtlasRoad;
  readonly group: SVGGElement;
  state: RoadState | null;
}

interface ActView {
  readonly act: ActDef;
  readonly places: readonly MapPlace[];
  readonly shown: string;
  readonly nodes: readonly NodeView[];
  readonly roads: readonly RoadView[];
}

interface Drag {
  readonly pressed: NodeView | null;
  x: number;
  y: number;
  travelled: number;
  time: number;
  vx: number;
  vy: number;
}

interface ActTab {
  readonly act: ActDef;
  readonly button: HTMLButtonElement;
}

export interface MapPanel extends PanelView {
  update(dt: number): void;
}

function shownKey(places: readonly MapPlace[]): string {
  return places.map((place: MapPlace): string => place.zone).join('|');
}

function actsKey(acts: readonly ActDef[]): string {
  return acts.map((act: ActDef): string => act.id).join('|');
}

function retriggerSvg(node: SVGElement, className: string): void {
  node.classList.remove(className);
  node.getBoundingClientRect();
  node.classList.add(className);
}

function shownName(node: NodeView): string {
  return node.place.label ?? node.zone.name;
}

function labelKeep(node: NodeView): number {
  if (node.state === 'here') return MAP.labelKeep.here;
  if (node.mark === 'town' || node.mark === 'boss') return MAP.labelKeep.landmark;
  return node.place.label === null ? MAP.labelKeep.named : MAP.labelKeep.level;
}

function localSpot(node: NodeView, width: number, height: number): LabelSpot {
  return { x: 0, y: 0, reach: node.parts.reach, width: width + 2 * MAP.labelStroke, height: height + 2 * MAP.labelStroke, keep: labelKeep(node) };
}

function chainTint(act: ActDef, place: MapPlace): string | null {
  if (place.chain === null) return null;
  return act.atlas.chains.find((chain: AtlasChain): boolean => chain.id === place.chain)?.tint ?? null;
}

function tint(node: Element, colour: string | null): void {
  if (!(node instanceof SVGElement) || colour === null) return;
  node.classList.add('chained');
  node.style.setProperty('--chain-tint', colour);
}

function metaLine(mark: string, level: number, shaped: string | null): string {
  return shaped === null ? t('{mark} · Level {level}', { mark, level }) : t('{mark} · Level {level} · {shaped}', { mark, level, shaped });
}

function setState<T extends string>(node: Element, states: readonly T[], state: T): void {
  for (const each of states) node.classList.toggle(each, each === state);
}

export function createMapPanel(parent: HTMLElement, context: HudContext, close: () => void): MapPanel {
  const world: World = context.api.world;
  const element: HTMLDivElement = el('div', 'atlas', parent);
  const chart: SVGSVGElement = svg('svg', 'atlas-chart', element, {});
  const defs: SVGDefsElement = svg('defs', '', chart, {});
  const sheet: SVGGElement = svg('g', 'atlas-sheet', chart, {});
  el('div', 'atlas-vignette', element);
  const head: HTMLDivElement = el('div', 'atlas-head', element);
  const actTitle: HTMLDivElement = label('atlas-act', '', head);
  const actName: HTMLDivElement = label('atlas-title', '', head);
  const hint: HTMLDivElement = el('div', 'atlas-hint', head);
  const rail: HTMLDivElement = el('div', 'atlas-rail', head);
  const actList: HTMLDivElement = el('div', 'atlas-acts hidden', rail);
  actList.setAttribute('role', 'tablist');
  actList.setAttribute('aria-label', t('Acts'));
  const townZone: ZoneDef | undefined = world.content.zones.get(world.content.world.town);
  const townButton: HTMLButtonElement = el('button', 'atlas-town hidden', rail);
  townButton.type = 'button';
  const townIcon: SVGSVGElement = svg('svg', '', townButton, { viewBox: `${-MAP.townIconSize / 2} ${-MAP.townIconSize / 2} ${MAP.townIconSize} ${MAP.townIconSize}`, 'aria-hidden': 'true' });
  const townNode: NodeParts = drawNode(townIcon, 'town', true, 0, 0);
  townNode.group.setAttribute('class', 'atlas-node town visited found');
  const townLabel: HTMLSpanElement = el('span', '', townButton);
  townLabel.textContent = townZone?.name ?? t('Hideout');
  rail.addEventListener('pointerdown', (event: PointerEvent): void => event.stopPropagation());
  const legend: HTMLDivElement = el('div', 'atlas-legend', element);
  for (const entry of LEGEND) {
    const row: HTMLDivElement = el('div', 'atlas-key', legend);
    const icon: SVGSVGElement = svg('svg', '', row, { viewBox: `${-MAP.legendSize / 2} ${-MAP.legendSize / 2} ${MAP.legendSize} ${MAP.legendSize}` });
    drawNode(icon, entry.mark, entry.waypoint, 0, 0).group.setAttribute('class', `atlas-node ${entry.mark} ${entry.state}`);
    label('', t(entry.text), row);
  }
  const tip: HTMLDivElement = el('div', 'atlas-tip', element);
  const tipName: HTMLDivElement = el('div', 'atlas-tip-name', tip);
  const tipMeta: HTMLDivElement = el('div', 'atlas-tip-meta', tip);
  const tipState: HTMLDivElement = el('div', 'atlas-tip-state', tip);

  let view: ActView | null = null;
  let frame: MapFrame = { width: 1, height: 1, mapWidth: 1, mapHeight: 1, places: { left: 0, top: 0, right: 1, bottom: 1 } };
  let target: AtlasView = { x: 0, y: 0, scale: 1 };
  let motion: AtlasMotion = still(target);
  let drawn: string = '';
  let markers: string = '';
  let labelled: string = '';
  let drag: Drag | null = null;
  let hovered: NodeView | null = null;
  const fingers: Map<number, ScreenPoint> = new Map<number, ScreenPoint>();
  let pinch: Pinch | null = null;
  let actTabs: ActTab[] = [];
  let actsShown: string = '';

  const build = (act: ActDef): ActView => {
    const places: MapPlace[] = shownPlaces(world, act.atlas.places);
    defs.replaceChildren();
    sheet.replaceChildren();
    drawAtlasArt(act.atlas, sheet, defs, MAP.ids.grain);
    const gradient: SVGRadialGradientElement = svg('radialGradient', '', defs, { id: MAP.ids.clear });
    svg('stop', '', gradient, { offset: 0.25, 'stop-color': '#000', 'stop-opacity': 1 });
    svg('stop', '', gradient, { offset: 1, 'stop-color': '#000', 'stop-opacity': 0 });
    const mask: SVGMaskElement = svg('mask', '', defs, { id: MAP.ids.fog, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: act.atlas.width, height: act.atlas.height });
    svg('rect', '', mask, { x: 0, y: 0, width: act.atlas.width, height: act.atlas.height, fill: '#fff' });
    const roadLayer: SVGGElement = svg('g', 'atlas-roads', sheet, {});
    svg('rect', 'atlas-fog', sheet, { x: 0, y: 0, width: act.atlas.width, height: act.atlas.height, mask: `url(#${MAP.ids.fog})` });
    const nodeLayer: SVGGElement = svg('g', 'atlas-nodes', sheet, {});
    const placeOf = (zoneId: string): MapPlace | undefined => places.find((place: MapPlace): boolean => place.zone === zoneId);
    const roads: RoadView[] = [];
    for (const road of act.atlas.roads) {
      const from: MapPlace | undefined = placeOf(road.from);
      const to: MapPlace | undefined = placeOf(road.to);
      if (from === undefined || to === undefined) continue;
      const shape: string = smoothPath([from, ...road.via, to], false);
      const group: SVGGElement = svg('g', 'atlas-road', roadLayer, {});
      svg('path', 'atlas-road-bed', group, { d: shape });
      svg('path', 'atlas-road-line', group, { d: shape });
      if (from.chain !== null && from.chain === to.chain) tint(group, chainTint(act, from));
      roads.push({ road, group, state: null });
    }
    const nodes: NodeView[] = [];
    for (const place of places) {
      const zone: ZoneDef | undefined = world.content.zones.get(place.zone);
      if (zone === undefined) continue;
      const mark: ZoneMark = zoneMark(world.content, zone);
      const clear: SVGCircleElement = svg('circle', 'atlas-clear', mask, { cx: place.x, cy: place.y, r: MAP.fogRadius, fill: `url(#${MAP.ids.clear})` });
      const parts: NodeParts = drawNode(nodeLayer, mark, zone.waypoint !== null, place.x, place.y);
      tint(parts.group, chainTint(act, place));
      nodes.push({ zone, place, mark, parts, clear, state: null, side: null });
    }
    setText(actTitle, act.title, false);
    setText(actName, act.name, false);
    return { act, places, shown: shownKey(places), nodes, roads };
  };

  const measure = (): void => {
    if (view === null) return;
    const { width, height } = view.act.atlas;
    frame = { width: Math.max(1, element.clientWidth), height: Math.max(1, element.clientHeight), mapWidth: width, mapHeight: height, places: placeBox(view.places, width, height) };
  };

  const describe = (node: NodeView): void => {
    const state: PlaceState = placeState(world, node.zone.id);
    const known: boolean = state === 'here' || state === 'visited';
    setText(tipName, node.zone.name, false);
    const shaped: string | null = shapedLine(world, node.zone.id);
    setText(tipMeta, known ? metaLine(t(MAP.markNames[node.mark]), node.zone.level, shaped) : '', false);
    tipMeta.classList.toggle('empty', !known);
    let line: string = MAP.stateNames.unknown;
    if (state === 'here') line = MAP.stateNames.here;
    else if (state === 'reachable') line = MAP.stateNames.reachable;
    else if (state === 'locked') line = MAP.stateNames.locked;
    else if (state === 'visited') {
      if (canTeleport(world, node.zone.id)) line = MAP.stateNames.travel;
      else if (node.zone.waypoint === null) line = MAP.stateNames.none;
      else line = world.player.waypoints.includes(node.zone.id) ? MAP.stateNames.found : MAP.stateNames.unfound;
    }
    setText(tipState, t(line), false);
  };

  const placeTip = (): void => {
    if (hovered === null) return;
    const at: ScreenPoint = toScreen(motion.view, frame, hovered.place);
    const reach: number = (hovered.parts.radius + NODE.wayGap) * motion.view.scale * markerScale(motion.view.scale) + MAP.tipGap;
    const left: boolean = at.x + reach + tip.offsetWidth > frame.width;
    tip.style.transform = `translate(${Math.round(left ? at.x - reach - tip.offsetWidth : at.x + reach)}px, ${Math.round(at.y - tip.offsetHeight / 2)}px)`;
  };

  const hover = (node: NodeView | null): void => {
    if (node === hovered) return;
    hovered = node;
    tip.classList.toggle('visible', node !== null);
    if (node === null) return;
    describe(node);
    placeTip();
  };

  const layoutLabels = (): void => {
    if (view === null) return;
    const shown: ActView = view;
    const scale: number = markerScale(target.scale);
    const local: LabelSpot[] = [];
    for (const node of shown.nodes) {
      const box: DOMRect = node.parts.name.getBBox();
      if (box.width <= 0 && node.parts.name.textContent !== '') return;
      local.push(localSpot(node, box.width, box.height));
    }
    labelled = scale.toFixed(2);
    const spots: LabelSpot[] = local.map((spot: LabelSpot, index: number): LabelSpot => {
      const place: MapPlace | undefined = shown.nodes[index]?.place;
      return { ...spot, x: place?.x ?? 0, y: place?.y ?? 0, reach: spot.reach * scale, width: spot.width * scale, height: spot.height * scale };
    });
    const opened: AtlasView = openView(frame);
    const halfWidth: number = frame.width / (2 * opened.scale);
    const halfHeight: number = frame.height / (2 * opened.scale);
    const bounds: LabelBox = { left: Math.max(0, opened.x - halfWidth), top: Math.max(0, opened.y - halfHeight), right: Math.min(frame.mapWidth, opened.x + halfWidth), bottom: Math.min(frame.mapHeight, opened.y + halfHeight) };
    const sides: LabelSide[] = placeLabels(spots, { bounds, gap: NODE.nameGap * scale, margin: MAP.labelMargin * scale, clear: MAP.labelClear * scale });
    shown.nodes.forEach((node: NodeView, index: number): void => {
      const side: LabelSide = sides[index] ?? 'hidden';
      const spot: LabelSpot | undefined = local[index];
      if (side === node.side || spot === undefined) return;
      const first: boolean = node.side === null;
      node.side = side;
      node.parts.name.classList.toggle('tucked', side === 'hidden');
      if (side !== 'hidden') {
        const offset: LabelOffset = labelOffset(spot, side, NODE.nameGap);
        node.parts.name.style.transform = `translate(${offset.x.toFixed(1)}px, ${offset.y.toFixed(1)}px)`;
      }
      if (!first) return;
      node.parts.name.getBoundingClientRect();
      node.parts.name.classList.add('settled');
    });
  };

  const apply = (): void => {
    const { x, y, scale } = motion.view;
    const next: string = `translate(${(frame.width / 2 - x * scale).toFixed(2)} ${(frame.height / 2 - y * scale).toFixed(2)}) scale(${scale.toFixed(4)})`;
    if (next === drawn) return;
    drawn = next;
    sheet.setAttribute('transform', next);
    const size: string = markerScale(scale).toFixed(3);
    if (size !== markers && view !== null) {
      markers = size;
      for (const node of view.nodes) node.parts.group.setAttribute('transform', `translate(${node.place.x} ${node.place.y}) scale(${size})`);
    }
    if (markerScale(target.scale).toFixed(2) !== labelled) layoutLabels();
    placeTip();
  };

  const syncActs = (): void => {
    const acts: ActDef[] = shownActs(world);
    const actIds: string = actsKey(acts);
    if (actIds !== actsShown) {
      actsShown = actIds;
      actList.replaceChildren();
      actTabs = acts.map((act: ActDef): ActTab => {
        const button: HTMLButtonElement = el('button', 'atlas-act-tab', actList);
        button.type = 'button';
        button.setAttribute('role', 'tab');
        el('span', 'atlas-act-dot', button);
        const name: HTMLSpanElement = el('span', '', button);
        name.textContent = act.title;
        button.addEventListener('click', (event: MouseEvent): void => {
          event.stopPropagation();
          if (view?.act === act) return;
          context.api.playUi('click');
          showAct(act);
        });
        return { act, button };
      });
    }
    actList.classList.toggle('hidden', acts.length <= 1);
    const current: ActDef | undefined = actOf(world.content, world.zone.id);
    const standing: boolean = onWaypoint(world);
    for (const tab of actTabs) {
      const active: boolean = view?.act === tab.act;
      const here: boolean = current === tab.act;
      const travel: boolean = standing && actHasTeleport(world, tab.act);
      tab.button.classList.toggle('active', active);
      tab.button.classList.toggle('here', here);
      tab.button.classList.toggle('travel', travel);
      setAttr(tab.button, 'aria-selected', active ? 'true' : 'false');
    }
    const homeHere: boolean = townZone === undefined || world.zone.id === townZone.id || (view?.act.atlas.places.some((place: MapPlace): boolean => place.zone === townZone.id) ?? false);
    const homeKnown: boolean = townZone !== undefined && (world.player.waypoints.includes(townZone.id) || world.player.visited.includes(townZone.id));
    const showTown: boolean = !homeHere && homeKnown;
    const travelTown: boolean = townZone !== undefined && canTeleport(world, townZone.id);
    townButton.classList.toggle('hidden', !showTown);
    townButton.classList.toggle('travel', travelTown);
    townNode.group.classList.toggle('travel', travelTown);
    townNode.group.classList.toggle('found', townZone !== undefined && world.player.waypoints.includes(townZone.id));
    if (townZone !== undefined) {
      const homeAct: ActDef | undefined = actOf(world.content, townZone.id);
      setAttr(townButton, 'aria-label', travelTown ? t('Travel to {place}', { place: townZone.name }) : t('View {place}', { place: homeAct?.title ?? townZone.name }));
    }
  };

  const sync = (): void => {
    if (view === null) return;
    const standing: boolean = onWaypoint(world);
    let renamed: boolean = false;
    for (const node of view.nodes) {
      const state: PlaceState = placeState(world, node.zone.id);
      const travel: boolean = canTeleport(world, node.zone.id);
      node.parts.group.classList.toggle('travel', travel);
      node.parts.group.classList.toggle('found', world.player.waypoints.includes(node.zone.id));
      if (state === node.state) continue;
      node.state = state;
      setState(node.parts.group, PLACE_STATES, state);
      setState(node.clear, PLACE_STATES, state);
      if (node.parts.name.textContent !== shownName(node)) {
        node.parts.name.textContent = shownName(node);
        retriggerSvg(node.parts.name, 'tick');
        renamed = true;
      }
    }
    for (const road of view.roads) {
      road.group.classList.toggle('walked', roadWalked(world, road.road));
      const state: RoadState = roadState(world, road.road);
      if (state === road.state) continue;
      road.state = state;
      setState(road.group, ROAD_STATES, state);
    }
    if (renamed) layoutLabels();
    syncActs();
    const anyReachable: boolean = anyTeleportTarget(world);
    element.classList.toggle('travel', standing);
    setText(hint, t(!standing ? MAP.hintAway : anyReachable ? MAP.hintReady : MAP.hintNone), true);
    if (hovered !== null) describe(hovered);
  };

  const nodeAt = (under: EventTarget | null): NodeView | null => {
    if (!(under instanceof Element) || view === null) return null;
    const group: Element | null = under.closest('.atlas-node');
    return view.nodes.find((node: NodeView): boolean => node.parts.group === group) ?? null;
  };

  const local = (event: MouseEvent): ScreenPoint => {
    const box: DOMRect = element.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  const fingerPinch = (): Pinch | null => {
    const [a, b] = [...fingers.values()];
    if (a === undefined || b === undefined) return null;
    const box: DOMRect = element.getBoundingClientRect();
    return { a: { x: a.x - box.left, y: a.y - box.top }, b: { x: b.x - box.left, y: b.y - box.top } };
  };

  const endDrag = (): void => {
    drag = null;
    element.classList.remove('dragging');
  };

  element.addEventListener('pointerdown', (event: PointerEvent): void => {
    if (event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest('.atlas-rail') !== null) return;
    if (event.pointerType === 'touch') fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.size >= 2) {
      endDrag();
      hover(null);
      pinch = fingerPinch();
      return;
    }
    drag = { pressed: nodeAt(event.target), x: event.clientX, y: event.clientY, travelled: 0, time: event.timeStamp, vx: 0, vy: 0 };
    element.setPointerCapture(event.pointerId);
  });
  element.addEventListener('pointermove', (event: PointerEvent): void => {
    if (fingers.has(event.pointerId)) fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch !== null) {
      const next: Pinch | null = fingerPinch();
      if (next === null) return;
      target = pinchTo(target, frame, pinch, next);
      motion = still(pinchTo(motion.view, frame, pinch, next));
      pinch = next;
      apply();
      return;
    }
    if (drag === null) {
      hover(nodeAt(event.target));
      return;
    }
    const dx: number = event.clientX - drag.x;
    const dy: number = event.clientY - drag.y;
    const seconds: number = Math.max(ATLAS_VIEW.maxStep, (event.timeStamp - drag.time) / 1000);
    drag.travelled += Math.hypot(dx, dy);
    drag.vx += (dx / seconds - drag.vx) * MAP.velocityBlend;
    drag.vy += (dy / seconds - drag.vy) * MAP.velocityBlend;
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.time = event.timeStamp;
    if (drag.travelled < MAP.dragThreshold) return;
    element.classList.add('dragging');
    hover(null);
    target = panBy(target, frame, dx, dy);
    motion = { ...motion, view: panBy(motion.view, frame, dx, dy) };
    apply();
  });
  const release = (event: PointerEvent): void => {
    fingers.delete(event.pointerId);
    if (pinch !== null) {
      pinch = fingerPinch();
      const [left] = [...fingers.values()];
      if (pinch === null && left !== undefined) drag = { pressed: null, x: left.x, y: left.y, travelled: MAP.dragThreshold, time: event.timeStamp, vx: 0, vy: 0 };
      return;
    }
    if (drag === null) return;
    const ended: Drag = drag;
    endDrag();
    if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
    if (ended.travelled >= MAP.dragThreshold) {
      target = panBy(target, frame, ended.vx * ATLAS_VIEW.flingSeconds, ended.vy * ATLAS_VIEW.flingSeconds);
      return;
    }
    if (event.type !== 'pointerup' || ended.pressed === null || !canTeleport(world, ended.pressed.zone.id)) return;
    context.api.playUi('click');
    context.api.send({ type: 'teleport', zone: ended.pressed.zone.id });
    close();
  };
  element.addEventListener('pointerup', release);
  element.addEventListener('pointercancel', release);
  element.addEventListener('pointerleave', (): void => {
    if (drag === null) hover(null);
  });
  element.addEventListener(
    'wheel',
    (event: WheelEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      target = zoomAt(target, frame, local(event), event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * MAP.wheelLine : event.deltaY);
    },
    { passive: false },
  );
  new ResizeObserver((): void => {
    measure();
    target = clampView(target, frame);
    motion = still(clampView(motion.view, frame));
    apply();
  }).observe(element);

  const showAct = (act: ActDef): void => {
    fingers.clear();
    endDrag();
    pinch = null;
    if (view?.act !== act || view.shown !== shownKey(shownPlaces(world, act.atlas.places))) {
      view = build(act);
      drawn = '';
      markers = '';
      labelled = '';
    }
    measure();
    target = openView(frame);
    motion = still(settleView(target, frame));
    hover(null);
    sync();
    layoutLabels();
    apply();
  };

  townButton.addEventListener('click', (event: MouseEvent): void => {
    event.stopPropagation();
    if (townZone === undefined) return;
    if (canTeleport(world, townZone.id)) {
      context.api.playUi('click');
      context.api.send({ type: 'teleport', zone: townZone.id });
      close();
      return;
    }
    const homeAct: ActDef | undefined = actOf(world.content, townZone.id);
    if (homeAct === undefined || view?.act === homeAct) return;
    context.api.playUi('click');
    showAct(homeAct);
  });

  const refresh = (): void => {
    const act: ActDef | undefined = actOf(world.content, world.zone.id);
    if (act === undefined) return;
    showAct(act);
  };
  document.fonts.addEventListener('loadingdone', (): void => {
    labelled = '';
    if (element.classList.contains('open')) layoutLabels();
  });

  return {
    element,
    refresh,
    update(dt: number): void {
      sync();
      if (atRest(motion, target)) return;
      motion = stepMotion(motion, target, dt);
      apply();
    },
  };
}
