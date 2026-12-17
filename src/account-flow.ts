import type { AccountService, AccountState, EmailOffer, EmailStartResult, EmailVerifyResult, EverywhereOutcome, SignInResult, SignOutResult } from './backend/account.ts';
import type { Timers } from './backend/backend.ts';
import type { DeviceClaim, DeviceSignIn, DeviceStart } from './backend/device-sign-in.ts';
import type { AskEnd } from './google-identity.ts';
import type { AccountView, TitleAccount } from './title-account.ts';
import { key } from '../sim/text/translate.ts';

export interface GoogleAnswer {
  readonly onToken: (accessToken: string) => void;
  readonly onEnd: (end: AskEnd) => void;
}

export interface BrowserLink {
  readonly device: DeviceSignIn;
  readonly open: (code: string) => void;
}

interface Waiting {
  cancel: (() => void) | null;
}

export interface AccountFlowOptions {
  readonly account: AccountService;
  readonly view: TitleAccount;
  readonly timers: Timers;
  readonly showButton: (clientId: string, answer: GoogleAnswer) => Promise<boolean>;
  readonly offerEmail: (offer: EmailOffer | null) => void;
  readonly reload: () => void;
  readonly setBusy: (busy: boolean) => void;
  readonly beforeSignIn: () => void;
  readonly browser?: BrowserLink;
}

export interface AccountFlow {
  start(): Promise<void>;
  refresh(note: string): Promise<void>;
  ask(): boolean;
  askBrowser(): Promise<void>;
  signOut(): Promise<void>;
  signOutEverywhere(): Promise<void>;
  sendEmailCode(email: string, turnstileToken: string): Promise<EmailStartResult>;
  verifyEmailCode(email: string, code: string): Promise<EmailVerifyResult>;
}

export const ACCOUNT_NOTES: { readonly none: string; readonly failed: string; readonly blocked: string; readonly unsynced: string; readonly browserWaiting: string; readonly browserExpired: string; readonly everywhereFailed: string } = {
  none: '',
  browserWaiting: key('Approve code {code} in your browser.'),
  browserExpired: key('The code expired. Try again.'),
  failed: key('Sign-in did not work. Try again.'),
  blocked: key('Your browser blocked the Google window. Allow pop-ups for this site and try again.'),
  unsynced: key('Your latest progress has not reached the cloud yet. Try again in a moment.'),
  everywhereFailed: key('Signing out everywhere did not work. Try again.'),
};

export const ACCOUNT_RETRY: { readonly delaysMs: readonly number[] } = { delaysMs: [1500, 3000, 6000, 12_000, 24_000, 48_000] };

function viewOf(state: AccountState, google: boolean, browser: boolean = false): AccountView {
  if (state.kind === 'signed-in') return { kind: 'signed-in', method: state.method, name: state.name, everywhere: state.everywhere };
  if (state.kind === 'guest' && browser) return { kind: 'browser' };
  if (state.kind === 'guest') return { kind: 'guest', google, email: state.email !== null };
  return { kind: 'hidden' };
}

