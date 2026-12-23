import { BODY_PARTS, bodyProportions, CREATOR_BEARD, CREATOR_HAIR, NEUTRAL_PROPORTION, PROPORTION_LIMIT } from '../../sim/appearance.ts';
import type { BodyPart, BodyProportions, CreatorFrame, HeroAppearance } from '../../sim/appearance.ts';
import { mageLook, stepMageLook } from '../../sim/mage-looks.ts';
import { el, setClass, setText, setVar } from '../hud/dom.ts';
import { EYE_SWATCHES, HAIR_SWATCHES, SKIN_SWATCHES } from '../render/hero-appearance.ts';
import type { AppearanceSwatch } from '../render/hero-appearance.ts';
import { nextStyle } from './character-creator-model.ts';
import type { CreatorDraft } from './character-creator-model.ts';
import { key, t } from '../../sim/text/translate.ts';

interface FrameOption {
  readonly value: CreatorFrame;
  readonly label: string;
}

type SwatchKey = 'skinTone' | 'hairColor' | 'eyeColor';

interface Palette {
  readonly key: SwatchKey;
  readonly label: string;
  readonly swatches: readonly AppearanceSwatch[];
}

interface SwatchField {
  readonly key: SwatchKey;
  readonly fieldset: HTMLFieldSetElement;
  readonly inputs: readonly HTMLInputElement[];
}

interface ProportionField {
  readonly part: BodyPart;
  readonly input: HTMLInputElement;
  readonly value: HTMLOutputElement;
}

export interface CharacterCreator {
  readonly draft: CreatorDraft | null;
  show(frame: CreatorFrame, appearance: HeroAppearance): void;
  hide(): void;
  focus(): void;
  preview(): void;
  setBusy(busy: boolean): void;
}

const FRAMES: readonly FrameOption[] = [{ value: 'man', label: key('Man') }, { value: 'woman', label: key('Woman') }];
const PROPORTION_LABELS: Readonly<Record<BodyPart, string>> = {
  shoulders: key('Shoulders'),
  chest: key('Torso'),
  waist: key('Waist'),
  hips: key('Hips'),
  arms: key('Arms'),
  legs: key('Legs'),
};
const PALETTES: readonly Palette[] = [
  { key: 'skinTone', label: key('Skin tone'), swatches: SKIN_SWATCHES },
  { key: 'hairColor', label: key('Hair color'), swatches: HAIR_SWATCHES },
  { key: 'eyeColor', label: key('Eye color'), swatches: EYE_SWATCHES },
];

function field(parent: HTMLElement, title: string, className: string): HTMLFieldSetElement {
  const group: HTMLFieldSetElement = el('fieldset', className, parent);
  el('legend', 'creator-label', group).textContent = title;
  return group;
}

interface Fold {
  readonly body: HTMLElement;
  readonly open: (on: boolean) => void;
}

function fold(parent: HTMLElement): Fold {
  const root: HTMLDivElement = el('div', 'creator-fold', parent);
  const body: HTMLDivElement = el('div', 'creator-fold-body', root);
  return {
    body,
    open: (on: boolean): void => void setClass(root, 'open', on),
  };
}

function radio(parent: HTMLElement, name: string, value: string): HTMLInputElement {
  const input: HTMLInputElement = el('input', 'creator-radio', parent);
  input.type = 'radio';
  input.name = name;
  input.value = value;
  return input;
}

function swatchField(parent: HTMLElement, palette: Palette, onPick: (key: SwatchKey, index: number) => void): SwatchField {
  const fieldset: HTMLFieldSetElement = field(parent, t(palette.label), 'creator-palette');
  const row: HTMLDivElement = el('div', 'creator-swatches', fieldset);
  const inputs: HTMLInputElement[] = palette.swatches.map((swatch: AppearanceSwatch, index: number): HTMLInputElement => {
    const label: HTMLLabelElement = el('label', 'creator-swatch', row);
    const input: HTMLInputElement = radio(label, `creator-${palette.key}`, String(index));
    input.setAttribute('aria-label', t(swatch.label));
    input.addEventListener('change', (): void => {
      if (input.checked) onPick(palette.key, index);
    });
    const chip: HTMLSpanElement = el('span', 'creator-chip', label);
    chip.setAttribute('aria-hidden', 'true');
    if (index === 0) chip.dataset['original'] = 'true';
    setVar(chip, '--creator-swatch', swatch.color);
    return input;
  });
  return { key: palette.key, fieldset, inputs };
}

