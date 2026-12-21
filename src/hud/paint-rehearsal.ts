import { drawSampleBar } from '../render/health-bars.ts';
import { el, label } from './dom.ts';
import { HUD_GATE } from './hud-gate.ts';

export const PAINT_REHEARSAL = {
  frames: 4,
  calm: { frames: 4, frameMs: 40, mostMs: 3000 },
  meter: { '--tw-show': '1', '--tw-fuse': '0.6', '--tw-over': '0.5', '--tw-heat': '0.5' },
  life: 'scaleX(0.6)',
  word: 'Storm 128',
  bars: { width: 220, height: 80, left: 60, top: 40 },
  glow: { steps: 16, least: 0.05, growth: 1.45, spread: 6, shifts: ['0px', '0.2px', '0.4px'] },
  bolt: '20,10 60,50 50,70 90,120',
} as const;

interface FightState {
  readonly selector: string;
  readonly classes: readonly string[];
}

const FIGHT_STATES: readonly FightState[] = [
  { selector: '.slot:not(.empty)', classes: ['press', 'cooling'] },
  { selector: '.hud-globe', classes: ['hit', 'mending', 'low', 'restoring'] },
  { selector: '.flask-vessel', classes: ['fv-upgrade'] },
];

type SampleManner = 'moving' | 'still';

const SAMPLE_MANNERS: readonly SampleManner[] = ['moving', 'still'];

export interface FrameTicks {
  next(): Promise<void>;
  now(): number;
}

export interface PaintRehearsal {
  step(): void;
  clear(): void;
  run(ticks: FrameTicks): Promise<void>;
}

export interface PaintStage {
  raise(): void;
  strike(): void;
}

async function calm(ticks: FrameTicks, until: number, smooth: number): Promise<void> {
  const from: number = ticks.now();
  if (smooth >= PAINT_REHEARSAL.calm.frames || from >= until) return;
  await ticks.next();
  await calm(ticks, until, ticks.now() - from <= PAINT_REHEARSAL.calm.frameMs ? smooth + 1 : 0);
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
  const step = (): void => {
    if (done) return;
    if (shown === 0) stage.raise();
    shown += 1;
    if (shown > PAINT_REHEARSAL.frames) strike();
  };
  const play = async (ticks: FrameTicks): Promise<void> => {
    step();
    if (done) return;
    await ticks.next();
    await play(ticks);
  };
  return {
    step(): void {
      if (!running) step();
    },
    clear(): void {
      if (!running) strike();
    },
    async run(ticks: FrameTicks): Promise<void> {
      if (done || running) return;
      running = true;
      try {
        await play(ticks);
        await calm(ticks, ticks.now() + PAINT_REHEARSAL.calm.mostMs, 0);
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
  for (const tone of ['surge', 'level', 'zone']) label('banner-title', PAINT_REHEARSAL.word, el('div', `banner ${tone} in`, layer));
}

function layLoot(stage: HTMLElement): void {
  for (const look of ['', ' wanted', ' aimed', ' find aimed', ' picking', ' away']) {
    const tag: HTMLDivElement = el('div', `loot-label${look}`, stage);
    el('span', '', tag).textContent = PAINT_REHEARSAL.word;
    el('i', 'loot-arrow', tag);
  }
}

function layBars(stage: HTMLElement): void {
  const { width, height, left, top } = PAINT_REHEARSAL.bars;
  const canvas: HTMLCanvasElement = el('canvas', 'health-canvas', stage);
  canvas.width = width * window.devicePixelRatio;
  canvas.height = height * window.devicePixelRatio;
  const pen: CanvasRenderingContext2D | null = canvas.getContext('2d');
  if (pen === null) return;
  pen.scale(window.devicePixelRatio, window.devicePixelRatio);
  drawSampleBar(pen, PAINT_REHEARSAL.word, left, top);
}

function copyOf(found: Element | null): HTMLElement | null {
  const copy: Node | undefined = found?.cloneNode(true);
  return copy instanceof HTMLElement ? copy : null;
}

export function glowSizes(): readonly number[] {
  const { steps, least, growth } = PAINT_REHEARSAL.glow;
  return Array.from({ length: steps }, (_: unknown, at: number): number => least * growth ** at);
}

function layGlows(stage: HTMLElement): void {
  const { shifts, spread } = PAINT_REHEARSAL.glow;
  const row: HTMLDivElement = el('div', 'hud-cluster rehearsal-glows', stage);
  for (const shift of shifts) {
    for (const size of glowSizes()) {
      const slot: HTMLDivElement = el('div', 'slot ready', row);
      slot.style.setProperty('--rehearsal-glow', `${size.toFixed(2)}px`);
      slot.style.setProperty('--rehearsal-spread', `${(size / spread).toFixed(2)}px`);
      slot.style.translate = `${shift} ${shift}`;
    }
  }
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
  stage.append(cluster);
}

function laySamples(manner: SampleManner, root: HTMLElement, tips: readonly HTMLElement[], stage: HTMLElement): void {
  const samples: HTMLElement = el('div', `rehearsal-samples ${manner}`, stage);
  layCluster(samples, root);
  layTarget(samples);
  layBoss(samples);
  layMeter(samples);
  layNotes(samples);
  layLoot(samples);
  for (const tip of tips) el('div', 'hud-tooltip visible', samples).append(tip);
}

export function createPaintStage(root: HTMLElement, tips: () => readonly HTMLElement[]): PaintStage {
  let stage: HTMLElement | null = null;
  return {
    raise(): void {
      const next: HTMLElement = el('div', `${root.className} paint-rehearsal`, null);
      next.style.cssText = root.style.cssText;
      next.setAttribute('aria-hidden', 'true');
      for (const manner of SAMPLE_MANNERS) laySamples(manner, root, tips(), next);
      layGlows(next);
      layBars(next);
      root.after(next);
      stage = next;
    },
    strike(): void {
      stage?.remove();
      stage = null;
    },
  };
}
