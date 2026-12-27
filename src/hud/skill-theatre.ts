import type { SkillDef, SkillTreeNodeDef } from '../../sim/content/types.ts';
import { effectiveAttackSpeed } from '../../sim/stats.ts';
import { t } from '../../sim/text/translate.ts';
import { rehearse } from '../../sim/world/skill-rehearsal.ts';
import { el, label, setText } from './dom.ts';
import type { HudApi } from './hud-api.ts';
import { actionButton, createPreviewControls, type PreviewControls } from './preview-controls.ts';
import { skillMeasures, studyNode, studyPoint, type SkillStudy, type StudyTake, type StudyValue } from './skill-study.ts';
import type { PreviewOptions, PreviewSlot, SkillPreview } from './tree-preview.ts';

interface Stage {
  readonly root: HTMLElement;
  readonly caption: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly preview: SkillPreview | undefined;
}

interface Example {
  readonly node: SkillTreeNodeDef;
  readonly form: string | null;
}

export function studyChoices(node: SkillTreeNodeDef, form: string | null, starts: readonly SkillTreeNodeDef[]): { choices: Example[]; index: number } {
  const forms: Set<string | null> = new Set(node.variants.map((entry): string => entry.becomes));
  if (node.unlock !== null) forms.add(node.unlock);
  if (form !== null || forms.size === 0) forms.add(form);
  const choices: Example[] = starts.length > 0 ? starts.map((item: SkillTreeNodeDef): Example => ({ node: item, form: null }))
    : [...forms].map((id: string | null): Example => ({ node, form: id }));
  const index: number = choices.findIndex((entry: Example): boolean => entry.node.id === node.id && (starts.length > 0 || form === null || form === entry.form));
  return { choices, index: Math.max(0, index) };
}

export interface SkillTheatre {
  open(slot: PreviewSlot, choices: readonly SkillTreeNodeDef[]): void;
  playing(): boolean;
  update(dt: number): void;
  close(): void;
}

export function valueRows(parent: HTMLElement, rows: readonly StudyValue[]): void {
  for (const entry of rows) {
    const row: HTMLDivElement = el('div', 'study-row', parent);
    label('study-stat', entry.label, row);
    label('study-old', entry.before, row);
    label('study-to', '→', row);
    label('study-new', entry.after, row);
  }
}

function stage(parent: HTMLElement, preview: SkillPreview | undefined): Stage {
  const root: HTMLDivElement = el('div', 'study-stage', parent);
  const caption: HTMLDivElement = label('study-caption', '', root);
  const screen: HTMLDivElement = el('div', 'study-screen', root);
  const canvas: HTMLCanvasElement = el('canvas', 'study-canvas', screen);
  return { root, caption, canvas, preview };
}

function prepare(view: Stage, skill: SkillDef | undefined, caption: string): void {
  view.root.classList.remove('lit');
  setText(view.caption, caption, true);
  view.canvas.setAttribute('aria-label', skill === undefined ? '' : t('{skill} in action', { skill: skill.name }));
}

function draw(view: Stage, take: StudyTake, dt: number, options: PreviewOptions): boolean {
  const ready: boolean = view.preview?.draw(dt, take.skill, view.canvas, { ...options, allocated: take.allocated, stats: take.stats }) ?? false;
  view.root.classList.toggle('lit', ready);
  return ready;
}