function stepButton(parent: HTMLElement, glyph: string, title: string, go: () => void): void {
  const button: HTMLButtonElement = el('button', 'creator-step', parent);
  button.type = 'button';
  button.textContent = glyph;
  button.setAttribute('aria-label', title);
  button.addEventListener('click', go);
}

interface StepperLabels {
  readonly previous: string;
  readonly next: string;
}

function styleStepper(parent: HTMLElement, labels: StepperLabels, step: (change: -1 | 1) => void): HTMLSpanElement {
  const stepper: HTMLDivElement = el('div', 'creator-stepper', parent);
  stepButton(stepper, '‹', labels.previous, (): void => step(-1));
  const label: HTMLSpanElement = el('span', 'creator-hairstyle', stepper);
  label.setAttribute('aria-live', 'polite');
  stepButton(stepper, '›', labels.next, (): void => step(1));
  stepper.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    step(event.key === 'ArrowLeft' ? -1 : 1);
  });
  return label;
}

function proportionField(parent: HTMLElement, part: BodyPart, pick: (part: BodyPart, value: number) => void): ProportionField {
  const holder: HTMLDivElement = el('div', 'creator-build', parent);
  const head: HTMLDivElement = el('div', 'creator-build-head', holder);
  const label: HTMLLabelElement = el('label', 'creator-label', head);
  label.htmlFor = `creator-${part}`;
  label.textContent = t(PROPORTION_LABELS[part]);
  const value: HTMLOutputElement = el('output', 'creator-proportion-value', head);
  value.htmlFor.value = label.htmlFor;
  value.setAttribute('aria-hidden', 'true');
  const input: HTMLInputElement = el('input', 'creator-range', holder);
  input.id = label.htmlFor;
  input.type = 'range';
  input.min = '0';
  input.max = String(PROPORTION_LIMIT);
  input.step = '1';
  input.addEventListener('input', (): void => pick(part, input.valueAsNumber));
  return { part, input, value };
}

