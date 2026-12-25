import type { ZoneDef, ZoneExit } from '../../sim/content/types.ts';
import { placeKey, wayHomePlace, zonePlaces } from '../../sim/content/markers.ts';
import { key, t } from '../../sim/text/translate.ts';
import { exitAllowed, exitHidesShut } from '../../sim/world/exits.ts';
import { isWayHome, portalEndHere } from '../../sim/world/portal.ts';
import type { PortalEnd } from '../../sim/world/portal-types.ts';
import { isStair } from '../../sim/world/stair-exit.ts';
import { stationAt } from '../../sim/world/trade.ts';
import type { ReadonlyVec2 } from '../../sim/math.ts';
import type { World } from '../../sim/world/types.ts';
import { townZone } from '../../sim/world/zones.ts';
import { createGlide } from './label-glide.ts';
import type { ExitLabel } from './overlay-labels.ts';
import { PLACE_LABEL } from './place-label.ts';
import { createStairLabel } from './stair-label.ts';
import type { StairLabel } from './stair-label.ts';
import { onlyExitsMoved, wayDark, wayPlace } from './way-light.ts';
import type { WayLight } from './way-light.ts';

export const EXIT_LABELS = {
  pinGlyph: '!',
  exitLift: 2.6,
  waypointId: PLACE_LABEL.waypointId,
  portalId: PLACE_LABEL.portalId,
  station: { prefix: 'station:', lift: 1.65 },
  waypointName: key('Waypoint'),
} as const;

export interface ExitLabelHooks {
  onTravel(exit: string): void;
  onWaypoint(): void;
  onPortal(): void;
  onUse(prop: number): void;
}

export interface ExitLabels {
  list(): readonly ExitLabel[];
  sync(world: World, light: WayLight | null): void;
  addWayHome(world: World): void;
  aim(exit: string | null): void;
}

function wayHomeHere(world: World): PortalEnd | null {
  const end: PortalEnd | null = portalEndHere(world);
  return isWayHome(end) ? end : null;
}

