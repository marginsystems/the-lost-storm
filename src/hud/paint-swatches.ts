import { el } from './dom.ts';

const SVG = 'http://www.w3.org/2000/svg' as const;

export const PAINT_SWATCHES = {
  curve: { box: '0 0 30 30', line: 'M2 2 C 10 28 20 -8 28 28 S 5 20 2 2' },
  still: ['track', 'level', 'bright', 'mask', 'edge', 'faint'],
  curved: ['wash', 'track', 'flow'],
  busy: ['lit', 'glow'],
} as const;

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

function laySwatch(name: string, sheet: HTMLElement): Swatch {
  const frame: HTMLDivElement = el('div', `swatch ${name}`, sheet);
  return { frame, paint: el('div', 'swatch-paint', frame) };
}

export function laySwatches(stage: HTMLElement): void {
  const sheet: HTMLDivElement = el('div', 'rehearsal-swatches', stage);
  const { still, curved, busy } = PAINT_SWATCHES;
  for (const name of still) laySwatch(name, sheet);
  for (const name of curved) layCurve(laySwatch(name, sheet).frame);
  for (const name of busy) layCurve(laySwatch(name, sheet).paint);
}
