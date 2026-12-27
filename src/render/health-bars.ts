import { Vector2 } from 'three';
import { piecesHolding } from '../../sim/world/count.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import type { IsoCamera } from './iso-camera.ts';
import type { TagSize, TagSizes } from './tag-sizes.ts';
import { browserTagMeasure, clientBox, createTagSizes } from './tag-sizes.ts';
import { floorUp } from './terrain-lift.ts';
import { NAME_PLATES, clearPlates, namePlateOf, plateWanted } from './name-plates.ts';
import type { NamePlate, PlateBox } from './name-plates.ts';
import type { PackRankDef } from '../../sim/content/rank-types.ts';

export const HEALTH_BARS = {
  width: 38,
  bossWidth: 60,
  height: 3,
  bossHeight: 4,
  pieceWidth: 64,
  pieceHeight: 6,
  lift: 0.45,
  fillRate: 16,
  trailRate: 3.2,
  trailHold: 0.32,
  fadeRate: 12,
  gone: 0.02,
  back: { rgb: '6, 8, 12', alpha: 0.6 },
  fill: { rgb: '108, 66, 62', alpha: 0.85 },
  trail: { rgb: '214, 200, 186', alpha: 0.26 },
  glow: 'rgba(150, 96, 88, 0.35)',
  pieceBack: { rgb: '6, 8, 12', alpha: 0.82 },
  pieceFill: { rgb: '226, 178, 88', alpha: 1 },
  pieceTrail: { rgb: '250, 236, 206', alpha: 0.5 },
  pieceGlow: 'rgba(232, 196, 106, 0.6)',
  glowBlur: 5,
  ends: 0.24,
  sampleFill: 0.6,
} as const;

const BAR_CANVAS = {
  widthStep: 256,
  heightStep: 128,
  sparePixels: 32,
  shadowMargin: 3 * Math.max(HEALTH_BARS.glowBlur, NAME_PLATES.shadowBlur),
  releaseAfter: 3,
  maxGradients: 64,
  maxSprites: 256,
  spriteAscent: 1.2,
  spriteDescent: 0.5,
  spritePadBlurs: 3,
} as const;

export interface BarTone {
  readonly rgb: string;
  readonly alpha: number;
}

export interface FadeStop {
  readonly at: number;
  readonly color: string;
}

export function endStops(tone: BarTone, ends: number): readonly FadeStop[] {
  const clear: string = `rgba(${tone.rgb}, 0)`;
  const full: string = `rgba(${tone.rgb}, ${tone.alpha})`;
  return [
    { at: 0, color: clear },
    { at: ends, color: full },
    { at: 1 - ends, color: full },
    { at: 1, color: clear },
  ];
}

interface BarStops {
  readonly back: readonly FadeStop[];
  readonly trail: readonly FadeStop[];
  readonly fill: readonly FadeStop[];
}

export type BarKind = 'plain' | 'boss' | 'piece';

interface BarLook {
  readonly width: number;
  readonly height: number;
  readonly stops: BarStops;
  readonly glow: string;
}

const STOPS: BarStops = {
  back: endStops(HEALTH_BARS.back, HEALTH_BARS.ends),
  trail: endStops(HEALTH_BARS.trail, HEALTH_BARS.ends),
  fill: endStops(HEALTH_BARS.fill, HEALTH_BARS.ends),
};

const PIECE_STOPS: BarStops = {
  back: endStops(HEALTH_BARS.pieceBack, HEALTH_BARS.ends),
  trail: endStops(HEALTH_BARS.pieceTrail, HEALTH_BARS.ends),
  fill: endStops(HEALTH_BARS.pieceFill, HEALTH_BARS.ends),
};

const LOOKS: Readonly<Record<BarKind, BarLook>> = {
  plain: { width: HEALTH_BARS.width, height: HEALTH_BARS.height, stops: STOPS, glow: HEALTH_BARS.glow },
  boss: { width: HEALTH_BARS.bossWidth, height: HEALTH_BARS.bossHeight, stops: STOPS, glow: HEALTH_BARS.glow },
  piece: { width: HEALTH_BARS.pieceWidth, height: HEALTH_BARS.pieceHeight, stops: PIECE_STOPS, glow: HEALTH_BARS.pieceGlow },
};

