import { key, t } from '../../sim/text/translate.ts';
import { el, label, setText } from '../hud/dom.ts';
import { mountAppearOffline } from './appear-offline.ts';
import privacyCss from './privacy-page.css?inline';
import type { SocialFlow, SocialState } from './social-flow.ts';

export const PRIVACY_PAGE = {
  leaveMs: 600,
  hides: key('You are left out of the online list, the ladder’s online list and your friends’ lists. Whispers, party invites and teleport requests cannot reach you.'),
  shows: key('Players still see you in the Hideout, in a party, and when you speak in General.'),
  blocked: key('Blocked players'),
  nobody: key('You have not blocked anyone.'),
} as const;

export type PrivacyControls = Pick<SocialFlow, 'state' | 'subscribe' | 'setAppearOffline' | 'unblock' | 'readPrivacy'>;

export function mountPrivacyPage(page: HTMLElement, controls: PrivacyControls): void {
  const style: HTMLStyleElement = el('style', '', page);
  style.textContent = privacyCss;
  mountAppearOffline(page, controls);
  label('set-detail privacy-note', t(PRIVACY_PAGE.hides), page);
  label('set-detail privacy-note', t(PRIVACY_PAGE.shows), page);
  label('set-name privacy-heading', t(PRIVACY_PAGE.blocked), page);
  const list: HTMLUListElement = el('ul', 'privacy-blocked', page);
  const empty: HTMLDivElement = el('div', 'privacy-empty', page);
  label('set-detail privacy-empty-text', t(PRIVACY_PAGE.nobody), empty);
  const said: HTMLDivElement = el('div', 'privacy-empty', page);
  const saidText: HTMLDivElement = label('set-detail privacy-empty-text', '', said);
  saidText.setAttribute('role', 'status');
  const rows: Map<string, HTMLLIElement> = new Map<string, HTMLLIElement>();

  const rowFor = (name: string): HTMLLIElement => {
    const row: HTMLLIElement = el('li', 'privacy-row', list);
    const line: HTMLDivElement = el('div', 'privacy-row-inner', row);
    label('set-name privacy-name', name, line);
    const button: HTMLButtonElement = el('button', 'set-text-btn', line);
    button.type = 'button';
    button.textContent = t('Unblock');
    button.setAttribute('aria-label', t('Unblock {name}', { name }));
    button.addEventListener('click', (): void => controls.unblock(name));
    return row;
  };

  controls.subscribe((state: SocialState): void => {
    const names: readonly string[] = state.blocked ?? [];
    empty.classList.toggle('shown', state.blocked !== null && names.length === 0 && state.blockNote === '');
    said.classList.toggle('shown', state.blockNote !== '');
    if (state.blockNote !== '') setText(saidText, state.blockNote, true);
    for (const [name, row] of rows) {
      if (names.includes(name)) continue;
      rows.delete(name);
      row.inert = true;
      row.classList.add('leaving');
      window.setTimeout((): void => row.remove(), PRIVACY_PAGE.leaveMs);
    }
    for (const name of names) if (!rows.has(name)) rows.set(name, rowFor(name));
  });
}
