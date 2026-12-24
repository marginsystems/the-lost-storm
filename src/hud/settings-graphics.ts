import { AUTO_DISPLAY, BLOOM, FILTERS, RESOLUTIONS, SAMPLES, SHADOWS } from '../settings/display.ts';
import type { Display } from '../settings/display.ts';
import type { GraphicsPreset, Quality } from '../settings/settings.ts';
import { describePreset, QUALITIES } from '../settings/settings.ts';
import type { GlitchSettings, GlitchSettingsStore } from '../glitch/glitch-settings.ts';
import type { SettingsStore } from '../settings/store.ts';
import { el, label, setText } from './dom.ts';
import { languagePicker } from '../locale/language-picker.ts';
import type { Dropdown } from './dropdown.ts';
import { key, t } from '../../sim/text/translate.ts';
import { readLocaleId } from '../locale/locales.ts';
import type { LocaleId } from '../locale/locales.ts';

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
  const picker = languagePicker(row, language.layer, language.current, false, (value: string): void => {
    const id = readLocaleId(value);
    if (id !== null && id !== language.current && !language.choose(id)) picker.select(language.current);
  }, language.host);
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
  page.classList.add('display-settings');
  const rows: (() => void)[] = [];
  const choices = <T extends string>(name: string, options: readonly T[], names: Readonly<Record<T, string>>, read: () => T, change: (value: T) => void): void => {
    const row = el('div', 'set-row', page);
    label('set-name', name, row);
    const segment = el('div', 'set-seg', row);
    segment.setAttribute('role', 'radiogroup');
    segment.setAttribute('aria-label', name);
    segment.style.setProperty('--count', String(options.length));
    el('div', 'set-seg-thumb', segment);
    const buttons = new Map<T, HTMLButtonElement>();
    for (const level of options) {
      const button = el('button', 'set-seg-btn', segment);
      button.type = 'button';
      button.textContent = names[level];
      button.setAttribute('role', 'radio');
      button.addEventListener('click', (): void => change(level));
      buttons.set(level, button);
    }
    rows.push((): void => {
      const current: T = read();
      segment.style.setProperty('--index', String(options.indexOf(current)));
      for (const [level, button] of buttons) button.setAttribute('aria-checked', String(level === current));
    });
  };
  const display = (): Display => settings.get().graphics.display ?? AUTO_DISPLAY;
  const auto: string = t('Auto');
  const off: string = t('Off');
  choices(t('Quality'), QUALITIES, { low: t(QUALITY_LABELS.low), medium: t(QUALITY_LABELS.medium), high: t(QUALITY_LABELS.high) }, (): Quality => settings.get().graphics.quality, (quality: Quality): void => settings.setQuality(quality));
  choices(t('Resolution'), RESOLUTIONS, { auto, '1': '1×', '1.5': '1.5×', '2': '2×', native: t('Native') }, (): Display['resolution'] => display().resolution, (resolution: Display['resolution']): void => settings.setDisplay({ resolution }));
  const detail = label('set-detail', '', page);
  choices('MSAA', SAMPLES, { auto, off, '2': '2×', '4': '4×' }, (): Display['samples'] => display().samples, (samples: Display['samples']): void => settings.setDisplay({ samples }));
  choices(t('Post AA'), FILTERS, { auto, off, fxaa: 'FXAA', taa: 'TAA' }, (): Display['filter'] => display().filter, (filter: Display['filter']): void => settings.setDisplay({ filter }));
  const restart = label('set-detail display-status', '', page);
  restart.setAttribute('role', 'status');
  choices(t('Shadows'), SHADOWS, { auto, off, '1024': '1K', '2048': '2K' }, (): Display['shadows'] => display().shadows, (shadows: Display['shadows']): void => settings.setDisplay({ shadows }));
  choices(t('Bloom'), BLOOM, { auto, off, on: t('On') }, (): Display['bloom'] => display().bloom, (bloom: Display['bloom']): void => settings.setDisplay({ bloom }));
  const foot = el('div', 'display-foot', page);
  const summary = label('set-detail', '', foot);
  summary.setAttribute('role', 'status');
  const reset = el('button', 'set-text-btn display-reset', foot);
  reset.type = 'button';
  reset.textContent = t('Restore automatic settings');
  reset.addEventListener('click', (): void => settings.resetGraphics());

  const toggle: HTMLButtonElement = switchRow(page, t('Show frame rate'), (): void => settings.setShowFps(!settings.get().graphics.showFps));
  const lens: HTMLButtonElement = switchRow(page, t('Lens water'), (): void => settings.setLensWater(!settings.get().graphics.lensWater));
  const streak: HTMLButtonElement = switchRow(page, t('Streak effects'), (): void => settings.setStreakEffects(!settings.get().graphics.streakEffects));
  mountGlitchSwitches(page, glitches);

  const render = (): void => {
    for (const update of rows) update();
    const preset: GraphicsPreset = settings.preset();
    const resolution = display().resolution;
    setText(detail, resolution === 'auto' ? t('Auto adjusts resolution for frame rate. Native locks it to your display.') : t('Fixed resolution. The game will not lower it to improve frame rate.'), true);
    setText(summary, settings.preparing() ? t('Preparing the new look. It appears in a moment.') : describePreset(preset, false), true);
    restart.dataset['pending'] = String(settings.restartRequired());
    setText(restart, settings.restartRequired() ? t('Restart the game to apply MSAA. Other changes apply now.') : t('TAA reduces shimmer in motion. FXAA smooths edges at a lower cost.'), true);
    toggle.setAttribute('aria-checked', String(settings.get().graphics.showFps));
    lens.setAttribute('aria-checked', String(settings.get().graphics.lensWater));
    streak.setAttribute('aria-checked', String(settings.get().graphics.streakEffects));
  };
  settings.subscribe(render);
  render();
  return { close: (): void => picker?.close() };
}
