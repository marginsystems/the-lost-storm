import type { ScreenPoint } from './atlas-view.ts';

export const GLIDE = {
  ease: '--spring-smooth',
  ms: '--spring-smooth-ms',
  least: 1,
} as const;

export type GlideBox = Pick<DOMRectReadOnly, 'left' | 'top' | 'width' | 'height'>;

function middle(box: GlideBox): ScreenPoint {
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

export function glideFrames(from: GlideBox, to: GlideBox): Keyframe[] | null {
  const was: ScreenPoint = middle(from);
  const is: ScreenPoint = middle(to);
  const x: number = was.x - is.x;
  const y: number = was.y - is.y;
  return Math.hypot(x, y) < GLIDE.least ? null : [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'translate(0, 0)' }];
}

export function glide(elements: readonly HTMLElement[], change: () => void): void {
  const before: readonly GlideBox[] = elements.map((element: HTMLElement): GlideBox => element.getBoundingClientRect());
  change();
  for (const [index, element] of elements.entries()) {
    const from: GlideBox | undefined = before[index];
    const frames: Keyframe[] | null = from === undefined ? null : glideFrames(from, element.getBoundingClientRect());
    if (frames === null) continue;
    const style: CSSStyleDeclaration = getComputedStyle(element);
    element.animate(frames, { duration: Number.parseFloat(style.getPropertyValue(GLIDE.ms)), easing: style.getPropertyValue(GLIDE.ease) });
  }
}
