import { tagPart } from '../hud/hud-gate.ts';
import type { ZoneExit } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { nearestWalkable } from '../../sim/nav/grid.ts';
import type { Command, World } from '../../sim/world/types.ts';
import { el, setText } from '../hud/dom.ts';
import { zoneLevelText } from './caption.ts';
import { shapedLine } from '../hud/run-table-model.ts';
import { CAMERA } from '../render/iso-camera.ts';
import type { MapLayer } from './layer.ts';
import { createMapLayer, mapDiscovery } from './layer.ts';
import type { MapFit, WorldBox } from './zone-fit.ts';
import { easeFit, fitBox, seenBox } from './zone-fit.ts';
import { exploreGrid } from '../../sim/world/exploration.ts';
import { offsetQuests, QUEST_OFFSET } from './quest-offset.ts';
import { drawMarks } from './marks.ts';
import type { MapCharacter } from './marks.ts';
import { createNameGlide } from './place-names.ts';
import type { NameGlide, NameOffset } from './place-names.ts';
import { exitUnder } from '../../sim/world/exits.ts';
import { partShown } from '../../sim/world/hud.ts';
import minimapCss from './minimap.css?inline';
import type { MapMatrix } from './projection.ts';
import { mapMatrix, toWorld } from './projection.ts';
import type { ElementSize } from '../render/element-size.ts';
import { watchSize } from '../render/element-size.ts';
import { t } from '../../sim/text/translate.ts';

export const MINIMAP = {
  zoomStart: 3.6,
  touchZoom: 3,
  zoomMin: 1.6,
  zoomMax: 9,
  zoomStep: 0.0018,
  zoomRate: 14,
  overlayUnit: 1.6,
  touchOverlayUnit: 2.2,
  cornerPen: 1.2,
  overlayPen: 2,
  touchOverlayPen: 1.6,
  fit: { top: 0.11, bottom: 0.24, side: 0.2, minScale: 4, maxScale: 15, keepMargin: 0.75 },
  touchFit: { top: 0.11, bottom: 0.25, side: 0.14, minScale: 3.4, maxScale: 7, keepMargin: 0.75 },
  holdInterval: 0.09,
  snapRadius: 5,
  maxPixelRatio: 2,
  settleMs: 760,
} as const;

export type MinimapMode = 'corner' | 'overlay';

export interface MinimapHooks {
  readonly world: World;
  readonly touch: boolean;
  send(command: Command): void;
  clickMarker(x: number, z: number, hostile: boolean): void;
  isToggleKey(code: string): boolean;
  characters?(): readonly MapCharacter[];
}

export interface Minimap {
  update(dt: number): void;
  close(): boolean;
  readonly mode: MinimapMode;
}

interface MapRoom {
  readonly top: number;
  readonly bottom: number;
  readonly side: number;
  readonly minScale: number;
  readonly maxScale: number;
  readonly keepMargin: number;
}

interface Surface {
  readonly canvas: HTMLCanvasElement;
  readonly context: CanvasRenderingContext2D;
  readonly size: ElementSize;
  width: number;
  height: number;
  ratio: number;
}

function surface(canvas: HTMLCanvasElement): Surface {
  const context: CanvasRenderingContext2D | null = canvas.getContext('2d');
  if (context === null) throw new Error('The minimap needs a 2D canvas');
  return { canvas, context, size: watchSize(canvas), width: 0, height: 0, ratio: 1 };
}

function fit(target: Surface): void {
  const width: number = target.size.width;
  const height: number = target.size.height;
  const ratio: number = Math.min(MINIMAP.maxPixelRatio, window.devicePixelRatio > 0 ? window.devicePixelRatio : 1);
  if (width === target.width && height === target.height && ratio === target.ratio) return;
  target.width = width;
  target.height = height;
  target.ratio = ratio;
  target.canvas.width = Math.max(1, Math.round(width * ratio));
  target.canvas.height = Math.max(1, Math.round(height * ratio));
}

const CLOSE_ICON: string = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

const SQUASH: number = Math.sin((CAMERA.pitchDegrees * Math.PI) / 180);

