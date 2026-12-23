import { el } from './dom.ts';
import type { GlobeHomes } from './globes.ts';
import { tagPart } from './hud-gate.ts';

export interface HudCluster {
  readonly element: HTMLElement;
  readonly mid: HTMLElement;
  readonly globes: GlobeHomes;
}

export function createHudCluster(): HudCluster {
  const element: HTMLDivElement = el('div', 'hud-cluster', null);
  tagPart(element, 'frame');
  const plate: HTMLDivElement = el('div', 'hud-plate', element);
  tagPart(el('div', 'hud-socket life', plate), 'life');
  tagPart(el('div', 'hud-socket mana', plate), 'mana');
  const mid: HTMLDivElement = el('div', 'hud-cluster-mid', element);
  return { element, mid, globes: { life: element, mana: element } };
}

export function createPhonePlate(root: HTMLElement): HTMLElement {
  const plate: HTMLDivElement = el('div', 'hud-phone-plate', root);
  tagPart(plate, 'frame');
  return plate;
}
