import { Vector2 } from 'three';
import { writeText } from '../hud/dom.ts';
import type { IsoCamera } from './iso-camera.ts';
import { planNumber } from './number-crowd.ts';
import type { LiveNumber, NumberKind, NumberPlan } from './number-crowd.ts';
import type { Blow, NumberThrow } from './number-throw.ts';
import { landsHard, numberThrow } from './number-throw.ts';
import { place } from './overlay-place.ts';

export const FLOATING_NUMBERS = {
  numberLife: 1,
  atHand: 12,
  numberPool: 48,
  spareClass: 'spare-number',
} as const;

interface NumberNode {
  readonly element: HTMLDivElement;
  readonly inner: HTMLSpanElement;
  readonly face: HTMLElement;
}

interface FloatingNumber extends LiveNumber {
  readonly show: NumberShow;
  readonly quiet: boolean;
  node: NumberNode | null;
  age: number;
  amount: number;
  grew: number;
}

export interface NumberShow {
  readonly amount: number;
  readonly kind: NumberKind;
  readonly key: number | null;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly blow?: Blow;
}

export interface FloatingNumbers {
  readonly show: (number: NumberShow) => void;
  readonly update: (dt: number) => void;
}

const NUMBER_TEXT: Readonly<Record<NumberKind, (amount: number) => string>> = {
  plain: (amount: number): string => `${amount}`,
  hurt: (amount: number): string => `${amount}`,
  burn: (amount: number): string => `${amount}`,
  venom: (amount: number): string => `${amount}`,
  crit: (amount: number): string => `${amount}!`,
  gold: (amount: number): string => `+${amount} gold`,
  heal: (amount: number): string => `+${amount}`,
};

const KIND_CLASS: Readonly<Record<NumberKind, string>> = { plain: '', crit: 'crit', hurt: 'hurt', burn: 'burn', venom: 'venom', gold: 'gold', heal: 'heal' };

function nameOf({ show, quiet }: FloatingNumber): string {
  return ['damage-number', KIND_CLASS[show.kind], show.kind === 'plain' && landsHard(show.blow) ? 'heavy' : '', quiet ? 'quiet' : ''].filter((name: string): boolean => name !== '').join(' ');
}

function faceClass(grew: number): string {
  if (grew === 0) return '';
  return grew % 2 === 0 ? 'grew-a' : 'grew-b';
}

export function createFloatingNumbers(layer: Pick<HTMLElement, 'append'>, camera: Pick<IsoCamera, 'project'>): FloatingNumbers {
  const numbers: FloatingNumber[] = [];
  const point: Vector2 = new Vector2();

  const headingOf = ({ x, y, z, blow }: NumberShow): number => {
    if (blow === undefined) return 0;
    camera.project(x, y, z, point);
    const from: number = point.x;
    camera.project(x + blow.x, y, z + blow.z, point);
    return point.x - from;
  };

  const numberNode = (): NumberNode => {
    const element: HTMLDivElement = document.createElement('div');
    const inner: HTMLSpanElement = document.createElement('span');
    const face: HTMLElement = document.createElement('b');
    element.className = FLOATING_NUMBERS.spareClass;
    face.textContent = '0';
    inner.append(face);
    element.append(inner);
    layer.append(element);
    return { element, inner, face };
  };
  const spareNumbers: NumberNode[] = Array.from({ length: FLOATING_NUMBERS.atHand }, numberNode);
  const cleared: NumberNode[] = [];

  const putAway = (node: NumberNode): void => {
    if (spareNumbers.length >= FLOATING_NUMBERS.numberPool) {
      node.element.remove();
      return;
    }
    node.element.className = FLOATING_NUMBERS.spareClass;
    spareNumbers.push(node);
  };

  const write = (node: NumberNode, number: FloatingNumber): void => {
    writeText(node.face, NUMBER_TEXT[number.kind](number.amount));
    node.face.className = faceClass(number.grew);
  };

  const stand = (number: FloatingNumber): NumberNode => {
    const node: NumberNode = spareNumbers.shift() ?? numberNode();
    node.element.className = nameOf(number);
    write(node, number);
    const thrown: NumberThrow = numberThrow(headingOf(number.show), number.show.blow?.weight ?? 0, Math.random());
    node.inner.style.setProperty('--throw-x', `${thrown.x.toFixed(1)}px`);
    node.inner.style.setProperty('--throw-y', `${thrown.y.toFixed(1)}px`);
    return node;
  };

  const take = (index: number): void => {
    const node: NumberNode | null = numbers.splice(index, 1)[0]?.node ?? null;
    if (node !== null) cleared.push(node);
  };

  const grow = (number: FloatingNumber, amount: number): void => {
    number.amount += amount;
    number.grew += 1;
    if (number.node !== null) write(number.node, number);
  };

  const show = (incoming: NumberShow): void => {
    const plan: NumberPlan = planNumber(numbers, incoming);
    if (plan.type === 'merge') {
      const target: FloatingNumber | undefined = numbers[plan.index];
      if (target !== undefined) grow(target, incoming.amount);
      return;
    }
    for (const index of plan.retire.toSorted((a: number, b: number): number => b - a)) take(index);
    numbers.push({ show: incoming, quiet: plan.quiet, node: null, key: incoming.key, kind: incoming.kind, age: 0, amount: incoming.amount, grew: 0 });
  };

  const update = (dt: number): void => {
    for (const number of numbers) number.node ??= stand(number);
    for (let index: number = numbers.length - 1; index >= 0; index -= 1) {
      const number: FloatingNumber | undefined = numbers[index];
      if (number === undefined || number.node === null) continue;
      number.age += dt;
      if (number.age > FLOATING_NUMBERS.numberLife) {
        take(index);
        continue;
      }
      camera.project(number.show.x, number.show.y, number.show.z, point);
      place(number.node.element, point);
    }
    for (const node of cleared.splice(0)) putAway(node);
  };

  return { show, update };
}
