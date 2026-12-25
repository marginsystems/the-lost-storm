import type { TreeDetail } from './tree-detail.ts';
import type { ChartPoint } from './chart-model.ts';
import type { TreeNodeStatus } from './tree-status.ts';

export const CHART_OVERVIEW = {
  enterScale: 0.36,
  leaveScale: 0.42,
  maxDensity: 2,
  minRadius: 1.6,
  rimWidth: 1,
  trackWidth: 1.1,
  litWidth: 2,
  routeWidth: 1.8,
  shutTrackOpacity: 0.25,
  routeTrack: 'rgba(235, 240, 248, 0.75)',
  idleFill: '#0b0f16',
  idleRim: 'rgba(170, 178, 190, 0.32)',
  openFill: '#1a202a',
  openRim: 'rgba(235, 240, 248, 0.75)',
  shutFill: '#07090d',
  shutRim: 'rgba(170, 178, 190, 0.1)',
  takenRim: 'rgba(255, 255, 255, 0.55)',
} as const;

export function chartDensity(): number {
  return Math.min(CHART_OVERVIEW.maxDensity, window.devicePixelRatio);
}

export type PlaceMark = 'taken' | 'open' | 'route' | 'idle' | 'shut';
export type LinkMark = 'lit' | 'route' | 'idle' | 'shut';

export interface OverviewPlace {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly tint: string;
}

