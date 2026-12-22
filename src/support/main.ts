import type { FetchFn, SupporterTier } from '../backend/api.ts';
import { readServerUrl } from '../backend/server-url.ts';
import type { ServerUrl } from '../backend/server-url.ts';
import { createSupporterApi, FALLBACK_SUPPORTER_PACKS, formatPackPrice, isSafeCheckoutUrl, OFFLINE_PACKS_PAYLOAD } from '../backend/supporter-api.ts';
import type { SupporterApi, SupporterMePayload, SupporterPack, SupporterPacksPayload, SupporterWallPayload } from '../backend/supporter-api.ts';
import { SUPPORTER_PERKS, tierReaches } from '../../sim/content/supporter.ts';
import { mountSiteHeader } from '../site/header.ts';
import type { MountedSiteHeader } from '../site/header.ts';
import { createPixelAvatarSvg } from '../site/pixel-avatar.ts';
import type { SiteAuthState } from '../site/site-auth.ts';
import { createSupporterBadge, supporterTierLabel } from '../site/supporter-badge.ts';

const FETCH_FN: FetchFn = (url: string, init: RequestInit): Promise<Response> => fetch(url, init);
const PAID_SESSION_RE: RegExp = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;

function byId<T extends HTMLElement>(id: string, kind: new () => T): T | null {
  const found: HTMLElement | null = document.getElementById(id);
  return found instanceof kind ? found : null;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string = '', text: string = ''): HTMLElementTagNameMap[K] {
  const node: HTMLElementTagNameMap[K] = document.createElement(tag);
  if (className !== '') node.className = className;
  if (text !== '') node.textContent = text;
  return node;
}