export function lookOf(kind: BarKind): BarLook {
  return LOOKS[kind];
}

export function holdingPieces(world: World): Set<number> {
  const held: Set<number> = new Set<number>();
  for (const monster of world.monsters) {
    if (monster.def.boss === null || !monster.alive) continue;
    for (const piece of piecesHolding(world, monster)) if (piece.alive) held.add(piece.id);
  }
  return held;
}

export function barKindOf(monster: Pick<MonsterState, 'id' | 'def'>, pieces: ReadonlySet<number>): BarKind {
  if (monster.def.boss !== null) return 'boss';
  return pieces.has(monster.id) ? 'piece' : 'plain';
}

interface BarState {
  fill: number;
  trail: number;
  hold: number;
  alpha: number;
  wanted: boolean;
  width: number;
  height: number;
  name: number;
}

type BarSize = Pick<BarState, 'width' | 'height' | 'fill' | 'trail'>;

export interface BarPaint {
  readonly state: BarSize;
  readonly left: number;
  readonly top: number;
  readonly box: PlateBox | null;
}

interface BarDraw extends BarPaint {
  readonly id: number;
  readonly state: BarState;
  readonly look: BarLook;
  readonly x: number;
  readonly plate: NamePlate | null;
}

export interface HealthBars {
  update(dt: number, world: World, heightOf: (actorId: number) => number): void;
}

