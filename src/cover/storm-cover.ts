import type { Rgb } from './storm-light.ts';
import { depthOf, lightStep, lightWithin, paintLight, STORM_LIGHT } from './storm-light.ts';

export const STORM_COVER = {
  hostClass: 'storm-cover',
  cloudedClass: 'clouded',
  paleClass: 'pale',
  shareProperty: '--storm-share',
} as const;

export const STORM_PICTURES = {
  left: new URL('./storm-left.webp', import.meta.url).href,
  right: new URL('./storm-right.webp', import.meta.url).href,
} as const;

export interface StormCover {
  readonly base: HTMLElement;
  readonly banks: readonly HTMLElement[];
  dress(colour: string | null, pale: boolean): void;
  readonly progress: (share: number) => void;
}

function layer(className: string, parent: HTMLElement): HTMLDivElement {
  const element: HTMLDivElement = document.createElement('div');
  element.className = className;
  parent.append(element);
  return element;
}

function light(className: string, parent: HTMLElement): (colour: Rgb) => void {
  const picture: HTMLCanvasElement = document.createElement('canvas');
  picture.width = STORM_LIGHT.picture;
  picture.height = STORM_LIGHT.picture;
  layer(className, parent).append(picture);
  const brush: CanvasRenderingContext2D | null = picture.getContext('2d');
  let painted: string | null = null;
  return (colour: Rgb): void => {
    const wanted: string = colour.join(' ');
    if (brush === null || wanted === painted) return;
    painted = wanted;
    paintLight(brush, colour);
  };
}

function bank(side: 'left' | 'right', picture: string, parent: HTMLElement): readonly [HTMLDivElement, Promise<void>] {
  const element: HTMLDivElement = layer(`storm-bank ${side}`, parent);
  const cloud: HTMLImageElement = document.createElement('img');
  cloud.alt = '';
  cloud.draggable = false;
  cloud.decoding = 'async';
  cloud.fetchPriority = 'low';
  cloud.src = picture;
  element.append(cloud);
  return [element, cloud.decode()];
}

export function createStormCover(host: HTMLElement): StormCover {
  host.setAttribute('aria-hidden', 'true');
  const base: HTMLDivElement = layer('storm-base', host);
  const sky: HTMLDivElement = layer('storm-sky', host);
  const lights: readonly ((colour: Rgb) => void)[] = [light('storm-light', sky), light('storm-flash', sky)];
  const lit = (colour: Rgb): void => {
    for (const paint of lights) paint(colour);
  };
  lit(lightWithin(null));
  const [left, leftReady]: readonly [HTMLDivElement, Promise<void>] = bank('left', STORM_PICTURES.left, sky);
  const [right, rightReady]: readonly [HTMLDivElement, Promise<void>] = bank('right', STORM_PICTURES.right, sky);
  layer('storm-grain', sky);
  layer('storm-thread', layer('storm-rule', sky));
  host.classList.add(STORM_COVER.hostClass);
  void Promise.all([leftReady, rightReady]).then(
    (): void => host.classList.add(STORM_COVER.cloudedClass),
    (): void => undefined,
  );
  let shown: number | null = null;
  return {
    base,
    banks: [left, right],
    dress(colour: string | null, pale: boolean): void {
      base.style.backgroundColor = pale ? (colour ?? '') : depthOf(colour);
      lit(lightWithin(colour));
      host.classList.toggle(STORM_COVER.paleClass, pale);
    },
    progress: (share: number): void => {
      const step: number = lightStep(share);
      if (step === shown) return;
      shown = step;
      sky.style.setProperty(STORM_COVER.shareProperty, String(step));
    },
  };
}
