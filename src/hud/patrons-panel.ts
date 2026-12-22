import { key, t } from '../../sim/text/translate.ts';
import type { HudContext, PanelView } from './context.ts';
import { el, label, setClass, setText } from './dom.ts';
import type { RollState } from './patron-roll.ts';

export const PATRONS_PANEL = {
  title: key("Patrons' Stone"),
  role: key('Names of those who keep the storm lit'),
  empty: key('No name is cut here yet. Warden Patrons can add theirs on the Support page.'),
  reading: key('Reading the stone'),
  unreachable: key('The names are too worn to read right now.'),
} as const;

export function patronsNote(state: RollState | null): string {
  if (state === null || state.kind === 'unreachable') return t(PATRONS_PANEL.unreachable);
  if (state.kind === 'reading') return t(PATRONS_PANEL.reading);
  return state.names.length === 0 ? t(PATRONS_PANEL.empty) : '';
}

export function createPatronsPanel(parent: HTMLElement, context: HudContext): PanelView {
  const element: HTMLDivElement = el('div', 'hud-panel right beside trade-panel patrons-panel', parent);
  element.dataset['tab'] = t('Patrons');
  element.addEventListener('contextmenu', (event: MouseEvent): void => {
    event.preventDefault();
  });
  const head: HTMLDivElement = el('div', 'trade-head', element);
  const naming: HTMLDivElement = el('div', 'trade-naming', head);
  label('panel-title', t(PATRONS_PANEL.title), naming);
  label('trade-role', t(PATRONS_PANEL.role), naming);
  const list: HTMLUListElement = el('ul', 'patron-names', element);
  const note: HTMLDivElement = label('patron-note', '', element);
  let carved: string = '';

  const carve = (names: readonly string[]): void => {
    const next: string = JSON.stringify(names);
    if (next === carved) return;
    carved = next;
    list.replaceChildren();
    names.forEach((name: string, at: number): void => {
      const line: HTMLLIElement = el('li', 'patron-name', list);
      line.textContent = name;
      line.style.setProperty('--i', String(Math.min(at, 12)));
    });
  };

  return {
    element,
    refresh(): void {
      const roll = context.api.patrons ?? null;
      roll?.read(Date.now());
      const state: RollState | null = roll?.state() ?? null;
      if (state?.kind === 'names') carve(state.names);
      const words: string = patronsNote(state);
      setText(note, words, true);
      setClass(note, 'shown', words !== '');
    },
  };
}