function formatDate(iso: string): string {
  const ms: number = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const headerTarget: Element | null = document.querySelector('[data-site-header]');
const header: MountedSiteHeader | null = headerTarget === null ? null : mountSiteHeader(headerTarget);

const server: ServerUrl = readServerUrl(import.meta.env.VITE_SERVER_URL);
const api: SupporterApi | null = server.kind === 'ok' ? createSupporterApi(server.url, FETCH_FN) : null;

const countEl: HTMLElement | null = byId('support-count', HTMLElement);
const bannerEl: HTMLParagraphElement | null = byId('support-banner', HTMLParagraphElement);
const packsGrid: HTMLDivElement | null = byId('support-packs-grid', HTMLDivElement);
const accountCard: HTMLElement | null = byId('support-account-card', HTMLElement);
const accountHeading: HTMLHeadingElement | null = byId('support-account-heading', HTMLHeadingElement);
const accountBadge: HTMLDivElement | null = byId('support-account-badge', HTMLDivElement);
const prefsForm: HTMLFormElement | null = byId('support-prefs-form', HTMLFormElement);
const wallToggle: HTMLButtonElement | null = byId('support-wall-toggle', HTMLButtonElement);
const wallLabel: HTMLSpanElement | null = byId('support-wall-label', HTMLSpanElement);
const wallNameInput: HTMLInputElement | null = byId('support-wall-name', HTMLInputElement);
const prefsSaveBtn: HTMLButtonElement | null = byId('support-prefs-save', HTMLButtonElement);
const prefsNote: HTMLSpanElement | null = byId('support-prefs-note', HTMLSpanElement);
const ordersWrap: HTMLDivElement | null = byId('support-orders-wrap', HTMLDivElement);
const ordersList: HTMLUListElement | null = byId('support-orders-list', HTMLUListElement);
const wallSubtitle: HTMLParagraphElement | null = byId('support-wall-subtitle', HTMLParagraphElement);
const wallGrid: HTMLDivElement | null = byId('support-wall-grid', HTMLDivElement);

let packsState: SupporterPacksPayload = OFFLINE_PACKS_PAYLOAD;
let wallLoadedLive: boolean = false;
let meState: SupporterMePayload | null = null;
let checkoutBusy: boolean = false;
let pendingConfirmSessionId: string | null = null;
let confirmDone: boolean = false;
let confirmBusy: boolean = false;
let meSeq: number = 0;
let wallSeq: number = 0;
let packsSeq: number = 0;
let lastAuthKey: string = '';

const setWallShown = (shown: boolean): void => wallToggle?.setAttribute('aria-checked', String(shown));

const wallOffer = (tier: SupporterTier | null): string =>
  tierReaches(tier, SUPPORTER_PERKS.roll) ? "Show my name on the Supporter Wall and on the Patrons' Stone in the Hideout" : 'Show my name on the Supporter Wall';

const authState = (): SiteAuthState | null => header?.auth.snapshot() ?? null;

const showBanner = (
  message: string,
  tone: 'info' | 'ok' | 'error' = 'info',
  action?: { readonly label: string; readonly onClick: () => void },
): void => {
  if (bannerEl === null) return;
  bannerEl.replaceChildren();
  bannerEl.className = tone === 'info' ? 'support-banner' : `support-banner ${tone}`;
  bannerEl.hidden = message === '';
  if (message === '') return;
  bannerEl.append(el('span', '', message));
  if (action !== undefined) {
    const button: HTMLButtonElement = el('button', 'support-banner-btn', action.label);
    button.type = 'button';
    button.addEventListener('click', action.onClick);
    bannerEl.append(button);
  }
};

const showPrefsNote = (message: string, isError: boolean = false): void => {
  if (prefsNote === null) return;
  prefsNote.textContent = message;
  prefsNote.className = isError ? 'support-inline-note error' : 'support-inline-note';
};

const cleanUrlParams = (): void => {
  const url: URL = new URL(window.location.href);
  if (!url.searchParams.has('paid') && !url.searchParams.has('canceled')) return;
  url.searchParams.delete('paid');
  url.searchParams.delete('canceled');
  window.history.replaceState(null, '', url.toString());
};

const beginCheckout = (pack: SupporterPack): void => {
  const state: SiteAuthState | null = authState();
  if (state === null || !state.signedIn || state.token === null) {
    header?.openSignIn();
    return;
  }
  if (api === null || checkoutBusy) return;
  checkoutBusy = true;
  renderPacks();
  showBanner(`Starting Stripe Checkout for ${pack.name}...`);
  const token: string = state.token;
  void (async (): Promise<void> => {
    const res = await api.startCheckout({ token, packId: pack.id });
    if (res.kind === 'ok') {
      if (isSafeCheckoutUrl(res.url)) {
        window.location.assign(res.url);
        return;
      }
      checkoutBusy = false;
      renderPacks();
      showBanner('Checkout URL was not recognized as Stripe Checkout.', 'error');
      return;
    }
    checkoutBusy = false;
    renderPacks();
    showBanner(res.message, 'error');
  })();
};

const renderPacks = (): void => {
  if (packsGrid === null) return;
  packsGrid.replaceChildren();
  const state: SiteAuthState | null = authState();
  const signedIn: boolean = state !== null && state.signedIn;
  const packs: readonly SupporterPack[] = packsState.packs.length > 0 ? packsState.packs : FALLBACK_SUPPORTER_PACKS;
  const canCheckoutNow: boolean = packsState.enabled && (!signedIn || (meState === null ? !packsState.testMode : meState.canCheckout));

  for (const pack of packs) {
    const card: HTMLElement = el('article', pack.id === 'warden' ? 'support-pack-card featured' : 'support-pack-card');
    const top: HTMLDivElement = el('div', 'support-pack-top');
    const titleWrap: HTMLDivElement = el('div', 'support-pack-title');
    titleWrap.append(createSupporterBadge(pack.id), el('h3', '', pack.name));
    const price: HTMLSpanElement = el('span', 'support-pack-price', formatPackPrice(pack.priceCents, pack.currency));
    top.append(titleWrap, price);

    const summary: HTMLParagraphElement = el('p', 'support-pack-summary', pack.summary);
    const perksList: HTMLUListElement = el('ul', 'support-pack-perks');
    for (const perk of pack.perks) perksList.append(el('li', '', perk));

    const btn: HTMLButtonElement = el('button', pack.id === 'warden' ? 'support-btn' : 'support-btn quiet');
    btn.type = 'button';
    if (!packsState.live) {
      btn.textContent = 'Connect live server to support';
      btn.disabled = true;
    } else if (!packsState.enabled) {
      btn.textContent = 'Checkout opening soon';
      btn.disabled = true;
    } else if (!signedIn) {
      btn.textContent = `Sign in to back (${formatPackPrice(pack.priceCents, pack.currency)})`;
      btn.disabled = checkoutBusy;
      btn.addEventListener('click', (): void => header?.openSignIn());
    } else if (!canCheckoutNow) {
      btn.textContent = 'Test mode restricted';
      btn.disabled = true;
    } else {
      btn.textContent = checkoutBusy ? 'Redirecting to Stripe...' : `Support as ${pack.name} · ${formatPackPrice(pack.priceCents, pack.currency)}`;
      btn.disabled = checkoutBusy;
      btn.addEventListener('click', (): void => beginCheckout(pack));
    }

    card.append(top, summary, perksList, btn);
    packsGrid.append(card);
  }
};

const renderAccountSection = (): void => {
  if (accountCard === null || accountHeading === null || accountBadge === null) return;
  const state: SiteAuthState | null = authState();
  if (state === null || !state.signedIn || meState === null) {
    accountCard.hidden = true;
    return;
  }
  const hasHistory: boolean = meState.highestTier !== null || meState.orders.length > 0;
  if (!hasHistory) {
    accountCard.hidden = true;
    return;
  }
  accountCard.hidden = false;
  accountHeading.textContent = meState.highestTier !== null
    ? `Thank you for backing The Lost Storm, ${state.displayName}`
    : `${state.displayName} Supporter Activity`;
  accountBadge.replaceChildren();
  if (meState.highestTier !== null) {
    accountBadge.append(createSupporterBadge(meState.highestTier));
  }
  setWallShown(meState.showOnWall);
  if (wallLabel !== null) wallLabel.textContent = wallOffer(meState.highestTier);
  if (wallNameInput !== null) wallNameInput.value = meState.wallName ?? '';
  if (ordersWrap !== null && ordersList !== null) {
    ordersList.replaceChildren();
    if (meState.orders.length === 0) {
      ordersWrap.hidden = true;
    } else {
      ordersWrap.hidden = false;
      for (const order of meState.orders) {
        const li: HTMLLIElement = el('li', 'support-order-row');
        const left: HTMLDivElement = el('div', '');
        left.append(createSupporterBadge(order.packId), document.createTextNode(` · ${formatPackPrice(order.amountCents, order.currency)}`));
        const when: string = formatDate(order.paidAt ?? order.createdAt);
        const statusText: string = `${order.status}${when !== '' ? ` · ${when}` : ''}`;
        li.append(left, el('span', 'support-order-meta', statusText));
        ordersList.append(li);
      }
    }
  }
};

const renderWall = (payload: SupporterWallPayload): void => {
  if (wallGrid === null) return;
  wallGrid.replaceChildren();
  if (countEl !== null && payload.totalSupporters > 0) {
    countEl.textContent = payload.totalSupporters.toLocaleString('en-US');
  }
  if (wallSubtitle !== null) {
    wallSubtitle.textContent =
      payload.totalSupporters > 0
        ? `${payload.totalSupporters.toLocaleString('en-US')} ${payload.totalSupporters === 1 ? 'player has' : 'players have'} backed The Lost Storm. Players who opted in appear below.`
        : 'Players who opt in after grabbing a Supporter Pack appear here.';
  }
  if (payload.supporters.length === 0) {
    wallGrid.append(el('div', 'support-wall-empty', 'Be among the first supporters to claim a spot on the Supporter Wall.'));
    return;
  }
  for (const entry of payload.supporters) {
    const card: HTMLElement = el('article', `support-wall-card tier-${entry.tier}`);
    card.append(createPixelAvatarSvg(entry.avatarSeed, 38));
    const ident: HTMLDivElement = el('div', 'support-wall-ident');
    ident.append(el('p', 'support-wall-name', entry.displayName), createSupporterBadge(entry.tier));
    const dateLabel: string = formatDate(entry.since);
    if (dateLabel !== '') ident.append(el('p', 'support-wall-since', `Since ${dateLabel}`));
    card.append(ident);
    wallGrid.append(card);
  }
};

const loadWall = async (): Promise<void> => {
  if (api === null) {
    renderWall({ supporters: [], totalSupporters: 0, live: false });
    return;
  }
  const reqId: number = ++wallSeq;
  const payload: SupporterWallPayload = await api.wall(100);
  if (reqId !== wallSeq) return;
  if (!payload.live && wallLoadedLive) return;
  if (payload.live) wallLoadedLive = true;
  renderWall(payload);
};

const loadPacks = async (): Promise<void> => {
  if (api === null) {
    packsState = OFFLINE_PACKS_PAYLOAD;
    renderPacks();
    return;
  }
  const reqId: number = ++packsSeq;
  const loaded: SupporterPacksPayload = await api.packs();
  if (reqId !== packsSeq) return;
  if (!loaded.live && packsState.live) return;
  packsState = loaded;
  if (countEl !== null) countEl.textContent = packsState.supporterCount.toLocaleString('en-US');
  if (packsState.live && !packsState.enabled && pendingConfirmSessionId === null) {
    showBanner('Supporter Pack checkout is being finalized on this server and will open shortly.', 'info');
  }
  renderPacks();
};

const loadMe = async (token: string): Promise<void> => {
  if (api === null) return;
  const reqId: number = ++meSeq;
  const res = await api.me(token);
  if (reqId !== meSeq) return;
  if (res.kind === 'ok') {
    meState = res;
    renderAccountSection();
    renderPacks();
  }
};

const confirmPendingCheckout = async (token: string): Promise<void> => {
  if (api === null || pendingConfirmSessionId === null || confirmDone || confirmBusy) return;
  const sessionId: string = pendingConfirmSessionId;
  confirmBusy = true;
  showBanner('Confirming your Stripe checkout...', 'info');
  const res = await api.confirmSession({ token, sessionId });
  confirmBusy = false;
  if (res.kind !== 'ok') {
    if (res.status >= 400 && res.status < 500) {
      confirmDone = true;
      cleanUrlParams();
      showBanner(res.message, 'error');
      return;
    }
    showBanner(res.message, 'error', {
      label: 'Retry confirmation',
      onClick: (): void => {
        const currentToken: string | null = authState()?.token ?? null;
        if (currentToken !== null) void confirmPendingCheckout(currentToken);
      },
    });
    return;
  }
  confirmDone = true;
  cleanUrlParams();
  if (res.order.status === 'paid') {
    const tier: SupporterTier = res.highestTier ?? res.order.packId;
    showBanner(`Thank you. Your ${supporterTierLabel(tier)} pack is active now, in the game too.${tierReaches(tier, SUPPORTER_PERKS.roll) ? " To have your name cut into the Patrons' Stone, turn it on below." : ''}`, 'ok');
  } else {
    showBanner(`Your checkout status is currently "${res.order.status}". Your crest will activate automatically as soon as Stripe completes payment.`, 'info');
  }
  await header?.auth.refresh();
  await Promise.all([loadMe(token), loadWall(), loadPacks()]);
};

wallToggle?.addEventListener('click', (): void => setWallShown(wallToggle.getAttribute('aria-checked') !== 'true'));

if (prefsForm !== null) {
  prefsForm.addEventListener('submit', (event: SubmitEvent): void => {
    event.preventDefault();
    if (api === null || wallToggle === null || wallNameInput === null) return;
    const token: string | null = authState()?.token ?? null;
    if (token === null) return;
    if (prefsSaveBtn !== null) prefsSaveBtn.disabled = true;
    showPrefsNote('Saving...');
    const showOnWall: boolean = wallToggle.getAttribute('aria-checked') === 'true';
    const trimmedName: string = wallNameInput.value.trim();
    const wallName: string | null = trimmedName === '' ? null : trimmedName;
    void (async (): Promise<void> => {
      const res = await api.updatePreferences({ token, showOnWall, wallName });
      if (prefsSaveBtn !== null) prefsSaveBtn.disabled = false;
      if (res.kind === 'ok') {
        if (meState !== null) {
          meState = { ...meState, showOnWall: res.showOnWall, wallName: res.wallName, highestTier: res.highestTier };
        }
        showPrefsNote('Preferences saved.');
        void loadWall();
      } else {
        showPrefsNote(res.message, true);
      }
    })();
  });
}

const initParams: URLSearchParams = new URLSearchParams(window.location.search);
const rawPaid: string | null = initParams.get('paid');
if (rawPaid !== null && PAID_SESSION_RE.test(rawPaid)) {
  pendingConfirmSessionId = rawPaid;
} else if (initParams.get('canceled') === '1') {
  showBanner('Checkout was canceled. No charge was made.', 'info');
  cleanUrlParams();
}

const handleAuthChange = (state: SiteAuthState): void => {
  const key: string = `${state.status}:${state.signedIn}:${state.token ?? ''}:${state.supporterTier ?? ''}`;
  if (key === lastAuthKey) return;
  lastAuthKey = key;
  if (!state.signedIn || state.token === null) {
    meSeq += 1;
    meState = null;
    renderAccountSection();
    renderPacks();
    if (state.status !== 'loading' && pendingConfirmSessionId !== null && !confirmDone) {
      showBanner('Sign in with the account you used for checkout to confirm your Supporter Pack.', 'info');
    }
    return;
  }
  void loadMe(state.token);
  if (pendingConfirmSessionId !== null && !confirmDone) {
    void confirmPendingCheckout(state.token);
  }
};

window.addEventListener('pageshow', (event: PageTransitionEvent): void => {
  if (!event.persisted || !checkoutBusy) return;
  checkoutBusy = false;
  showBanner('');
  renderPacks();
});

renderPacks();
if (header !== null) {
  handleAuthChange(header.auth.snapshot());
  header.auth.subscribe(handleAuthChange);
}
void Promise.all([loadPacks(), loadWall()]);
