import type { SupporterTier } from '../../sim/content/supporter.ts';

const SVG_NS = 'http://www.w3.org/2000/svg' as const;
const VIEW: number = 16;

const CREST_PATHS: Readonly<Record<SupporterTier, string>> = {
  wayfarer: 'M8 1L9.7 6.3L15 8L9.7 9.7L8 15L6.3 9.7L1 8L6.3 6.3Z',
  stormkeeper: 'M8 .8L15.2 8L8 15.2L.8 8ZM9.2 3.9L5 8.7H7.6L6.8 12.1L11 7.3H8.4Z',
  warden: 'M1.4 3.2L4.6 5.4L8 1.2L11.4 5.4L14.6 3.2V9.2C14.6 12.2 11.6 14 8 15.2C4.4 14 1.4 12.2 1.4 9.2ZM9 5.6L5.2 9.6H7.5L6.9 12.6L10.8 8.6H8.5Z',
};

export function createCrestIcon(tier: SupporterTier, size: number): SVGSVGElement {
  const icon: SVGSVGElement = document.createElementNS(SVG_NS, 'svg');
  icon.setAttribute('viewBox', `0 0 ${String(VIEW)} ${String(VIEW)}`);
  icon.setAttribute('width', String(size));
  icon.setAttribute('height', String(size));
  icon.setAttribute('aria-hidden', 'true');
  const path: SVGPathElement = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('fill', 'currentColor');
  path.setAttribute('fill-rule', 'evenodd');
  path.setAttribute('d', CREST_PATHS[tier]);
  icon.append(path);
  return icon;
}