function approach(current: number, target: number, dt: number, rate: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

export function plateOfMonster(monster: MonsterState, ranks: readonly PackRankDef[]): NamePlate | null {
  return namePlateOf({ name: monster.def.name, boss: monster.def.boss !== null, rank: monster.def.rank }, ranks);
}

export function plateShown(monster: MonsterState, world: World): boolean {
  return plateWanted({ alive: monster.alive, yielded: monster.yielded, aggro: monster.aggro, life: monster.life, maxLife: monster.maxLife, pos: monster.pos, hidden: monster.def.dormant !== null || monster.def.behaviour.type === 'ambush' }, world.player.pos);
}

function plateFont(plate: NamePlate): string {
  return plate.major ? NAME_PLATES.majorFont : NAME_PLATES.minorFont;
}

export interface PlateText {
  font: string;
  measureText(name: string): Pick<TextMetrics, 'width'>;
}

export interface PlateWidths {
  readonly reset: () => void;
  width(target: PlateText, plate: NamePlate): number;
}

export function createPlateWidths(): PlateWidths {
  const major: Map<string, number> = new Map<string, number>();
  const minor: Map<string, number> = new Map<string, number>();
  return {
    reset: (): void => {
      major.clear();
      minor.clear();
    },
    width(target: PlateText, plate: NamePlate): number {
      const widths: Map<string, number> = plate.major ? major : minor;
      const known: number | undefined = widths.get(plate.name);
      if (known !== undefined) return known;
      target.font = plateFont(plate);
      const width: number = target.measureText(plate.name).width;
      widths.set(plate.name, width);
      return width;
    },
  };
}

function plateBox(width: number, id: number, x: number, top: number, plate: NamePlate): PlateBox {
  const height: number = plate.major ? NAME_PLATES.majorHeight : NAME_PLATES.minorHeight;
  return { id, major: plate.major, x, y: top - NAME_PLATES.gap - height / 2, width, height };
}

export interface PlatePaintContext extends PlateText {
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  shadowColor: string;
  shadowBlur: number;
  fillStyle: string | CanvasGradient | CanvasPattern;
  fillText(text: string, x: number, y: number): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
}

export interface PlateBlitContext<S = CanvasImageSource> extends PlateText {
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  shadowColor: string;
  shadowBlur: number;
  fillStyle: string | CanvasGradient | CanvasPattern;
  fillText(text: string, x: number, y: number): void;
  drawImage(image: S, dx: number, dy: number, dw: number, dh: number): void;
}

export interface SpriteSurface<S = CanvasImageSource> {
  width: number;
  height: number;
  readonly source: S;
  getContext(): PlatePaintContext | null;
}

function browserSpriteSurface(): SpriteSurface {
  const offscreen: HTMLCanvasElement = document.createElement('canvas');
  return {
    get width(): number {
      return offscreen.width;
    },
    set width(value: number) {
      offscreen.width = value;
    },
    get height(): number {
      return offscreen.height;
    },
    set height(value: number) {
      offscreen.height = value;
    },
    source: offscreen,
    getContext: (): PlatePaintContext | null => offscreen.getContext('2d'),
  };
}

function drawName(target: Pick<PlatePaintContext, 'font' | 'textAlign' | 'textBaseline' | 'shadowColor' | 'shadowBlur' | 'fillStyle' | 'fillText'>, plate: NamePlate, x: number, y: number): void {
  target.font = plateFont(plate);
  target.textAlign = 'center';
  target.textBaseline = 'alphabetic';
  target.shadowColor = NAME_PLATES.shadow;
  target.shadowBlur = NAME_PLATES.shadowBlur;
  target.fillStyle = plate.color;
  target.fillText(plate.name, x, y);
  target.shadowBlur = 0;
}

export interface PlateSprite<S = CanvasImageSource> {
  readonly source: S;
  readonly originX: number;
  readonly originY: number;
  readonly cssWidth: number;
  readonly cssHeight: number;
}

export interface PlateSprites<S = CanvasImageSource> {
  readonly reset: () => void;
  draw(target: PlateBlitContext<S>, plate: NamePlate, x: number, y: number, scale: number, widths: PlateWidths): boolean;
  readonly size: number;
}

export function createPlateSprites<S = CanvasImageSource>(makeSurface: () => SpriteSurface<S>): PlateSprites<S> {
  const cached: Map<string, PlateSprite<S>> = new Map<string, PlateSprite<S>>();
  let spriteScale: number = 0;
  const reset = (): void => {
    cached.clear();
    spriteScale = 0;
  };
  const renderSprite = (plate: NamePlate, scale: number, textWidth: number): PlateSprite<S> | null => {
    const pad: number = Math.ceil(NAME_PLATES.shadowBlur * BAR_CANVAS.spritePadBlurs);
    const height: number = plate.major ? NAME_PLATES.majorHeight : NAME_PLATES.minorHeight;
    const ascent: number = Math.ceil(height * BAR_CANVAS.spriteAscent);
    const descent: number = Math.ceil(height * BAR_CANVAS.spriteDescent);
    const cssWidth: number = Math.ceil(textWidth) + pad * 2;
    const cssHeight: number = ascent + descent + pad * 2;
    const surface: SpriteSurface<S> = makeSurface();
    surface.width = Math.max(1, Math.ceil(cssWidth * scale));
    surface.height = Math.max(1, Math.ceil(cssHeight * scale));
    const offContext: PlatePaintContext | null = surface.getContext();
    if (offContext === null) return null;
    offContext.setTransform(scale, 0, 0, scale, 0, 0);
    const originX: number = cssWidth / 2;
    const originY: number = pad + ascent;
    drawName(offContext, plate, originX, originY);
    return { source: surface.source, originX, originY, cssWidth, cssHeight };
  };
  return {
    reset,
    get size(): number {
      return cached.size;
    },
    draw(target: PlateBlitContext<S>, plate: NamePlate, x: number, y: number, scale: number, widths: PlateWidths): boolean {
      if (spriteScale !== scale) {
        cached.clear();
        spriteScale = scale;
      }
      const key: string = `${plate.major ? 'M' : 'm'}|${plate.color}|${plate.name}`;
      let sprite: PlateSprite<S> | undefined = cached.get(key);
      if (sprite === undefined) {
        if (cached.size >= BAR_CANVAS.maxSprites) cached.clear();
        const built: PlateSprite<S> | null = renderSprite(plate, scale, widths.width(target, plate));
        if (built === null) {
          drawName(target, plate, x, y);
          return false;
        }
        sprite = built;
        cached.set(key, sprite);
      }
      target.drawImage(sprite.source, x - sprite.originX, y - sprite.originY, sprite.cssWidth, sprite.cssHeight);
      return true;
    },
  };
}

export function barWanted(monster: Pick<MonsterState, 'alive' | 'life' | 'maxLife'>, kind: BarKind = 'plain'): boolean {
  return monster.alive && (monster.life < monster.maxLife || kind === 'piece');
}

export interface BarFillContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  shadowColor: string;
  shadowBlur: number;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): CanvasGradient;
  fillRect(x: number, y: number, w: number, h: number): void;
  translate(x: number, y: number): void;
}

