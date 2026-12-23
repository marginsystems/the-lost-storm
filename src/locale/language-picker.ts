import { createDropdown, type Dropdown, type DropdownChoice } from '../hud/dropdown.ts';
import { svg } from '../hud/svg.ts';
import { t } from '../../sim/text/translate.ts';
import { LOCALES, readLocaleId } from './locales.ts';
import type { LocaleId, LocaleInfo } from './locales.ts';
import type { LanguageSwitch } from './load-locale.ts';

const GLOBE = {
  box: '0 0 16 16',
  path: 'M8 1.3a6.7 6.7 0 1 0 0 13.4a6.7 6.7 0 1 0 0-13.4M1.6 6h12.8M1.6 10h12.8M8 1.3c1.9 1.9 2.8 4.1 2.8 6.7s-.9 4.8-2.8 6.7c-1.9-1.9-2.8-4.1-2.8-6.7s.9-4.8 2.8-6.7',
  stroke: '1.1',
} as const;

const SPOKEN: readonly string[] = 'ar bg bn ca cs da el et fa fi fil gu he hi hr hu id it kn lt lv ml mr ms nl no pl ro sk sl sr sv ta te th uk ur vi'.split(' ');

export function languageChoices(spoken: boolean): readonly DropdownChoice[] {
  const written: readonly DropdownChoice[] = LOCALES.map((locale: LocaleInfo): DropdownChoice => ({ label: locale.name, value: locale.id }));
  if (!spoken) return written;
  return [...written, ...SPOKEN.map((id: string): DropdownChoice => ({ label: new Intl.DisplayNames([id], { type: 'language' }).of(id) ?? id, value: id }))];
}

export function languagePicker(parent: HTMLElement, layer: HTMLElement, current: string, extra: boolean, onChange: (id: string) => void, host: HTMLElement = layer): Dropdown {
  const dropdown: Dropdown = createDropdown(parent, { host, layer, choices: languageChoices(extra), name: t('Language'), value: current, onChange });
  dropdown.button.classList.add('language-picker');
  dropdown.list.classList.add('language-list');
  return dropdown;
}

export function titleLanguage(title: HTMLElement, language: LanguageSwitch): void {
  const holder: HTMLDivElement = document.createElement('div');
  holder.className = 'title-language';
  title.append(holder);
  const picker: Dropdown = languagePicker(holder, title, language.current, false, (id: string): void => {
    const choice: LocaleId | null = readLocaleId(id);
    if (choice === null || !language.choose(choice)) picker.select(language.current);
  });
  const globe: SVGSVGElement = svg('svg', 'title-language-globe', picker.button, { viewBox: GLOBE.box, 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': GLOBE.stroke, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  svg('path', '', globe, { d: GLOBE.path });
  picker.button.prepend(globe);
}
