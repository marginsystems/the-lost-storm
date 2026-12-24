import { drawSampleBar } from '../render/health-bars.ts';
import { layBlowSamples } from './boss-blow.ts';
import { el, label } from './dom.ts';
import { HUD_GATE } from './hud-gate.ts';
import type { FadeTray } from './paint-fades.ts';
import { layFades } from './paint-fades.ts';
import { layLine } from './paint-line.ts';
import { layBusySwatches, layCurvedSwatches, layFlatSwatches, laySoftSwatch } from './paint-swatches.ts';

export const PAINT_REHEARSAL = {
  gather: 2,
  settle: 3,
  hold: 2,
  turns: 4,
  calm: { frameMs: 60, mostMs: 4000 },
  meter: { '--tw-show': '1', '--tw-fuse': '0.6', '--tw-over': '0.5', '--tw-heat': '0.5' },
  life: 'scaleX(0.6)',
  word: 'Storm 128',
  heading: 'WARDEN MW',
  bars: { width: 220, height: 160, places: [{ left: 60, top: 40, strength: 1 }, { left: 60.3, top: 70.3, strength: 1 }, { left: 60.3, top: 100.3, strength: 0.5 }] },
  glow: { steps: 16, least: 0.05, growth: 1.45, spread: 6, shifts: ['0px', '0.2px', '0.4px'] },
  fineGlow: { steps: 14, least: 0.18, growth: 1.18 },
  bolt: '20,10 60,50 50,70 90,120',
  sweep: '200deg',
  panels: ['.inventory-panel'],
  scaled: { from: 40, to: 96, nudge: 0.3 },
} as const;

type CardLook = 'plain' | 'worn';

interface FightState {
  readonly selector: string;
  readonly classes: readonly string[];
}

const FIGHT_STATES: readonly FightState[] = [
  { selector: '.slot', classes: ['press', 'cooling'] },
  { selector: '.hud-globe', classes: ['hit', 'mending', 'low', 'restoring'] },
  { selector: '.flask-vessel', classes: ['fv-upgrade'] },
];

export const REHEARSAL_FRAMES: number = PAINT_REHEARSAL.gather + PAINT_REHEARSAL.settle + (PAINT_REHEARSAL.turns + 1) * PAINT_REHEARSAL.hold - 1;

export interface FrameTicks {
  next(): Promise<void>;
  now(): number;
}

export type RehearsalTally = (done: number, total: number) => void;

export interface PaintRehearsal {
  step(): void;
  clear(): void;
  run(ticks: FrameTicks, tally?: RehearsalTally): Promise<void>;
}

export interface PaintStage {
  raise(): void;
  spread(): void;
  stir(turn: number): void;
  strike(): void;
}

interface Patience {
  left: number;
}

async function smoothFrame(ticks: FrameTicks, patience: Patience): Promise<void> {
  const from: number = ticks.now();
  await ticks.next();
  const length: number = ticks.now() - from;
  if (length <= PAINT_REHEARSAL.calm.frameMs || patience.left <= 0) return;
  patience.left -= length;
  await smoothFrame(ticks, patience);
}

export function createPaintRehearsal(stage: PaintStage): PaintRehearsal {
  let shown: number = 0;
  let done: boolean = false;
  let running: boolean = false;
  const strike = (): void => {
    if (shown === 0 || done) return;
    done = true;
    stage.strike();
  };
  const stirAt = (since: number): void => {
    if (since > 0 && since % PAINT_REHEARSAL.hold === 0) stage.stir(since / PAINT_REHEARSAL.hold);
  };
  const step = (): void => {
    if (done) return;
    if (shown === 0) stage.raise();
    shown += 1;
    if (shown === PAINT_REHEARSAL.gather + 1) stage.spread();
    if (shown > REHEARSAL_FRAMES) strike();
    else stirAt(shown - PAINT_REHEARSAL.gather - PAINT_REHEARSAL.settle);
  };
  const play = async (ticks: FrameTicks, patience: Patience, tally: RehearsalTally | undefined): Promise<void> => {
    step();
    if (done) return;
    await smoothFrame(ticks, patience);
    tally?.(shown, REHEARSAL_FRAMES);
    await play(ticks, patience, tally);
  };
  return {
    step(): void {
      if (!running) step();
    },
    clear(): void {
      if (!running) strike();
    },
    async run(ticks: FrameTicks, tally?: RehearsalTally): Promise<void> {
      if (done || running) return;
      running = true;
      try {
        await play(ticks, { left: PAINT_REHEARSAL.calm.mostMs }, tally);
      } finally {
        strike();
        running = false;
      }
    },
  };
}

function layTarget(stage: HTMLElement): void {
  const target: HTMLDivElement = el('div', 'hud-target visible', stage);
  const head: HTMLDivElement = el('div', 'target-head', target);
  label('target-name', PAINT_REHEARSAL.word, head);
  label('target-hit', PAINT_REHEARSAL.word, head);
  const track: HTMLDivElement = el('div', 'target-track', target);
  el('div', 'target-chip', track).style.transform = PAINT_REHEARSAL.life;
  el('div', 'target-fill', track).style.transform = PAINT_REHEARSAL.life;
}

