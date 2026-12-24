import type { OverviewPlace, OverviewView } from './chart-overview.ts';
import { readSpring } from './spring-token.ts';
import { coreShare, createTreeLights, farFloor, TREE_LIGHT } from './tree-light-model.ts';
import type { LightWish, LitSpot, TreeLights } from './tree-light-model.ts';

export const LIGHT_PAINT = {
  still: '(prefers-reduced-motion: reduce)',
  sprite: 256,
  maxDensity: 2,
  dusk: '4, 6, 11',
  gold: '255, 206, 122',
  pale: '255, 226, 170',
  white: '255, 246, 226',
} as const;

type Stop = readonly [at: number, colour: string, alpha: number];

const HOLE: readonly Stop[] = [[0, '0, 0, 0', 1], [0.6, '0, 0, 0', 1], [0.78, '0, 0, 0', 0.55], [1, '0, 0, 0', 0]];
const CORE: readonly Stop[] = [[0, LIGHT_PAINT.white, 1], [0.34, LIGHT_PAINT.white, 0.94], [0.62, LIGHT_PAINT.gold, 0.8], [1, LIGHT_PAINT.gold, 0]];

export interface TreeLight {
  show(wish: LightWish): void;
  draw(view: OverviewView): void;
}

interface Sprites {
  readonly hole: HTMLCanvasElement;
  readonly core: HTMLCanvasElement;
  readonly halo: HTMLCanvasElement;
  readonly here: HTMLCanvasElement;
}

function haloStops(reach: number, near: string, peak: number): readonly Stop[] {
  const rim: number = 1 / reach;
  const past = (share: number): number => rim + (1 - rim) * share;
  return [[0, near, 0], [rim * 0.5, near, 0], [rim * 0.82, near, peak * 0.42], [rim * 1.08, near, peak], [past(0.18), LIGHT_PAINT.gold, peak * 0.72], [past(0.36), LIGHT_PAINT.gold, peak * 0.4], [past(0.62), LIGHT_PAINT.gold, peak * 0.14], [1, LIGHT_PAINT.gold, 0]];
}

function sprite(stops: readonly Stop[]): HTMLCanvasElement {
  const canvas: HTMLCanvasElement = document.createElement('canvas');
  canvas.width = LIGHT_PAINT.sprite;
  canvas.height = LIGHT_PAINT.sprite;
  const pen: CanvasRenderingContext2D | null = canvas.getContext('2d');
  if (pen === null) return canvas;
  const half: number = LIGHT_PAINT.sprite / 2;
  const glow: CanvasGradient = pen.createRadialGradient(half, half, 0, half, half, half);
  for (const [at, colour, alpha] of stops) glow.addColorStop(at, `rgba(${colour}, ${alpha})`);
  pen.fillStyle = glow;
  pen.fillRect(0, 0, LIGHT_PAINT.sprite, LIGHT_PAINT.sprite);
  return canvas;
}

