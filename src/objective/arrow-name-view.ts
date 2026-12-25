import { el, setText } from '../hud/dom.ts';
import { ENTRANCES } from '../hud/entrances.ts';
import type { TagPlace, ViewSize } from '../render/label-edge.ts';
import { placeTag } from '../render/label-edge.ts';
import type { LabelGlide } from '../render/label-glide.ts';
import { createGlide, glideToward } from '../render/label-glide.ts';
import type { ArrowPlacement, Point, Rect } from './arrow-geometry.ts';
import css from './arrow-name.css?inline';
import type { NameBox } from './arrow-name.ts';
import { nameBehind, stepsAside } from './arrow-name.ts';
import type { NameSizing } from './name-sizing.ts';
import { createNameSizing } from './name-sizing.ts';

export interface NameRoom {
  readonly view: ViewSize;
  readonly blockers: readonly Rect[];
  readonly names: readonly Rect[];
}

export interface ArrowNameView {
  measure(): void;
  show(dt: number, name: string, arrow: ArrowPlacement, room: NameRoom): void;
  hide(): void;
}

export function createArrowNameView(hud: HTMLElement): ArrowNameView {
  const style: HTMLStyleElement = el('style', '', hud);
  style.textContent = css;
  const element: HTMLDivElement = el('div', 'objective-arrow-name', hud);
  element.setAttribute('aria-hidden', 'true');
  const glide: LabelGlide = createGlide();
  let named: string | null = null;
  let aside: boolean = false;
  const sizing: NameSizing = createNameSizing((): NameBox => ({ width: element.offsetWidth, height: element.offsetHeight }), ENTRANCES);

  return {
    measure(): void {
      if (glide.started) sizing.measure();
    },
    show(dt: number, name: string, arrow: ArrowPlacement, { view, blockers, names }: NameRoom): void {
      if (named !== name) {
        setText(element, name, false);
        named = name;
        sizing.renamed(glide.started);
      }
      const box: NameBox | null = sizing.box();
      if (box === null) return;
      const behind: Point = nameBehind(arrow, box);
      const spot: TagPlace = placeTag(behind.x, behind.y + box.height / 2, box.width, box.height, view, blockers);
      glideToward(glide, spot.x, spot.y, dt);
      element.style.transform = `translate(${glide.x.toFixed(2)}px, ${glide.y.toFixed(2)}px) translate(-50%, -100%)`;
      aside = stepsAside(glide, box, names, aside);
      element.classList.toggle('aside', aside);
      element.classList.add('visible');
    },
    hide(): void {
      if (!glide.started) return;
      glide.started = false;
      element.classList.remove('visible');
    },
  };
}