export function createAccountFlow(options: AccountFlowOptions): AccountFlow {
  const { account, view, timers, showButton, offerEmail, reload, setBusy, beforeSignIn, browser } = options;
  const browserOnly: boolean = browser !== undefined;
  let current: AccountState = { kind: 'unreachable' };
  let busy: boolean = false;
  let turn: number = 0;
  let retries: number = 0;
  let cancelRetry: (() => void) | null = null;
  let offered: boolean = false;
  let exchanging: boolean = false;
  let waiting: Waiting | null = null;

  const hold = (next: boolean): void => {
    busy = next;
    setBusy(next);
  };

  const retryLater = (note: string): void => {
    const delay: number | undefined = ACCOUNT_RETRY.delaysMs[retries];
    if (delay === undefined) return;
    retries += 1;
    cancelRetry = timers.after(delay, (): void => {
      cancelRetry = null;
      void refresh(note);
    });
  };

  const present = async (state: AccountState, note: string): Promise<void> => {
    turn += 1;
    const mine: number = turn;
    cancelRetry?.();
    cancelRetry = null;
    current = state;
    let google: boolean = false;
    if (state.kind === 'guest' && !browserOnly) {
      google = state.google !== null && (await showButton(state.google.clientId, { onToken, onEnd }));
      if (mine !== turn) return;
      if (!google && state.email === null) current = { kind: 'unreachable' };
    }
    offerEmail(current.kind === 'guest' && !browserOnly ? current.email : null);
    offered = google;
    view.signingIn('idle');
    view.show(viewOf(current, google, browserOnly), note);
    if (current.kind === 'unreachable') retryLater(note);
    else retries = 0;
  };

  const refresh = async (note: string): Promise<void> => {
    if (busy) return;
    const mine: number = turn;
    const state: AccountState = await account.load();
    if (mine !== turn) return;
    await present(state, note);
  };

  const exchange = async (accessToken: string): Promise<void> => {
    if (busy) {
      view.signingIn('idle');
      return;
    }
    hold(true);
    exchanging = true;
    view.signingIn('exchanging');
    beforeSignIn();
    const result: SignInResult = await account.signIn(accessToken);
    if (result.kind === 'reload') {
      reload();
      return;
    }
    exchanging = false;
    hold(false);
    retries = 0;
    await present(result.state, ACCOUNT_NOTES.failed);
  };

  function onToken(accessToken: string): void {
    void exchange(accessToken);
  }

  function onEnd(end: AskEnd): void {
    if (exchanging) return;
    view.signingIn('idle');
    if (busy || end === 'closed') return;
    view.show(viewOf(current, offered), end === 'blocked' ? ACCOUNT_NOTES.blocked : ACCOUNT_NOTES.failed);
  }

  const settleBrowser = async (note: string): Promise<void> => {
    waiting = null;
    hold(false);
    retries = 0;
    await present(current, note);
  };

  const pollBrowser = (link: BrowserLink, secret: string, leftMs: number, intervalMs: number): void => {
    const mine: Waiting | null = waiting;
    if (mine === null) return;
    const answer = async (): Promise<void> => {
      const claim: DeviceClaim = await link.device.claim(secret);
      if (waiting !== mine) return;
      if (claim.kind === 'reload') {
        reload();
        return;
      }
      if (claim.kind === 'pending' && leftMs > intervalMs) {
        pollBrowser(link, secret, leftMs - intervalMs, intervalMs);
        return;
      }
      await settleBrowser(claim.kind === 'failed' ? ACCOUNT_NOTES.failed : ACCOUNT_NOTES.browserExpired);
    };
    mine.cancel = timers.after(intervalMs, (): void => {
      mine.cancel = null;
      void answer();
    });
  };

  const askBrowser = async (): Promise<void> => {
    if (browser === undefined) return;
    if (waiting !== null) {
      waiting.cancel?.();
      await settleBrowser(ACCOUNT_NOTES.none);
      return;
    }
    if (busy || current.kind !== 'guest') return;
    hold(true);
    view.signingIn('asking');
    beforeSignIn();
    const mine: Waiting = { cancel: null };
    waiting = mine;
    const started: DeviceStart = await browser.device.start();
    if (waiting !== mine) return;
    if (started.kind !== 'started') {
      await settleBrowser(ACCOUNT_NOTES.failed);
      return;
    }
    browser.open(started.device.code);
    view.show(viewOf(current, false, true), ACCOUNT_NOTES.browserWaiting, { code: started.device.code });
    pollBrowser(browser, started.device.secret, started.device.expiresInMs, started.device.intervalMs);
  };

  const verifyEmailCode = async (email: string, code: string): Promise<EmailVerifyResult> => {
    if (busy) return { kind: 'wait', afterMs: null };
    hold(true);
    beforeSignIn();
    const result: EmailVerifyResult = await account.verifyEmail(email, code);
    if (result.kind === 'reload') {
      reload();
      return result;
    }
    hold(false);
    if (result.kind === 'failed') {
      retries = 0;
      await present(result.state, ACCOUNT_NOTES.failed);
    }
    return result;
  };

  return {
    async start(): Promise<void> {
      await present(await account.load(), ACCOUNT_NOTES.none);
    },
    refresh,
    ask(): boolean {
      if (busy || current.kind !== 'guest' || !offered) return false;
      view.signingIn('asking');
      return true;
    },
    askBrowser,
    sendEmailCode: (email: string, turnstileToken: string): Promise<EmailStartResult> => account.startEmail(email, turnstileToken),
    verifyEmailCode,
    async signOut(): Promise<void> {
      if (busy || current.kind !== 'signed-in') return;
      hold(true);
      const result: SignOutResult = await account.signOut();
      if (result === 'reload') {
        reload();
        return;
      }
      hold(false);
      view.show(viewOf(current, false), ACCOUNT_NOTES.unsynced);
    },
    async signOutEverywhere(): Promise<void> {
      if (busy || current.kind !== 'signed-in' || !current.everywhere) return;
      hold(true);
      const result: EverywhereOutcome = await account.signOutEverywhere();
      if (result === 'reload') {
        reload();
        return;
      }
      hold(false);
      view.show(viewOf(current, false), ACCOUNT_NOTES.everywhereFailed);
    },
  };
}
