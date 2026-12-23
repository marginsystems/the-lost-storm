import type { HudPart } from '../../sim/world/hud.ts';
import { el } from './dom.ts';
import { HUD_GATE } from './hud-gate.ts';

export const REWARD_FLIGHT = {
  steps: 18,
  ms: 520,
  bow: 0.3,
  lift: 74,
  swell: 0.22,
  landScale: 0.42,
  shrinkLate: 4,
  fadeFrom: 0.9,
  landMs: 720,
  layer: 'reward-flights',
  landed: 'reward-landed',
  still: '(prefers-reduced-motion: reduce)',
} as const;

export interface FlightPoint {
  readonly x: number;
  readonly y: number;
}

export interface FlightStep extends FlightPoint {
  readonly scale: number;
  readonly opacity: number;
}

export interface RewardFlight {
  readonly from: FlightPoint;
  readonly to: HudPart;
  readonly tint: string;
  readonly look: 'item' | 'mote';
  readonly dress?: (face: HTMLElement) => void;
  readonly landed?: () => void;
}

function eased(t: number): number {
  return t * t * (1.9 - 0.9 * t);
}

export function flightSteps(from: FlightPoint, to: FlightPoint, count: number = REWARD_FLIGHT.steps): readonly FlightStep[] {
  const middle: FlightPoint = {
    x: from.x + (to.x - from.x) * REWARD_FLIGHT.bow,
    y: Math.min(from.y, to.y) - REWARD_FLIGHT.lift,
  };
  return Array.from({ length: count + 1 }, (_: unknown, index: number): FlightStep => {
    const time: number = index / count;
    const t: number = eased(time);
    const back: number = 1 - t;
    const swell: number = 1 + REWARD_FLIGHT.swell * Math.sin(Math.min(1, time * 2.4) * Math.PI);
    return {
      x: back * back * from.x + 2 * back * t * middle.x + t * t * to.x,
      y: back * back * from.y + 2 * back * t * middle.y + t * t * to.y,
      scale: swell * (1 - (1 - REWARD_FLIGHT.landScale) * t ** REWARD_FLIGHT.shrinkLate),
      opacity: time <= REWARD_FLIGHT.fadeFrom ? 1 : (1 - time) / (1 - REWARD_FLIGHT.fadeFrom),
    };
  });
}

function shownPart(part: HudPart): HTMLElement | null {
  for (const found of document.querySelectorAll<HTMLElement>(`[${HUD_GATE.partAttribute}~='${part}']`)) if (found.getClientRects().length > 0 && getComputedStyle(found).visibility !== 'hidden') return found;
  return null;
}

function layer(): HTMLElement | null {
  const hud: HTMLElement | null = document.getElementById('hud');
  return hud === null ? null : (hud.querySelector<HTMLElement>(`:scope > .${REWARD_FLIGHT.layer}`) ?? el('div', REWARD_FLIGHT.layer, hud));
}

function keyframes(steps: readonly FlightStep[]): Keyframe[] {
  return steps.map((step: FlightStep): Keyframe => ({ transform: `translate(${step.x.toFixed(1)}px, ${step.y.toFixed(1)}px) scale(${step.scale.toFixed(3)})`, opacity: step.opacity }));
}

const settling: WeakMap<HTMLElement, number> = new WeakMap<HTMLElement, number>();

function land(target: HTMLElement, flight: RewardFlight): void {
  window.clearTimeout(settling.get(target));
  target.style.setProperty('--tint', flight.tint);
  target.classList.remove(REWARD_FLIGHT.landed);
  target.getBoundingClientRect();
  target.classList.add(REWARD_FLIGHT.landed);
  settling.set(target, window.setTimeout((): void => target.classList.remove(REWARD_FLIGHT.landed), REWARD_FLIGHT.landMs));
  flight.landed?.();
}

function fly(flight: RewardFlight): boolean {
  const target: HTMLElement | null = shownPart(flight.to);
  const sky: HTMLElement | null = layer();
  if (target === null || sky === null) return false;
  if (window.matchMedia(REWARD_FLIGHT.still).matches) {
    land(target, flight);
    return true;
  }
  const box: DOMRect = target.getBoundingClientRect();
  const body: HTMLDivElement = el('div', `reward-flight ${flight.look}`, sky);
  body.style.setProperty('--tint', flight.tint);
  flight.dress?.(el('div', 'reward-face', body));
  const motion: Animation = body.animate(keyframes(flightSteps(flight.from, { x: box.left + box.width / 2, y: box.top + box.height / 2 })), { duration: REWARD_FLIGHT.ms, easing: 'linear', fill: 'both' });
  motion.addEventListener('finish', (): void => {
    body.remove();
    land(target, flight);
  });
  return true;
}

export function flyReward(flight: RewardFlight): void {
  if (fly(flight)) return;
  window.requestAnimationFrame((): void => void fly(flight));
}
