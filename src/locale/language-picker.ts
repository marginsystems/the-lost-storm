import { createDropdown, type Dropdown, type DropdownChoice } from '../hud/dropdown.ts';
import { t } from '../../sim/text/translate.ts';
import { LOCALES, readLocaleId } from './locales.ts';
import type { LocaleId } from './locales.ts';
import type { LanguageSwitch } from './load-locale.ts';

const FLAGS: Record<LocaleId, string> = { en: '🇬🇧', de: '🇩🇪', fr: '🇫🇷', es: '🇪🇸', pt: '🇧🇷', ru: '🇷🇺', zh: '🇨🇳', ko: '🇰🇷', tr: '🇹🇷', ja: '🇯🇵' };

export function languagePicker(parent: HTMLElement, layer: HTMLElement, current: string, extra: boolean, onChange: (id: string) => void, host: HTMLElement = layer): Dropdown {
  const choices: DropdownChoice[] = [];
  for (const locale of LOCALES) choices.push({ label: `${FLAGS[locale.id]} ${locale.name}`, value: locale.id });
  if (extra) {
    for (const id of 'ar bg bn ca cs da el et fa fi fil gu he hi hr hu id it kn lt lv ml mr ms nl no pl ro sk sl sr sv ta te th uk ur vi'.split(' ')) {
      choices.push({ label: new Intl.DisplayNames([id], { type: 'language' }).of(id) ?? id, value: id });
    }
  }
  const dropdown = createDropdown(parent, { host, layer, choices, name: t('Language'), value: current, onChange });
  dropdown.button.classList.add('language-picker');
  dropdown.list.classList.add('language-list');
  return dropdown;
}

export function titleLanguage(title: HTMLElement, language: LanguageSwitch): void {
  const label = document.createElement('label');
  label.className = 'title-language';
  label.textContent = `🌐 ${t('Language')}`;
  title.append(label);
  const picker = languagePicker(label, title, language.current, false, (id: string): void => {
    const choice = readLocaleId(id);
    if (choice === null || !language.choose(choice)) picker.select(language.current);
  });
}
