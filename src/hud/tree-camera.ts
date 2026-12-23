import { ATLAS_VIEW, atRest, stepMotion, still } from './atlas-view.ts';
import type { AtlasFrame, AtlasMotion, AtlasView, Pinch, ScreenPoint } from './atlas-view.ts';
import type { ChartPoint } from './chart-model.ts';
import type { Drag } from './chart-parts.ts';
import { clampChart, frameChart, panChart, pinchChart, reopenChart, sameFrame, zoomChart } from './chart-view.ts';

const CAMERA = {
  dragThreshold: 5,
  velocityBlend: 0.35,
  wheelLine: 32,
  findZoom: 1.2,
  firstZoom: 1.55,
} as const;

export interface TreeCameraSize {
  readonly mapWidth: number;
  readonly mapHeight: number;
}

export interface TreeCameraHandlers {
  readonly grab: () => void;
  readonly inside: (target: Node | null) => boolean;
  readonly moved: () => void;
  readonly render: () => void;
}

export interface TreeCamera {
  frame(): AtlasFrame;
  view(): AtlasView;
  local(event: MouseEvent): ScreenPoint;
  invalidate(): void;
  resize(): boolean;
  open(points: readonly ChartPoint[]): void;
  remember(): void;
  zoomBy(delta: number): void;
  frameOn(points: readonly ChartPoint[]): void;
  centreOn(at: ChartPoint): void;
  settleOn(at: ChartPoint): void;
  resting(): boolean;
  step(dt: number): void;
}

export function createTreeCamera(viewport: HTMLElement, size: TreeCameraSize, handlers: TreeCameraHandlers): TreeCamera {
  const { mapWidth, mapHeight } = size;
  let frame: AtlasFrame = { width: 1, height: 1, mapWidth, mapHeight };
  let target: AtlasView = { x: mapWidth / 2, y: mapHeight / 2, scale: 1 };
  let motion: AtlasMotion = still(target);
  const pointers: Map<number, ScreenPoint> = new Map<number, ScreenPoint>();
  let drag: Drag | null = null;
  let pinch: Pinch | null = null;
  let suppressClick: boolean = false;
  let lastView: AtlasView | null = null;
  let frameDirty: boolean = true;
  let origin: ScreenPoint = { x: 0, y: 0 };

  const measured = (): AtlasFrame => {
    const box: DOMRect = viewport.getBoundingClientRect();
    origin = { x: box.left, y: box.top };
    return { width: Math.max(1, box.width), height: Math.max(1, box.height), mapWidth, mapHeight };
  };
  const local = (event: MouseEvent): ScreenPoint => {
    if (frameDirty) measured();
    return { x: event.clientX - origin.x, y: event.clientY - origin.y };
  };
  const twoFingers = (): Pinch | null => {
    const [a, b] = [...pointers.values()];
    return a === undefined || b === undefined ? null : { a, b };
  };

  viewport.addEventListener('pointerdown', (event: PointerEvent): void => {
    if (pointers.size === 0) suppressClick = false;
    if (event.button !== 0 || handlers.inside(event.target instanceof Node ? event.target : null)) return;
    pointers.set(event.pointerId, local(event));
    if (pointers.size > 1) {
      pinch = twoFingers();
      drag = null;
      return;
    }
    drag = { pointer: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, travelled: 0, vx: 0, vy: 0 };
  });
  viewport.addEventListener('pointermove', (event: PointerEvent): void => {
    if (pointers.has(event.pointerId)) pointers.set(event.pointerId, local(event));
    if (pinch !== null) {
      const now: Pinch | null = twoFingers();
      if (now === null) return;
      target = pinchChart(target, frame, pinch, now);
      motion = still(target);
      pinch = now;
      suppressClick = true;
      handlers.moved();
      handlers.render();
      return;
    }
    if (drag === null || drag.pointer !== event.pointerId) return;
    const dx: number = event.clientX - drag.x;
    const dy: number = event.clientY - drag.y;
    const seconds: number = Math.max(ATLAS_VIEW.maxStep, (event.timeStamp - drag.time) / 1000);
    drag.travelled += Math.hypot(dx, dy);
    drag.vx += (dx / seconds - drag.vx) * CAMERA.velocityBlend;
    drag.vy += (dy / seconds - drag.vy) * CAMERA.velocityBlend;
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.time = event.timeStamp;
    if (drag.travelled < CAMERA.dragThreshold) return;
    if (!viewport.classList.contains('dragging')) {
      viewport.classList.add('dragging');
      if (event.isTrusted) viewport.setPointerCapture(event.pointerId);
      handlers.grab();
    }
    target = panChart(target, frame, dx, dy);
    motion = { ...motion, view: panChart(motion.view, frame, dx, dy) };
    handlers.moved();
    handlers.render();
  });
  const release = (event: PointerEvent): void => {
    pointers.delete(event.pointerId);
    if (pinch !== null) {
      pinch = twoFingers();
      const [left] = [...pointers];
      if (pinch !== null || left === undefined) return;
      const [pointer, at] = left;
      drag = { pointer, x: at.x + origin.x, y: at.y + origin.y, time: event.timeStamp, travelled: CAMERA.dragThreshold, vx: 0, vy: 0 };
      return;
    }
    if (drag === null || drag.pointer !== event.pointerId) return;
    const ended: Drag = drag;
    drag = null;
    viewport.classList.remove('dragging');
    if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
    if (ended.travelled < CAMERA.dragThreshold) return;
    suppressClick = true;
    target = panChart(target, frame, ended.vx * ATLAS_VIEW.flingSeconds, ended.vy * ATLAS_VIEW.flingSeconds);
  };
  viewport.addEventListener('pointerup', release);
  viewport.addEventListener('pointercancel', release);
  viewport.addEventListener(
    'click',
    (event: MouseEvent): void => {
      if (!suppressClick) return;
      suppressClick = false;
      event.stopPropagation();
    },
    true,
  );
  viewport.addEventListener(
    'wheel',
    (event: WheelEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      target = zoomChart(target, frame, local(event), event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * CAMERA.wheelLine : event.deltaY);
      handlers.moved();
    },
    { passive: false },
  );

  return {
    frame: (): AtlasFrame => frame,
    view: (): AtlasView => motion.view,
    local,
    invalidate(): void {
      frameDirty = true;
    },
    resize(): boolean {
      if (!frameDirty) return false;
      frameDirty = false;
      const now: AtlasFrame = measured();
      if (sameFrame(now, frame)) return false;
      frame = now;
      target = clampChart(target, frame);
      motion = still(clampChart(motion.view, frame));
      return true;
    },
    open(points: readonly ChartPoint[]): void {
      frame = measured();
      frameDirty = false;
      target = reopenChart(frame, { last: lastView, points });
      motion = still(target);
    },
    remember(): void {
      lastView = target;
    },
    zoomBy(delta: number): void {
      target = zoomChart(target, frame, { x: frame.width / 2, y: frame.height / 2 }, delta);
      handlers.moved();
    },
    frameOn(points: readonly ChartPoint[]): void {
      target = frameChart(frame, points);
      handlers.moved();
    },
    centreOn(at: ChartPoint): void {
      target = clampChart({ x: at.x, y: at.y, scale: Math.max(target.scale, CAMERA.findZoom) }, frame);
      handlers.moved();
    },
    settleOn(at: ChartPoint): void {
      target = clampChart({ x: at.x, y: at.y, scale: CAMERA.firstZoom }, frame);
      handlers.moved();
    },
    resting: (): boolean => atRest(motion, target),
    step(dt: number): void {
      motion = stepMotion(motion, target, dt);
    },
  };
}
