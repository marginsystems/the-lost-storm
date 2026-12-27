import type { SkillUnlock } from '../../sim/content/shape-types.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import type { PlayerState } from '../../sim/world/types.ts';
import { everySkill } from '../../sim/skill-book.ts';
import { heldForm } from '../../sim/world/character.ts';
import { createChartWatch, type ChartWatch } from './chart-watch.ts';
import { empoweredBy } from '../../sim/weapons.ts';
import { appendForms, pressLine } from './skill-forms-view.ts';
import { strongerLine } from './weapon-family.ts';
import type { HudContext } from './context.ts';
import { el, label, setClass, setText } from './dom.ts';
import { iconSvg } from './icons.ts';
import { promptText, use } from './prompts.ts';
import { attachTooltip } from './tooltip.ts';
import { createPickerPreview, pickedSkill, pickerLook, placePicker, type PickerPreview } from './picker-preview.ts';
import { slotAction } from '../settings/bindings.ts';
import { key, t } from '../../sim/text/translate.ts';

export interface SkillPicker {
  readonly watch: ChartWatch;
  readonly element: HTMLElement;
  readonly slot: number | null;
  open(slot: number, anchor: HTMLElement): void;
  close(): boolean;
  refresh(player: PlayerState, dt: number): void;
}

const CLEAR = {
  pointerBinding: 'mouse_left',
  pointerName: key('Move only'),
  keyName: key('Empty'),
  pointerLine: key('A left click only moves, talks, opens and picks up. It never attacks.'),
  keyLine: key('The key does nothing until you choose a skill for it.'),
} as const;

interface Choice {
  readonly root: HTMLElement;
  readonly icon: HTMLElement;
  readonly entry: SkillUnlock;
  readonly skill: SkillDef;
  shown: SkillDef;
  state: string;
}

export function skillDetails(skill: SkillDef, sub: string, unlock: number | null, stronger: string | null): HTMLElement {
  const root: HTMLDivElement = el('div', 'tip', null);
  label('tip-title', skill.name, root);
  label('tip-sub', sub, root);
  label('tip-line', skill.description, root);
  if (skill.delivery.type === 'area' && skill.delivery.fork !== undefined && skill.delivery.fork.length > 0) label('tip-line', t('Splits on the first enemy hit into two {length} m burning seams.', { length: skill.delivery.fork.length }), root);
  el('div', 'tip-sep', root);
  const press: string | null = pressLine(skill.press);
  if (press !== null) label('tip-line tip-press', press, root);
  if (skill.press?.type === 'channel' && skill.momentum?.timedRegenLimit !== undefined) {
    label('tip-line cost', t('Mana: {cost} to start, then {rate}/s before refunds', { cost: skill.manaCost, rate: (skill.manaCost / skill.press.interval).toFixed(1) }), root);
  } else if (skill.manaCost > 0) label('tip-line cost', skill.press?.type === 'channel' ? t('Mana cost: {cost} per pulse', { cost: skill.manaCost }) : t('Mana cost: {cost}', { cost: skill.manaCost }), root);
  if (skill.delivery.type === 'area' && skill.delivery.aura !== null) label('tip-line', t('Aura duration: {seconds}s', { seconds: skill.delivery.duration.toFixed(1) }), root);
  if (skill.cooldown > 0) label('tip-line', t('Cooldown: {seconds}s', { seconds: skill.cooldown.toFixed(1) }), root);
  if (unlock !== null) label('tip-line locked', t('Learned at level {level}', { level: unlock }), root);
  if (stronger !== null) label('tip-line stronger', stronger, root);
  return root;
}

export function pointerSlotOf(context: HudContext, slot: number): boolean {
  return context.api.settings.keys().bindingsOf(slotAction(slot)).includes(CLEAR.pointerBinding);
}

export function clearDetails(pointer: boolean, sub: string): HTMLElement {
  const root: HTMLDivElement = el('div', 'tip', null);
  label('tip-title', t(pointer ? CLEAR.pointerName : CLEAR.keyName), root);
  label('tip-sub', sub, root);
  label('tip-line', t(pointer ? CLEAR.pointerLine : CLEAR.keyLine), root);
  return root;
}

