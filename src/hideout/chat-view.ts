import { chatLanguage, type ChatLanguage } from './chat-language.ts';
import type { ChatLine } from '../backend/live-protocol.ts';
import { LIVE_LIMITS } from '../backend/live-protocol.ts';
import type { ChatEntry, ChatState } from './chat.ts';
import { CHAT_WORDS, destination, readers } from './chat.ts';
import type { Arrival, FoldEvent, FoldState } from './chat-fold.ts';
import { CHAT_COVER } from './chat-cover.ts';
import { CHAT_DOCK } from './chat-dock.ts';
import { chipText, FOLDED, foldStep, freshLines, freshWhispers, unreadLabel } from './chat-fold.ts';
import { CHAT_KEYS, takesEnter } from './chat-keys.ts';
import { readMinimized, shownUnread, storedMinimized } from './chat-minimize.ts';
import type { ChatPointer } from './chat-pointer.ts';
import { wireChatPointer } from './chat-pointer.ts';
import type { Mutes } from './mute.ts';
import { draftWithSpoken } from './push-to-talk.ts';
import { CHAT_ROWS, createChatRows, make, swapText } from './chat-rows.ts';
import type { ChatItemHooks, ChatRows } from './chat-rows.ts';
import type { ThinkingLine } from './chat-thinking.ts';
import { createThinkingLine } from './chat-thinking.ts';
import { key, t } from '../../sim/text/translate.ts';
import { TITLE_SCREEN } from '../title-screen.ts';

export const CHAT_VIEW = {
  placeholder: key('Press Enter to talk'),
  typingPlaceholder: key('Type a message, or /dm name'),
  closeKey: CHAT_ROWS.closeKey,
  stays: '.player-menu, .language-list',
  chipLabel: key('Open chat'),
  foldLabel: key('Fold chat'),
} as const;

const CHIP_ICON: string = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 5.5h15a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8.2L7 20v-3.5H4.5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z"/></svg>';
const FOLD_ICON: string = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.5l6 6 6-6"/></svg>';

export interface Submitted {
  readonly clear: boolean;
  readonly keepOpen: boolean;
}

export type { ChatItemHooks } from './chat-rows.ts';

export interface ChatMinimizeStore {
  readonly stored: string | null;
  save(value: string): void;
}

export interface ChatViewOptions {
  readonly root: HTMLElement;
  readonly minimize?: ChatMinimizeStore;
  readonly events: Window;
  readonly mutes: Mutes;
  readonly items?: ChatItemHooks;
  submit(text: string): Submitted;
  canFocus(): boolean;
  rename(name: string): void;
  speakTo(name: string): void;
  pick(name: string, line: ChatLine | null, anchor: HTMLElement, own: boolean): void;
  general(): void;
  party(): void;
}

export interface ChatView {
  readonly partiesSlot: HTMLElement;
  readonly friendsSlot: HTMLElement;
  readonly language: ChatLanguage;
  readonly talkSlot: HTMLElement;
  show(open: boolean): void;
  render(state: ChatState, backlog?: boolean): void;
  focus(): void;
  draft(text: string): void;
  insert(token: string, replace?: string | null): void;
}

function typingIn(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable);
}

function resting(): string {
  return t(document.body.classList.contains(TITLE_SCREEN.touchClass) ? CHAT_VIEW.typingPlaceholder : CHAT_VIEW.placeholder);
}

function onControl(target: EventTarget | null): boolean {
  return target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement;
}

export function isSystemEntry(entry: ChatEntry): boolean {
  return entry.kind === 'line' && entry.line.system === true;
}

export function isMutedEntry(entry: ChatEntry, muted: (name: string) => boolean): boolean {
  if (isSystemEntry(entry)) return false;
  return (entry.kind === 'line' || entry.kind === 'party') && !entry.own && muted(entry.line.name);
}

interface Row {
  readonly entry: ChatEntry;
  readonly element: HTMLLIElement;
  readonly divider: HTMLLIElement | null;
}

