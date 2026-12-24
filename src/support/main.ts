import type { FetchFn, SupporterTier } from '../backend/api.ts';
import { readServerUrl } from '../backend/server-url.ts';
import type { ServerUrl } from '../backend/server-url.ts';
import { createSupporterApi, formatPackPrice, isSafeCheckoutUrl, OFFLINE_PACKS_PAYLOAD } from '../backend/supporter-api.ts';
import type { SupporterApi, SupporterMePayload, SupporterOrderView, SupporterPack, SupporterPacksPayload, SupporterUpgradePrices, SupporterWallEntry, SupporterWallPayload } from '../backend/supporter-api.ts';
import { SUPPORTER_PERKS, tierReaches } from '../../sim/content/supporter.ts';
import { mountSiteHeader } from '../site/header.ts';
import type { MountedSiteHeader } from '../site/header.ts';
import { createPixelAvatarSvg } from '../site/pixel-avatar.ts';
import type { SiteAuthState } from '../site/site-auth.ts';
import { createSupporterMark, supporterTierLabel } from '../site/supporter-badge.ts';
import { createFold, crossfade, swapText, unfold } from '../armory/motion.ts';
import type { Fold } from '../armory/motion.ts';
import { byId, el, formatDate } from './dom.ts';
import { packAction, receipts, unpaidLine, upgradeCreditLine, wallLine } from './pack-action.ts';
import type { PackAction, Supporter } from './pack-action.ts';
import { createPacksView } from './packs-view.ts';
import type { PacksView } from './packs-view.ts';

const FETCH_FN: FetchFn = (url: string, init: RequestInit): Promise<Response> => fetch(url, init);
const PAID_SESSION_RE: RegExp = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;

const WALL_AVATAR_SIZE: number = 24;
const WALL_READ_LIMIT: number = 100;

type BannerTone = 'info' | 'ok' | 'error';

const headerTarget: Element | null = document.querySelector('[data-site-header]');
const header: MountedSiteHeader | null = headerTarget === null ? null : mountSiteHeader(headerTarget);

const server: ServerUrl = readServerUrl(import.meta.env.VITE_SERVER_URL);
const api: SupporterApi | null = server.kind === 'ok' ? createSupporterApi(server.url, FETCH_FN) : null;

const bannerHost: HTMLDivElement | null = byId('support-banner-fold', HTMLDivElement);
const bannerFold: Fold | null = bannerHost === null ? null : createFold(bannerHost);
const bannerEl: HTMLParagraphElement | null = byId('support-banner', HTMLParagraphElement);
const packsGrid: HTMLDivElement | null = byId('support-packs-grid', HTMLDivElement);
const upgradeHost: HTMLDivElement | null = byId('support-upgrade-fold', HTMLDivElement);
const upgradeFold: Fold | null = upgradeHost === null ? null : createFold(upgradeHost);
const upgradeNoteEl: HTMLParagraphElement | null = byId('support-upgrade-note', HTMLParagraphElement);
const accountHost: HTMLDivElement | null = byId('support-account-fold', HTMLDivElement);
const accountFold: Fold | null = accountHost === null ? null : createFold(accountHost);
const accountHeading: HTMLHeadingElement | null = byId('support-account-heading', HTMLHeadingElement);
const prefsForm: HTMLFormElement | null = byId('support-prefs-form', HTMLFormElement);
const wallToggle: HTMLButtonElement | null = byId('support-wall-toggle', HTMLButtonElement);
const wallLabel: HTMLSpanElement | null = byId('support-wall-label', HTMLSpanElement);
const wallNameInput: HTMLInputElement | null = byId('support-wall-name', HTMLInputElement);
const prefsSaveBtn: HTMLButtonElement | null = byId('support-prefs-save', HTMLButtonElement);
const prefsNote: HTMLSpanElement | null = byId('support-prefs-note', HTMLSpanElement);
const ordersList: HTMLUListElement | null = byId('support-orders-list', HTMLUListElement);
const wallSubtitle: HTMLParagraphElement | null = byId('support-wall-subtitle', HTMLParagraphElement);
const wallNames: HTMLDivElement | null = byId('support-wall-names', HTMLDivElement);

let packsState: SupporterPacksPayload = OFFLINE_PACKS_PAYLOAD;
let packsLoaded: boolean = false;
let wallLoadedLive: boolean = false;
let wallShown: string = '';
let accountShown: string = '';
let meFailed: boolean = false;
let meState: SupporterMePayload | null = null;
let checkoutBusy: SupporterTier | null = null;
let pendingConfirmSessionId: string | null = null;
let confirmDone: boolean = false;
let confirmBusy: boolean = false;
let stoneOptInBusy: boolean = false;
let meSeq: number = 0;
let wallSeq: number = 0;
let packsSeq: number = 0;
let lastAuthKey: string = '';

const setWallShown = (shown: boolean): void => wallToggle?.setAttribute('aria-checked', String(shown));