export interface LinkBounds {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export interface OverviewLink {
  readonly bounds: LinkBounds;
  readonly from: string;
  readonly to: string;
  readonly points: readonly ChartPoint[];
  readonly tint: string;
  readonly trackTint: string;
}

export interface OverviewView {
  readonly cornerX: number;
  readonly cornerY: number;
  readonly scale: number;
}

export function followTransform(painted: OverviewView, view: OverviewView): string {
  const scale: number = view.scale / painted.scale;
  const x: number = view.cornerX - painted.cornerX * scale;
  const y: number = view.cornerY - painted.cornerY * scale;
  return `translate(${x}px, ${y}px) scale(${scale})`;
}

export interface ChartOverview {
  follow(view: OverviewView): void;
  draw(view: OverviewView, marks: ReadonlyMap<string, PlaceMark>, revision: number): void;
  rest(): void;
}

export function overviewWanted(scale: number, shown: boolean): boolean {
  return scale < (shown ? CHART_OVERVIEW.leaveScale : CHART_OVERVIEW.enterScale);
}

export function placeMark(status: TreeNodeStatus['kind'], onRoute: boolean): PlaceMark {
  if (status === 'allocated') return 'taken';
  if (status === 'closed') return 'shut';
  if (onRoute) return 'route';
  return status === 'available' ? 'open' : 'idle';
}

export function linkMark(from: PlaceMark, to: PlaceMark): LinkMark {
  if (from === 'shut' || to === 'shut') return 'shut';
  if (from === 'taken' && to === 'taken') return 'lit';
  const reaching: boolean = (from === 'route' || from === 'taken') && (to === 'route' || to === 'taken');
  return reaching && (from === 'route' || to === 'route') ? 'route' : 'idle';
}

function markOf(marks: ReadonlyMap<string, PlaceMark>, id: string): PlaceMark {
  return marks.get(id) ?? 'idle';
}

interface Box {
  readonly width: number;
  readonly height: number;
}

export function coversView(painted: OverviewView, view: OverviewView, box: Box, pad: number): boolean {
  const scale: number = view.scale / painted.scale;
  if (scale > 1.2 || scale < 0.8) return false;
  const x: number = view.cornerX - painted.cornerX * scale;
  const y: number = view.cornerY - painted.cornerY * scale;
  return x <= 0 && y <= 0 && x + box.width * scale >= box.width - 2 * pad && y + box.height * scale >= box.height - 2 * pad;
}

export function linkVisible(bounds: LinkBounds, view: OverviewView, box: Box): boolean {
  const pad: number = 5 * view.scale + 2;
  return view.cornerX + bounds.right * view.scale >= -pad && view.cornerX + bounds.left * view.scale <= box.width + pad &&
    view.cornerY + bounds.bottom * view.scale >= -pad && view.cornerY + bounds.top * view.scale <= box.height + pad;
}

export function visiblePlaces(places: readonly OverviewPlace[], view: OverviewView, box: Box, visit: (place: OverviewPlace, x: number, y: number, radius: number) => void): void {
  for (const place of places) {
    const x: number = view.cornerX + place.x * view.scale;
    const y: number = view.cornerY + place.y * view.scale;
    const radius: number = place.radius * view.scale;
    if (x < -2 * radius || y < -2 * radius || x > box.width + 2 * radius || y > box.height + 2 * radius) continue;
    visit(place, x, y, radius);
  }
}

function grouped<T>(entries: readonly T[], key: (entry: T) => string | null): Map<string, T[]> {
  const groups: Map<string, T[]> = new Map<string, T[]>();
  for (const entry of entries) {
    const name: string | null = key(entry);
    if (name === null) continue;
    const list: T[] | undefined = groups.get(name);
    if (list === undefined) groups.set(name, [entry]);
    else list.push(entry);
  }
  return groups;
}

export function createChartOverview(host: HTMLElement, before: Element | null, places: readonly OverviewPlace[], links: readonly OverviewLink[], detail: TreeDetail | null = null): ChartOverview | null {
  const canvas: HTMLCanvasElement = document.createElement('canvas');
  canvas.className = detail === null ? 'chart-overview' : 'tree-detail';
  const pen: CanvasRenderingContext2D | null = canvas.getContext('2d', { alpha: true });
  if (pen === null) return null;
  host.insertBefore(canvas, before);
  let box: Box = { width: 0, height: 0 };
  let boxStale: boolean = true;
  new ResizeObserver((): void => {
    boxStale = true;
  }).observe(host);
  let stamp: string = '';
  let previous: string = '';
  let pad: number = 0;
  let painted: OverviewView | null = null;

  const strokeLinks = (view: OverviewView, chosen: readonly OverviewLink[], colour: string, width: number): void => {
    if (chosen.length === 0) return;
    pen.beginPath();
    for (const link of chosen) {
      link.points.forEach((point: ChartPoint, index: number): void => {
        const x: number = view.cornerX + point.x * view.scale;
        const y: number = view.cornerY + point.y * view.scale;
        if (index === 0) pen.moveTo(x, y);
        else pen.lineTo(x, y);
      });
    }
    pen.strokeStyle = colour;
    pen.lineWidth = width;
    pen.stroke();
  };

  const strokeTintedLinks = (view: OverviewView, chosen: readonly OverviewLink[], lit: boolean): void => {
    const tints: Map<string, OverviewLink[]> = grouped(chosen, (link: OverviewLink): string => lit ? link.tint : link.trackTint);
    for (const [tint, group] of tints) strokeLinks(view, group, tint, lit ? CHART_OVERVIEW.litWidth : CHART_OVERVIEW.trackWidth);
  };

  const dots = (view: OverviewView, chosen: readonly OverviewPlace[], fill: string, rim: string): void => {
    if (chosen.length === 0) return;
    pen.beginPath();
    for (const place of chosen) {
      const x: number = view.cornerX + place.x * view.scale;
      const y: number = view.cornerY + place.y * view.scale;
      const radius: number = Math.max(CHART_OVERVIEW.minRadius, place.radius * view.scale);
      if (x < -radius || y < -radius || x > box.width + radius || y > box.height + radius) continue;
      pen.moveTo(x + radius, y);
      pen.arc(x, y, radius, 0, Math.PI * 2);
    }
    pen.fillStyle = fill;
    pen.fill();
    pen.strokeStyle = rim;
    pen.lineWidth = CHART_OVERVIEW.rimWidth;
    pen.stroke();
  };

  return {
    rest(): void {
      canvas.width = 0;
      canvas.height = 0;
      painted = null;
      stamp = '';
    },
    follow(view: OverviewView): void {
      if (painted !== null) canvas.style.transform = followTransform(painted, view);
    },
    draw(camera: OverviewView, marks: ReadonlyMap<string, PlaceMark>, revision: number): void {
      if (boxStale) {
        const measured: DOMRect = host.getBoundingClientRect();
        pad = Math.min(160, Math.ceil(Math.max(measured.width, measured.height) / 10));
        box = { width: measured.width + 2 * pad, height: measured.height + 2 * pad };
        canvas.style.width = `${box.width}px`;
        canvas.style.height = `${box.height}px`;
        boxStale = false;
      }
      const density: number = chartDensity();
      const width: number = Math.max(1, Math.round(box.width * density));
      const height: number = Math.max(1, Math.round(box.height * density));
      const key: string = `${width}x${height} ${revision} ${detail?.revision() ?? 0}`;
      const position: string = `${camera.cornerX} ${camera.cornerY} ${camera.scale}`;
      const moving: boolean = previous !== position;
      previous = position;
      if (painted !== null && stamp === key) {
        if (painted.scale === camera.scale && painted.cornerX === camera.cornerX + pad && painted.cornerY === camera.cornerY + pad) {
          canvas.style.transform = `translate(${-pad}px, ${-pad}px)`;
          return;
        }
        if (moving && coversView(painted, camera, box, pad)) {
          canvas.style.transform = followTransform(painted, camera);
          return;
        }
      }
      const view: OverviewView = { cornerX: camera.cornerX + pad, cornerY: camera.cornerY + pad, scale: camera.scale };
      painted = view;
      stamp = key;
      canvas.style.transform = `translate(${-pad}px, ${-pad}px)`;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      pen.setTransform(density, 0, 0, density, 0, 0);
      pen.clearRect(0, 0, box.width, box.height);
      pen.lineCap = 'round';
      pen.lineJoin = 'round';
      const byLink: Map<string, OverviewLink[]> = grouped(links, (link: OverviewLink): LinkMark | null => !linkVisible(link.bounds, view, box) ? null : linkMark(markOf(marks, link.from), markOf(marks, link.to)));
      pen.globalAlpha = CHART_OVERVIEW.shutTrackOpacity;
      strokeTintedLinks(view, byLink.get('shut') ?? [], false);
      pen.globalAlpha = 1;
      strokeTintedLinks(view, byLink.get('idle') ?? [], false);
      strokeLinks(view, byLink.get('route') ?? [], CHART_OVERVIEW.routeTrack, CHART_OVERVIEW.routeWidth);
      strokeTintedLinks(view, byLink.get('lit') ?? [], true);
      if (detail !== null) {
        detail.begin();
        visiblePlaces(places, view, box, (place: OverviewPlace, x: number, y: number, radius: number): void => {
          detail.draw(pen, place, markOf(marks, place.id), x, y, radius);
        });
        return;
      }
      const byPlace: Map<string, OverviewPlace[]> = grouped(places, (place: OverviewPlace): string => {
        const mark: PlaceMark = markOf(marks, place.id);
        return mark === 'taken' ? `taken ${place.tint}` : mark;
      });
      dots(view, byPlace.get('shut') ?? [], CHART_OVERVIEW.shutFill, CHART_OVERVIEW.shutRim);
      dots(view, byPlace.get('idle') ?? [], CHART_OVERVIEW.idleFill, CHART_OVERVIEW.idleRim);
      dots(view, byPlace.get('open') ?? [], CHART_OVERVIEW.openFill, CHART_OVERVIEW.openRim);
      dots(view, byPlace.get('route') ?? [], CHART_OVERVIEW.openFill, CHART_OVERVIEW.routeTrack);
      for (const [name, chosen] of byPlace) if (name.startsWith('taken ')) dots(view, chosen, name.slice('taken '.length), CHART_OVERVIEW.takenRim);
    },
  };
}