export function createTreeLight(host: HTMLElement, before: Element | null, places: readonly OverviewPlace[]): TreeLight | null {
  const canvas: HTMLCanvasElement = document.createElement('canvas');
  canvas.className = 'tree-light';
  canvas.hidden = true;
  const pen: CanvasRenderingContext2D | null = canvas.getContext('2d', { alpha: true });
  if (pen === null) return null;
  host.insertBefore(canvas, before);
  const byId: ReadonlyMap<string, OverviewPlace> = new Map<string, OverviewPlace>(places.map((place: OverviewPlace): [string, OverviewPlace] => [place.id, place]));
  let lights: TreeLights | null = null;
  let sprites: Sprites | null = null;
  let still: boolean = false;
  let stale: boolean = true;
  let stamp: string = '';
  let width: number = 0;
  let height: number = 0;
  new ResizeObserver((): void => {
    stale = true;
  }).observe(host);

  const measure = (): void => {
    if (!stale) return;
    stale = false;
    stamp = '';
    width = host.clientWidth;
    height = host.clientHeight;
  };
  const stampSprite = (image: HTMLCanvasElement, x: number, y: number, radius: number, alpha: number): void => {
    if (alpha <= 0) return;
    pen.globalAlpha = Math.min(1, alpha);
    pen.drawImage(image, x - radius, y - radius, 2 * radius, 2 * radius);
  };
  const grown = (share: number): number => (still ? 1 : TREE_LIGHT.born + (1 - TREE_LIGHT.born) * share);
  const paint = (view: OverviewView, spots: readonly LitSpot[], dusk: number, floor: number, art: Sprites): void => {
    const density: number = Math.min(LIGHT_PAINT.maxDensity, window.devicePixelRatio);
    const wide: number = Math.max(1, Math.round(width * density));
    const high: number = Math.max(1, Math.round(height * density));
    if (canvas.width !== wide || canvas.height !== high) {
      canvas.width = wide;
      canvas.height = high;
    }
    pen.setTransform(density, 0, 0, density, 0, 0);
    pen.globalCompositeOperation = 'source-over';
    pen.globalAlpha = 1;
    pen.clearRect(0, 0, width, height);
    pen.fillStyle = `rgba(${LIGHT_PAINT.dusk}, ${dusk})`;
    pen.fillRect(0, 0, width, height);
    const seen: { readonly spot: LitSpot; readonly x: number; readonly y: number; readonly radius: number; readonly core: number }[] = [];
    for (const spot of spots) {
      const place: OverviewPlace | undefined = byId.get(spot.id);
      if (place === undefined) continue;
      const x: number = view.cornerX + place.x * view.scale;
      const y: number = view.cornerY + place.y * view.scale;
      const own: number = place.radius * view.scale;
      const radius: number = Math.max(own, floor * (1 + (TREE_LIGHT.hereFloor - 1) * spot.here));
      const reach: number = radius * TREE_LIGHT.hereReach;
      if (x < -reach || y < -reach || x > width + reach || y > height + reach) continue;
      seen.push({ spot, x, y, radius, core: coreShare(own) });
    }
    pen.globalCompositeOperation = 'destination-out';
    for (const { spot, x, y, radius } of seen) stampSprite(art.hole, x, y, radius * TREE_LIGHT.hole, spot.light);
    pen.globalCompositeOperation = 'source-over';
    for (const { spot, x, y, radius } of seen) stampSprite(art.halo, x, y, radius * TREE_LIGHT.reach * grown(spot.swell), spot.light * (1 - spot.here));
    for (const { spot, x, y, radius } of seen) stampSprite(art.here, x, y, radius * TREE_LIGHT.hereReach * grown(spot.rise), spot.light * spot.here);
    for (const { spot, x, y, radius, core } of seen) stampSprite(art.core, x, y, radius * TREE_LIGHT.coreReach * grown(spot.swell), spot.light * core);
  };

  return {
    show(wish: LightWish): void {
      const style: CSSStyleDeclaration = getComputedStyle(host);
      lights ??= createTreeLights({ smooth: readSpring(style, '--spring-smooth'), bouncy: readSpring(style, '--spring-bouncy') });
      sprites ??= { hole: sprite(HOLE), core: sprite(CORE), halo: sprite(haloStops(TREE_LIGHT.reach, LIGHT_PAINT.gold, 0.76)), here: sprite(haloStops(TREE_LIGHT.hereReach, LIGHT_PAINT.pale, 0.84)) };
      still = window.matchMedia(LIGHT_PAINT.still).matches;
      lights.show(wish, performance.now());
      stamp = '';
    },
    draw(view: OverviewView): void {
      if (lights === null || sprites === null) return;
      const now: number = performance.now();
      const moving: boolean = lights.moving(now);
      const next: string = `${view.cornerX} ${view.cornerY} ${view.scale} ${window.devicePixelRatio}`;
      measure();
      if (!moving && stamp === next) return;
      stamp = moving ? '' : next;
      const spots: readonly LitSpot[] = lights.spots(now);
      const dusk: number = lights.dusk(now);
      const dark: boolean = spots.length === 0 && dusk <= 0;
      if (canvas.hidden !== dark) canvas.hidden = dark;
      if (!dark) paint(view, spots, dusk, farFloor(lights.crowd()), sprites);
    },
  };
}
