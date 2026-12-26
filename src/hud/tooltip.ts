import { el } from './dom.ts';
import { leaveCard } from './leaving-card.ts';

const TOOLTIP = {
  offset: 16,
  margin: 8,
  rise: 28,
} as const;

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface Spot {
  readonly left: number;
  readonly top: number;
}

function besideLeft(width: number, view: Box, beside: Box): number | null {
  const towardLeft: boolean = beside.left + beside.right > view.left + view.right;
  const left: number = towardLeft ? beside.left - TOOLTIP.offset - width : beside.right + TOOLTIP.offset;
  return left >= view.left + TOOLTIP.margin && left + width <= view.right - TOOLTIP.margin ? left : null;
}

export function pairFits(width: number, view: Box, beside: Box | null): boolean {
  if (beside === null) return width <= view.right - view.left - 2 * TOOLTIP.margin;
  return besideLeft(width, view, beside) !== null;
}

export function tooltipSpot(x: number, y: number, width: number, height: number, view: Box, beside: Box | null): Spot {
  const within = (top: number): number => Math.max(view.top + TOOLTIP.margin, Math.min(top, view.bottom - TOOLTIP.margin - height));
  const left: number | null = beside === null ? null : besideLeft(width, view, beside);
  if (left !== null) return { left, top: within(y - TOOLTIP.rise) };
  const top: number = within(y + TOOLTIP.offset + height > view.bottom - TOOLTIP.margin ? y - TOOLTIP.offset - height : y + TOOLTIP.offset);
  const right: number = x + TOOLTIP.offset + width > view.right - TOOLTIP.margin ? x - TOOLTIP.offset - width : x + TOOLTIP.offset;
  return { left: Math.max(view.left + TOOLTIP.margin, right), top };
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Measure {
  get(): Size;
  set(size: Size): void;
  clear(): void;
}

export function measureOnce(read: () => Size): Measure {
  let known: Size | null = null;
  return {
    get(): Size {
      const size: Size = known ?? read();
      known = size;
      return size;
    },
    set(size: Size): void {
      known = size;
    },
    clear(): void {
      known = null;
    },
  };
}

export interface Tooltip {
  show(content: HTMLElement, x: number, y: number, beside: Box | null, row?: Box | null): void;
  move(x: number, y: number): void;
  hide(): void;
}

function viewNow(): Box {
  return { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
}

export function createTooltip(root: HTMLElement): Tooltip {
  const node: HTMLDivElement = el('div', 'hud-tooltip', root);

  let shifted: boolean = false;
  let lastX: number = 0;
  let lastY: number = 0;
  let lastBeside: Box | null = null;
  let lastRow: Box | null = null;
  const size: Measure = measureOnce((): Size => ({ width: node.offsetWidth, height: node.offsetHeight }));
  new ResizeObserver((entries: ResizeObserverEntry[]): void => {
    const box: ResizeObserverSize | undefined = entries.at(-1)?.borderBoxSize[0];
    if (box === undefined) size.clear();
    else size.set({ width: box.inlineSize, height: box.blockSize });
  }).observe(node);
  const fold = (): void => {
    node.classList.remove('solo');
    size.clear();
    if (!node.classList.contains('paired') || pairFits(size.get().width, viewNow(), lastBeside)) return;
    node.classList.add('solo');
    size.clear();
  };
  const place = (x: number, y: number): void => {
    lastX = x;
    lastY = y;
    const { width, height }: Size = size.get();
    const view: Box = viewNow();
    const anchored: boolean = lastRow !== null && pairFits(width, view, lastBeside);
    const spot: Spot = tooltipSpot(x, anchored && lastRow !== null ? lastRow.top : y, width, height, view, lastBeside);
    node.style.left = `${spot.left}px`;
    node.style.top = `${spot.top}px`;
  };

  const leave = (): void => {
    const looks: readonly string[] = [...node.classList].filter((name: string): boolean => name !== 'visible');
    const past: HTMLElement | null = leaveCard(node, node.firstElementChild, root, [...looks, 'past'].join(' '));
    if (past === null) return;
    past.style.left = node.style.left;
    past.style.top = node.style.top;
  };

  const compare = (event: KeyboardEvent): void => {
    if (event.key !== 'Shift') return;
    shifted = event.type === 'keydown';
    node.classList.toggle('compare', shifted);
    size.clear();
    place(lastX, lastY);
  };
  window.addEventListener('keydown', compare);
  window.addEventListener('keyup', compare);
  window.addEventListener('blur', (): void => {
    shifted = false;
    node.classList.remove('compare');
    size.clear();
  });

  return {
    show(content: HTMLElement, x: number, y: number, beside: Box | null, row: Box | null = null): void {
      leave();
      lastBeside = beside;
      lastRow = beside === null ? null : row;
      node.replaceChildren(content);
      node.classList.toggle('compare', shifted);
      node.classList.toggle('cards', content.classList.contains('tip-pair'));
      node.classList.toggle('paired', content.childElementCount > 1 && content.classList.contains('tip-pair'));
      fold();
      place(x, y);
      node.classList.add('visible');
    },
    move(x: number, y: number): void {
      place(x, y);
    },
    hide(): void {
      node.classList.remove('visible');
    },
  };
}

export function attachTooltip(tooltip: Tooltip, target: HTMLElement, build: () => HTMLElement | null): void {
  target.addEventListener('pointerenter', (event: PointerEvent): void => {
    const content: HTMLElement | null = build();
    if (content === null) tooltip.hide();
    else tooltip.show(content, event.clientX, event.clientY, target.closest('.hud-panel, .skill-picker')?.getBoundingClientRect() ?? null, target.getBoundingClientRect());
  });
  target.addEventListener('pointermove', (event: PointerEvent): void => {
    tooltip.move(event.clientX, event.clientY);
  });
  target.addEventListener('pointerleave', (): void => {
    tooltip.hide();
  });
}
