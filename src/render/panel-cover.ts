import { CHAT_COVER, chatCover } from '../hideout/chat-cover.ts';
import { setClass } from '../hud/dom.ts';
import { headTagRect, plateSize } from './head-tag.ts';
import type { LabelSpot, ScreenRect } from './label-stack.ts';
import { placedAt } from './overlay-place.ts';
import type { TagSize, TagSizes } from './tag-sizes.ts';

export const PANEL_COVER = {
  openClass: 'open',
  layerId: 'hud',
  panels: ['hud-panel', 'hud-dialogue'],
  labels: '.exit-label, .npc-label, .loot-label, .player-label, .damage-number',
  numberClass: 'damage-number',
  number: { reach: 20, above: 34, below: 10 },
  coveredClass: 'under-panel',
} as const;

export function overlaps(a: ScreenRect, b: ScreenRect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

export function underPanel(plate: ScreenRect, panels: readonly ScreenRect[]): boolean {
  if (plate.right <= plate.left || plate.bottom <= plate.top) return false;
  return panels.some((panel: ScreenRect): boolean => overlaps(plate, panel));
}

export function numberRect(spot: LabelSpot): ScreenRect {
  const { reach, above, below } = PANEL_COVER.number;
  return { left: spot.x - reach, top: spot.y - above, right: spot.x + reach, bottom: spot.y + below };
}

export interface PanelCover {
  read(due: boolean): void;
  cover(): void;
}

interface Cover {
  readonly panel: Element;
  readonly face: Element;
}

function faceOf(panel: Element): Element | null {
  if (panel.classList.contains(CHAT_COVER.chat)) return chatCover(panel);
  return PANEL_COVER.panels.some((name: string): boolean => panel.classList.contains(name)) ? panel : null;
}

function openCovers(layer: HTMLCollection): Cover[] {
  const covers: Cover[] = [];
  for (const panel of layer) {
    if (!panel.classList.contains(PANEL_COVER.openClass)) continue;
    const face: Element | null = faceOf(panel);
    if (face !== null) covers.push({ panel, face });
  }
  return covers;
}

function rectOf({ panel, face }: Cover, origin: DOMRect): ScreenRect | null {
  const box: DOMRect = face.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0 || [panel, face].some((part: Element): boolean => getComputedStyle(part).visibility === 'hidden')) return null;
  return { left: box.left - origin.left, top: box.top - origin.top, right: box.right - origin.left, bottom: box.bottom - origin.top };
}

export function createPanelCover(root: HTMLElement, sizes: TagSizes<HTMLElement>): PanelCover {
  const layer: HTMLElement | null = document.getElementById(PANEL_COVER.layerId);
  let faces: readonly Element[] = [];
  let panels: readonly ScreenRect[] = [];
  let covering: boolean = false;

  const plateOf = (label: HTMLElement): ScreenRect | null => {
    const spot: LabelSpot | null = placedAt(label);
    if (spot === null) return null;
    if (label.classList.contains(PANEL_COVER.numberClass)) return numberRect(spot);
    const size: TagSize | null = plateSize(label, sizes);
    return size === null ? null : headTagRect(spot.x, spot.y, size.width, size.height);
  };

  return {
    read(due: boolean): void {
      const covers: readonly Cover[] = layer === null ? [] : openCovers(layer.children);
      const same: boolean = covers.length === faces.length && covers.every((cover: Cover, index: number): boolean => cover.face === faces[index]);
      if (same && (!due || covers.length === 0)) return;
      faces = covers.map((cover: Cover): Element => cover.face);
      const origin: DOMRect = root.getBoundingClientRect();
      panels = covers.map((cover: Cover): ScreenRect | null => rectOf(cover, origin)).filter((rect: ScreenRect | null): rect is ScreenRect => rect !== null);
    },
    cover(): void {
      if (panels.length === 0 && !covering) return;
      covering = false;
      for (const label of root.querySelectorAll<HTMLElement>(PANEL_COVER.labels)) {
        const plate: ScreenRect | null = panels.length === 0 ? null : plateOf(label);
        const covered: boolean = plate !== null && underPanel(plate, panels);
        setClass(label, PANEL_COVER.coveredClass, covered);
        if (covered) covering = true;
      }
    },
  };
}
