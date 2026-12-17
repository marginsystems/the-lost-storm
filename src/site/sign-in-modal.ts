import { createBrowserTimers } from '../browser-timers.ts';
import { loadGoogleIdentity } from '../google-identity.ts';
import type { AskEnd, GoogleIdentity } from '../google-identity.ts';
import { createTurnstileGate, loadTurnstile } from '../turnstile.ts';
import type { TurnstileApi, TurnstileGate } from '../turnstile.ts';
import type { SiteAuthController, SiteAuthState, SiteEmailStart, SiteEmailVerify } from './site-auth.ts';

export interface SignInModalHandle {
  open(): void;
  close(): void;
}

function createEl<K extends keyof HTMLElementTagNameMap>(tag: K, className: string = '', text: string = ''): HTMLElementTagNameMap[K] {
  const el: HTMLElementTagNameMap[K] = document.createElement(tag);
  if (className !== '') el.className = className;
  if (text !== '') el.textContent = text;
  return el;
}

export function createSiteSignInModal(auth: SiteAuthController, mount: Element): SignInModalHandle {
  const backdrop: HTMLDivElement = createEl('div', 'site-auth-backdrop');
  backdrop.hidden = true;
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', 'Sign in to The Lost Storm');

  const card: HTMLDivElement = createEl('div', 'site-auth-card');
  const top: HTMLDivElement = createEl('div', 'site-auth-top');
  const heading: HTMLHeadingElement = createEl('h2', '', 'Sign in');
  const closeBtn: HTMLButtonElement = createEl('button', 'site-auth-close', '×');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Close sign in');
  top.append(heading, closeBtn);

  const lead: HTMLParagraphElement = createEl(
    'p',
    'site-auth-lead',
    'Sign in with the same Google or email account you use in-game to view your characters, inspect skill trees, and post in the forums.',
  );

  const googleBtn: HTMLButtonElement = createEl('button', 'site-auth-google', 'Continue with Google');
  googleBtn.type = 'button';

  const divider: HTMLDivElement = createEl('div', 'site-auth-or', 'or email code');

  const emailForm: HTMLFormElement = createEl('form', 'site-auth-form');
  const emailLabel: HTMLLabelElement = createEl('label', 'site-auth-label', 'Email address');
  const emailInput: HTMLInputElement = createEl('input', 'site-auth-input');
  emailInput.type = 'email';
  emailInput.autocomplete = 'email';
  emailInput.placeholder = 'you@example.com';
  emailInput.required = true;
  emailLabel.append(emailInput);

  const turnstileMount: HTMLDivElement = createEl('div', 'site-auth-turnstile');

  const sendBtn: HTMLButtonElement = createEl('button', 'site-auth-submit', 'Send sign-in code');
  sendBtn.type = 'submit';
  emailForm.append(emailLabel, turnstileMount, sendBtn);

  const codeForm: HTMLFormElement = createEl('form', 'site-auth-form');
  codeForm.hidden = true;
  const codeLabel: HTMLLabelElement = createEl('label', 'site-auth-label', '6-digit code from your inbox');
  const codeInput: HTMLInputElement = createEl('input', 'site-auth-input');
  codeInput.type = 'text';
  codeInput.inputMode = 'numeric';
  codeInput.autocomplete = 'one-time-code';
  codeInput.placeholder = '123456';
  codeInput.maxLength = 12;
  codeInput.required = true;
  codeLabel.append(codeInput);
  const verifyBtn: HTMLButtonElement = createEl('button', 'site-auth-submit', 'Verify and sign in');
  verifyBtn.type = 'submit';
  codeForm.append(codeLabel, verifyBtn);

  const note: HTMLParagraphElement = createEl('p', 'site-auth-note');
  note.hidden = true;

  card.append(top, lead, googleBtn, divider, emailForm, codeForm, note);
  backdrop.append(card);
  mount.append(backdrop);

  let busy: boolean = false;
  let pendingEmail: string = '';
  let turnstileGate: TurnstileGate | null = null;
  let turnstileSiteKey: string | null = null;
  let turnstilePromise: Promise<TurnstileGate | null> | null = null;

  const showNote = (message: string, isError: boolean): void => {
    note.textContent = message;
    note.className = isError ? 'site-auth-note error' : 'site-auth-note';
    note.hidden = message === '';
  };

  const setBusy = (next: boolean): void => {
    busy = next;
    googleBtn.disabled = next;
    sendBtn.disabled = next;
    verifyBtn.disabled = next;
  };

  const ensureTurnstile = (siteKey: string): Promise<TurnstileGate | null> => {
    if (turnstileGate !== null && turnstileSiteKey === siteKey) return Promise.resolve(turnstileGate);
    if (turnstilePromise !== null && turnstileSiteKey === siteKey) return turnstilePromise;
    turnstileSiteKey = siteKey;
    const pending: Promise<TurnstileGate | null> = (async (): Promise<TurnstileGate | null> => {
      turnstileMount.replaceChildren();
      const api: TurnstileApi | null = await loadTurnstile();
      if (api === null) {
        if (turnstileSiteKey === siteKey) turnstilePromise = null;
        return null;
      }
      if (turnstileSiteKey !== siteKey) return null;
      turnstileGate = createTurnstileGate({
        api,
        mount: turnstileMount,
        siteKey,
        timers: createBrowserTimers(),
        onInteractive: (): void => undefined,
      });
      return turnstileGate;
    })();
    turnstilePromise = pending;
    return pending;
  };

  const syncProviders = (state: SiteAuthState): void => {
    const hasGoogle: boolean = state.providers.googleClientId !== null;
    const hasEmail: boolean = state.providers.emailSiteKey !== null;
    googleBtn.hidden = !hasGoogle;
    emailForm.hidden = !hasEmail || pendingEmail !== '';
    codeForm.hidden = !hasEmail || pendingEmail === '';
    divider.hidden = !(hasGoogle && hasEmail);
    if (hasGoogle || hasEmail) {
      if (note.className === 'site-auth-note error' || state.status === 'ready') showNote('', false);
      return;
    }
    if (state.status === 'loading') {
      showNote('Checking sign-in providers...', false);
    } else if (state.status === 'offline') {
      showNote('Sign-in server is not reachable right now.', true);
    } else {
      showNote('Sign-in providers are not configured on this server.', true);
    }
  };

  const close = (): void => {
    backdrop.hidden = true;
    showNote('', false);
  };

  const open = (): void => {
    pendingEmail = '';
    codeInput.value = '';
    showNote('', false);
    const state: SiteAuthState = auth.snapshot();
    syncProviders(state);
    backdrop.hidden = false;
    if (state.providers.emailSiteKey !== null) void ensureTurnstile(state.providers.emailSiteKey);
    if (googleBtn.hidden === false) googleBtn.focus();
    else if (emailForm.hidden === false) emailInput.focus();
    else closeBtn.focus();
  };

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', (event: MouseEvent): void => {
    if (event.target === backdrop) close();
  });
  document.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (backdrop.hidden === false && event.key === 'Escape') close();
  });

  googleBtn.addEventListener('click', (): void => {
    if (busy) return;
    const clientId: string | null = auth.snapshot().providers.googleClientId;
    if (clientId === null) {
      showNote('Google sign-in is not available right now.', true);
      return;
    }
    setBusy(true);
    showNote('Opening Google sign-in...', false);
    void (async (): Promise<void> => {
      const identity: GoogleIdentity | null = await loadGoogleIdentity();
      if (identity === null) {
        setBusy(false);
        showNote('Google sign-in could not load. Check your connection and try again.', true);
        return;
      }
      const ask = identity.start({
        clientId,
        onToken: (accessToken: string): void => {
          showNote('Finishing sign-in...', false);
          void (async (): Promise<void> => {
            const ok: boolean = await auth.signInWithGoogleToken(accessToken);
            setBusy(false);
            if (ok) close();
            else showNote('Sign-in could not be confirmed. Try again.', true);
          })();
        },
        onEnd: (end: AskEnd): void => {
          setBusy(false);
          if (end === 'closed') showNote('', false);
          else if (end === 'blocked') showNote('Your browser blocked the Google pop-up. Allow pop-ups for this site and try again.', true);
          else showNote('Google sign-in did not complete. Try again.', true);
        },
      });
      ask.ask();
    })();
  });

  emailForm.addEventListener('submit', (event: SubmitEvent): void => {
    event.preventDefault();
    if (busy) return;
    const email: string = emailInput.value.trim();
    const siteKey: string | null = auth.snapshot().providers.emailSiteKey;
    if (email === '' || siteKey === null) return;
    setBusy(true);
    showNote('Verifying check and sending code...', false);
    void (async (): Promise<void> => {
      const gate: TurnstileGate | null = await ensureTurnstile(siteKey);
      const token: string | null = gate === null ? null : await gate.token();
      if (token === null) {
        setBusy(false);
        showNote('Human check did not finish. Try again in a moment.', true);
        return;
      }
      const result: SiteEmailStart = await auth.startEmail(email, token);
      gate?.spend();
      setBusy(false);
      switch (result.kind) {
        case 'sent':
          pendingEmail = email;
          emailForm.hidden = true;
          codeForm.hidden = false;
          showNote(`We sent a 6-digit code to ${email}.`, false);
          codeInput.focus();
          break;
        case 'invalid-email':
          showNote('Enter a valid email address.', true);
          break;
        case 'bot-check':
          showNote('The check expired. Try again.', true);
          break;
        case 'wait':
          showNote('Too many attempts. Wait a minute and try again.', true);
          break;
        case 'failed':
          showNote('Could not send the code right now. Try again shortly.', true);
          break;
      }
    })();
  });

  codeForm.addEventListener('submit', (event: SubmitEvent): void => {
    event.preventDefault();
    if (busy || pendingEmail === '') return;
    const code: string = codeInput.value.replaceAll(/\s+/g, '');
    if (code === '') return;
    setBusy(true);
    showNote('Checking code...', false);
    void (async (): Promise<void> => {
      const result: SiteEmailVerify = await auth.verifyEmail(pendingEmail, code);
      setBusy(false);
      switch (result.kind) {
        case 'ok':
          close();
          break;
        case 'wrong':
          showNote(`That code did not match (${result.attemptsLeft} attempts left).`, true);
          break;
        case 'expired':
          pendingEmail = '';
          emailForm.hidden = false;
          codeForm.hidden = true;
          showNote('That code expired. Request a fresh code.', true);
          break;
        case 'locked':
          pendingEmail = '';
          emailForm.hidden = false;
          codeForm.hidden = true;
          showNote('Too many wrong codes. Request a fresh code.', true);
          break;
        case 'wait':
          showNote('Too many attempts. Wait a minute and try again.', true);
          break;
        case 'failed':
          showNote('Could not verify the code right now. Try again.', true);
          break;
      }
    })();
  });

  auth.subscribe((state: SiteAuthState): void => {
    if (backdrop.hidden === false) syncProviders(state);
    if (state.signedIn && backdrop.hidden === false) close();
  });

  return { open, close };
}