export function createSkillTheatre(api: HudApi, panel: HTMLElement, head: HTMLElement): SkillTheatre {
  const curtain: HTMLDivElement = el('div', 'skill-theatre', panel);
  const sheet: HTMLDivElement = el('div', 'study-sheet', curtain);
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', t('Skill preview'));
  curtain.inert = true;
  const bar: HTMLDivElement = el('div', 'study-head', sheet);
  const previous: HTMLButtonElement = actionButton(bar, 'study-step', '‹', (): void => move(-1));
  previous.setAttribute('aria-label', t('Previous skill'));
  const title: HTMLDivElement = label('study-title', '', bar);
  const next: HTMLButtonElement = actionButton(bar, 'study-step', '›', (): void => move(1));
  next.setAttribute('aria-label', t('Next skill'));
  const back: HTMLButtonElement = actionButton(bar, 'study-back', '×', (): void => close());
  back.setAttribute('aria-label', t('Close preview'));
  const pair: HTMLDivElement = el('div', 'study-pair', sheet);
  const before: Stage = stage(pair, api.skillComparison);
  const after: Stage = stage(pair, api.skillPreview);
  const buttons: HTMLDivElement = el('div', 'study-actions', sheet);
  const controls: PreviewControls = createPreviewControls(buttons);
  const compare: HTMLButtonElement = actionButton(buttons, 'study-compare', t('Compare'), (): void => {
    split = !split;
    arrange();
    controls.restart();
  });
  const notes: HTMLDivElement = el('div', 'study-notes', sheet);
  const values: HTMLDivElement = el('div', 'study-values', notes);
  const measures: HTMLDivElement = label('study-measures', '', notes);
  const words: HTMLDivElement = label('study-description', '', notes);
  const details: HTMLDivElement = label('study-details', '', notes);
  let choices: readonly Example[] = [];
  let index: number = 0;
  let study: SkillStudy | null = null;
  let origin: HTMLElement | null = null;
  let split: boolean = false;
  let drawn: PreviewOptions | null = null;
  let frozen: boolean = false;
  let pairedCycle: number = 0;
  let waiting: boolean = false;
  const top = (): void => { curtain.style.top = `${head.offsetTop + head.offsetHeight}px`; };
  const observer: ResizeObserver = new ResizeObserver(top);
  const arrange = (): void => {
    const canCompare: boolean = study !== null && study.before !== null && before.preview !== undefined;
    split = canCompare && split;
    waiting = split;
    if (split && study !== null && study.after !== null && study.before !== null) {
      pairedCycle = Math.max(...[study.before, study.after].map((take: StudyTake): number => rehearse(take.skill, effectiveAttackSpeed(take.stats)).cycle));
    }
    sheet.classList.toggle('paired', split);
    compare.hidden = !canCompare;
    compare.setAttribute('aria-pressed', String(split));
    if (!split) before.preview?.close();
  };
  const select = (): void => {
    const choice: Example | undefined = choices[index];
    if (choice === undefined) return;
    const { node, form } = choice;
    study = studyPoint(api.world, node, form);
    const first: SkillDef | undefined = study.before?.skill;
    const last: SkillDef | undefined = study.after?.skill;
    previous.hidden = next.hidden = choices.length <= 1;
    setText(title, node.name, true);
    setText(measures, study.after !== null && first === undefined ? skillMeasures(api.world, study.after) : '', false);
    title.setAttribute('aria-live', 'polite');
    setText(words, node.description, true);
    setText(details, t('Practice opponents · Level {level}', { level: api.world.player.level }), false);
    values.replaceChildren();
    valueRows(values, study.values);
    if (study.example === true) setText(measures, t('Form example · Your current build overrides this change'), false);
    prepare(before, first, first === undefined ? '' : study.example === true ? first.name : t('Before · {skill}', { skill: first.name }));
    prepare(after, last, last === undefined ? '' : first === undefined || study.example === true ? last.name : t('After · {skill}', { skill: last.name }));
    split = first !== undefined;
    arrange();
    controls.restart();
    notes.scrollTop = 0;
  };
  const move = (direction: number): void => {
    if (choices.length < 2) return;
    index = (index + direction + choices.length) % choices.length;
    select();
  };
  const close = (): void => {
    if (study === null) return;
    window.removeEventListener('keydown', onKey, true);
    study = null;
    observer.disconnect();
    curtain.inert = true;
    curtain.classList.remove('shown');
    before.preview?.close();
    after.preview?.close();
    controls.rest();
    if (panel.classList.contains('open')) origin?.focus({ preventScroll: true });
    origin = null;
  };
  curtain.addEventListener('click', (event: MouseEvent): void => {
    if (event.target === curtain) close();
  });
  const onKey = (event: KeyboardEvent): void => {
    if (event.code === 'Escape') close();
    else if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') move(event.code === 'ArrowLeft' ? -1 : 1);
    else if (event.code === 'Tab') {
      const available: HTMLButtonElement[] = [...sheet.querySelectorAll('button:not([hidden])')].filter((button: Element): button is HTMLButtonElement => button instanceof HTMLButtonElement);
      const first: HTMLButtonElement | undefined = available[0];
      const last: HTMLButtonElement | undefined = available.at(-1);
      if (event.shiftKey && document.activeElement === first) last?.focus();
      else if (!event.shiftKey && document.activeElement === last) first?.focus();
      else return;
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };
  return {
    open(slot: PreviewSlot, starts: readonly SkillTreeNodeDef[]): void {
      origin = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const node: SkillTreeNodeDef = studyNode(api.world.content, slot.node, slot.form);
      ({ choices, index } = studyChoices(node, slot.form, starts));
      top();
      observer.observe(head);
      curtain.inert = false;
      curtain.classList.add('shown');
      window.addEventListener('keydown', onKey, true);
      select();
      back.focus({ preventScroll: true });
    },
    playing: (): boolean => study !== null,
    update(dt: number): void {
      if (study === null || study.after === null) return;
      const options: PreviewOptions = controls.options();
      const still: boolean = controls.still();
      if (still && frozen && drawn === options) return;
      const elapsed: number = still ? 0 : dt;
      const settings: PreviewOptions = split ? { ...options, cycle: pairedCycle } : options;
      const first: boolean = !split || study.before === null || draw(before, study.before, elapsed, settings);
      const last: boolean = draw(after, study.after, elapsed, settings);
      if (waiting && first && last) {
        waiting = false;
        if (!still) controls.restart();
      }
      if (first && last) {
        drawn = options;
        frozen = still;
      } else if (!still) frozen = false;
    },
    close,
  };
}