export function createSkillPicker(parent: HTMLElement, context: HudContext, track: (element: HTMLElement) => void): SkillPicker {
  const element: HTMLDivElement = el('div', 'skill-picker', parent);
  track(element);
  const title: HTMLDivElement = label('skill-picker-title', t('Choose a skill'), element);
  const watch: ChartWatch = createChartWatch();
  title.append(watch.element);
  const preview: PickerPreview | null = context.api.skillPreview === undefined ? null : createPickerPreview(element, context.api.skillPreview);
  const grid: HTMLDivElement = el('div', 'skill-picker-grid', element);
  const choices: Choice[] = [];
  let slot: number | null = null;
  let origin: HTMLElement | null = null;
  let hovered: Choice | null = null;
  let focused: Choice | null = null;
  let retained: Choice | null = null;
  const clearPreview = (): void => {
    hovered = null;
    focused = null;
    retained = null;
  };
  element.addEventListener('pointerleave', (event: PointerEvent): void => {
    if (event.pointerType !== 'touch') {
      hovered = null;
      retained = null;
    }
  });
  element.addEventListener('focusout', (event: FocusEvent): void => {
    if (!(event.relatedTarget instanceof Node) || !element.contains(event.relatedTarget)) retained = null;
  });
  let look: string = '';
  let formsOf: readonly (SkillDef | null)[] | null = null;
  window.addEventListener('resize', (): void => {
    if (origin !== null) placePicker(parent, origin, element);
  });
  const content = context.api.world.content;
  const clear: HTMLButtonElement = el('button', 'skill-choice skill-clear', grid);
  clear.type = 'button';
  el('span', 'skill-clear-mark', clear);
  const clearName: HTMLDivElement = label('skill-clear-name', t(CLEAR.keyName), clear);
  attachTooltip(context.tooltip, clear, (): HTMLElement | null => (slot === null ? null : clearDetails(pointerSlotOf(context, slot), promptText(context.api.touch, use(t('empty this slot'))))));
  clear.addEventListener('click', (event: MouseEvent): void => {
    event.stopPropagation();
    if (slot === null) return;
    context.api.send({ type: 'slot', slot, skill: null });
    picker.close();
  });
  for (const entry of everySkill(content)) {
    const skill: SkillDef | undefined = content.skills.get(entry.skill);
    if (skill === undefined) continue;
    const root: HTMLButtonElement = el('button', 'skill-choice', grid);
    root.type = 'button';
    const icon: HTMLSpanElement = el('span', 'skill-choice-icon', root);
    icon.innerHTML = iconSvg(skill.icon);
    label('skill-choice-level', `${entry.level}`, root);
    const choice: Choice = { root, icon, entry, skill, shown: skill, state: '' };
    root.addEventListener('pointerenter', (): void => {
      hovered = choice;
      retained = null;
    });
    root.addEventListener('pointerleave', (event: PointerEvent): void => {
      if (hovered !== choice) return;
      hovered = null;
      const to = event.relatedTarget;
      retained = event.pointerType === 'touch' || (to instanceof Node && element.contains(to) && !grid.contains(to)) ? choice : null;
    });
    root.addEventListener('focus', (): void => {
      if (!root.matches(':focus-visible')) return;
      hovered = null;
      retained = null;
      focused = choice;
    });
    root.addEventListener('blur', (): void => { if (focused === choice) focused = null; });
    attachTooltip(context.tooltip, root, (): HTMLElement => {
      const details: HTMLElement = skillDetails(choice.shown, choice.state === 'locked' ? t('Not yet learned') : promptText(context.api.touch, use(t('place it in this slot'))), choice.state === 'locked' ? entry.level : null, strongerLine(content, empoweredBy(choice.shown, skill)));
      appendForms(details, content, skill, context.api.world.player.wielding);
      return details;
    });
    root.addEventListener('click', (event: MouseEvent): void => {
      event.stopPropagation();
      if (slot === null || choice.state === 'locked') return;
      context.api.send({ type: 'slot', slot, skill: entry.skill });
      picker.close();
    });
    choices.push(choice);
  }

  const showForm = (choice: Choice, form: SkillDef): void => {
    const icon: string = choice.shown.icon;
    if ((choice === hovered || choice === focused) && choice.shown.form !== form.form) context.tooltip.hide();
    choice.shown = form;
    choice.root.setAttribute('aria-label', form.name);
    if (form.icon !== icon) choice.icon.innerHTML = iconSvg(form.icon);
  };

  const picker: SkillPicker = {
    watch,
    element,
    get slot(): number | null {
      return slot;
    },
    open(next: number, anchor: HTMLElement): void {
      slot = next;
      origin = anchor;
      clearPreview();
      context.tooltip.hide();
      placePicker(parent, anchor, element);
      element.classList.add('open');
      picker.refresh(context.api.world.player, 0);
    },
    close(): boolean {
      if (slot === null) return false;
      slot = null;
      origin = null;
      clearPreview();
      preview?.close();
      element.classList.remove('open');
      context.tooltip.hide();
      return true;
    },
    refresh(player: PlayerState, dt: number): void {
      if (slot === null) return;
      const current: string | null = player.bar[slot] ?? null;
      setText(clearName, t(pointerSlotOf(context, slot) ? CLEAR.pointerName : CLEAR.keyName), true);
      setClass(clear, 'current', current === null);
      const reform: boolean = formsOf !== player.skills;
      formsOf = player.skills;
      if (reform && preview !== null) {
        const next: string = pickerLook(player);
        if (look !== next) preview.close();
        look = next;
      }
      for (const choice of choices) {
        if (reform) showForm(choice, heldForm(content, player, choice.skill));
        const state: string = choice.entry.level > player.level || !player.learned.includes(choice.entry.skill) ? 'locked' : choice.entry.skill === current ? 'current' : player.bar.includes(choice.entry.skill) ? 'elsewhere' : 'free';
        if (state === choice.state) continue;
        if (choice.state !== '') choice.root.classList.remove(choice.state);
        choice.root.classList.add(state);
        choice.root.setAttribute('aria-disabled', String(state === 'locked'));
        choice.state = state;
      }
      preview?.show(dt, pickedSkill(choices, hovered ?? focused ?? retained));
    },
  };
  return picker;
}