function layBoss(stage: HTMLElement): void {
  const boss: HTMLDivElement = el('div', 'hud-boss in-descent visible', stage);
  label('boss-name', PAINT_REHEARSAL.word, boss);
  const track: HTMLDivElement = el('div', 'boss-track', boss);
  el('div', 'boss-chip', track).style.transform = PAINT_REHEARSAL.life;
  el('div', 'boss-fill', track).style.transform = PAINT_REHEARSAL.life;
  const meter: HTMLDivElement = el('div', 'boss-stagger', boss);
  label('stagger-label', PAINT_REHEARSAL.word, meter);
  el('div', 'stagger-charge', el('div', 'stagger-rail', meter)).style.transform = PAINT_REHEARSAL.life;
  layBlowSamples(boss, PAINT_REHEARSAL.word, PAINT_REHEARSAL.life);
}

function layDescent(stage: HTMLElement): void {
  for (const state of ['', ' warden']) {
    const status: HTMLDivElement = el('div', `hud-descent visible${state}`, stage);
    for (const part of ['descent-head', 'descent-clock']) label(part, PAINT_REHEARSAL.word, status);
    el('div', 'descent-fill', el('div', 'descent-track', status)).style.transform = PAINT_REHEARSAL.life;
    label('descent-sub', PAINT_REHEARSAL.word, status);
  }
}

function layMeter(stage: HTMLElement): void {
  const meter: HTMLDivElement = el('div', 'hud-tailwind shown', stage);
  for (const [name, value] of Object.entries(PAINT_REHEARSAL.meter)) meter.style.setProperty(name, value);
  const head: HTMLDivElement = el('div', 'tw-head', meter);
  label('tw-count', PAINT_REHEARSAL.word, head);
  label('tw-name', PAINT_REHEARSAL.word, head);
  el('div', 'tw-fill', el('div', 'tw-fuse', meter));
}

function layNotes(stage: HTMLElement): void {
  label('xp-rise-text', PAINT_REHEARSAL.word, el('div', 'xp-rise in', stage));
  const layer: HTMLDivElement = el('div', 'hud-banners', stage);
  for (const tone of ['surge', 'level', 'zone']) {
    for (const way of ['in', 'out']) label('banner-title', PAINT_REHEARSAL.heading, el('div', `banner ${tone} ${way}`, layer));
  }
}

function layLoot(stage: HTMLElement): void {
  for (const look of [' plain', ' fine', ' great', ' mighty', ' great wanted', ' mighty aimed', ' find aimed', ' great picking', ' plain away']) {
    const tag: HTMLDivElement = el('div', `loot-label${look}`, stage);
    el('span', '', tag).textContent = PAINT_REHEARSAL.word;
    el('i', 'loot-arrow', tag);
  }
}

function layBars(stage: HTMLElement): void {
  const { width, height, places } = PAINT_REHEARSAL.bars;
  const canvas: HTMLCanvasElement = el('canvas', 'health-canvas', stage);
  canvas.width = width * window.devicePixelRatio;
  canvas.height = height * window.devicePixelRatio;
  const pen: CanvasRenderingContext2D | null = canvas.getContext('2d');
  if (pen === null) return;
  pen.scale(window.devicePixelRatio, window.devicePixelRatio);
  for (const { left, top, strength } of places) {
    pen.globalAlpha = strength;
    drawSampleBar(pen, PAINT_REHEARSAL.word, left, top);
  }
}

function copyOf(found: Element | null): HTMLElement | null {
  const copy: Node | undefined = found?.cloneNode(true);
  return copy instanceof HTMLElement ? copy : null;
}

interface GlowSteps {
  readonly steps: number;
  readonly least: number;
  readonly growth: number;
}

export function glowSizes({ steps, least, growth }: GlowSteps = PAINT_REHEARSAL.glow): readonly number[] {
  return Array.from({ length: steps }, (_: unknown, at: number): number => least * growth ** at);
}

function layGlow(row: HTMLElement, size: number, shift: string): void {
  const slot: HTMLDivElement = el('div', 'slot ready', row);
  slot.style.setProperty('--rehearsal-glow', `${size.toFixed(2)}px`);
  slot.style.setProperty('--rehearsal-spread', `${(size / PAINT_REHEARSAL.glow.spread).toFixed(2)}px`);
  slot.style.translate = `${shift} ${shift}`;
}

function layGlows(stage: HTMLElement): void {
  const row: HTMLDivElement = el('div', 'hud-cluster rehearsal-glows', stage);
  for (const size of glowSizes(PAINT_REHEARSAL.fineGlow)) layGlow(row, size, '0px');
  for (const shift of PAINT_REHEARSAL.glow.shifts) for (const size of glowSizes()) layGlow(row, size, shift);
}

