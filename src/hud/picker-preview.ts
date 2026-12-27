import { ITEM_SLOTS, type ItemSlot, type SkillDef } from '../../sim/content/types.ts';
import type { PlayerState } from '../../sim/world/types.ts';
import { t } from '../../sim/text/translate.ts';
import { el, label, setText } from './dom.ts';
import { iconSvg } from './icons.ts';
import type { PreviewOptions, SkillPreview } from './tree-preview.ts';
import { createPreviewControls, type PreviewControls } from './preview-controls.ts';

const PICKER = {
  gap: 8,
  margin: 10,
  stackedHeight: 416,
  wideScreen: 780,
  tooltipSpace: 308,
} as const;

interface PickerChoice {
  readonly shown: SkillDef;
  readonly state: string;
}

export interface PickerPreview {
  show(dt: number, skill: SkillDef | null): void;
  close(): void;
}

export function pickedSkill(choices: readonly PickerChoice[], watched: PickerChoice | null): SkillDef | null {
  const current: PickerChoice | undefined = choices.find((choice: PickerChoice): boolean => choice.state === 'current');
  const chosen: PickerChoice | undefined = watched ?? current ?? choices.find((choice: PickerChoice): boolean => choice.state !== 'locked');
  return chosen?.shown ?? null;
}

export function pickerLook(player: PlayerState): string {
  return [player.hero, ...ITEM_SLOTS.map((slot: ItemSlot): string => player.equipped[slot]?.base ?? '')].join('|');
}

export function pickerCentre(at: number, width: number, view: number): number {
  const half: number = width / 2;
  const edge: number = PICKER.margin + half;
  const centre: number = Math.max(edge, Math.min(view - edge, at));
  const spare: number = view - width - PICKER.margin;
  if (spare < PICKER.tooltipSpace) return centre;
  const offset: number = PICKER.tooltipSpace + half;
  return centre < view / 2 ? Math.min(centre, view - offset) : Math.max(centre, offset);
}

export function placePicker(parent: HTMLElement, anchor: HTMLElement, picker: HTMLElement): void {
  const bar: DOMRect = parent.getBoundingClientRect();
  const at: DOMRect = anchor.getBoundingClientRect();
  const scale: number = bar.width > 0 && parent.offsetWidth > 0 ? bar.width / parent.offsetWidth : 1;
  const room: number = Math.max(0, (bar.top - PICKER.margin) / scale - PICKER.gap);
  picker.classList.toggle('side-preview', room < PICKER.stackedHeight && window.innerWidth >= PICKER.wideScreen);
  const centre: number = pickerCentre(at.left + at.width / 2, picker.offsetWidth * scale, window.innerWidth);
  picker.style.setProperty('--picker-x', `${((centre - bar.left) / scale - parent.clientLeft).toFixed(1)}px`);
  picker.style.setProperty('--picker-room', `${Math.floor(room)}px`);
}

export function createPickerPreview(parent: HTMLElement, preview: SkillPreview): PickerPreview {
  parent.classList.add('with-preview');
  const root: HTMLDivElement = el('div', 'picker-preview', parent);
  const stage: HTMLDivElement = el('div', 'picker-stage', root);
  const art: HTMLSpanElement = el('span', 'picker-art', stage);
  const canvas: HTMLCanvasElement = el('canvas', 'picker-canvas', stage);
  const caption: HTMLDivElement = label('picker-caption', '', root);
  const controls: PreviewControls = createPreviewControls(root);
  const reduced: MediaQueryList = window.matchMedia('(prefers-reduced-motion: reduce)');
  let shown: SkillDef | null = null;
  let ready: boolean = false;
  let drawn: PreviewOptions | null = null;
  return {
    show(dt: number, skill: SkillDef | null): void {
      if (shown !== skill) {
        if (skill === null) preview.close();
        shown = skill;
        ready = false;
        root.classList.remove('ready');
        stage.style.setProperty('--tint', skill?.vfx.color ?? 'transparent');
        art.innerHTML = skill === null ? '' : iconSvg(skill.icon);
        setText(caption, skill?.name ?? '', !reduced.matches);
        canvas.setAttribute('aria-label', skill === null ? '' : t('{skill} in action', { skill: skill.name }));
      }
      const options: PreviewOptions = controls.options();
      if (skill === null || dt <= 0 || (ready && controls.still() && drawn === options)) return;
      const visible: boolean = preview.draw(controls.still() ? 0 : dt, skill, canvas, options);
      drawn = options;
      if (visible !== ready) {
        ready = visible;
        root.classList.toggle('ready', ready);
      }
    },
    close(): void {
      if (shown !== null) preview.close();
      controls.rest();
      shown = null;
      ready = false;
      root.classList.remove('ready');
    },
  };
}
