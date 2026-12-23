import type { HudPanel } from './hud-api.ts';
import { panelPart, seatPart } from './hud-gate.ts';
import { el, label, setText } from './dom.ts';

export interface MenuButton {
  setActive(active: boolean): void;
  setBadge(count: number): void;
  setCalling(calling: boolean): void;
  setKey(key: string): void;
}

export function nextCalling(calling: boolean, before: number, now: number, open: boolean): boolean {
  if (now <= 0 || open) return false;
  return calling || now > before;
}

export type CountBadge = (count: number) => void;

export function createCountBadge(button: HTMLElement): CountBadge {
  const badge: HTMLSpanElement = el('span', 'menu-badge', button);
  const text: HTMLSpanElement = el('span', 'badge-pulse', badge);
  let shown: number | null = null;
  return (count: number): void => {
    if (count === shown) return;
    if (count > 0) setText(text, String(count), true);
    badge.classList.toggle('visible', count > 0);
    shown = count;
  };
}

export function createMenuButton(parent: HTMLElement, panel: HudPanel, name: string, key: string, onClick: () => void, track: (element: HTMLElement) => void): MenuButton {
  const button: HTMLButtonElement = el('button', 'hud-menu-btn', parent);
  seatPart(button, panelPart(panel));
  button.type = 'button';
  button.setAttribute('aria-label', name);
  track(button);
  label('menu-name', name, button);
  const keyLabel: HTMLDivElement = label('menu-key', key, button);
  const setBadge: CountBadge = createCountBadge(button);
  button.addEventListener('click', onClick);
  let active: boolean | null = null;
  let called: boolean = false;
  return {
    setCalling(next: boolean): void {
      if (next === called) return;
      called = next;
      button.classList.toggle('calling', next);
    },
    setKey(next: string): void {
      setText(keyLabel, next, true);
    },
    setActive(next: boolean): void {
      if (next === active) return;
      active = next;
      button.classList.toggle('open', next);
    },
    setBadge,
  };
}