export function createChatView(options: ChatViewOptions): ChatView {
  const panel: HTMLDivElement = make('div', 'hideout-chat', options.root);
  const head: HTMLDivElement = make('div', 'chat-head', panel);
  const channels: HTMLDivElement = make('div', 'chat-channels', head);
  const general: HTMLButtonElement = make('button', 'chat-channel chat-general active', channels);
  general.type = 'button';
  general.textContent = t(CHAT_WORDS.general);
  general.setAttribute('aria-label', t('Back to General'));
  const partyTab: HTMLDivElement = make('div', 'chat-channel-slot', channels);
  const partyButton: HTMLButtonElement = make('button', 'chat-channel chat-party-tab', partyTab);
  partyButton.type = 'button';
  partyButton.textContent = t(CHAT_WORDS.party);
  partyButton.setAttribute('aria-label', t('Speak to your party'));
  const whisperTab: HTMLDivElement = make('div', 'chat-channel-slot', channels);
  const whisperName: HTMLSpanElement = make('span', 'chat-channel chat-whisper-tab', whisperTab);
  const partiesSlot: HTMLDivElement = make('div', 'chat-slot', head);
  const friendsSlot: HTMLDivElement = make('div', 'chat-slot', head);
  const foldButton: HTMLButtonElement = make('button', 'chat-fold', head);
  foldButton.type = 'button';
  foldButton.setAttribute('aria-label', t(CHAT_VIEW.foldLabel));
  foldButton.innerHTML = FOLD_ICON;
  const readerLine: HTMLDivElement = make('div', 'chat-readers', panel);
  const scroller: HTMLDivElement = make('div', 'chat-scroll', panel);
  const thinking: ThinkingLine = createThinkingLine(scroller);
  const list: HTMLOListElement = make('ol', 'chat-lines', scroller);
  const inputRow: HTMLDivElement = make('div', 'chat-input', panel);
  const to: HTMLSpanElement = make('span', 'chat-to', inputRow);
  const field: HTMLInputElement = make('input', 'chat-field', inputRow);
  field.type = 'text';
  field.maxLength = LIVE_LIMITS.sayChars + LIVE_LIMITS.nameChars + 8;
  field.placeholder = resting();
  field.autocomplete = 'off';
  field.spellcheck = false;
  const language = chatLanguage(panel, field);
  const chatRows: ChatRows = createChatRows(options, language);
  const talkSlot: HTMLSpanElement = make('span', 'chat-talk-slot', inputRow);
  const chip: HTMLButtonElement = make('button', CHAT_COVER.chip, panel);
  chip.type = 'button';
  chip.setAttribute('aria-label', t(CHAT_VIEW.chipLabel));
  make('span', 'chat-chip-icon', chip).innerHTML = CHIP_ICON;
  const chipLine: HTMLSpanElement = make('span', 'chat-chip-line', chip);
  const chipCount: HTMLSpanElement = make('span', 'chat-chip-count', chip);
  const chipNumber: HTMLSpanElement = make('span', 'chat-chip-number', chipCount);
  let folded: FoldState = FOLDED;
  let minimized: FoldState = readMinimized(options.minimize?.stored ?? null);
  panel.classList.toggle(CHAT_COVER.minimized, !minimized.unfolded);
  let unreadWhispers: number = 0;
  let typedBeforeSpeech: string | null = null;
  const rows: Map<string, Row> = new Map<string, Row>();
  let open: boolean = false;
  swapText(to, destination({ kind: 'general' }));
  swapText(readerLine, t('Everyone online reads this.'));
  swapText(chipLine, chipText([], (): boolean => false));

  const muted = (name: string): boolean => options.mutes.has(name);
  const docked = (): boolean => panel.closest(`.${CHAT_DOCK.className}`) !== null;

  const giveBack = (): void => {
    field.blur();
  };

  const paintChip = (): void => {
    const unread: number = shownUnread(docked(), folded, minimized);
    chipCount.classList.toggle('shown', unread > 0);
    if (unread > 0) swapText(chipNumber, unreadLabel(unread));
  };

  const foldTo = (event: FoldEvent): void => {
    const next: FoldState = foldStep(folded, event);
    if (event.kind === 'unfold' || event.kind === 'fold') {
      unreadWhispers = 0;
      chip.classList.remove('has-whisper');
    }
    if (next === folded) return;
    const closing: boolean = folded.unfolded && !next.unfolded;
    folded = next;
    panel.classList.toggle(CHAT_COVER.unfolded, next.unfolded);
    paintChip();
    if (closing && docked()) giveBack();
  };

  const minimizeTo = (event: FoldEvent): void => {
    const next: FoldState = foldStep(minimized, event);
    if (event.kind === 'unfold' || event.kind === 'fold') chip.classList.remove('has-whisper');
    if (next === minimized) return;
    const changed: boolean = next.unfolded !== minimized.unfolded;
    minimized = next;
    panel.classList.toggle(CHAT_COVER.minimized, !next.unfolded);
    paintChip();
    if (!changed) return;
    options.minimize?.save(storedMinimized(next));
    if (!next.unfolded && !docked()) giveBack();
  };

  const unfold = (): void => {
    if (docked()) foldTo({ kind: 'unfold' });
    else minimizeTo({ kind: 'unfold' });
  };
  chip.addEventListener('click', unfold);
  foldButton.addEventListener('click', (): void => {
    if (docked()) foldTo({ kind: 'fold' });
    else minimizeTo({ kind: 'fold' });
  });
  options.events.addEventListener(
    'pointerdown',
    (event: PointerEvent): void => {
      const target: EventTarget | null = event.target;
      chatRows.dropPin(target);
      if (!folded.unfolded || !docked()) return;
      if (target instanceof Node && panel.contains(target)) return;
      if (target instanceof Element && target.closest(CHAT_VIEW.stays) !== null) return;
      foldTo({ kind: 'fold' });
    },
    { capture: true },
  );

  const applyMutes = (): void => {
    for (const row of rows.values()) row.element.classList.toggle('muted', isMutedEntry(row.entry, (name: string): boolean => options.mutes.has(name)));
  };

  general.addEventListener('click', (): void => {
    options.general();
  });
  partyButton.addEventListener('click', (): void => {
    options.party();
  });

  const send = (): void => {
    const result: Submitted = options.submit(field.value);
    if (result.clear) {
      field.value = '';
      field.dispatchEvent(new Event('input'));
    }
    if (!result.keepOpen) giveBack();
  };

  const stopKeys = (event: KeyboardEvent): void => {
    event.stopPropagation();
    if (event.type !== 'keydown' || event.isComposing) return;
    if (event.code === CHAT_VIEW.closeKey) {
      event.preventDefault();
      if (typedBeforeSpeech !== null) field.value = typedBeforeSpeech;
      typedBeforeSpeech = null;
      giveBack();
      return;
    }
    if (!CHAT_KEYS.enter.some((code: string): boolean => code === event.code)) return;
    event.preventDefault();
    typedBeforeSpeech = null;
    send();
  };
  field.addEventListener('keydown', stopKeys);
  field.addEventListener('keyup', stopKeys);
  field.addEventListener('input', (): void => {
    typedBeforeSpeech = null;
  });
  field.addEventListener('focus', (): void => {
    foldTo({ kind: 'unfold' });
    panel.classList.add('typing');
    field.placeholder = t(CHAT_VIEW.typingPlaceholder);
  });
  const pointer: ChatPointer = wireChatPointer({
    events: options.events,
    panel,
    scroller,
    list,
    shown: (): boolean => open && (docked() ? folded.unfolded : minimized.unfolded) && getComputedStyle(panel).visibility === 'visible',
    typing: (): boolean => panel.classList.contains('typing'),
    copyOf: (row: Element): string | null => chatRows.copyOf(row),
  });
  let paintedDocked: boolean = docked();
  new ResizeObserver((): void => {
    if (docked() === paintedDocked) return;
    paintedDocked = docked();
    paintChip();
  }).observe(panel);
  field.addEventListener('blur', (): void => {
    panel.classList.remove('typing');
    field.placeholder = resting();
    pointer.home();
  });

  options.events.addEventListener(
    'keydown',
    (event: KeyboardEvent): void => {
      if (!takesEnter({ code: event.code, repeat: event.repeat, taken: event.defaultPrevented, typing: typingIn(event.target), onControl: onControl(event.target) }, { shown: open, canFocus: options.canFocus() })) return;
      event.stopPropagation();
      window.setTimeout((): void => {
        if (!open || event.defaultPrevented) return;
        if (!docked()) minimizeTo({ kind: 'unfold' });
        field.focus();
      }, CHAT_KEYS.settleMs);
    },
    { capture: true },
  );
  return {
    partiesSlot,
    friendsSlot,
    language,
    talkSlot,
    show(next: boolean): void {
      if (next === open) return;
      open = next;
      panel.classList.toggle('open', next);
      if (next) return;
      chatRows.dropPin(null);
      giveBack();
      foldTo({ kind: 'fold' });
    },
    render(state: ChatState, backlog: boolean = false): void {
      const keys: ReadonlySet<string> = new Set<string>(state.entries.map((entry: ChatEntry): string => entry.key));
      for (const [rowKey, row] of rows) {
        if (keys.has(rowKey)) continue;
        row.divider?.remove();
        row.element.remove();
        rows.delete(rowKey);
      }
      const added: ChatEntry[] = [];
      for (const entry of state.entries) {
        if (rows.has(entry.key)) continue;
        const element: HTMLLIElement = chatRows.build(entry);
        const divider: HTMLLIElement | null = chatRows.divider(entry);
        rows.set(entry.key, { entry, element, divider });
        if (divider !== null) list.append(divider);
        list.append(element);
        added.push(entry);
      }
      applyMutes();
      const isDocked: boolean = docked();
      const arrival: Arrival = { backlog, counted: isDocked };
      const desk: Arrival = { backlog, counted: !isDocked };
      const addedWhispers: number = freshWhispers(added, arrival, muted) + freshWhispers(added, desk, muted);
      foldTo({ kind: 'heard', lines: freshLines(added, arrival, muted) });
      minimizeTo({ kind: 'heard', lines: freshLines(added, desk, muted) });
      if (!(isDocked ? folded.unfolded : minimized.unfolded) && addedWhispers > 0) {
        unreadWhispers += addedWhispers;
        chip.classList.add('has-whisper');
      }
      swapText(chipLine, chipText(state.entries, muted));
      const whispering: boolean = state.target.kind === 'whisper';
      const partying: boolean = state.target.kind === 'party';
      general.classList.toggle('active', state.target.kind === 'general');
      partyTab.classList.toggle('shown', state.party);
      partyButton.classList.toggle('active', partying);
      panel.classList.toggle('partying', partying);
      whisperTab.classList.toggle('shown', whispering);
      if (state.target.kind === 'whisper') swapText(whisperName, state.target.name);
      panel.classList.toggle('whispering', whispering);
      thinking.show(state.thinking !== null);
      swapText(readerLine, readers(state));
      swapText(to, destination(state.target));
    },
    focus(): void {
      if (!open) return;
      unfold();
      field.focus();
    },
    draft(text: string): void {
      if (!open) return;
      typedBeforeSpeech ??= field.value;
      const value: string = draftWithSpoken(field.value, text);
      field.value = value;
      unfold();
      field.focus();
      field.setSelectionRange(value.length, value.length);
    },
    insert(token: string, replace: string | null = null): void {
      if (!open) return;
      unfold();
      const base: string = replace !== null && replace !== '' && field.value.includes(replace) ? field.value.replace(replace, token) : draftWithSpoken(field.value, token);
      field.value = base;
      field.focus();
      field.setSelectionRange(base.length, base.length);
    },
  };
}
