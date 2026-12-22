import { el } from './dom.ts';

const SVG = 'http://www.w3.org/2000/svg' as const;

type CurveHolder = 'frame' | 'paint';

interface CurvedSwatch {
  readonly name: string;
  readonly holder: CurveHolder;
}

interface PaintSwatches {
  readonly curve: { readonly box: string; readonly line: string };
  readonly flat: readonly string[];
  readonly curved: readonly CurvedSwatch[];
  readonly busy: readonly CurvedSwatch[];
}

export const PAINT_SWATCHES: PaintSwatches = {
  curve: { box: '0 0 30 30', line: 'M2 2 C 10 28 20 -8 28 28 S 5 20 2 2' },
  flat: ['mask', 'track', 'level', 'bright', 'faint', 'edge'],
  curved: [
    { name: 'wash', holder: 'frame' },
    { name: 'track', holder: 'frame' },
    { name: 'cut', holder: 'paint' },
  ],
  busy: [
    { name: 'flow', holder: 'frame' },
    { name: 'lit', holder: 'paint' },
    { name: 'glow', holder: 'paint' },
  ],
};

function layCurve(parent: HTMLElement): void {
  const { box, line } = PAINT_SWATCHES.curve;
  const svg: SVGSVGElement = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', box);
  const path: SVGPathElement = document.createElementNS(SVG, 'path');
  path.setAttribute('d', line);
  svg.append(path);
  parent.append(svg);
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
