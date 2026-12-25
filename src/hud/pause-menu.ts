import type { LoadHealth } from '../audio/load-health.ts';
import type { AudioControls } from '../audio/settings.ts';
import type { SettingsSection } from '../settings/settings.ts';
import { SETTINGS_SECTIONS } from '../settings/settings.ts';
import type { GlitchSettingsStore } from '../glitch/glitch-settings.ts';
import type { SettingsStore } from '../settings/store.ts';
import { LINK_SET } from '../launch/link-set.ts';
import type { OutboundLink } from '../launch/links.ts';
import { readHeroName } from '../lobby/hero-name.ts';
import { buildInviteUrl, copyToClipboard, INVITE_LINK } from '../party/invite-link.ts';
import { createBrowserStore } from '../storage.ts';
import { el, label, setText, setVar } from './dom.ts';
import { watchScrollFade } from './scroll-fade.ts';
import { settingsLayout } from './settings-layout.ts';
import { mountControls } from './settings-controls.ts';
import type { ControlsPage } from './settings-controls.ts';
import type { RarityDef } from '../../sim/content/types.ts';
import { mountLoot } from './settings-loot.ts';
import lootCss from './settings-loot.css?inline';
import displayCss from './display.css?inline';
import largeCss from './settings-large.css?inline';
import thumbCss from './settings-touch.css?inline';
import { mountGraphics } from './settings-graphics.ts';
import type { GraphicsPage } from './settings-graphics.ts';
import { key, t } from '../../sim/text/translate.ts';
import type { LocaleId } from '../locale/locales.ts';
import type { LanguageSwitch } from '../locale/load-locale.ts';
import pauseCss from './pause.css?inline';
import { mountVolumeSliders } from './volume-panel.ts';
import { mountVoicesSwitch } from './voices-switch.ts';
import { createVoicesSetting } from '../hideout/voices-setting.ts';
import type { HurtWatch } from './menu-hurt.ts';
import { hurtShown, MENU_HURT, watchHurt } from './menu-hurt.ts';
import { whenDropped } from './overlays.ts';
import type { PrivacyControls } from '../social/privacy-page.ts';
import { mountPrivacyPage } from '../social/privacy-page.ts';
import type { SocialState } from '../social/social-flow.ts';

export type { PrivacyControls } from '../social/privacy-page.ts';
import type { OverlayManager } from './overlays.ts';

const PAUSE_ROWS: { readonly base: number; readonly abreast: number } = { base: 3, abreast: 2 };

const PICKER_SELECTOR: string = '.dropdown-button';

const SECTION_LABELS: Readonly<Record<SettingsSection, string>> = { graphics: key('Graphics'), sound: key('Sound'), controls: key('Controls'), loot: key('Loot'), privacy: key('Privacy') };

export interface PauseHooks {
  readonly touch: boolean;
  readonly settings: SettingsStore;
  readonly rarities: readonly RarityDef[];
  readonly glitches: GlitchSettingsStore;
  readonly audio: AudioControls;
  readonly soundHealth: LoadHealth;
  onOpen(): void;
  onClose(): void;
  onTitle(): void;
  life(): number;
  readonly feedback: (() => void) | null;
  readonly support: string | null;
  readonly overlays: OverlayManager;
  readonly language: LanguageSwitch | null;
}

export interface PauseMenu {
  readonly isOpen: boolean;
  open(section: SettingsSection | null): void;
  close(): void;
  attachPrivacy(controls: PrivacyControls): void;
}

type View = 'main' | 'settings';

function button(parent: HTMLElement, className: string, text: string, onClick: () => void): HTMLButtonElement {
  const node: HTMLButtonElement = el('button', className, parent);
  node.type = 'button';
  node.textContent = text;
  node.addEventListener('click', onClick);
  return node;
}

function outward(parent: HTMLElement, className: string, text: string, href: string): void {
  const anchor: HTMLAnchorElement = el('a', className, parent);
  anchor.href = href;
  anchor.target = '_blank';
  anchor.rel = 'noopener';
  anchor.textContent = text;
}

