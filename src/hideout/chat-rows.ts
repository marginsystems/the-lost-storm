import type { ChatLine } from '../backend/live-protocol.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import type { TradeItem } from '../player-trade/trade-protocol.ts';
import type { ChatEntry } from './chat.ts';
import { CHAT_WORDS, dayDivider, isResidentName } from './chat.ts';
import type { ChatLanguage } from './chat-language.ts';
import { appendInvite } from './chat-invite-view.ts';
import type { NamedText } from './chat-names.ts';
import { splitAtName } from './chat-names.ts';
import type { LinePart } from './line-parts.ts';
import type { PlaceAdvice } from '../hud/tree-search.ts';
import { copyLine } from './chat-select.ts';
import { createSupporterCrest } from './supporter-crest.ts';
import { key, t } from '../../sim/text/translate.ts';

export const CHAT_ROWS = {
  namePlaceholder: key('Your name'),
  nameChars: 32,
  closeKey: 'Escape',
  swapMs: 320,
  addressed: '→',
  systemMark: '✦',
} as const;

export interface ChatItemHooks {
  readonly named?: (line: ChatLine, whispered: boolean) => readonly LinePart[] | null;
  readonly labelOwned?: (item: ItemInstance) => string;
  readonly showOwned?: (item: ItemInstance, x: number, y: number) => void;
  readonly findOwned?: (item: ItemInstance) => boolean;
  readonly placeColor?: (place: string) => string;
  readonly showPlaces?: (advice: PlaceAdvice) => void;
  readonly label: (item: TradeItem) => { readonly name: string; readonly color: string };
  readonly show: (item: TradeItem, x: number, y: number) => void;
  readonly move: (x: number, y: number) => void;
  readonly hide: () => void;
}

export interface ChatRowHooks {
  readonly items?: ChatItemHooks;
  rename(name: string): void;
  speakTo(name: string): void;
  pick(name: string, line: ChatLine | null, anchor: HTMLElement, own: boolean): void;
}

export interface ChatRows {
  build(entry: ChatEntry): HTMLLIElement;
  divider(entry: ChatEntry): HTMLLIElement | null;
  copyOf(row: Element): string | null;
  dropPin(keep: EventTarget | null): void;
}

export function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent: HTMLElement | null = null): HTMLElementTagNameMap[K] {
  const made: HTMLElementTagNameMap[K] = document.createElement(tag);
  made.className = className;
  parent?.append(made);
  return made;
}

export function swapText(holder: HTMLElement, text: string): void {
  const current: Element | null = holder.querySelector('.swap:not(.leaving)');
  if (current?.textContent === text) return;
  if (current instanceof HTMLElement) {
    current.classList.add('leaving');
    window.setTimeout((): void => current.remove(), CHAT_ROWS.swapMs);
  }
  make('span', 'swap', holder).textContent = text;
}

function placeLink(shownItems: ChatItemHooks, text: string, advice: PlaceAdvice): HTMLButtonElement {
  const button: HTMLButtonElement = make('button', 'chat-item-link named place');
  button.type = 'button';
  button.textContent = text;
  button.style.color = shownItems.placeColor?.(advice.at) ?? '';
  button.setAttribute('aria-label', t('Show {name} on the skill tree', { name: text }));
  button.addEventListener('click', (event: MouseEvent): void => {
    event.stopPropagation();
    shownItems.showPlaces?.(advice);
  });
  return button;
}

