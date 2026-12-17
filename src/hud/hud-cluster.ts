import { el } from './dom.ts';
import type { GlobeHomes } from './globes.ts';

export interface HudCluster {
  readonly element: HTMLElement;
  readonly mid: HTMLElement;
  readonly globes: GlobeHomes;
}

export function createHudCluster(): HudCluster {
  const element: HTMLDivElement = el('div', 'hud-cluster', null);
  el('div', 'hud-plate', element);
  const mid: HTMLDivElement = el('div', 'hud-cluster-mid', element);
  return { element, mid, globes: { life: element, mana: element } };
}

export function createPhonePlate(root: HTMLElement): HTMLElement {
  return el('div', 'hud-phone-plate', root);
}
