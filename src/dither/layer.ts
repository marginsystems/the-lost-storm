import type { PixelBox, RadialLayer } from './paint.ts';
import type { DitherRenderer } from './gl.ts';
import { ditherRenderer } from './gl.ts';

export const DITHER_LAYER = {
  settleMs: 160,
  maxRatio: 2,
  seed: 0x51ed270b,
  hostClass: 'dither-host',
  layerClass: 'dither-layer',
} as const;

export interface DitherOptions {
  readonly className: string;
  readonly layers: readonly RadialLayer[];
  readonly eager: boolean;
  readonly marks: string | null;
  readonly maxRatio: number;
}

export interface DitherLayer {
  paint(): void;
  release(): void;
}

export function paintRatio(deviceRatio: number, cap: number): number {
  return Math.min(cap, DITHER_LAYER.maxRatio, Number.isFinite(deviceRatio) && deviceRatio > 0 ? deviceRatio : 1);
}

export function deviceBox(cssWidth: number, cssHeight: number, deviceRatio: number, cap: number): PixelBox {
  const ratio: number = paintRatio(deviceRatio, cap);
  return { width: Math.round(cssWidth * ratio), height: Math.round(cssHeight * ratio) };
}

export function setDitherMark(classes: Pick<DOMTokenList, 'contains' | 'toggle'>, mark: string | null, painted: boolean): void {
  if (mark !== null && classes.contains(mark) !== painted) classes.toggle(mark, painted);
}

export function mountDither(host: HTMLElement, options: DitherOptions): DitherLayer {
  const canvas: HTMLCanvasElement = document.createElement('canvas');
  canvas.className = `${DITHER_LAYER.layerClass} ${options.className}`;
  canvas.setAttribute('aria-hidden', 'true');
  host.classList.add(DITHER_LAYER.hostClass);
  host.append(canvas);
  let wanted: boolean = options.eager;
  let painted: PixelBox | null = null;
  let timer: number | null = null;
  const seed: number = DITHER_LAYER.seed + host.childElementCount;

  const draw = (): void => {
    const box: PixelBox = deviceBox(canvas.offsetWidth, canvas.offsetHeight, window.devicePixelRatio, options.maxRatio);
    if (box.width === 0 || box.height === 0) return;
    const renderer: DitherRenderer | null = ditherRenderer();
    const source: HTMLCanvasElement | null = renderer === null ? null : renderer.draw(options.layers, box, seed);
    const context: CanvasRenderingContext2D | null = source === null ? null : canvas.getContext('2d');
    if (source === null || context === null) {
      painted = null;
      canvas.width = 0;
      canvas.height = 0;
      setDitherMark(host.classList, options.marks, false);
      return;
    }
    canvas.width = box.width;
    canvas.height = box.height;
    context.clearRect(0, 0, box.width, box.height);
    context.drawImage(source, 0, 0);
    painted = box;
    setDitherMark(host.classList, options.marks, true);
  };

  new ResizeObserver((): void => {
    if (!wanted) return;
    const box: PixelBox = deviceBox(canvas.offsetWidth, canvas.offsetHeight, window.devicePixelRatio, options.maxRatio);
    if (painted !== null && painted.width === box.width && painted.height === box.height) return;
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(
      (): void => {
        timer = null;
        draw();
      },
      painted === null ? 0 : DITHER_LAYER.settleMs,
    );
  }).observe(canvas);

  if (wanted) draw();

  return {
    paint(): void {
      wanted = true;
      if (painted === null) draw();
    },
    release(): void {
      wanted = false;
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
      painted = null;
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}