export function createPauseMenu(root: HTMLElement, hooks: PauseHooks): PauseMenu {
  const style: HTMLStyleElement = el('style', '', root);
  style.textContent = pauseCss + lootCss + largeCss + displayCss + thumbCss;
  const overlay: HTMLDivElement = el('div', 'pause', root);
  const card: HTMLDivElement = el('div', 'pause-card', overlay);
  const hurtLine: HTMLDivElement = label('pause-hurt', t(MENU_HURT.line), overlay);
  let hurt: HurtWatch = { life: 0, hold: 0 };
  let lastWatch: number = 0;
  const watch = (now: number): void => {
    if (!isOpen) return;
    hurt = watchHurt(hurt, hooks.life(), Math.max(0, (now - lastWatch) / 1000));
    lastWatch = now;
    hurtLine.classList.toggle('shown', hurtShown(hurt));
    requestAnimationFrame(watch);
  };
  let isOpen: boolean = false;
  let view: View = 'main';
  let section: SettingsSection = 'graphics';

  const main: HTMLDivElement = el('div', 'pause-view pause-main', card);
  label('pause-title', t('Menu'), main);
  const settingsView: HTMLDivElement = el('div', 'pause-view pause-settings', card);

  const head: HTMLDivElement = el('div', 'set-head', settingsView);
  const tabs: HTMLDivElement = el('div', 'set-tabs', head);
  const tabButtons: Map<SettingsSection, HTMLButtonElement> = new Map<SettingsSection, HTMLButtonElement>();
  const marker: HTMLDivElement = el('div', 'set-marker', tabs);
  for (const id of SETTINGS_SECTIONS) {
    tabButtons.set(
      id,
      button(tabs, 'set-tab', t(SECTION_LABELS[id]), (): void => showSection(id)),
    );
  }
  button(head, 'set-text-btn', t('Back'), (): void => setView('main'));

  const body: HTMLDivElement = el('div', 'set-body', settingsView);
  const pages: Map<SettingsSection, HTMLDivElement> = new Map<SettingsSection, HTMLDivElement>();
  for (const id of SETTINGS_SECTIONS) pages.set(id, el('div', 'set-page', body));
  const graphicsPage: HTMLDivElement | undefined = pages.get('graphics');
  const soundPage: HTMLDivElement | undefined = pages.get('sound');
  const controlsPage: HTMLDivElement | undefined = pages.get('controls');
  if (graphicsPage === undefined || soundPage === undefined || controlsPage === undefined) throw new Error('Settings pages are missing');
  const lootPage = pages.get('loot');
  if (lootPage !== undefined) mountLoot(lootPage, hooks.settings, hooks.rarities);
  const language: LanguageSwitch | null = hooks.language;
  const graphics: GraphicsPage = mountGraphics(graphicsPage, hooks.settings, hooks.glitches, language === null ? null : { current: language.current, layer: overlay, host: overlay, choose: (id: LocaleId): boolean => language.choose(id) });
  mountVolumeSliders(soundPage, hooks.audio, hooks.soundHealth);
  mountVoicesSwitch(soundPage, createVoicesSetting(createBrowserStore()));
  const controls: ControlsPage = mountControls(controlsPage, hooks.settings);
  let privacy: PrivacyControls | null = null;
  tabButtons.get('privacy')?.classList.add('absent');
  if (hooks.touch) tabButtons.get('controls')?.classList.add('absent');

  const fitCard = (): void => {
    const page: HTMLDivElement | undefined = pages.get(section);
    if (page === undefined) return;
    let fit: number = 0;
    let folded: number = 0;
    for (const child of page.children) {
      if (!(child instanceof HTMLElement)) continue;
      fit = Math.max(fit, child.offsetTop + child.offsetHeight);
      if (child.classList.contains('ctl-list')) folded = child.scrollHeight - child.clientHeight;
    }
    if (fit > 0) setVar(card, '--set-fit', `${fit + folded}px`);
  };
  const layoutMarker = (): void => {
    const active: HTMLButtonElement | undefined = tabButtons.get(section);
    if (active === undefined) return;
    marker.style.setProperty('--x', `${active.offsetLeft}px`);
    marker.style.setProperty('--w', `${active.offsetWidth}px`);
    tabs.scrollTo({ left: active.offsetLeft - (tabs.clientWidth - active.offsetWidth) / 2, behavior: 'smooth' });
  };

  const resize = settingsLayout(requestAnimationFrame, (): boolean => isOpen && view === 'settings', fitCard, layoutMarker);
  const header: ResizeObserver = new ResizeObserver((): void => resize(true));
  header.observe(tabs);
  for (const tab of tabButtons.values()) header.observe(tab, { box: 'border-box' });
  const contents: ResizeObserver = new ResizeObserver((): void => resize(false));
  const watchPage = (page: HTMLDivElement): void => {
    for (const child of page.children) contents.observe(child);
    watchScrollFade(page);
  };
  for (const [id, page] of pages) if (id !== 'privacy') watchPage(page);

  function showSection(next: SettingsSection): void {
    controls.cancel();
    graphics.close();
    if (next === 'privacy') privacy?.readPrivacy();
    section = next;
    const order: number = SETTINGS_SECTIONS.indexOf(next);
    for (const [id, page] of pages) {
      const index: number = SETTINGS_SECTIONS.indexOf(id);
      page.dataset['state'] = index === order ? 'active' : index < order ? 'before' : 'after';
      page.inert = index !== order;
    }
    for (const [id, tab] of tabButtons) tab.classList.toggle('active', id === next);
    layoutMarker();
    fitCard();
  }

  function setView(next: View): void {
    controls.cancel();
    graphics.close();
    view = next;
    card.dataset['view'] = next;
    main.classList.toggle('active', next === 'main');
    settingsView.classList.toggle('active', next === 'settings');
    main.inert = next !== 'main';
    settingsView.inert = next !== 'settings';
    if (next !== 'settings') return;
    layoutMarker();
    fitCard();
  }

  const resume = (): void => api.close();

  button(main, 'pause-btn', t('Back to the game'), resume);
  button(main, 'pause-btn', t('Settings'), (): void => setView('settings'));
  let rows: number = PAUSE_ROWS.base;
  if (LINK_SET.share !== null) {
    rows += 1;
    let inviteReset: number = 0;
    const copyPauseInvite = async (target: HTMLButtonElement): Promise<void> => {
      const url: string | null = buildInviteUrl(LINK_SET.share, readHeroName(createBrowserStore()));
      if (url === null || !(await copyToClipboard(url))) return;
      setText(target, t('Invite link copied'), true);
      window.clearTimeout(inviteReset);
      inviteReset = window.setTimeout((): void => {
        setText(target, t('Invite a friend'), true);
      }, INVITE_LINK.copiedMs);
    };
    const inviteButton: HTMLButtonElement = button(main, 'pause-btn', t('Invite a friend'), (): void => {
      void copyPauseInvite(inviteButton);
    });
  }
  const feedback: (() => void) | null = hooks.feedback;
  if (feedback !== null) {
    rows += 1;
    button(main, 'pause-btn', t('Feedback'), (): void => {
      api.close();
      feedback();
    });
  }
  if (hooks.support !== null) {
    rows += 1;
    outward(main, 'pause-btn', t('Supporter Packs'), hooks.support);
  }
  button(main, 'pause-btn', t('Back to lobby'), (): void => {
    api.close();
    hooks.onTitle();
  });
  const links: readonly OutboundLink[] = LINK_SET.outbound;
  const linkRow: HTMLParagraphElement = el('p', 'pause-links', main);
  for (const link of links) outward(linkRow, 'pause-link', link.label, link.href);
  card.style.setProperty('--pause-rows', String(rows));
  card.style.setProperty('--pause-pairs', String(1 + Math.ceil((rows - 1) / PAUSE_ROWS.abreast)));
  card.classList.toggle('with-links', links.length > 0);

  const fromPicker = (event: KeyboardEvent): boolean => event.target instanceof Element && card.contains(event.target) && event.target.closest(PICKER_SELECTOR) !== null;
  const isPause = (event: KeyboardEvent): boolean => hooks.settings.keys().actionOf(event.code) === 'pause';
  const pickerOwns = (event: KeyboardEvent): boolean => fromPicker(event) && (event.code === 'Escape' || !isPause(event));
  const menuKey = (event: KeyboardEvent): void => {
    if (event.type === 'keyup' || event.repeat) return;
    if (event.code === 'Escape' || isPause(event)) {
      if (view === 'settings') setView('main');
      else resume();
    }
  };
  const onKey = (event: KeyboardEvent): void => {
    if (!isOpen) return;
    if (!controls.capturing() && pickerOwns(event)) return;
    event.stopImmediatePropagation();
    if (controls.capturing()) {
      if (event.type === 'keyup' || event.repeat) return;
      event.preventDefault();
      if (event.code === 'Escape') controls.cancel();
      else controls.bind(event.code);
      return;
    }
    menuKey(event);
  };
  const onPickerKey = (event: KeyboardEvent): void => {
    if (!isOpen || !pickerOwns(event)) return;
    event.stopPropagation();
    menuKey(event);
  };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);
  card.addEventListener('keydown', onPickerKey);
  card.addEventListener('keyup', onPickerKey);
  window.addEventListener('contextmenu', (event: MouseEvent): void => {
    if (isOpen) event.preventDefault();
  });

  let wanted: SettingsSection | null = null;
  const showWanted = (): void => {
    if (wanted !== null) {
      showSection(wanted);
      setView('settings');
    } else {
      setView('main');
    }
  };
  whenDropped(hooks.overlays, 'pause', (): void => {
    wanted = null;
  });
  hooks.overlays.register('pause', {
    element: overlay,
    show(): void {
      isOpen = true;
      window.dispatchEvent(new Event('blur'));
      showWanted();
      overlay.classList.add('open');
      hurt = { life: hooks.life(), hold: 0 };
      lastWatch = performance.now();
      requestAnimationFrame(watch);
      hooks.onOpen();
    },
    hide(): void {
      controls.cancel();
      isOpen = false;
      wanted = null;
      overlay.classList.remove('open');
      hurtLine.classList.remove('shown');
      hooks.onClose();
    },
  });

  const api: PauseMenu = {
    get isOpen(): boolean {
      return isOpen;
    },
    open(target: SettingsSection | null): void {
      wanted = target;
      if (isOpen) showWanted();
      else if (hooks.overlays.send({ type: 'open', id: 'pause' }) === 'refused') wanted = null;
    },
    close(): void {
      hooks.overlays.send({ type: 'close', id: 'pause' });
    },
    attachPrivacy(next: PrivacyControls): void {
      const page: HTMLDivElement | undefined = pages.get('privacy');
      if (page === undefined || privacy !== null) return;
      privacy = next;
      mountPrivacyPage(page, next);
      watchPage(page);
      next.subscribe((state: SocialState): void => {
        tabButtons.get('privacy')?.classList.toggle('absent', !state.privacyAvailable || state.appearOffline === null);
      });
    },
  };
  showSection(section);
  setView('main');
  return api;
}
