import { key, t } from '../../sim/text/translate.ts';
import type { HeavyBlow } from '../../sim/world/heavy-blow.ts';
import { heavyBlowOf } from '../../sim/world/heavy-blow.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { el, setAttr, setClass, setText } from './dom.ts';

const BOSS_BLOW = {
  step: 0.004,
  leave: key('Get out of the ring'),
  clear: key('Out of its reach'),
} as const;

export interface BlowReading {
  readonly name: string;
  readonly left: number;
  readonly reached: boolean;
}

export interface BossBlow {
  readonly element: HTMLElement;
  update(world: World, boss: MonsterState | null): void;
}

export function readBlow(world: World, boss: MonsterState | null): BlowReading | null {
  const blow: HeavyBlow | null = boss === null ? null : heavyBlowOf(world, boss);
  return blow === null ? null : { name: blow.skill.name, left: Math.round((1 - blow.progress) / BOSS_BLOW.step) * BOSS_BLOW.step, reached: blow.reached };
}

interface BlowPlate {
  readonly element: HTMLElement;
  readonly name: HTMLElement;
  readonly leave: HTMLElement;
  readonly clear: HTMLElement;
  readonly fill: HTMLElement;
}

function layPlate(parent: HTMLElement): BlowPlate {
  const element: HTMLDivElement = el('div', 'boss-blow', parent);
  const name: HTMLDivElement = el('div', 'boss-blow-name', element);
  const orders: HTMLDivElement = el('div', 'boss-blow-orders', element);
  const leave: HTMLDivElement = el('div', 'boss-blow-order leave', orders);
  const clear: HTMLDivElement = el('div', 'boss-blow-order clear', orders);
  const fill: HTMLDivElement = el('div', 'boss-blow-fill', el('div', 'boss-blow-track', element));
  return { element, name, leave, clear, fill };
}

export function createBossBlow(parent: HTMLElement): BossBlow {
  const { element, name, leave, clear, fill } = layPlate(parent);
  element.setAttribute('role', 'status');
  let shownLeft: number = -1;

  return {
    element,
    update(world: World, boss: MonsterState | null): void {
      const reading: BlowReading | null = readBlow(world, boss);
      setClass(element, 'visible', reading !== null);
      if (reading === null) return;
      setText(name, reading.name, false);
      setText(leave, t(BOSS_BLOW.leave), false);
      setText(clear, t(BOSS_BLOW.clear), false);
      setClass(element, 'reached', reading.reached);
      setAttr(leave, 'aria-hidden', String(!reading.reached));
      setAttr(clear, 'aria-hidden', String(reading.reached));
      if (reading.left === shownLeft) return;
      shownLeft = reading.left;
      fill.style.transform = `scaleX(${reading.left.toFixed(3)})`;
    },
  };
}

export function layBlowSamples(parent: HTMLElement, word: string, life: string): void {
  for (const state of ['visible', 'visible reached']) {
    const plate: BlowPlate = layPlate(parent);
    plate.element.className = `boss-blow ${state}`;
    for (const line of [plate.name, plate.leave, plate.clear]) line.textContent = word;
    plate.fill.style.transform = life;
  }
}