const barGradients: WeakMap<BarFillContext, WeakMap<readonly FadeStop[], Map<number, CanvasGradient>>> = new WeakMap<BarFillContext, WeakMap<readonly FadeStop[], Map<number, CanvasGradient>>>();

function cachedGradient(target: BarFillContext, stops: readonly FadeStop[], full: number): CanvasGradient {
  let byStops: WeakMap<readonly FadeStop[], Map<number, CanvasGradient>> | undefined = barGradients.get(target);
  if (byStops === undefined) {
    byStops = new WeakMap<readonly FadeStop[], Map<number, CanvasGradient>>();
    barGradients.set(target, byStops);
  }
  let byWidth: Map<number, CanvasGradient> | undefined = byStops.get(stops);
  if (byWidth === undefined) {
    byWidth = new Map<number, CanvasGradient>();
    byStops.set(stops, byWidth);
  }
  const existing: CanvasGradient | undefined = byWidth.get(full);
  if (existing !== undefined) {
    byWidth.delete(full);
    byWidth.set(full, existing);
    return existing;
  }
  const shade: CanvasGradient = target.createLinearGradient(0, 0, full, 0);
  for (const stop of stops) shade.addColorStop(stop.at, stop.color);
  if (byWidth.size >= BAR_CANVAS.maxGradients) {
    const oldest: number | undefined = byWidth.keys().next().value;
    if (oldest !== undefined) byWidth.delete(oldest);
  }
  byWidth.set(full, shade);
  return shade;
}

function layer(target: BarFillContext, stops: readonly FadeStop[], full: number, span: number, barHeight: number): void {
  target.fillStyle = cachedGradient(target, stops, full);
  target.fillRect(0, 0, span, barHeight);
}

export function drawBar(target: BarFillContext, look: BarLook, left: number, top: number, size: BarSize): void {
  target.translate(left, top);
  layer(target, look.stops.back, size.width, size.width, size.height);
  layer(target, look.stops.trail, size.width, size.width * size.trail, size.height);
  target.shadowColor = look.glow;
  target.shadowBlur = HEALTH_BARS.glowBlur;
  layer(target, look.stops.fill, size.width, size.width * size.fill, size.height);
  target.shadowBlur = 0;
  target.translate(-left, -top);
}

export function drawSampleBar(target: CanvasRenderingContext2D, name: string, left: number, top: number): void {
  const look: BarLook = lookOf('boss');
  drawBar(target, look, left, top, { width: look.width, height: look.height, fill: HEALTH_BARS.sampleFill, trail: 1 });
  drawName(target, { name, color: NAME_PLATES.bossColor, major: true }, left + look.width / 2, top - NAME_PLATES.gap);
}

export function canvasVisibility(drawn: boolean): string {
  return drawn ? '' : 'hidden';
}

export interface BarCanvasFrame extends TagSize {
  readonly left: number;
  readonly top: number;
  readonly scale: number;
}

function canvasSpan(span: number, step: number, limit: number, held: number): number {
  return Math.min(limit, Math.max(held, Math.ceil((span + BAR_CANVAS.sparePixels) / step) * step));
}

function canvasOrigin(start: number, end: number, span: number, limit: number, held: number): number {
  if (held <= start && held + span >= end && held + span <= limit) return held;
  return Math.max(0, Math.min(limit - span, Math.floor((start + end - span) / 2)));
}

interface BarBounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

function barBounds({ state, box, left, top }: BarPaint, scale: number): BarBounds {
  const margin: number = Math.ceil(BAR_CANVAS.shadowMargin * Math.max(1, scale));
  const end: number = left + state.width * Math.max(1, state.fill, state.trail);
  return {
    left: Math.floor((box === null ? left : Math.min(left, box.x - box.width / 2)) * scale) - margin,
    right: Math.ceil((box === null ? end : Math.max(end, box.x + box.width / 2)) * scale) + margin,
    top: Math.floor((box === null ? top : Math.min(top, box.y - box.height / 2)) * scale) - margin,
    bottom: Math.ceil((top + state.height) * scale) + margin,
  };
}