export function createChatRows(hooks: ChatRowHooks, language: ChatLanguage): ChatRows {
  const copies: WeakMap<Element, string> = new WeakMap<Element, string>();
  const residents: Set<string> = new Set<string>();
  let pinnedItem: HTMLButtonElement | null = null;
  let lastSaid: string | null = null;

  const nameField = (parent: HTMLElement): void => {
    const form: HTMLFormElement = make('form', 'chat-name-form', parent);
    const input: HTMLInputElement = make('input', 'chat-field chat-name-field', form);
    input.type = 'text';
    input.maxLength = CHAT_ROWS.nameChars;
    input.placeholder = t(CHAT_ROWS.namePlaceholder);
    input.autocomplete = 'off';
    const save: HTMLButtonElement = make('button', 'chat-reason', form);
    save.type = 'submit';
    save.textContent = t('Save');
    const stop = (event: KeyboardEvent): void => {
      event.stopPropagation();
      if (event.type === 'keydown' && event.code === CHAT_ROWS.closeKey) input.blur();
    };
    input.addEventListener('keydown', stop);
    input.addEventListener('keyup', stop);
    form.addEventListener('submit', (event: SubmitEvent): void => {
      event.preventDefault();
      const name: string = input.value.trim();
      if (name === '') return;
      input.blur();
      hooks.rename(name);
    });
  };

  const nameButton = (parent: HTMLElement, name: string, line: ChatLine | null, look: '' | 'own' | 'chat-addressee' | 'chat-mentioned' = ''): void => {
    if (line?.resident === true) residents.add(name.toLowerCase());
    const resident: boolean = isResidentName(name, line, residents);
    const button: HTMLButtonElement = make('button', look === '' || resident ? 'chat-name' : `chat-name ${look}`, parent);
    button.classList.toggle('resident', resident);
    button.type = 'button';
    button.textContent = name;
    if (line?.supporter !== undefined) createSupporterCrest(parent, line.supporter);
    button.addEventListener('click', (): void => {
      if (isResidentName(name, line, residents)) {
        button.classList.add('resident');
        hooks.speakTo(name);
        return;
      }
      hooks.pick(name, line, button, look === 'own');
    });
  };

  const addressee = (parent: HTMLElement, name: string): void => {
    make('span', 'chat-dir chat-addressed', parent).textContent = CHAT_ROWS.addressed;
    nameButton(parent, name, null, 'chat-addressee');
  };

  const systemText = (parent: HTMLElement, line: ChatLine): void => {
    const span: HTMLSpanElement = make('span', 'chat-text', parent);
    const named: NamedText | null = splitAtName(line.text, line.to);
    if (named === null) {
      span.textContent = line.text;
      return;
    }
    span.append(document.createTextNode(named.before));
    nameButton(span, named.name, null, 'chat-mentioned');
    span.append(document.createTextNode(named.after));
  };

  const itemLink = (shownItems: ChatItemHooks, text: string, color: string, show: (x: number, y: number) => void, find: (() => boolean) | null = null): HTMLButtonElement => {
    const button: HTMLButtonElement = make('button', 'chat-item-link');
    button.type = 'button';
    button.textContent = text;
    button.style.color = color;
    button.addEventListener('pointerenter', (event: PointerEvent): void => {
      show(event.clientX, event.clientY);
    });
    button.addEventListener('pointermove', (event: PointerEvent): void => {
      shownItems.move(event.clientX, event.clientY);
    });
    button.addEventListener('pointerleave', (): void => {
      if (pinnedItem !== button) shownItems.hide();
    });
    button.addEventListener('click', (event: MouseEvent): void => {
      event.stopPropagation();
      if (find?.() === true || pinnedItem === button) {
        pinnedItem = null;
        shownItems.hide();
        return;
      }
      pinnedItem = button;
      const rect: DOMRect = button.getBoundingClientRect();
      show(rect.right, rect.top);
    });
    return button;
  };

  const appendParts = (span: HTMLElement, shownItems: ChatItemHooks, parts: readonly LinePart[], from: string): void => {
    const places: readonly string[] = [...new Set<string>(parts.flatMap((part: LinePart): string[] => (part.kind === 'place' ? [part.place] : [])))];
    for (const part of parts) {
      switch (part.kind) {
        case 'text':
          span.append(document.createTextNode(part.text));
          break;
        case 'item': {
          const { item, text, unsure } = part;
          const link: HTMLButtonElement = itemLink(shownItems, text, shownItems.labelOwned?.(item) ?? '', (x: number, y: number): void => shownItems.showOwned?.(item, x, y), (): boolean => shownItems.findOwned?.(item) === true);
          link.classList.add('named');
          if (unsure) {
            link.append(' ');
            make('span', 'chat-item-level', link).textContent = t('Lv. {level}', { level: item.level });
          }
          span.append(link);
          break;
        }
        case 'place':
          span.append(placeLink(shownItems, part.text, { from, places, at: part.place }));
          break;
      }
    }
  };

  const appendLineText = (parent: HTMLElement, line: ChatLine, whispered: boolean): string | null => {
    const { text, item } = line;
    const span: HTMLSpanElement = make('span', 'chat-text', parent);
    const shownItems: ChatItemHooks | undefined = hooks.items;
    if (shownItems === undefined) {
      span.textContent = text;
      return null;
    }
    if (item === undefined) {
      appendParts(span, shownItems, shownItems.named?.(line, whispered) ?? [{ kind: 'text', text }], line.name);
      return null;
    }
    const info: { readonly name: string; readonly color: string } = shownItems.label(item);
    const token: string = `[${info.name}]`;
    const at: number = text.indexOf(token);
    const button: HTMLButtonElement = itemLink(shownItems, token, info.color, (x: number, y: number): void => shownItems.show(item, x, y));
    if (at >= 0) {
      if (at > 0) span.append(document.createTextNode(text.slice(0, at)));
      span.append(button);
      if (at + token.length < text.length) span.append(document.createTextNode(text.slice(at + token.length)));
    } else {
      span.append(document.createTextNode(`${text} `));
      span.append(button);
    }
    return token;
  };

  const spoken = (element: HTMLLIElement, inner: HTMLElement, entry: Exclude<ChatEntry, { readonly kind: 'note' }>): HTMLLIElement => {
    const token: string | null = appendLineText(inner, entry.line, entry.kind === 'whisper' && entry.dir === 'from');
    const invite: string | null = appendInvite(inner, entry.line.text, swapText);
    language.line(inner, entry.line.text);
    copies.set(element, copyLine(entry, token, invite));
    return element;
  };

  const rowFor = (entry: ChatEntry): HTMLLIElement => {
    switch (entry.kind) {
      case 'note': {
        const element: HTMLLIElement = make('li', `chat-row chat-note ${entry.note}`);
        const inner: HTMLDivElement = make('div', 'chat-row-inner', element);
        make('span', 'chat-text', inner).textContent = entry.text;
        if (entry.note === 'name') nameField(inner);
        copies.set(element, copyLine(entry));
        return element;
      }
      case 'whisper': {
        const element: HTMLLIElement = make('li', `chat-row chat-whisper ${entry.dir}`);
        const inner: HTMLDivElement = make('div', 'chat-row-inner', element);
        make('span', 'chat-dir', inner).textContent = entry.dir === 'from' ? t('From') : t('To');
        nameButton(inner, entry.with, entry.dir === 'from' ? entry.line : null);
        return spoken(element, inner, entry);
      }
      case 'party': {
        const element: HTMLLIElement = make('li', 'chat-row chat-party');
        const inner: HTMLDivElement = make('div', 'chat-row-inner', element);
        make('span', 'chat-dir', inner).textContent = t(CHAT_WORDS.party);
        nameButton(inner, entry.line.name, entry.line, entry.own ? 'own' : '');
        return spoken(element, inner, entry);
      }
      case 'line': {
        if (entry.line.system === true) {
          const element: HTMLLIElement = make('li', 'chat-row chat-system');
          const inner: HTMLDivElement = make('div', 'chat-row-inner', element);
          const mark: HTMLSpanElement = make('span', 'chat-system-mark', inner);
          mark.textContent = CHAT_ROWS.systemMark;
          mark.setAttribute('aria-hidden', 'true');
          systemText(inner, entry.line);
          copies.set(element, copyLine(entry));
          return element;
        }
        const element: HTMLLIElement = make('li', 'chat-row');
        const inner: HTMLDivElement = make('div', 'chat-row-inner', element);
        nameButton(inner, entry.line.name, entry.line, entry.own ? 'own' : '');
        if (entry.line.to !== undefined) addressee(inner, entry.line.to);
        return spoken(element, inner, entry);
      }
    }
    return make('li', 'chat-row');
  };

  const dividerFor = (entry: ChatEntry): HTMLLIElement | null => {
    if (entry.kind !== 'line') return null;
    const label: string | null = dayDivider(lastSaid, entry.line.at, Date.now());
    if (entry.line.at !== null) lastSaid = entry.line.at;
    if (label === null) return null;
    const element: HTMLLIElement = make('li', 'chat-row chat-day');
    make('span', 'chat-day-label', make('div', 'chat-row-inner', element)).textContent = label;
    copies.set(element, label);
    return element;
  };

  return {
    build: rowFor,
    divider: dividerFor,
    copyOf(row: Element): string | null {
      return copies.get(row) ?? null;
    },
    dropPin(keep: EventTarget | null): void {
      if (pinnedItem === null || keep === pinnedItem) return;
      pinnedItem = null;
      hooks.items?.hide();
    },
  };
}
