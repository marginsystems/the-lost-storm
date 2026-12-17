import type { SignInMethod } from './backend/api.ts';
import type { Timers } from './backend/backend.ts';
import { key, t } from '../sim/text/translate.ts';
import type { TextParams } from '../sim/text/translate.ts';

export type AccountView =
  | { readonly kind: 'hidden' }
  | { readonly kind: 'guest'; readonly google: boolean; readonly email: boolean }
  | { readonly kind: 'browser' }
  | { readonly kind: 'signed-in'; readonly method: SignInMethod; readonly name: string | null; readonly everywhere: boolean };

export interface AccountPart {
  textContent: string | null;
  toggleAttribute(name: string, force: boolean): boolean;
  setAttribute(name: string, value: string): void;
}

export interface AccountRoot {
  readonly dataset: Record<string, string | undefined>;
  readonly classList: { add(...names: string[]): void; remove(...names: string[]): void };
}

export interface TitleAccountParts {
  readonly root: AccountRoot;
  readonly button: AccountPart;
  readonly browser: AccountPart;
  readonly email: AccountPart;
  readonly line: AccountPart;
  readonly method: AccountPart;
  readonly name: AccountPart;
  readonly everywhere: AccountPart;
  readonly note: AccountPart;
}

export type SigningIn = 'idle' | 'asking' | 'exchanging';

export interface TitleAccount {
  show(view: AccountView, note: string, values?: TextParams): void;
  signingIn(state: SigningIn): void;
}

export const TITLE_ACCOUNT: { readonly swapMs: number; readonly busyAttribute: string; readonly fallbackName: string; readonly methods: Readonly<Record<SignInMethod, string>> } = {
  swapMs: 280,
  busyAttribute: 'data-busy',
  fallbackName: key('Signed in'),
  methods: { google: key('Google'), email: key('Email') },
};

export function offersSignIn(view: AccountView): boolean {
  return view.kind === 'browser' || (view.kind === 'guest' && (view.google || view.email));
}

function sameView(left: AccountView | null, right: AccountView): boolean {
  return left !== null && JSON.stringify(left) === JSON.stringify(right);
}

export function createTitleAccount(parts: TitleAccountParts, timers: Timers): TitleAccount {
  let shown: AccountView | null = null;
  let shownNote: string = '';
  let shownValues: string = '';
  let cancelSwap: (() => void) | null = null;

  const apply = (view: AccountView, note: string, values: TextParams): void => {
    cancelSwap = null;
    parts.button.toggleAttribute('hidden', view.kind !== 'guest' || !view.google);
    parts.browser.toggleAttribute('hidden', view.kind !== 'browser');
    parts.email.toggleAttribute('hidden', view.kind !== 'guest' || !view.email);
    parts.line.toggleAttribute('hidden', view.kind !== 'signed-in');
    const everywhere: boolean = view.kind === 'signed-in' && view.everywhere;
    parts.everywhere.toggleAttribute('hidden', !everywhere);
    parts.root.dataset['everywhere'] = everywhere ? 'on' : 'off';
    parts.method.textContent = view.kind === 'signed-in' ? t(TITLE_ACCOUNT.methods[view.method]) : '';
    parts.name.textContent = view.kind === 'signed-in' ? (view.name ?? t(TITLE_ACCOUNT.fallbackName)) : '';
    parts.note.textContent = t(note, values);
    parts.note.toggleAttribute('hidden', note === '');
    parts.root.dataset['state'] = view.kind;
    if (view.kind !== 'hidden' || note !== '') parts.root.classList.add('shown');
  };

  return {
    signingIn(state: SigningIn): void {
      for (const button of [parts.button, parts.browser]) {
        button.toggleAttribute(TITLE_ACCOUNT.busyAttribute, state !== 'idle');
        button.setAttribute('aria-busy', state === 'idle' ? 'false' : 'true');
        button.toggleAttribute('disabled', state === 'exchanging');
      }
    },
    show(view: AccountView, note: string, values: TextParams = {}): void {
      const valued: string = JSON.stringify(values);
      if (sameView(shown, view) && note === shownNote && valued === shownValues) return;
      const first: boolean = shown === null;
      shown = view;
      shownNote = note;
      shownValues = valued;
      cancelSwap?.();
      cancelSwap = null;
      if (first) {
        apply(view, note, values);
        return;
      }
      parts.root.classList.remove('shown');
      cancelSwap = timers.after(TITLE_ACCOUNT.swapMs, (): void => {
        apply(view, note, values);
      });
    },
  };
}