export function barCanvasFrame(draws: readonly BarPaint[], view: TagSize, scale: number, previous: BarCanvasFrame | null): BarCanvasFrame | null {
  if (draws.length === 0 || view.width <= 0 || view.height <= 0) return null;
  const fullWidth: number = Math.ceil(view.width * scale);
  const fullHeight: number = Math.ceil(view.height * scale);
  let left: number = fullWidth;
  let top: number = fullHeight;
  let right: number = 0;
  let bottom: number = 0;
  for (const draw of draws) {
    const { left: x0, right: x1, top: y0, bottom: y1 } = barBounds(draw, scale);
    if (x0 >= fullWidth || x1 <= 0 || y0 >= fullHeight || y1 <= 0) continue;
    left = Math.min(left, Math.max(0, x0));
    top = Math.min(top, Math.max(0, y0));
    right = Math.max(right, Math.min(fullWidth, x1));
    bottom = Math.max(bottom, Math.min(fullHeight, y1));
  }
  if (left >= right || top >= bottom) return null;
  const held: BarCanvasFrame | null = previous?.scale === scale ? previous : null;
  const width: number = canvasSpan(right - left, BAR_CANVAS.widthStep, fullWidth, held?.width ?? 0);
  const height: number = canvasSpan(bottom - top, BAR_CANVAS.heightStep, fullHeight, held?.height ?? 0);
  return {
    left: canvasOrigin(left, right, width, fullWidth, held?.left ?? 0),
    top: canvasOrigin(top, bottom, height, fullHeight, held?.top ?? 0),
    width, height, scale,
  };
}

export function barInFrame(draw: BarPaint, frame: BarCanvasFrame): boolean {
  const bounds: BarBounds = barBounds(draw, frame.scale);
  return bounds.right > frame.left && bounds.left < frame.left + frame.width && bounds.bottom > frame.top && bounds.top < frame.top + frame.height;
}