export function createMinimap(root: HTMLElement, hooks: MinimapHooks): Minimap {
  const style: HTMLStyleElement = el('style', '', root);
  style.textContent = minimapCss;
  const holder: HTMLDivElement = el('div', 'minimap', root);
  const corner: HTMLDivElement = el('div', 'minimap-corner', holder);
  tagPart(corner, 'minimap');
  const zoneName: HTMLDivElement = el('div', 'minimap-zone', corner);
  const frame: HTMLDivElement = el('div', 'minimap-frame', corner);
  const cornerSurface: Surface = surface(el('canvas', 'minimap-canvas', frame));
  const zoneLevel: HTMLDivElement = el('div', 'minimap-level', corner);
  const shaped: HTMLDivElement = el('div', 'minimap-shaped', corner);
  const overlay: HTMLDivElement = el('div', 'minimap-overlay', holder);
  tagPart(overlay, 'minimap');
  const overlaySurface: Surface = surface(el('canvas', 'minimap-canvas', overlay));
  const close: HTMLButtonElement = el('button', 'minimap-close', holder);
  tagPart(close, 'minimap');
  close.type = 'button';
  close.setAttribute('aria-label', t('Close map'));
  close.innerHTML = CLOSE_ICON;
  const layer: MapLayer = createMapLayer();
  const nameGlide: NameGlide = createNameGlide();
  const settleName = (name: string, offset: NameOffset): NameOffset => nameGlide.settle(name, offset);
  let seenDirty: boolean = true;
  let seen: WorldBox | null = null;
  let shownFit: MapFit | null = null;
  let shownZone: World['zone'] | null = null;
  const world: World = hooks.world;
  const room: MapRoom = hooks.touch ? MINIMAP.touchFit : MINIMAP.fit;
  let mode: MinimapMode = 'corner';
  let zoom: number = hooks.touch ? MINIMAP.touchZoom : MINIMAP.zoomStart;
  let wantedZoom: number = zoom;
  let shapedShown: string = '';
  let settling: number = 0;
  let cornerMatrix: MapMatrix | null = null;
  let dragging: number | null = null;
  let holdTimer: number = 0;
  let lastPointer: { readonly x: number; readonly y: number } | null = null;

  const setMode = (next: MinimapMode): void => {
    if (mode === next) return;
    mode = next;
    holder.classList.toggle('overlay', next === 'overlay');
    root.classList.toggle('minimap-overlaid', next === 'overlay');
    settling = MINIMAP.settleMs / 1000;
    if (next === 'overlay') {
      dragging = null;
      nameGlide.forget();
    }
  };

  window.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (!hooks.isToggleKey(event.code)) return;
    event.preventDefault();
    if (event.repeat) return;
    setMode(mode === 'corner' ? 'overlay' : 'corner');
  });

  frame.addEventListener(
    'wheel',
    (event: WheelEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      wantedZoom = Math.min(MINIMAP.zoomMax, Math.max(MINIMAP.zoomMin, wantedZoom * (1 - event.deltaY * MINIMAP.zoomStep)));
    },
    { passive: false },
  );

  const pointAt = (clientX: number, clientY: number): Vec2 | null => {
    if (cornerMatrix === null) return null;
    const rect: DOMRect = cornerSurface.canvas.getBoundingClientRect();
    const spot = toWorld(cornerMatrix, clientX - rect.left, clientY - rect.top);
    return { x: spot.x, z: spot.z };
  };

  const steer = (held: boolean): void => {
    if (lastPointer === null || world.dialogue !== null) return;
    const spot: Vec2 | null = pointAt(lastPointer.x, lastPointer.y);
    if (spot === null) return;
    const exit: ZoneExit | null = exitUnder(world, spot);
    if (exit !== null) {
      dragging = null;
      if (held) return;
      hooks.send({ type: 'travel', exit: exit.id });
      hooks.clickMarker(exit.x, exit.z, false);
      return;
    }
    const dest: Vec2 | null = nearestWalkable(world.grid, spot, MINIMAP.snapRadius);
    if (dest === null) return;
    hooks.send({ type: 'move', held, dest });
    if (!held) hooks.clickMarker(dest.x, dest.z, false);
  };

  close.addEventListener('click', (): void => setMode('corner'));

  frame.addEventListener('pointerdown', (event: PointerEvent): void => {
    if (event.button !== 0 || mode !== 'corner') return;
    event.preventDefault();
    if (hooks.touch) {
      setMode('overlay');
      return;
    }
    frame.setPointerCapture(event.pointerId);
    dragging = event.pointerId;
    lastPointer = { x: event.clientX, y: event.clientY };
    holdTimer = MINIMAP.holdInterval;
    steer(false);
  });
  frame.addEventListener('pointermove', (event: PointerEvent): void => {
    if (dragging === event.pointerId) lastPointer = { x: event.clientX, y: event.clientY };
  });
  const release = (event: PointerEvent): void => {
    if (dragging === event.pointerId) dragging = null;
  };
  frame.addEventListener('pointerup', release);
  frame.addEventListener('pointercancel', release);
  frame.addEventListener('contextmenu', (event: MouseEvent): void => event.preventDefault());

  const paint = (target: Surface, matrix: MapMatrix, unit: number, edgeArrows: boolean, pen: number): void => {
    fit(target);
    const context: CanvasRenderingContext2D = target.context;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, target.canvas.width, target.canvas.height);
    context.setTransform(target.ratio, 0, 0, target.ratio, 0, 0);
    context.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(layer.canvas, 0, 0, layer.width, layer.height);
    layer.trace(context, matrix, target.width, target.height, pen);
    context.setTransform(target.ratio, 0, 0, target.ratio, 0, 0);
    drawMarks(context, matrix, world, { width: target.width, height: target.height, unit, edgeArrows, labels: !edgeArrows, characters: hooks.characters?.() ?? [], settle: settleName });
  };

  const drawCorner = (): void => {
    cornerMatrix = mapMatrix({ scale: zoom, squash: SQUASH, centreX: cornerSurface.width / 2, centreY: cornerSurface.height / 2, focusX: world.player.pos.x, focusZ: world.player.pos.z });
    paint(cornerSurface, cornerMatrix, 1, true, MINIMAP.cornerPen);
  };

  const seenFit = (width: number, height: number): MapFit | null => {
    if (seenDirty) {
      seenDirty = false;
      const cells = mapDiscovery(world);
      seen = cells === undefined ? null : seenBox(cells, exploreGrid(world.zone));
    }
    if (seen === null) return null;
    return fitBox(seen, { width, height, squash: SQUASH, top: height * room.top, bottom: height * room.bottom, side: width * room.side, minScale: room.minScale, maxScale: room.maxScale, keepMargin: room.keepMargin }, world.player.pos);
  };

  const glideFit = (target: MapFit | null, dt: number): MapFit | null => {
    if (target === null || mode !== 'overlay' || shownZone !== world.zone) {
      shownZone = world.zone;
      shownFit = mode === 'overlay' ? target : null;
      return target;
    }
    shownFit = easeFit(shownFit, target, 1 - Math.exp(-MINIMAP.zoomRate * dt));
    return shownFit;
  };

  const drawOverlay = (dt: number): void => {
    nameGlide.step(1 - Math.exp(-MINIMAP.zoomRate * dt));
    const width: number = overlaySurface.size.width;
    const height: number = overlaySurface.size.height;
    const view: MapFit = glideFit(seenFit(width, height), dt) ?? { scale: room.minScale, focusX: world.player.pos.x, focusZ: world.player.pos.z, centreX: width / 2, centreY: height / 2 };
    const matrix: MapMatrix = mapMatrix({ scale: view.scale, squash: SQUASH, centreX: view.centreX, centreY: view.centreY, focusX: view.focusX, focusZ: view.focusZ });
    paint(overlaySurface, matrix, hooks.touch ? MINIMAP.touchOverlayUnit : MINIMAP.overlayUnit, false, hooks.touch ? MINIMAP.touchOverlayPen : MINIMAP.overlayPen);
  };

  return {
    get mode(): MinimapMode {
      return mode;
    },
    close(): boolean {
      if (mode === 'corner') return false;
      setMode('corner');
      return true;
    },
    update(dt: number): void {
      if (!partShown(world, 'minimap')) {
        dragging = null;
        return;
      }
      if (layer.refresh(world)) seenDirty = true;
      setText(zoneName, world.zone.name, true);
      const levelText: string | null = zoneLevelText(world);
      if (levelText !== null) setText(zoneLevel, levelText, zoneLevel.classList.contains('visible'));
      zoneLevel.classList.toggle('visible', levelText !== null);
      const shapedText: string | null = shapedLine(world, world.zone.id);
      if (shapedText !== null) setText(shaped, shapedText, shaped.classList.contains('visible'));
      shaped.classList.toggle('visible', shapedText !== null);
      if ((shapedText ?? '') !== shapedShown && offsetQuests(root.querySelector<HTMLElement>(QUEST_OFFSET.reader), shapedText === null ? 0 : shaped.scrollHeight)) shapedShown = shapedText ?? '';
      zoom += (wantedZoom - zoom) * (1 - Math.exp(-MINIMAP.zoomRate * dt));
      settling = Math.max(0, settling - dt);
      if (dragging !== null) {
        holdTimer -= dt;
        if (holdTimer <= 0) {
          holdTimer = MINIMAP.holdInterval;
          steer(true);
        }
      }
      if (mode === 'corner' || settling > 0) drawCorner();
      if (mode === 'overlay' || settling > 0) drawOverlay(dt);
    },
  };
}