export function createExitLabels(layer: HTMLElement, hooks: ExitLabelHooks): ExitLabels {
  let exits: ExitLabel[] = [];
  let exitsOf: ZoneDef | null = null;
  let aimed: string | null = null;
  let stair: StairLabel | null = null;

  const showExits = (world: World): void => {
    for (const label of exits) label.element.remove();
    exitsOf = world.zone;
    aimed = null;
    stair = null;
    const lifts: Map<string, number> = new Map<string, number>();
    for (const marked of zonePlaces(world.content, world.zone)) if (marked.kind.label > 0) lifts.set(placeKey(marked.ref), marked.kind.label);
    exits = world.zone.exits.map((exit): ExitLabel => {
      const element: HTMLDivElement = document.createElement('div');
      element.className = world.zone.kind === 'void' ? 'exit-label distant' : 'exit-label';
      const inner: HTMLSpanElement = document.createElement('span');
      if (isStair(exit)) stair = createStairLabel(inner);
      else inner.textContent = exit.label ?? world.content.zones.get(exit.to)?.name ?? exit.to;
      const pin: HTMLElement = document.createElement('i');
      pin.textContent = EXIT_LABELS.pinGlyph;
      inner.append(pin);
      element.append(inner);
      element.addEventListener('pointerdown', (event: PointerEvent): void => {
        event.preventDefault();
        event.stopPropagation();
        if (event.button === 0) hooks.onTravel(exit.id);
      });
      layer.append(element);
      return { element, id: exit.id, x: exit.x, z: exit.z, open: (current: World): boolean => exitAllowed(current, exit), secret: exitHidesShut(world.content, exit), lift: lifts.get(placeKey({ type: 'exit', exit: exit.id })) ?? EXIT_LABELS.exitLift, glide: createGlide(), stack: createGlide(), pinned: false, dark: false };
    });
    world.zone.props.forEach((placed, index: number): void => {
      const name: string | null = world.content.props.get(placed.prop)?.label ?? null;
      if (name === null) return;
      const element: HTMLDivElement = document.createElement('div');
      element.className = 'exit-label station';
      const inner: HTMLSpanElement = document.createElement('span');
      inner.textContent = name;
      element.append(inner);
      element.addEventListener('pointerdown', (event: PointerEvent): void => {
        event.preventDefault();
        event.stopPropagation();
        if (event.button === 0) hooks.onUse(index);
      });
      layer.append(element);
      exits.push({ element, id: `${EXIT_LABELS.station.prefix}${index}`, x: placed.x, z: placed.z, open: (current: World): boolean => stationAt(current, index) !== null, secret: true, lift: placed.y + EXIT_LABELS.station.lift, glide: createGlide(), stack: createGlide(), pinned: false, dark: false });
    });
    const waypoint = world.zone.waypoint;
    if (waypoint === null) return;
    const element: HTMLDivElement = document.createElement('div');
    element.className = 'exit-label waypoint';
    const inner: HTMLSpanElement = document.createElement('span');
    inner.textContent = t(EXIT_LABELS.waypointName);
    element.append(inner);
    element.addEventListener('pointerdown', (event: PointerEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      if (event.button === 0) hooks.onWaypoint();
    });
    layer.append(element);
    exits.push({ element, id: EXIT_LABELS.waypointId, x: waypoint.x, z: waypoint.z, open: (current: World): boolean => current.player.waypoints.includes(current.zone.id), secret: false, lift: lifts.get(placeKey({ type: 'waypoint' })) ?? EXIT_LABELS.exitLift, glide: createGlide(), stack: createGlide(), pinned: false, dark: false });
  };

  const placeExits = (world: World, light: WayLight | null): void => {
    if (world.zone.void === null) return;
    for (const label of exits) {
      const exit: ZoneExit | undefined = world.zone.exits.find((entry: ZoneExit): boolean => entry.id === label.id);
      if (exit === undefined) continue;
      const at: ReadonlyVec2 = wayPlace(exit, light);
      label.dark = wayDark(world.zone, exit.id, light);
      if (label.dark && (label.x !== at.x || label.z !== at.z)) label.glide.started = false;
      label.x = at.x;
      label.z = at.z;
    }
  };

  const labelWayHome = (world: World): void => {
    const end: PortalEnd | null = wayHomeHere(world);
    if (end === null || exits.some((label: ExitLabel): boolean => label.id === EXIT_LABELS.portalId && label.x === end.pos.x && label.z === end.pos.z)) return;
    const at: { readonly x: number; readonly z: number } = { x: end.pos.x, z: end.pos.z };
    const element: HTMLDivElement = document.createElement('div');
    element.className = 'exit-label way-home secret';
    const inner: HTMLSpanElement = document.createElement('span');
    inner.textContent = townZone(world.content).name;
    element.append(inner);
    element.addEventListener('pointerdown', (event: PointerEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      if (event.button === 0) hooks.onPortal();
    });
    layer.append(element);
    const open = (current: World): boolean => {
      const here: PortalEnd | null = wayHomeHere(current);
      return here !== null && here.pos.x === at.x && here.pos.z === at.z;
    };
    exits.push({ element, id: EXIT_LABELS.portalId, x: at.x, z: at.z, open, secret: true, lift: wayHomePlace(world.content, end.pos)?.kind.label ?? EXIT_LABELS.exitLift, glide: createGlide(), stack: createGlide(), pinned: false, dark: false });
  };

  return {
    list(): readonly ExitLabel[] {
      return exits;
    },
    sync(world: World, light: WayLight | null): void {
      if (exitsOf !== null && onlyExitsMoved(exitsOf, world.zone)) exitsOf = world.zone;
      else if (exitsOf !== world.zone) showExits(world);
      placeExits(world, light);
      stair?.show(world);
    },
    addWayHome: labelWayHome,
    aim(exit: string | null): void {
      if (exit === aimed) return;
      aimed = exit;
      for (const label of exits) label.element.classList.toggle('aimed', label.id === exit);
    },
  };
}
