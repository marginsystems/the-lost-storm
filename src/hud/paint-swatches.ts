import { el } from './dom.ts';

const SVG = 'http://www.w3.org/2000/svg' as const;

type CurveHolder = 'frame' | 'paint';

interface CurvedSwatch {
  readonly name: string;
  readonly holder: CurveHolder;
}

interface Drawing {
  readonly box: string;
  readonly line: string;
}

interface PaintSwatches {
  readonly curve: Drawing;
  readonly soft: Drawing & { readonly filter: string; readonly blur: string; readonly room: Readonly<Record<string, string>> };
  readonly flat: readonly string[];
  readonly curved: readonly CurvedSwatch[];
  readonly busy: readonly CurvedSwatch[];
}

export const PAINT_SWATCHES: PaintSwatches = {
  curve: { box: '0 0 30 30', line: 'M2 2 C 10 28 20 -8 28 28 S 5 20 2 2' },
  soft: { box: '0 0 132 132', line: 'M 19.9 49.4 A 52.8 52.8 0 0 1 69.3 13.2', filter: 'rehearsal-soft', blur: '2.2', room: { x: '-0.5', y: '-0.5', width: '2', height: '2' } },
  flat: ['mask', 'track', 'level', 'bright', 'dial', 'haze', 'loud', 'faint', 'edge'],
  curved: [
    { name: 'wash', holder: 'frame' },
    { name: 'track', holder: 'frame' },
    { name: 'cut', holder: 'paint' },
    { name: 'sunk', holder: 'frame' },
    { name: 'dial', holder: 'frame' },
    { name: 'haze', holder: 'frame' },
  ],
  busy: [
    { name: 'flow', holder: 'frame' },
    { name: 'drawn', holder: 'paint' },
    { name: 'lit', holder: 'paint' },
    { name: 'glow', holder: 'paint' },
  ],
};

interface Drawn {
  readonly svg: SVGSVGElement;
  readonly path: SVGPathElement;
}

function draw({ box, line }: Drawing, parent: HTMLElement): Drawn {
  const svg: SVGSVGElement = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', box);
  const path: SVGPathElement = document.createElementNS(SVG, 'path');
  path.setAttribute('d', line);
  svg.append(path);
  parent.append(svg);
  return { svg, path };
}

function layCurve(parent: HTMLElement): void {
  draw(PAINT_SWATCHES.curve, parent);
}

interface Swatch {
  readonly frame: HTMLElement;
  readonly paint: HTMLElement;
}

function laySwatch(name: string, tray: HTMLElement): Swatch {
  const frame: HTMLDivElement = el('div', `swatch ${name}`, tray);
  return { frame, paint: el('div', 'swatch-paint', frame) };
}

function layTray(manner: string, group: HTMLElement): HTMLElement {
  return el('div', `rehearsal-swatches ${manner}`, group);
}

function layCurvedTray(manner: string, swatches: readonly CurvedSwatch[], group: HTMLElement): void {
  const tray: HTMLElement = layTray(manner, group);
  for (const { name, holder } of swatches) layCurve(laySwatch(name, tray)[holder]);
}

export function layFlatSwatches(group: HTMLElement): void {
  const tray: HTMLElement = layTray('flat', group);
  for (const name of PAINT_SWATCHES.flat) laySwatch(name, tray);
}

export function layCurvedSwatches(group: HTMLElement): void {
  layCurvedTray('curved', PAINT_SWATCHES.curved, group);
}

export function layBusySwatches(group: HTMLElement): void {
  layCurvedTray('busy', PAINT_SWATCHES.busy, group);
}

export function laySoftSwatch(group: HTMLElement): void {
  const { filter, blur, room } = PAINT_SWATCHES.soft;
  const { svg, path } = draw(PAINT_SWATCHES.soft, laySwatch('soft', layTray('alone', group)).frame);
  const veil: SVGFilterElement = document.createElementNS(SVG, 'filter');
  veil.id = filter;
  for (const [side, share] of Object.entries(room)) veil.setAttribute(side, share);
  const haze: SVGFEGaussianBlurElement = document.createElementNS(SVG, 'feGaussianBlur');
  haze.setAttribute('stdDeviation', blur);
  veil.append(haze);
  svg.prepend(veil);
  path.setAttribute('filter', `url(#${filter})`);
}
