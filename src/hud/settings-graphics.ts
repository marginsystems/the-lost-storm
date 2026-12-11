import type { GraphicsPreset, Quality } from '../settings/settings.ts';
import { describePreset, QUALITIES } from '../settings/settings.ts';
import type { GlitchSettings, GlitchSettingsStore } from '../glitch/glitch-settings.ts';
import type { SettingsStore } from '../settings/store.ts';
import { el, label, setText } from './dom.ts';
import { createDropdown } from './dropdown.ts';
import type { Dropdown, DropdownChoice } from './dropdown.ts';
import { key, t } from '../../sim/text/translate.ts';
import { LOCALES, readLocaleId } from '../locale/locales.ts';
import type { LocaleId, LocaleInfo } from '../locale/locales.ts';

const QUALITY_LABELS: Readonly<Record<Quality, string>> = { low: key('Low'), medium: key('Medium'), high: key('High') };

export interface LanguageChoice {
  readonly current: LocaleId;
  readonly layer: HTMLElement;
  readonly host: HTMLElement;
  choose(id: LocaleId): boolean;
}

export interface GraphicsPage {
  close(): void;
}

function mountLanguage(page: HTMLElement, language: LanguageChoice): Dropdown {
  const row: HTMLDivElement = el('div', 'set-row', page);
  const name: string = t('Language');
  label('set-name', name, row);
  const choices: readonly DropdownChoice[] = LOCALES.map((locale: LocaleInfo): DropdownChoice => ({ value: locale.id, label: locale.name }));
  const picker: Dropdown = createDropdown(row, {
    layer: language.layer,
    host: language.host,
    name,
    choices,
    value: language.current,
    onChange: (value: string): void => {
      const id: LocaleId | null = readLocaleId(value);
      if (id === null || id === language.current) return;
      if (!language.choose(id)) picker.select(language.current);
    },
  });
  return picker;
}

function switchRow(page: HTMLElement, name: string, onClick: () => void): HTMLButtonElement {
  const row: HTMLDivElement = el('div', 'set-row', page);
  label('set-name', name, row);
  const toggle: HTMLButtonElement = el('button', 'set-switch', row);
  toggle.type = 'button';
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-label', name);
  el('span', 'set-switch-knob', toggle);
  toggle.addEventListener('click', onClick);
  return toggle;
}

function mountGlitchSwitches(page: HTMLElement, glitches: GlitchSettingsStore): void {
  const world: HTMLButtonElement = switchRow(page, t('World glitches'), (): void => glitches.set({ glitches: !glitches.get().glitches }));
  const soft: HTMLButtonElement = switchRow(page, t('Soften flashes'), (): void => glitches.set({ reduceFlashes: !glitches.get().reduceFlashes }));
  const render = (current: GlitchSettings): void => {
    world.setAttribute('aria-checked', String(current.glitches));
    soft.setAttribute('aria-checked', String(current.reduceFlashes));
  };
  glitches.subscribe(render);
  render(glitches.get());
}

export function mountGraphics(page: HTMLElement, settings: SettingsStore, glitches: GlitchSettingsStore, language: LanguageChoice | null): GraphicsPage {
  const picker: Dropdown | null = language === null ? null : mountLanguage(page, language);
  const quality: HTMLDivElement = el('div', 'set-row', page);
  label('set-name', t('Quality'), quality);
  const segment: HTMLDivElement = el('div', 'set-seg', quality);
  segment.setAttribute('role', 'radiogroup');
  segment.style.setProperty('--count', String(QUALITIES.length));
  el('div', 'set-seg-thumb', segment);
  const buttons: Map<Quality, HTMLButtonElement> = new Map<Quality, HTMLButtonElement>();
  for (const level of QUALITIES) {
    const button: HTMLButtonElement = el('button', 'set-seg-btn', segment);
    button.type = 'button';
    button.textContent = t(QUALITY_LABELS[level]);
    button.setAttribute('role', 'radio');
    button.addEventListener('click', (): void => settings.setQuality(level));
    buttons.set(level, button);
  }
  const detail: HTMLDivElement = label('set-detail', '', page);

  const toggle: HTMLButtonElement = switchRow(page, t('Show frame rate'), (): void => settings.setShowFps(!settings.get().graphics.showFps));
  const lens: HTMLButtonElement = switchRow(page, t('Lens water'), (): void => settings.setLensWater(!settings.get().graphics.lensWater));
  const streak: HTMLButtonElement = switchRow(page, t('Streak effects'), (): void => settings.setStreakEffects(!settings.get().graphics.streakEffects));
  mountGlitchSwitches(page, glitches);

  const render = (): void => {
    const current: Quality = settings.get().graphics.quality;
    segment.style.setProperty('--index', String(QUALITIES.indexOf(current)));
    for (const [level, button] of buttons) button.setAttribute('aria-checked', String(level === current));
    const preset: GraphicsPreset = settings.preset();
    setText(detail, describePreset(preset), true);
    toggle.setAttribute('aria-checked', String(settings.get().graphics.showFps));
    lens.setAttribute('aria-checked', String(settings.get().graphics.lensWater));
    streak.setAttribute('aria-checked', String(settings.get().graphics.streakEffects));
  };
  settings.subscribe(render);
  render();
  return { close: (): void => picker?.close() };
}
