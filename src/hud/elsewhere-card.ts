import type { AccountService, AccountState } from '../backend/account.ts';
import type { Backend } from '../backend/backend.ts';
import type { Play } from '../backend/play.ts';
import { watchSaveNotice } from './save-notice.ts';
import { el, label } from './dom.ts';
import { key, t } from '../../sim/text/translate.ts';

export const ELSEWHERE_CARD = {
  text: key('This character was opened in another tab or on another device.'),
  action: key('Play here instead'),
  notYou: key('Not you?'),
  everywhere: key('Sign out everywhere'),
  everywhereFailed: key('That did not work. Try again.'),
  shownClass: 'on',
  notYouClass: 'not-you',
} as const;

export interface Elsewhere {
  readonly replaced: boolean;
}

export interface NotYou {
  readonly offered: () => Promise<boolean>;
  readonly signOutEverywhere: () => Promise<boolean>;
}

export function notYouFor(account: Pick<AccountService, 'load' | 'signOutEverywhere'> | null): NotYou | null {
  if (account === null) return null;
  return {
    offered: async (): Promise<boolean> => {
      const state: AccountState = await account.load();
      return state.kind === 'signed-in' && state.everywhere;
    },
    signOutEverywhere: async (): Promise<boolean> => (await account.signOutEverywhere()) === 'reload',
  };
}

function notYouRow(panel: HTMLElement, card: HTMLElement, notYou: NotYou, buttons: readonly HTMLButtonElement[], playHere: () => void): (shown: boolean) => void {
  const row: HTMLDivElement = el('div', 'elsewhere-not-you', panel);
  const inner: HTMLDivElement = el('div', 'elsewhere-not-you-inner', row);
  const ask: HTMLDivElement = label('elsewhere-not-you-text', t(ELSEWHERE_CARD.notYou), inner);
  const everywhere: HTMLButtonElement = el('button', 'elsewhere-everywhere', inner);
  everywhere.type = 'button';
  everywhere.textContent = t(ELSEWHERE_CARD.everywhere);
  everywhere.tabIndex = -1;
  const signOut = async (): Promise<void> => {
    for (const button of [...buttons, everywhere]) button.disabled = true;
    if (await notYou.signOutEverywhere()) {
      playHere();
      return;
    }
    ask.textContent = t(ELSEWHERE_CARD.everywhereFailed);
    for (const button of [...buttons, everywhere]) button.disabled = false;
  };
  everywhere.addEventListener('click', (): void => {
    void signOut();
  });
  return (shown: boolean): void => {
    everywhere.tabIndex = shown ? 0 : -1;
    card.classList.toggle(ELSEWHERE_CARD.notYouClass, shown);
  };
}

export function watchElsewhere(hud: HTMLElement, play: Play, playHere: () => void, saving: Pick<Backend, 'state' | 'subscribe'>, notYou: NotYou | null = null): Elsewhere {
  let replaced: boolean = false;
  watchSaveNotice(hud, saving, playHere);
  const card: HTMLDivElement = el('div', 'elsewhere-card', hud);
  card.setAttribute('role', 'alertdialog');
  card.setAttribute('aria-hidden', 'true');
  const panel: HTMLDivElement = el('div', 'elsewhere-panel', card);
  label('elsewhere-text', t(ELSEWHERE_CARD.text), panel);
  const button: HTMLButtonElement = el('button', 'elsewhere-here', panel);
  button.type = 'button';
  button.textContent = t(ELSEWHERE_CARD.action);
  button.tabIndex = -1;
  button.addEventListener('click', (): void => {
    button.disabled = true;
    playHere();
  });
  const showNotYou: ((shown: boolean) => void) | null = notYou === null ? null : notYouRow(panel, card, notYou, [button], playHere);
  play.onReplaced((): void => {
    replaced = true;
    card.classList.add(ELSEWHERE_CARD.shownClass);
    card.setAttribute('aria-hidden', 'false');
    button.tabIndex = 0;
    button.focus({ preventScroll: true });
    if (notYou === null || showNotYou === null) return;
    void (async (): Promise<void> => {
      showNotYou(await notYou.offered());
    })();
  });
  return {
    get replaced(): boolean {
      return replaced;
    },
  };
}
