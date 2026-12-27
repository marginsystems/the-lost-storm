import { moves } from './order.ts';
import type { Move } from './order.ts';

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent: HTMLElement | null): HTMLElementTagNameMap[K] {
  const node: HTMLElementTagNameMap[K] = document.createElement(tag);
  if (className !== '') node.className = className;
  if (parent !== null) parent.appendChild(node);
  return node;
}

export interface Restartable {
  readonly classList: Pick<DOMTokenList, 'add' | 'contains' | 'remove'>;
  getBoundingClientRect(): unknown;
}

export function retrigger(node: Restartable, className: string): void {
  if (!node.classList.contains(className)) {
    node.classList.add(className);
    return;
  }
  node.classList.remove(className);
  node.getBoundingClientRect();
  node.classList.add(className);
}

export function label(className: string, content: string, parent: HTMLElement | null): HTMLDivElement {
  const node: HTMLDivElement = el('div', className, parent);
  node.textContent = content;
  return node;
}

export function labelWhen(className: string, content: string | null, parent: HTMLElement): void {
  if (content !== null) label(className, content, parent);
}

const TICK_CLASS: string = 'tick';
const TEXT_NODE: number = 3;
const settling: WeakMap<HTMLElement, Set<string>> = new WeakMap<HTMLElement, Set<string>>();

function settle(node: HTMLElement, className: string): void {
  const known: Set<string> | undefined = settling.get(node);
  if (known?.has(className) === true) return;
  if (known === undefined) settling.set(node, new Set<string>([className]));
  else known.add(className);
  node.addEventListener('animationend', (event: AnimationEvent): void => {
    if (event.target === node) node.classList.remove(className);
  });
}

export function replay(node: HTMLElement, className: string): void {
  settle(node, className);
  retrigger(node, className);
}

export function tick(node: HTMLElement): void {
  replay(node, TICK_CLASS);
}

interface TextPart {
  readonly nodeType: number;
  readonly nextSibling: object | null;
  nodeValue: string | null;
}

export interface TextHolder {
  readonly firstChild: TextPart | null;
  textContent: string | null;
}

export function writeText(node: TextHolder, value: string): void {
  const only: TextPart | null = node.firstChild;
  if (value !== '' && only?.nodeType === TEXT_NODE && only.nextSibling === null) only.nodeValue = value;
  else node.textContent = value;
}

export function setText(node: HTMLElement, value: string, animate: boolean): boolean {
  if (node.textContent === value) return false;
  writeText(node, value);
  if (animate) tick(node);
  return true;
}

export function setClass(node: HTMLElement, className: string, on: boolean): boolean {
  if (node.classList.contains(className) === on) return false;
  node.classList.toggle(className, on);
  return true;
}

export function setAttr(node: HTMLElement, name: string, value: string): boolean {
  if (node.getAttribute(name) === value) return false;
  node.setAttribute(name, value);
  return true;
}

export function setFlag(node: HTMLElement, name: string, on: boolean): boolean {
  if (node.hasAttribute(name) === on) return false;
  node.toggleAttribute(name, on);
  return true;
}

export function setData(node: HTMLElement, key: string, value: string): boolean {
  if (node.dataset[key] === value) return false;
  node.dataset[key] = value;
  return true;
}

export function setVar(node: HTMLElement, property: string, value: string): boolean {
  if (node.style.getPropertyValue(property) === value) return false;
  node.style.setProperty(property, value);
  return true;
}

export function arrange(parent: HTMLElement, desired: readonly HTMLElement[]): boolean {
  const wanted: Set<Node> = new Set<Node>(desired);
  const current: Node[] = [...parent.childNodes].filter((node: ChildNode): boolean => wanted.has(node));
  const planned: readonly Move<Node>[] = moves<Node>(current, desired);
  for (const step of planned) parent.insertBefore(step.item, step.before);
  return planned.length > 0;
}

export interface Pulsable {
  readonly classList: Pick<DOMTokenList, 'add' | 'contains' | 'remove'>;
}

export interface PulseTimers {
  setTimeout(callback: () => void, ms: number): number;
  clearTimeout(id: number): void;
}

const pulseTimers: WeakMap<Pulsable, Map<string, number>> = new WeakMap<Pulsable, Map<string, number>>();

export function pulseClass(node: Pulsable, className: string, ms: number, timers: PulseTimers = window): void {
  let active: Map<string, number> | undefined = pulseTimers.get(node);
  if (active === undefined) {
    active = new Map<string, number>();
    pulseTimers.set(node, active);
  }
  const previous: number | undefined = active.get(className);
  if (previous !== undefined) timers.clearTimeout(previous);
  if (!node.classList.contains(className)) node.classList.add(className);
  const owned: Map<string, number> = active;
  const id: number = timers.setTimeout((): void => {
    if (owned.get(className) !== id) return;
    owned.delete(className);
    node.classList.remove(className);
  }, ms);
  owned.set(className, id);
}

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function approach(current: number, target: number, dt: number, rate: number): number {
  const next: number = current + (target - current) * (1 - Math.exp(-rate * dt));
  return Math.abs(target - next) < 0.5 ? target : next;
}
