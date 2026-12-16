import { createDeviceApi } from '../backend/device-api.ts';
import type { DeviceApi, DeviceApproveAnswer } from '../backend/device-api.ts';
import { readServerUrl } from '../backend/server-url.ts';
import type { ServerUrl } from '../backend/server-url.ts';
import { mountSiteHeader } from '../site/header.ts';
import type { MountedSiteHeader } from '../site/header.ts';
import type { SiteAuthState } from '../site/site-auth.ts';
import { key, t } from '../../sim/text/translate.ts';
import { approveStep, codeFromQuery } from './approve-step.ts';
import type { ApproveOutcome, ApproveStep } from './approve-step.ts';

interface Shown {
  readonly kicker: string;
  readonly title: string;
  readonly body: string;
  readonly name: string;
  readonly code: string | null;
  readonly action: 'approve' | 'sign-in' | null;
  readonly busy: boolean;
}

export const LINK_PAGE: { readonly swapMs: number; readonly requestMs: number } = { swapMs: 260, requestMs: 8000 };

const TEXT = {
  kicker: key('Desktop app'),
  noCodeTitle: key('This link has no code'),
  noCodeBody: key('Press Sign in with your browser in The Lost Storm app to get a new link.'),
  loadingTitle: key('Checking your account'),
  loadingBody: key('One moment.'),
  offlineTitle: key('The server cannot be reached'),
  offlineBody: key('Try again in a moment.'),
  signInTitle: key('Sign in to approve the app'),
  signInBody: key('Sign in on this page first. The app will then sign in to the same account.'),
  confirmTitle: key('Sign in the app?'),
  confirmBody: key('The Lost Storm app asks to sign in as'),
  confirmCheck: key('Approve only if the app shows this code.'),
  failedBody: key('That did not go through. Try again.'),
  approvedTitle: key('The app is signed in'),
  approvedBody: key('You can close this tab and go back to the app.'),
  expiredTitle: key('This code has expired'),
  expiredBody: key('Press Sign in with your browser in the app again for a new code.'),
  approve: key('Approve'),
  approving: key('Approving…'),
  signIn: key('Sign in'),
} as const;

function plain(title: string, body: string): Shown {
  return { kicker: t(TEXT.kicker), title: t(title), body: t(body), name: '', code: null, action: null, busy: false };
}

const PLAIN_STEPS: Readonly<Record<'no-code' | 'loading' | 'offline' | 'approved' | 'expired', readonly [string, string]>> = {
  'no-code': [TEXT.noCodeTitle, TEXT.noCodeBody],
  loading: [TEXT.loadingTitle, TEXT.loadingBody],
  offline: [TEXT.offlineTitle, TEXT.offlineBody],
  approved: [TEXT.approvedTitle, TEXT.approvedBody],
  expired: [TEXT.expiredTitle, TEXT.expiredBody],
};

function shownFor(step: ApproveStep): Shown {
  if (step.kind === 'sign-in') return { ...plain(TEXT.signInTitle, TEXT.signInBody), code: step.code, action: 'sign-in' };
  if (step.kind === 'confirm') return { ...plain(TEXT.confirmTitle, step.failed ? TEXT.failedBody : TEXT.confirmBody), name: step.failed ? '' : step.name, code: step.code, action: 'approve', busy: step.busy };
  const [title, body]: readonly [string, string] = PLAIN_STEPS[step.kind];
  return plain(title, body);
}

function part<T extends HTMLElement>(root: ParentNode, selector: string, kind: new () => T): T {
  const found: Element | null = root.querySelector(selector);
  if (!(found instanceof kind)) throw new Error(`The link page is missing ${selector}.`);
  return found;
}

function draw(card: HTMLElement, shown: Shown): void {
  part(card, '.link-kicker', HTMLParagraphElement).textContent = shown.kicker;
  part(card, '.link-title', HTMLHeadingElement).textContent = shown.title;
  part(card, '.link-body-text', HTMLSpanElement).textContent = shown.body;
  const name: HTMLElement = part(card, '.link-name', HTMLElement);
  name.textContent = shown.name;
  name.hidden = shown.name === '';
  const code: HTMLElement = part(card, '.link-code', HTMLElement);
  code.textContent = shown.code ?? '';
  code.hidden = shown.code === null;
  const check: HTMLElement = part(card, '.link-check', HTMLElement);
  check.textContent = t(TEXT.confirmCheck);
  check.hidden = shown.action !== 'approve';
  const button: HTMLButtonElement = part(card, '.link-action', HTMLButtonElement);
  button.hidden = shown.action === null;
  button.disabled = shown.busy;
  button.textContent = shown.action === 'sign-in' ? t(TEXT.signIn) : t(shown.busy ? TEXT.approving : TEXT.approve);
  button.dataset['action'] = shown.action ?? '';
}

function start(): void {
  const headerTarget: Element | null = document.querySelector('[data-site-header]');
  const card: HTMLElement | null = document.querySelector('.link-card');
  if (headerTarget === null || !(card instanceof HTMLElement)) return;
  const header: MountedSiteHeader = mountSiteHeader(headerTarget);
  const server: ServerUrl = readServerUrl(import.meta.env.VITE_SERVER_URL);
  const api: DeviceApi | null = server.kind === 'ok' ? createDeviceApi(server.url, (url: string, init: RequestInit): Promise<Response> => fetch(url, init)) : null;
  const code: string | null = codeFromQuery(window.location.search);
  let outcome: ApproveOutcome = 'none';
  let drawn: string | null = null;
  let swap: number | null = null;

  const render = (): void => {
    const auth: SiteAuthState = header.auth.snapshot();
    const status: SiteAuthState['status'] = api === null ? 'offline' : auth.status;
    const shown: Shown = shownFor(approveStep({ status, signedIn: auth.signedIn && auth.kind !== 'guest', displayName: auth.displayName }, code, outcome));
    const next: string = JSON.stringify(shown);
    if (next === drawn) return;
    const first: boolean = drawn === null;
    drawn = next;
    if (swap !== null) window.clearTimeout(swap);
    if (first) {
      draw(card, shown);
      card.classList.add('shown');
      return;
    }
    card.classList.remove('shown');
    swap = window.setTimeout((): void => {
      swap = null;
      draw(card, shown);
      card.classList.add('shown');
    }, LINK_PAGE.swapMs);
  };

  const approve = async (): Promise<void> => {
    const token: string | null = header.auth.snapshot().token;
    if (api === null || token === null || code === null || outcome === 'approving') return;
    outcome = 'approving';
    render();
    const answer: DeviceApproveAnswer = await api.approve(token, code, AbortSignal.timeout(LINK_PAGE.requestMs));
    if (answer === 'sign-in-first') {
      outcome = 'none';
      await header.auth.refresh();
    } else outcome = answer;
    render();
  };

  part(card, '.link-action', HTMLButtonElement).addEventListener('click', (event: MouseEvent): void => {
    const target: EventTarget | null = event.currentTarget;
    if (!(target instanceof HTMLButtonElement)) return;
    if (target.dataset['action'] === 'sign-in') header.openSignIn();
    else void approve();
  });
  header.auth.subscribe((): void => {
    render();
  });
  render();
}

start();
