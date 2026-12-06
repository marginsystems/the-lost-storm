import { APPEARANCE_LIMITS, CREATOR_BEARD, CREATOR_HAIR, DEFAULT_APPEARANCE } from '../../sim/appearance.ts';
import type { CreatorFrame, HeroAppearance } from '../../sim/appearance.ts';
import { el, setText, setVar } from '../hud/dom.ts';
import { EYE_SWATCHES, HAIR_SWATCHES, SKIN_SWATCHES } from '../render/hero-appearance.ts';
import type { AppearanceSwatch } from '../render/hero-appearance.ts';
import { nextStyle } from './character-creator-model.ts';
import type { CreatorDraft } from './character-creator-model.ts';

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
  readonly inputs: readonly HTMLInputElement[];
}

export interface CharacterCreator {
  readonly draft: CreatorDraft | null;
  show(frame: CreatorFrame, appearance: HeroAppearance): void;
  hide(): void;
  focus(): void;
  setBusy(busy: boolean): void;
}

const FRAMES: readonly FrameOption[] = [{ value: 'man', label: 'Man' }, { value: 'woman', label: 'Woman' }];
const PALETTES: readonly Palette[] = [
  { key: 'skinTone', label: 'Skin tone', swatches: SKIN_SWATCHES },
  { key: 'hairColor', label: 'Hair color', swatches: HAIR_SWATCHES },
  { key: 'eyeColor', label: 'Eye color', swatches: EYE_SWATCHES },
];

function field(parent: HTMLElement, title: string, className: string): HTMLFieldSetElement {
  const group: HTMLFieldSetElement = el('fieldset', className, parent);
  el('legend', 'creator-label', group).textContent = title;
  return group;
}

function radio(parent: HTMLElement, name: string, value: string): HTMLInputElement {
  const input: HTMLInputElement = el('input', 'creator-radio', parent);
  input.type = 'radio';
  input.name = name;
  input.value = value;
  return input;
}

function swatchField(parent: HTMLElement, palette: Palette, onPick: (key: SwatchKey, index: number) => void): SwatchField {
  const fieldset: HTMLFieldSetElement = field(parent, palette.label, 'creator-palette');
  const row: HTMLDivElement = el('div', 'creator-swatches', fieldset);
  const inputs: HTMLInputElement[] = palette.swatches.map((swatch: AppearanceSwatch, index: number): HTMLInputElement => {
    const label: HTMLLabelElement = el('label', 'creator-swatch', row);
    const input: HTMLInputElement = radio(label, `creator-${palette.key}`, String(index));
    input.setAttribute('aria-label', swatch.label);
    input.addEventListener('change', (): void => {
      if (input.checked) onPick(palette.key, index);
    });
    const chip: HTMLSpanElement = el('span', 'creator-chip', label);
    chip.setAttribute('aria-hidden', 'true');
    if (index === 0) chip.dataset['original'] = 'true';
    setVar(chip, '--creator-swatch', swatch.color);
    return input;
  });
  return { key: palette.key, inputs };
}

function stepButton(parent: HTMLElement, glyph: string, title: string, go: () => void): void {
  const button: HTMLButtonElement = el('button', 'creator-step', parent);
  button.type = 'button';
  button.textContent = glyph;
  button.setAttribute('aria-label', title);
  button.addEventListener('click', go);
}

function styleStepper(parent: HTMLElement, option: string, step: (change: -1 | 1) => void): HTMLSpanElement {
  const stepper: HTMLDivElement = el('div', 'creator-stepper', parent);
  stepButton(stepper, '‹', `Previous ${option}`, (): void => step(-1));
  const label: HTMLSpanElement = el('span', 'creator-hairstyle', stepper);
  label.setAttribute('aria-live', 'polite');
  stepButton(stepper, '›', `Next ${option}`, (): void => step(1));
  stepper.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    step(event.key === 'ArrowLeft' ? -1 : 1);
  });
  return label;
}

