import { t } from '../../sim/text/translate.ts';
import type { FriendResult } from '../backend/api.ts';
import { ONLINE_LIMITS } from '../backend/online-api.ts';
import { friendText } from '../hideout/chat.ts';
import type { FriendsState } from '../hideout/friends.ts';
import { createCloseButton } from '../hud/close-button.ts';
import { el, label, setText } from '../hud/dom.ts';
import type { OverlayManager } from '../hud/overlays.ts';
import { mountAppearOffline } from './appear-offline.ts';
import type { SocialButton } from './social-button.ts';
import { createSocialButton } from './social-button.ts';
import socialCss from './social.css?inline';
import privacyCss from './privacy-page.css?inline';
import type { SocialFlow, SocialState } from './social-flow.ts';
import type { SocialList } from './social-list.ts';
import { createSocialList } from './social-list.ts';
import type { Person, SocialTab, ZoneNames } from './social-model.ts';
import { friendPeople, friendsOnline, onlineNote, onlinePeople, onlineTotal, SOCIAL, unlistedText } from './social-model.ts';
import type { RowActions } from './social-row.ts';

export interface SocialFriends {
  friends(): FriendsState;
  onFriends(listener: (state: FriendsState) => void): void;
  befriend(name: string): Promise<FriendResult>;
  accept(name: string): void;
  remove(name: string): void;
  refreshFriends(): void;
}

export interface SocialPanelDeps {
  readonly flow: SocialFlow;
  readonly friends: SocialFriends;
  readonly zoneName: ZoneNames;
  readonly isToggleKey: (code: string) => boolean;
  pick(person: Person, anchor: HTMLElement): void;
  message(name: string): void;
  teleport(name: string): void;
  canTeleport(): boolean;
  closed(panel: HTMLElement): void;
}

export interface SocialHome {
  readonly root: HTMLElement;
  readonly icons: HTMLElement | null;
  readonly overlays: OverlayManager;
  track(element: HTMLElement): void;
  press(open: () => void): void;
  sound(action: 'panel_open' | 'panel_close'): void;
}

export interface SocialPanel {
  open(tab: SocialTab): void;
  isOpen(): boolean;
  setPlaying(playing: boolean): void;
}

const TABS: readonly SocialTab[] = ['online', 'friends'];

function typing(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}

function noteLine(className: string, parent: HTMLElement): (text: string) => void {
  const holder: HTMLDivElement = el('div', `social-note ${className}`, parent);
  const text: HTMLDivElement = label('social-note-text', '', holder);
  text.setAttribute('role', 'status');
  return (next: string): void => {
    holder.classList.toggle('shown', next !== '');
    if (next !== '') setText(text, next, true);
  };
}