const wallOffer = (tier: SupporterTier | null): string =>
  tierReaches(tier, SUPPORTER_PERKS.roll) ? "Show my name on the Supporter Wall and on the Patrons' Stone" : 'Show my name on the Supporter Wall';

const authState = (): SiteAuthState | null => header?.auth.snapshot() ?? null;

const showBanner = (
  message: string,
  tone: BannerTone = 'info',
  action?: { readonly label: string; readonly onClick: () => void },
): void => {
  if (bannerEl === null || bannerFold === null) return;
  if (message === '') {
    bannerFold.close();
    return;
  }
  const line: HTMLSpanElement = el('span', 'support-banner-line');
  line.append(el('span', '', message));
  if (action !== undefined) {
    const button: HTMLButtonElement = el('button', 'support-banner-btn', action.label);
    button.type = 'button';
    button.addEventListener('click', action.onClick);
    line.append(button);
  }
  bannerEl.dataset['tone'] = tone;
  if (bannerFold.opened()) crossfade(bannerEl, line);
  else bannerFold.open((): void => bannerEl.replaceChildren(line));
};

const showPrefsNote = (message: string, isError: boolean = false): void => {
  if (prefsNote === null) return;
  prefsNote.dataset['tone'] = isError ? 'error' : 'ok';
  swapText(prefsNote, message);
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
  if (api === null || checkoutBusy !== null) return;
  checkoutBusy = pack.id;
  renderPacks();
  showBanner('');
  const token: string = state.token;
  void (async (): Promise<void> => {
    const res = await api.startCheckout({ token, packId: pack.id });
    if (res.kind === 'ok') {
      if (isSafeCheckoutUrl(res.url)) {
        window.location.assign(res.url);
        return;
      }
      checkoutBusy = null;
      renderPacks();
      showBanner('Checkout URL was not recognized as Stripe Checkout.', 'error');
      return;
    }
    checkoutBusy = null;
    renderPacks();
    showBanner(res.message, 'error');
  })();
};

const packsView: PacksView | null = packsGrid === null ? null : createPacksView(packsGrid, beginCheckout);

const supporterNow = (): Supporter => {
  const state: SiteAuthState | null = authState();
  if (state === null || !state.signedIn) return { kind: 'guest' };
  if (meState !== null) return { kind: 'known', highestTier: meState.highestTier, canCheckout: meState.canCheckout };
  return { kind: meFailed ? 'unknown' : 'unread' };
};

const renderUpgradeNote = (): void => {
  if (upgradeFold === null || upgradeNoteEl === null) return;
  const line: string | null = upgradeCreditLine(packsState.packs, meState?.paidCents ?? null, meState?.upgradePrices ?? null);
  if (line === null) {
    upgradeFold.close();
    return;
  }
  if (upgradeFold.opened()) swapText(upgradeNoteEl, line);
  else upgradeFold.open((): void => swapText(upgradeNoteEl, line));
};

function renderPacks(): void {
  const supporter: Supporter = supporterNow();
  const upgradePrices: SupporterUpgradePrices | null = meState?.upgradePrices ?? null;
  packsView?.show(
    packsState.packs,
    (tier: SupporterTier): PackAction => packAction({ loaded: packsLoaded, packs: packsState, supporter, busyWith: checkoutBusy }, tier),
    upgradePrices,
  );
  renderUpgradeNote();
}

const receiptRow = (order: SupporterOrderView): HTMLLIElement => {
  const row: HTMLLIElement = el('li');
  const when: string = formatDate(order.paidAt ?? order.createdAt);
  row.append(
    el('strong', '', supporterTierLabel(order.packId)),
    el('span', '', formatPackPrice(order.amountCents, order.currency)),
    el('span', '', order.status === 'paid' ? when : `${when} · ${order.status}`),
  );
  return row;
};

const renderAccountSection = (): void => {
  if (accountFold === null || accountHeading === null || ordersList === null) return;
  const state: SiteAuthState | null = authState();
  const me: SupporterMePayload | null = meState;
  if (state === null || !state.signedIn || me === null || (me.highestTier === null && receipts(me.orders).length === 0)) {
    accountShown = '';
    accountFold.close();
    return;
  }
  const shown: string = JSON.stringify([state.displayName, me]);
  if (shown === accountShown) return;
  accountShown = shown;
  const fill = (): void => {
    accountHeading.replaceChildren(el('span', '', me.highestTier === null ? 'Your receipts' : `Thank you, ${state.displayName}`));
    if (me.highestTier !== null) accountHeading.append(createSupporterMark(me.highestTier));
    setWallShown(me.showOnWall);
    if (wallLabel !== null) wallLabel.textContent = wallOffer(me.highestTier);
    if (wallNameInput !== null) wallNameInput.value = me.wallName ?? '';
    ordersList.replaceChildren(...receipts(me.orders).map(receiptRow));
  };
  if (accountFold.opened() && accountHost !== null) unfold(accountHost, fill);
  else accountFold.open(fill);
};

