import type { SupporterTier } from '../../sim/content/supporter.ts';
import { key, t } from '../../sim/text/translate.ts';
import { LINK_SET } from '../launch/link-set.ts';
import { createCrestIcon } from '../site/crest-icon.ts';
import type { HudContext, PanelView } from './context.ts';
import { el, label, setClass, setText } from './dom.ts';
import { PATRON_TIER_ORDER } from './patron-roll.ts';
import type { PatronEntry, RollState } from './patron-roll.ts';

const PATRONS_LAYOUT = {
  crestSize: 13,
  maxDelayIndex: 12,
} as const;

export const PATRONS_PANEL = {
  title: key("Patrons' Stone"),
  role: key('Names of those who keep the storm lit'),
  empty: key('No name is cut here yet. Supporters can add theirs on the Support page.'),
  reading: key('Reading the stone'),
  unreachable: key('The names are too worn to read right now.'),
} as const;

export const PATRON_TIER_LABELS: Readonly<Record<SupporterTier, string>> = {
  warden: key('Warden Patrons'),
  stormkeeper: key('Stormkeepers'),
  wayfarer: key('Wayfarers'),
};

export interface PatronGroup {
  readonly tier: SupporterTier;
  readonly heading: string;
  readonly entries: readonly PatronEntry[];
}

export interface PatronFooterAction {
  readonly label: string;
  readonly note: string | null;
}

const FOOTER_ACTIONS = {
  none: { label: key('Support The Lost Storm'), note: null },
  wayfarer: { label: key('Upgrade to Stormkeeper'), note: key('Your Wayfarer pack counts toward upgrading') },
  stormkeeper: { label: key('Upgrade to Warden Patron'), note: key('Your Stormkeeper pack counts toward upgrading') },
  warden: { label: key('Manage your name on the stone'), note: null },
} as const;

export function patronGroups(entries: readonly PatronEntry[]): readonly PatronGroup[] {
  const groups: PatronGroup[] = [];
  for (const tier of PATRON_TIER_ORDER) {
    const matched: readonly PatronEntry[] = entries.filter((entry: PatronEntry): boolean => entry.tier === tier);
    if (matched.length === 0) continue;
    groups.push({ tier, heading: t(PATRON_TIER_LABELS[tier]), entries: matched });
  }
  return groups;
}

export function patronFooterAction(tier: SupporterTier | null): PatronFooterAction {
  if (tier === null) return { label: t(FOOTER_ACTIONS.none.label), note: null };
  const entry = FOOTER_ACTIONS[tier];
  return { label: t(entry.label), note: entry.note === null ? null : t(entry.note) };
}

export function patronsNote(state: RollState | null): string {
  if (state === null || state.kind === 'unreachable') return t(PATRONS_PANEL.unreachable);
  if (state.kind === 'reading') return t(PATRONS_PANEL.reading);
  return state.entries.length === 0 ? t(PATRONS_PANEL.empty) : '';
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
  const sections: HTMLDivElement = el('div', 'patron-sections', element);
  const note: HTMLDivElement = label('patron-note', '', element);
  const supportHref: string | null = LINK_SET.support;
  const foot: HTMLDivElement = el('div', 'patron-foot', element);
  const supportLink: HTMLAnchorElement = el('a', 'patron-support-link', foot);
  supportLink.href = supportHref ?? '/support/';
  supportLink.target = '_blank';
  supportLink.rel = 'noopener noreferrer';
  const supportNote: HTMLDivElement = label('patron-support-note', '', foot);
  foot.hidden = true;

  let carved: string = '';
  let lastFooterKey: string = '';

  const carve = (entries: readonly PatronEntry[]): void => {
    const next: string = JSON.stringify(entries);
    if (next === carved) return;
    carved = next;
    sections.replaceChildren();
    let index: number = 0;
    for (const group of patronGroups(entries)) {
      const section: HTMLElement = el('section', 'patron-group', sections);
      section.dataset['tier'] = group.tier;
      const heading: HTMLDivElement = el('div', 'patron-group-head', section);
      heading.append(createCrestIcon(group.tier, PATRONS_LAYOUT.crestSize));
      const title: HTMLSpanElement = el('span', 'patron-group-title', heading);
      title.textContent = group.heading;
      const list: HTMLUListElement = el('ul', 'patron-names', section);
      for (const entry of group.entries) {
        const line: HTMLLIElement = el('li', 'patron-name', list);
        line.dataset['tier'] = entry.tier;
        line.textContent = entry.displayName;
        line.style.setProperty('--i', String(Math.min(index, PATRONS_LAYOUT.maxDelayIndex)));
        index += 1;
      }
    }
  };

  const syncFooter = (online: boolean, tier: SupporterTier | null): void => {
    const visible: boolean = online && supportHref !== null;
    foot.hidden = !visible;
    if (!visible) return;
    const footerKey: string = tier ?? 'none';
    if (footerKey === lastFooterKey) return;
    lastFooterKey = footerKey;
    const action: PatronFooterAction = patronFooterAction(tier);
    supportLink.dataset['tier'] = footerKey;
    setText(supportLink, action.label, true);
    setText(supportNote, action.note ?? '', true);
    setClass(supportNote, 'shown', action.note !== null);
  };

  const syncView = (): void => {
    const roll = context.api.patrons ?? null;
    const state: RollState | null = roll?.state() ?? null;
    if (state?.kind === 'names') carve(state.entries);
    const words: string = patronsNote(state);
    setText(note, words, true);
    setClass(note, 'shown', words !== '');
    syncFooter(roll !== null, context.api.supporterTier?.() ?? null);
  };

  context.api.patrons?.subscribe(syncView);

  return {
    element,
    refresh(): void {
      context.api.patrons?.read(Date.now());
      syncView();
    },
  };
}
