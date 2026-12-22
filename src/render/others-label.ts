import type { SupporterMark } from '../../sim/content/supporter.ts';
import { createSupporterCrest } from '../hideout/supporter-crest.ts';
import type { SupporterCrest } from '../hideout/supporter-crest.ts';
import type { ElementSize } from './element-size.ts';

export const PLATE_LABEL = {
  labelClass: 'player-label',
  holderClass: 'player-plate',
  residentClass: 'resident',
  leavingClass: 'leaving',
  leaveMs: 400,
} as const;

export interface PlateLabel {
  readonly label: HTMLDivElement;
  readonly holder: HTMLDivElement;
  readonly name: HTMLElement;
  readonly crest: SupporterCrest;
}

export interface NamedPlate {
  called: string;
  name: HTMLElement;
  plate: ElementSize | null;
}

export function createPlateLabel(parent: HTMLElement, called: string, resident: boolean, mark: SupporterMark | null = null): PlateLabel {
  const label: HTMLDivElement = document.createElement('div');
  label.className = PLATE_LABEL.labelClass;
  label.classList.toggle(PLATE_LABEL.residentClass, resident);
  const inner: HTMLSpanElement = document.createElement('span');
  const name: HTMLElement = document.createElement('b');
  name.textContent = called;
  inner.append(name);
  const crest: SupporterCrest = createSupporterCrest(inner, mark);
  const holder: HTMLDivElement = document.createElement('div');
  holder.className = PLATE_LABEL.holderClass;
  holder.append(inner);
  label.append(holder);
  label.style.opacity = '0';
  parent.append(label);
  return { label, holder, name, crest };
}

export function renamePlate(plate: NamedPlate, name: string): void {
  if (plate.called === name) return;
  plate.called = name;
  const old: HTMLElement = plate.name;
  const fresh: HTMLElement = document.createElement('b');
  fresh.textContent = name;
  old.after(fresh);
  old.classList.add(PLATE_LABEL.leavingClass);
  window.setTimeout((): void => {
    old.remove();
    plate.plate = null;
  }, PLATE_LABEL.leaveMs);
  plate.name = fresh;
  plate.plate = null;
}