export function createCharacterCreator(parent: HTMLElement, preview: (draft: CreatorDraft, loadFrame: boolean) => Promise<boolean> | null): CharacterCreator {
  const root: HTMLElement = el('section', 'lobby-creator', parent);
  root.hidden = true;
  const heading: HTMLHeadingElement = el('h3', 'creator-heading', root);
  heading.id = 'creator-heading';
  heading.textContent = t('Appearance');
  root.setAttribute('aria-labelledby', heading.id);
  const controls: HTMLFieldSetElement = el('fieldset', 'creator-controls', root);
  const bodies: HTMLFieldSetElement = field(controls, t('Body'), 'creator-bodies');
  const frameOptions: HTMLDivElement = el('div', 'creator-frames', bodies);
  const frameInputs: ReadonlyMap<CreatorFrame, HTMLInputElement> = new Map<CreatorFrame, HTMLInputElement>(FRAMES.map((option: FrameOption): [CreatorFrame, HTMLInputElement] => {
    const label: HTMLLabelElement = el('label', 'creator-frame', frameOptions);
    const input: HTMLInputElement = radio(label, 'creator-frame', option.value);
    el('span', 'creator-frame-name', label).textContent = t(option.label);
    input.addEventListener('change', (): void => {
      if (input.checked && draft !== null && option.value !== draft.frame) setDraft({ frame: option.value, appearance: { ...draft.appearance, hairStyle: 0 } }, true);
    });
    return [option.value, input];
  }));

  const lookFold: Fold = fold(controls);
  const mageLooks: HTMLFieldSetElement = field(lookFold.body, t('Look'), 'creator-styles');
  const mageStyle: HTMLSpanElement = styleStepper(mageLooks, { previous: t('Previous look'), next: t('Next look') }, (change: -1 | 1): void => {
    if (draft?.frame === 'woman') changeAppearance({ mageLook: stepMageLook(draft.appearance.mageLook, change) });
  });
  const failedFold: Fold = fold(controls);
  const failed: HTMLParagraphElement = el('p', 'creator-failed', failedFold.body);
  failed.setAttribute('role', 'status');
  const proportions: HTMLFieldSetElement = field(controls, t('Proportions'), 'creator-proportion-group');
  const sliders: HTMLDivElement = el('div', 'creator-proportions', proportions);
  const proportionFields: readonly ProportionField[] = BODY_PARTS.map((part: BodyPart): ProportionField =>
    proportionField(sliders, part, (changed: BodyPart, next: number): void => {
      if (draft !== null) changeAppearance({ proportions: { ...bodyProportions(draft.appearance), [changed]: next } });
    }));

  const styles: HTMLFieldSetElement = field(controls, t('Hairstyle'), 'creator-styles');
  const hairStyle: HTMLSpanElement = styleStepper(styles, { previous: t('Previous hairstyle'), next: t('Next hairstyle') }, (change: -1 | 1): void => {
    if (draft !== null) changeAppearance({ hairStyle: nextStyle(draft.appearance.hairStyle, change, CREATOR_HAIR[draft.frame]) });
  });
  const beardFold: Fold = fold(controls);
  const beards: HTMLFieldSetElement = field(beardFold.body, t('Beard'), 'creator-beards');
  const beardStyle: HTMLSpanElement = styleStepper(beards, { previous: t('Previous beard'), next: t('Next beard') }, (change: -1 | 1): void => {
    if (draft?.frame === 'man') changeAppearance({ beardStyle: nextStyle(draft.appearance.beardStyle ?? 0, change, CREATOR_BEARD) });
  });

  const swatches: readonly SwatchField[] = PALETTES.map((palette: Palette): SwatchField => swatchField(controls, palette, (picked: SwatchKey, index: number): void => changeAppearance({ [picked]: index })));
  let draft: CreatorDraft | null = null;

  const paint = (current: CreatorDraft): void => {
    for (const [frame, input] of frameInputs) input.checked = frame === current.frame;
    lookFold.open(current.frame === 'woman');
    setText(mageStyle, t(mageLook(current.appearance.mageLook).label), mageStyle.textContent !== '');
    const shape: BodyProportions = bodyProportions(current.appearance);
    for (const { part, input, value } of proportionFields) {
      const size: number = shape[part];
      input.value = String(size);
      value.value = input.value;
      setVar(input, '--creator-proportion', `${size}%`);
      const spoken: string = size === NEUTRAL_PROPORTION ? t('Neutral, {value}', { value: input.value }) : size < NEUTRAL_PROPORTION ? t('Narrower, {value}', { value: input.value }) : t('Fuller, {value}', { value: input.value });
      input.setAttribute('aria-valuetext', spoken);
    }
    setText(hairStyle, t(CREATOR_HAIR[current.frame][current.appearance.hairStyle - 1]?.label ?? 'Original'), hairStyle.textContent !== '');
    beardFold.open(current.frame === 'man');
    setText(beardStyle, t(CREATOR_BEARD[(current.appearance.beardStyle ?? 0) - 1]?.label ?? key('Clean Shaven')), beardStyle.textContent !== '');
    for (const group of swatches) {
      group.inputs.forEach((input: HTMLInputElement, index: number): void => { input.checked = current.appearance[group.key] === index; });
    }
  };

  const previewDraft = async (next: CreatorDraft, loadFrame: boolean): Promise<void> => {
    failedFold.open(false);
    const pending: Promise<boolean> | null = preview(next, loadFrame);
    if (pending === null || await pending || draft !== next) return;
    failed.textContent = t('This look could not load. Change the look to retry.');
    failedFold.open(true);
  };

  const setDraft = (next: CreatorDraft, loadFrame: boolean): void => {
    if (controls.disabled) return;
    draft = next;
    paint(next);
    void previewDraft(next, loadFrame);
  };

  const changeAppearance = (patch: Partial<HeroAppearance>): void => {
    if (draft !== null) setDraft({ ...draft, appearance: { ...draft.appearance, ...patch } }, false);
  };

  return {
    get draft(): CreatorDraft | null {
      return draft;
    },
    show(frame: CreatorFrame, appearance: HeroAppearance): void {
      draft = { frame, appearance };
      failedFold.open(false);
      paint(draft);
      root.hidden = false;
    },
    hide(): void {
      draft = null;
      root.hidden = true;
    },
    focus(): void {
      if (draft !== null) frameInputs.get(draft.frame)?.focus({ preventScroll: true });
    },
    preview(): void {
      if (draft !== null) void previewDraft(draft, true);
    },
    setBusy(busy: boolean): void {
      controls.disabled = busy;
    },
  };
}