export function createHealthBars(root: HTMLElement, camera: IsoCamera): HealthBars {
  const canvas: HTMLCanvasElement = document.createElement('canvas');
  canvas.className = 'health-canvas';
  root.prepend(canvas);
  const rootSize: TagSizes<HTMLElement> = createTagSizes(browserTagMeasure(clientBox));
  const context: CanvasRenderingContext2D | null = canvas.getContext('2d');
  const states: Map<number, BarState> = new Map<number, BarState>();
  const seen: Set<number> = new Set<number>();
  const widths: PlateWidths = createPlateWidths();
  const sprites: PlateSprites = createPlateSprites(browserSpriteSurface);
  const resetPlates = (): void => {
    widths.reset();
    sprites.reset();
  };
  document.fonts.addEventListener('loadingdone', resetPlates);
  document.fonts.addEventListener('loadingerror', resetPlates);
  let measuredZone: World['zone'] | null = null;
  let measuredScale: number = 0;
  let shown: boolean = true;
  const point: Vector2 = new Vector2();
  let frame: BarCanvasFrame | null = null;
  let idle: number = 0;

  const fit = (target: CanvasRenderingContext2D, draws: readonly BarDraw[], dt: number): BarCanvasFrame | null => {
    const next: BarCanvasFrame | null = barCanvasFrame(draws, rootSize.size(root), window.devicePixelRatio, frame);
    if (next === null) {
      idle += dt;
      if (frame !== null && idle >= BAR_CANVAS.releaseAfter) {
        canvas.width = 1;
        canvas.height = 1;
        frame = null;
      }
      return null;
    }
    idle = 0;
    const { width, height, scale, left, top } = next;
    if (frame?.width !== width || frame.height !== height) {
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
    } else {
      target.resetTransform();
      target.clearRect(0, 0, width, height);
    }
    if (frame?.width !== width || frame.height !== height || frame.scale !== scale) {
      canvas.style.width = `${width / scale}px`;
      canvas.style.height = `${height / scale}px`;
    }
    if (frame?.left !== left || frame.top !== top || frame.scale !== scale) {
      canvas.style.transform = `translate(${left / scale}px, ${top / scale}px)`;
    }
    target.setTransform(scale, 0, 0, scale, -left, -top);
    frame = next;
    return next;
  };

  return {
    update(dt: number, world: World, heightOf: (actorId: number) => number): void {
      if (context === null) return;
      if (measuredZone !== world.zone || measuredScale !== window.devicePixelRatio || document.fonts.status === 'loading') {
        resetPlates();
        measuredZone = world.zone;
        measuredScale = window.devicePixelRatio;
      }
      seen.clear();
      const pieces: Set<number> = holdingPieces(world);
      const ranks: readonly PackRankDef[] = world.content.packRanks.ranks;
      const draws: BarDraw[] = [];
      const boxes: PlateBox[] = [];
      for (const monster of world.monsters) {
        const kind: BarKind = barKindOf(monster, pieces);
        const plate: NamePlate | null = plateOfMonster(monster, ranks);
        const wanted: boolean = barWanted(monster, kind) || (plate !== null && plateShown(monster, world));
        let state: BarState | undefined = states.get(monster.id);
        if (state === undefined) {
          if (!wanted) continue;
          state = { fill: 1, trail: 1, hold: 0, alpha: 0, wanted, width: lookOf(kind).width, height: lookOf(kind).height, name: 0 };
          states.set(monster.id, state);
        }
        seen.add(monster.id);
        const ratio: number = Math.max(0, monster.life / monster.maxLife);
        if (wanted) {
          if (ratio < state.fill - 0.001) state.hold = HEALTH_BARS.trailHold;
          if (ratio > state.trail) state.trail = ratio;
          state.wanted = true;
        } else {
          state.wanted = false;
        }
        state.fill = approach(state.fill, ratio, dt, HEALTH_BARS.fillRate);
        state.hold = Math.max(0, state.hold - dt);
        if (state.hold === 0) state.trail = approach(state.trail, ratio, dt, HEALTH_BARS.trailRate);
        state.alpha = approach(state.alpha, state.wanted ? 1 : 0, dt, plate === null ? HEALTH_BARS.fadeRate : NAME_PLATES.fadeRate);
        if (state.alpha < HEALTH_BARS.gone && !state.wanted) {
          states.delete(monster.id);
          continue;
        }
        camera.project(monster.pos.x, floorUp(monster.pos.x, heightOf(monster.id) + HEALTH_BARS.lift, monster.pos.z), monster.pos.z, point);
        const look: BarLook = lookOf(kind);
        const plateWidth: number = plate === null ? 0 : plate.major ? NAME_PLATES.majorWidth : NAME_PLATES.minorWidth;
        state.width = approach(state.width, Math.max(look.width, plateWidth), dt, HEALTH_BARS.fillRate);
        state.height = approach(state.height, look.height, dt, HEALTH_BARS.fillRate);
        const top: number = point.y - state.height / 2;
        const box: PlateBox | null = plate === null ? null : plateBox(widths.width(context, plate), monster.id, point.x, top, plate);
        if (box !== null) boxes.push(box);
        draws.push({ id: monster.id, state, look, left: point.x - state.width / 2, top, x: point.x, plate, box });
      }
      const clear: ReadonlySet<number> = clearPlates(boxes);
      const painted: BarCanvasFrame | null = fit(context, draws, dt);
      for (const draw of draws) {
        const { state, look, left, top } = draw;
        state.name = approach(state.name, clear.has(draw.id) ? 1 : 0, dt, NAME_PLATES.fadeRate);
        if (painted === null || !barInFrame(draw, painted)) continue;
        context.globalAlpha = state.alpha;
        drawBar(context, look, left, top, state);
        if (draw.plate === null || state.name < HEALTH_BARS.gone) continue;
        context.globalAlpha = state.alpha * state.name;
        sprites.draw(context, draw.plate, draw.x, top - NAME_PLATES.gap, painted.scale, widths);
      }
      for (const id of states.keys()) {
        if (!seen.has(id)) states.delete(id);
      }
      context.globalAlpha = 1;
      const drawn: boolean = painted !== null;
      if (drawn === shown) return;
      shown = drawn;
      canvas.style.visibility = canvasVisibility(drawn);
    },
  };
}
