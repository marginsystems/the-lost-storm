import type { HudFit, HudGauge } from './hud-fit.ts';
import { GLOBE_GAUGE, HUD_FIT, hudFit, labelledRow } from './hud-fit.ts';

export const FIT_VIEW = {
  touchClass: 'touch',
  social: '.hud-social-btn',
} as const;

function applyFit(root: HTMLElement, fit: HudFit | null): void {
  root.classList.toggle('fit', fit !== null);
  root.classList.toggle('fit-keys', fit?.labels === 'keys');
  root.classList.toggle('fit-stacked', fit?.stacked === true);
  root.classList.toggle('fit-sheets', fit?.sheets === true);
  root.classList.toggle('fit-tall', fit !== null && !fit.wide);
  root.classList.toggle('fit-corners', fit !== null && fit.corner !== null);
  root.style.setProperty('--hud-s', String(fit?.scale ?? 1));
  root.style.setProperty('--hud-cluster-h', `${fit?.clusterHeight ?? 0}px`);
  if (fit === null) {
    root.style.removeProperty('--hud-cluster-h');
    root.style.removeProperty('--fit-minimap');
    root.style.removeProperty('--fit-quests');
    root.style.removeProperty('--fit-corner');
    return;
  }
  root.style.setProperty('--fit-minimap', `${fit.minimap}px`);
  root.style.setProperty('--fit-quests', `${fit.quests}px`);
  root.style.setProperty('--fit-corner', `${fit.corner ?? HUD_FIT.cornerWidest}px`);
}

export interface FitWatch {
  onSheets(listener: () => void): void;
}

export function watchFit(root: HTMLElement, gauge: HudGauge = GLOBE_GAUGE): FitWatch {
  const listeners: (() => void)[] = [];
  let sheets: boolean = false;
  const update = (): void => {
    const touch: boolean = document.body.classList.contains(FIT_VIEW.touchClass);
    const names: readonly number[] = [...root.querySelectorAll<HTMLElement>('.menu-name')].map((name: HTMLElement): number => name.scrollWidth);
    const fit: HudFit | null = touch ? null : hudFit(root.clientWidth, root.clientHeight, gauge, labelledRow([...names, root.querySelector<HTMLElement>(FIT_VIEW.social)?.offsetWidth ?? 0]));
    applyFit(root, fit);
    const next: boolean = fit?.sheets === true;
    if (next && !sheets) for (const listener of listeners) listener();
    sheets = next;
  };
  new ResizeObserver(update).observe(root);
  new MutationObserver(update).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  update();
  return {
    onSheets(listener: () => void): void {
      listeners.push(listener);
      if (sheets) listener();
    },
  };
}