const wallEntry = (entry: SupporterWallEntry): HTMLLIElement => {
  const row: HTMLLIElement = el('li');
  row.append(createPixelAvatarSvg(entry.avatarSeed, WALL_AVATAR_SIZE), el('strong', '', entry.displayName), createSupporterMark(entry.tier));
  return row;
};

const renderWall = (payload: SupporterWallPayload): void => {
  if (wallNames === null || wallSubtitle === null) return;
  swapText(wallSubtitle, payload.live ? wallLine(payload.totalSupporters, payload.supporters.length) : 'The names are not reachable right now.');
  const shown: string = JSON.stringify(payload.supporters);
  if (shown === wallShown) return;
  wallShown = shown;
  const list: HTMLUListElement = el('ul', 'support-wall-list');
  list.append(...payload.supporters.map(wallEntry));
  crossfade(wallNames, list);
};

const loadWall = async (): Promise<void> => {
  if (api === null) {
    renderWall({ supporters: [], totalSupporters: 0, live: false });
    return;
  }
  const reqId: number = ++wallSeq;
  const payload: SupporterWallPayload = await api.wall(WALL_READ_LIMIT);
  if (reqId !== wallSeq) return;
  if (!payload.live && wallLoadedLive) return;
  if (payload.live) wallLoadedLive = true;
  renderWall(payload);
};

const loadPacks = async (): Promise<void> => {
  if (api === null) {
    packsLoaded = true;
    packsState = OFFLINE_PACKS_PAYLOAD;
    renderPacks();
    return;
  }
  const reqId: number = ++packsSeq;
  const loaded: SupporterPacksPayload = await api.packs();
  if (reqId !== packsSeq) return;
  if (!loaded.live && packsState.live) return;
  packsLoaded = true;
  packsState = loaded;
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
  } else {
    meFailed = true;
  }
  renderPacks();
};

const confirmPendingCheckout = async (token: string): Promise<void> => {
  if (api === null || pendingConfirmSessionId === null || confirmDone || confirmBusy) return;
  const sessionId: string = pendingConfirmSessionId;
  confirmBusy = true;
  showBanner('Confirming your payment…', 'info');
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
  const tier: SupporterTier = res.highestTier ?? res.order.packId;
  if (res.order.status === 'paid') {
    showBanner(`Thank you. Your ${supporterTierLabel(tier)} pack is active now, in the game too.`, 'ok');
  } else {
    showBanner(unpaidLine(res.order.status), 'info');
  }
  await header?.auth.refresh();
  await Promise.all([loadMe(token), loadWall(), loadPacks()]);
  const refreshedMe: SupporterMePayload | null = meState;
  if (res.order.status === 'paid' && refreshedMe !== null && !refreshedMe.showOnWall && tierReaches(tier, SUPPORTER_PERKS.roll)) {
    const enableStone = (): void => {
      const currentToken: string | null = authState()?.token ?? null;
      const currentMe: SupporterMePayload | null = meState;
      if (currentToken === null || currentMe === null || stoneOptInBusy) return;
      stoneOptInBusy = true;
      showBanner("Adding your name to the Patrons' Stone…", 'info');
      void (async (): Promise<void> => {
        const updated = await api.updatePreferences({ token: currentToken, showOnWall: true, wallName: currentMe.wallName });
        stoneOptInBusy = false;
        if (updated.kind === 'ok') {
          if (meState !== null) {
            meState = { ...meState, showOnWall: updated.showOnWall, wallName: updated.wallName, highestTier: updated.highestTier };
          }
          renderAccountSection();
          void loadWall();
          showBanner("Your name is now on the Supporter Wall and the Patrons' Stone.", 'ok');
          return;
        }
        showBanner(updated.message, 'error', { label: "Show my name on the Patrons' Stone", onClick: enableStone });
      })();
    };
    showBanner(`Thank you. Your ${supporterTierLabel(tier)} pack is active now, in the game too.`, 'ok', {
      label: "Show my name on the Patrons' Stone",
      onClick: enableStone,
    });
  }
};

wallToggle?.addEventListener('click', (): void => setWallShown(wallToggle.getAttribute('aria-checked') !== 'true'));

if (prefsForm !== null) {
  prefsForm.addEventListener('submit', (event: SubmitEvent): void => {
    event.preventDefault();
    if (api === null || wallToggle === null || wallNameInput === null) return;
    const token: string | null = authState()?.token ?? null;
    if (token === null) return;
    if (prefsSaveBtn !== null) prefsSaveBtn.disabled = true;
    showPrefsNote('Saving…');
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
        showPrefsNote('Saved');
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
    meFailed = false;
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
  if (!event.persisted || checkoutBusy === null) return;
  checkoutBusy = null;
  showBanner('');
  renderPacks();
});

renderPacks();
if (header !== null) {
  handleAuthChange(header.auth.snapshot());
  header.auth.subscribe(handleAuthChange);
}
void Promise.all([loadPacks(), loadWall()]);