function layCover(stage: HTMLElement): void {
  const group: HTMLDivElement = el('div', 'rehearsal-fading', stage);
  for (const fill of ['chip', 'fill']) el('div', `rehearsal-fading-${fill}`, group);
}

function layCluster(stage: HTMLElement, root: HTMLElement): void {
  const cluster: HTMLElement | null = copyOf(root.querySelector('.hud-cluster'));
  if (cluster === null) return;
  for (const part of cluster.querySelectorAll(`[${HUD_GATE.partAttribute}]`)) part.removeAttribute(HUD_GATE.partAttribute);
  cluster.removeAttribute(HUD_GATE.partAttribute);
  for (const { selector, classes } of FIGHT_STATES) {
    for (const element of cluster.querySelectorAll(selector)) element.classList.add(...classes);
  }
  for (const bolt of cluster.querySelectorAll<HTMLElement>('.globe-bolt')) {
    for (const line of bolt.querySelectorAll('polyline')) line.setAttribute('points', PAINT_REHEARSAL.bolt);
    bolt.style.setProperty('--bolt-strength', '1');
    bolt.dataset['flash'] = 'first';
  }
  for (const sweep of cluster.querySelectorAll<HTMLElement>('.slot-cd')) sweep.style.setProperty('--cd', PAINT_REHEARSAL.sweep);
  stage.append(cluster);
}

function layScaled(stage: HTMLElement): void {
  const { from, to, nudge } = PAINT_REHEARSAL.scaled;
  const picture: HTMLCanvasElement = el('canvas', '', null);
  picture.width = from;
  picture.height = from;
  picture.getContext('2d')?.fillRect(0, 0, from / 2, from / 2);
  const canvas: HTMLCanvasElement = el('canvas', 'rehearsal-scaled', stage);
  canvas.width = to;
  canvas.height = to;
  const pen: CanvasRenderingContext2D | null = canvas.getContext('2d');
  if (pen === null) return;
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(picture, 0, 0, to, to);
  pen.drawImage(picture, nudge, nudge, to - 2 * nudge, to - 2 * nudge);
}

function layTips(tips: readonly HTMLElement[], samples: HTMLElement, cards: CardLook): void {
  for (const [at, tip] of tips.entries()) {
    if (cards === 'worn' && at % 2 === 0) tip.firstElementChild?.classList.add('tip-equipped');
    el('div', cards === 'worn' ? 'hud-tooltip cards visible' : 'hud-tooltip visible', samples).append(tip);
  }
}

function laySamples(root: HTMLElement, tips: readonly HTMLElement[], samples: HTMLElement, cards: CardLook): void {
  layCluster(samples, root);
  layDescent(samples);
  layTarget(samples);
  layBoss(samples);
  layMeter(samples);
  layNotes(samples);
  layLoot(samples);
  layTips(tips, samples, cards);
}

function layPanels(root: HTMLElement, stage: HTMLElement): void {
  for (const selector of PAINT_REHEARSAL.panels) {
    const panel: HTMLElement | null = copyOf(root.querySelector(selector));
    if (panel === null) continue;
    panel.classList.add('open', 'rehearsal-panel');
    stage.append(panel);
  }
}

export function createPaintStage(root: HTMLElement, tips: () => readonly HTMLElement[]): PaintStage {
  let stage: HTMLElement | null = null;
  let cover: HTMLElement | null = null;
  let line: HTMLElement | null = null;
  let fades: FadeTray | null = null;
  return {
    raise(): void {
      const next: HTMLElement = el('div', `${root.className} paint-rehearsal`, null);
      next.style.cssText = root.style.cssText;
      next.setAttribute('aria-hidden', 'true');
      const flat: HTMLElement = el('div', 'rehearsal-sheet flat', next);
      laySamples(root, tips(), flat, 'plain');
      layGlows(flat);
      el('div', 'rehearsal-wash', flat);
      layFlatSwatches(flat);
      layCurvedSwatches(el('div', 'rehearsal-sheet', next));
      root.after(next);
      stage = next;
    },
    spread(): void {
      if (stage === null) return;
      const next: HTMLElement = stage;
      laySamples(root, tips(), el('div', 'rehearsal-samples', next), 'worn');
      layBars(next);
      layScaled(next);
      layBusySwatches(next);
      laySoftSwatch(next);
      layPanels(root, next);
      const over: HTMLElement = el('div', 'paint-rehearsal-over', root.parentElement);
      over.setAttribute('aria-hidden', 'true');
      layCover(over);
      fades = layFades(over);
      cover = over;
      line = layLine(root.parentElement);
    },
    stir(turn: number): void {
      if (stage !== null) stage.dataset['stir'] = String(turn);
      fades?.roll(turn);
    },
    strike(): void {
      stage?.remove();
      cover?.remove();
      line?.remove();
      stage = null;
      cover = null;
      line = null;
      fades = null;
    },
  };
}