export function createCharacterCreator(parent: HTMLElement, preview: (draft: CreatorDraft, loadFrame: boolean) => void): CharacterCreator {
  const root: HTMLElement = el('section', 'lobby-creator', parent);
  root.hidden = true;
  const heading: HTMLHeadingElement = el('h3', 'creator-heading', root);
  heading.id = 'creator-heading';
  heading.textContent = 'Appearance';
  root.setAttribute('aria-labelledby', heading.id);
  const controls: HTMLFieldSetElement = el('fieldset', 'creator-controls', root);
  const bodies: HTMLFieldSetElement = field(controls, 'Body', 'creator-bodies');
  const frameOptions: HTMLDivElement = el('div', 'creator-frames', bodies);
  const frameInputs: ReadonlyMap<CreatorFrame, HTMLInputElement> = new Map<CreatorFrame, HTMLInputElement>(FRAMES.map((option: FrameOption): [CreatorFrame, HTMLInputElement] => {
    const label: HTMLLabelElement = el('label', 'creator-frame', frameOptions);
    const input: HTMLInputElement = radio(label, 'creator-frame', option.value);
    el('span', 'creator-frame-name', label).textContent = option.label;
    input.addEventListener('change', (): void => {
      if (input.checked && draft !== null && option.value !== draft.frame) setDraft({ ...draft, frame: option.value }, true);
    });
    return [option.value, input];
  }));

  const build: HTMLDivElement = el('div', 'creator-build', controls);
  const buildHead: HTMLDivElement = el('div', 'creator-build-head', build);
  const buildLabel: HTMLLabelElement = el('label', 'creator-label', buildHead);
  buildLabel.htmlFor = 'creator-physique';
  buildLabel.textContent = 'Physique';
  const value: HTMLOutputElement = el('output', 'creator-physique-value', buildHead);
  value.htmlFor.value = buildLabel.htmlFor;
  value.setAttribute('aria-hidden', 'true');
  const range: HTMLInputElement = el('input', 'creator-range', build);
  range.id = buildLabel.htmlFor;
  range.type = 'range';
  range.min = '0';
  range.max = String(APPEARANCE_LIMITS.physique);
  range.step = '1';
  range.addEventListener('input', (): void => changeAppearance({ physique: range.valueAsNumber }));
  const scale: HTMLDivElement = el('div', 'creator-scale', build);
  scale.setAttribute('aria-hidden', 'true');
  el('span', '', scale).textContent = 'Lean';
  el('span', '', scale).textContent = 'Fuller';

  const styles: HTMLFieldSetElement = field(controls, 'Hairstyle', 'creator-styles');
  const hairStyle: HTMLSpanElement = styleStepper(styles, 'hairstyle', (change: -1 | 1): void => {
    if (draft !== null) changeAppearance({ hairStyle: nextStyle(draft.appearance.hairStyle, change, CREATOR_HAIR[draft.frame]) });
  });
  const beards: HTMLFieldSetElement = field(controls, 'Beard', 'creator-beards');
  const beardStyle: HTMLSpanElement = styleStepper(beards, 'beard', (change: -1 | 1): void => {
    if (draft?.frame === 'man') changeAppearance({ beardStyle: nextStyle(draft.appearance.beardStyle ?? 0, change, CREATOR_BEARD) });
  });

  const swatches: readonly SwatchField[] = PALETTES.map((palette: Palette): SwatchField => swatchField(controls, palette, (key: SwatchKey, index: number): void => changeAppearance({ [key]: index })));
  let draft: CreatorDraft | null = null;

  const paint = (current: CreatorDraft): void => {
    for (const [frame, input] of frameInputs) input.checked = frame === current.frame;
    range.value = String(current.appearance.physique);
    setVar(range, '--creator-physique', `${current.appearance.physique}%`);
    const neutral: boolean = current.appearance.physique === DEFAULT_APPEARANCE.physique;
    value.value = neutral ? 'Neutral' : range.value;
    const direction: string = current.appearance.physique < DEFAULT_APPEARANCE.physique ? 'Lean' : 'Fuller';
    range.setAttribute('aria-valuetext', neutral ? `Neutral, ${range.value}` : `${direction}, ${range.value}`);
    setText(hairStyle, CREATOR_HAIR[current.frame][current.appearance.hairStyle - 1]?.label ?? 'Original', hairStyle.textContent !== '');
    beards.hidden = current.frame !== 'man';
    setText(beardStyle, CREATOR_BEARD[(current.appearance.beardStyle ?? 0) - 1]?.label ?? 'Clean Shaven', beardStyle.textContent !== '');
    for (const group of swatches) {
      group.inputs.forEach((input: HTMLInputElement, index: number): void => { input.checked = current.appearance[group.key] === index; });
    }
  };

  const setDraft = (next: CreatorDraft, loadFrame: boolean): void => {
    if (controls.disabled) return;
    draft = next;
    paint(next);
    preview(next, loadFrame);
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
    setBusy(busy: boolean): void {
      controls.disabled = busy;
    },
  };
}