export function mountSocial(home: SocialHome, deps: SocialPanelDeps): SocialPanel {
  const { flow, friends } = deps;
  const { overlays } = home;
  const style: HTMLStyleElement = el('style', '', home.root);
  style.textContent = socialCss + privacyCss;
  const panel: HTMLDivElement = el('div', 'hud-panel right social-panel', home.root);
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', t(SOCIAL.title));
  panel.inert = true;
  home.track(panel);
  label('panel-title', t(SOCIAL.title), panel);
  createCloseButton(panel, t(SOCIAL.title), (): void => void overlays.send({ type: 'close', id: 'social' }));

  const tabRow: HTMLDivElement = el('div', 'social-tabs', panel);
  tabRow.setAttribute('role', 'tablist');
  const marker: HTMLDivElement = el('div', 'social-marker', tabRow);
  let tab: SocialTab = 'online';
  let playing: boolean = false;
  const tabButton = (id: SocialTab, text: string): { readonly button: HTMLButtonElement; readonly count: HTMLSpanElement } => {
    const button: HTMLButtonElement = el('button', 'social-tab', tabRow);
    button.type = 'button';
    button.setAttribute('role', 'tab');
    el('span', '', button).textContent = text;
    const count: HTMLSpanElement = el('span', 'social-tab-count', button);
    button.addEventListener('click', (): void => showTab(id));
    return { button, count };
  };
  const tabs = { online: tabButton('online', t(SOCIAL.online)), friends: tabButton('friends', t(SOCIAL.friends)) } as const;

  const makePage = (id: SocialTab): { readonly page: HTMLDivElement; readonly inner: HTMLDivElement } => {
    const page: HTMLDivElement = el('div', 'social-page', panel);
    page.dataset['tab'] = id;
    page.setAttribute('role', 'tabpanel');
    return { page, inner: el('div', 'social-page-inner', page) };
  };
  const pages = { online: makePage('online'), friends: makePage('friends') } as const;

  const reachOut = (run: () => void): void => {
    overlays.send({ type: 'close', id: 'social' });
    run();
  };
  const actions: RowActions = {
    pick: (person: Person, anchor: HTMLElement): void => deps.pick(person, anchor),
    message: (name: string): void => reachOut((): void => deps.message(name)),
    teleport: (name: string): void => reachOut((): void => deps.teleport(name)),
    canTeleport: (): boolean => deps.canTeleport(),
    accept: (name: string): void => friends.accept(name),
    remove: (name: string): void => friends.remove(name),
  };

  const onlineList: SocialList = createSocialList(el('ul', 'social-list', pages.online.inner), false, deps.zoneName, actions);
  const sayUnlisted = noteLine('', pages.online.inner);
  const sayOnline = noteLine('', pages.online.inner);

  const form: HTMLFormElement = el('form', 'social-add', pages.friends.inner);
  const field: HTMLInputElement = el('input', 'social-field', form);
  field.type = 'text';
  field.maxLength = ONLINE_LIMITS.nameChars;
  field.autocomplete = 'off';
  field.spellcheck = false;
  field.placeholder = t('Add a friend by name');
  field.setAttribute('aria-label', t('Add a friend by name'));
  const send: HTMLButtonElement = el('button', 'social-action lead', form);
  send.type = 'submit';
  send.textContent = t('Add');
  const sayAdded = noteLine('answer', pages.friends.inner);
  const friendList: SocialList = createSocialList(el('ul', 'social-list', pages.friends.inner), true, deps.zoneName, actions);
  const sayFriends = noteLine('', pages.friends.inner);

  const stop = (event: KeyboardEvent): void => {
    event.stopPropagation();
    if (event.type === 'keydown' && event.code === 'Escape') field.blur();
  };
  field.addEventListener('keydown', stop);
  field.addEventListener('keyup', stop);
  field.addEventListener('input', (): void => sayAdded(''));
  const add = async (name: string): Promise<void> => {
    send.disabled = true;
    const result: FriendResult = await friends.befriend(name);
    send.disabled = false;
    sayAdded(friendText(result, name));
    if (result.kind === 'ok') field.value = '';
  };
  form.addEventListener('submit', (event: SubmitEvent): void => {
    event.preventDefault();
    const name: string = field.value.trim();
    if (name !== '' && !send.disabled) void add(name);
  });

  const foot: HTMLDivElement = el('div', 'social-foot', panel);
  mountAppearOffline(el('div', 'social-foot-inner', foot), flow);

  const button: SocialButton | null = home.icons === null ? null : createSocialButton(home.icons, (): void => home.press((): void => void overlays.send({ type: 'toggle', id: 'social' })));
  if (button !== null) home.track(button.element);

  const layoutMarker = (): void => {
    const active: HTMLButtonElement = tabs[tab].button;
    marker.style.setProperty('--x', `${active.offsetLeft}px`);
    marker.style.setProperty('--w', `${active.offsetWidth}px`);
  };

  function showTab(next: SocialTab): void {
    tab = flow.state().onlineAvailable ? next : 'friends';
    for (const id of TABS) {
      const on: boolean = id === tab;
      tabs[id].button.classList.toggle('active', on);
      tabs[id].button.setAttribute('aria-selected', String(on));
      pages[id].page.classList.toggle('active', on);
      pages[id].page.inert = !on;
    }
    layoutMarker();
  }

  const render = (): void => {
    const state: SocialState = flow.state();
    const known: FriendsState = friends.friends();
    const people: readonly Person[] = friendPeople(known.list, state.online);
    const total: number | null = onlineTotal(state.online);
    const asking: number = known.list?.incoming.length ?? 0;
    onlineList.show(onlinePeople(state.online));
    sayUnlisted(unlistedText(state.online));
    sayOnline(onlineNote(state.online, state.onlineFailed));
    friendList.show(people);
    sayFriends(known.available ? (known.list !== null && people.length === 0 ? t(SOCIAL.noFriends) : '') : t('Friends are not available here.'));
    tabs.online.button.classList.toggle('away', !state.onlineAvailable);
    setText(tabs.online.count, total === null ? '' : String(total), true);
    setText(tabs.friends.count, known.list === null ? '' : String(friendsOnline(known.list)), true);
    tabs.friends.button.classList.toggle('asking', asking > 0);
    foot.classList.toggle('shown', state.privacyAvailable && state.appearOffline !== null);
    button?.setCount(total === 0 ? null : total);
    button?.setAsking(asking);
    if (!state.onlineAvailable && tab === 'online') showTab('friends');
    else layoutMarker();
  };

  const open = (next: SocialTab): void => {
    showTab(next);
    overlays.send({ type: 'open', id: 'social' });
  };

  overlays.register('social', {
    element: panel,
    show(): void {
      home.sound('panel_open');
      panel.inert = false;
      flow.refresh();
      flow.readPrivacy();
      friends.refreshFriends();
      panel.classList.add('open');
      button?.setOpen(true);
      render();
    },
    hide(): void {
      home.sound('panel_close');
      panel.inert = true;
      field.blur();
      sayAdded('');
      panel.classList.remove('open');
      button?.setOpen(false);
      deps.closed(panel);
    },
  });

  window.addEventListener(
    'keydown',
    (event: KeyboardEvent): void => {
      if (!playing || event.repeat || event.metaKey || event.ctrlKey || event.altKey || typing(event.target) || !deps.isToggleKey(event.code)) return;
      if (overlays.send({ type: 'toggle', id: 'social' }) !== 'ignored') event.stopPropagation();
    },
    { capture: true },
  );

  showTab('online');
  flow.subscribe(render);
  friends.onFriends(render);
  return {
    open,
    isOpen: (): boolean => overlays.shown('social'),
    setPlaying(next: boolean): void {
      if (playing && !next) overlays.send({ type: 'close', id: 'social' });
      playing = next;
    },
  };
}
