import { arrange, el, label, retrigger, setAttr, setClass, setText } from '../hud/dom.ts';
import { EMPTY_KEY, sameCards, STRIP_TEXT } from './character-strip-model.ts';
import type { CardView } from './character-strip-model.ts';
import { NAME_RULES } from './lobby-model.ts';
import { glideRows } from './row-glide.ts';
import { t } from '../../sim/text/translate.ts';

export const STRIP = {
  litClass: 'lit',
  openClass: 'open',
  arrivingClass: 'arriving',
  shownClass: 'shown',
  heldClass: 'held',
} as const;

export interface StripActions {
  pick(key: string): void;
  create(name: string): Promise<string | null>;
  suggest(): string | null;
  naming(): void;
}

export interface CharacterStrip {
  readonly root: HTMLElement;
  render(cards: readonly CardView[]): void;
  setBusy(busy: boolean, picks: boolean): void;
  close(): void;
}

interface CardParts {
  readonly button: HTMLButtonElement;
  readonly name: HTMLSpanElement;
  readonly detail: HTMLSpanElement;
  readonly note: HTMLSpanElement;
}

function button(parent: HTMLElement, className: string, text: string, onClick: () => void): HTMLButtonElement {
  const made: HTMLButtonElement = el('button', className, parent);
  made.type = 'button';
  made.textContent = text;
  made.addEventListener('click', onClick);
  return made;
}

function cardParts(made: HTMLButtonElement): CardParts {
  return {
    button: made,
    name: el('span', 'strip-name', made),
    detail: el('span', 'strip-detail', made),
    note: el('span', 'strip-note', made),
  };
}

export function createCharacterStrip(parent: HTMLElement, actions: StripActions): CharacterStrip {
  const root: HTMLElement = el('nav', 'lobby-strip', parent);
  root.setAttribute('aria-label', t(STRIP_TEXT.heading));
  const list: HTMLDivElement = el('div', 'strip-list', root);
  const cards: Map<string, CardParts> = new Map<string, CardParts>();
  let busy: boolean = false;
  let picks: boolean = true;
  let creating: boolean = false;
  let spent: boolean = false;
  let drawn: readonly CardView[] | null = null;

  const fresh: HTMLDivElement = el('div', 'strip-new', null);
  const freshCard: CardParts = cardParts(button(fresh, 'strip-card strip-empty', '', (): void => {
    if (busy || fresh.classList.contains(STRIP.heldClass)) return;
    if (fresh.classList.contains(STRIP.openClass)) close();
    else open();
  }));
  const form: HTMLFormElement = el('form', 'strip-form', fresh);
  form.noValidate = true;
  form.inert = true;
  const formInner: HTMLDivElement = el('div', 'strip-form-inner', form);
  const field: HTMLInputElement = el('input', 'strip-field', formInner);
  field.type = 'text';
  field.maxLength = NAME_RULES.max;
  field.placeholder = t(STRIP_TEXT.placeholder);
  field.autocomplete = 'off';
  field.spellcheck = false;
  field.setAttribute('aria-label', t(STRIP_TEXT.placeholder));
  const error: HTMLDivElement = label('strip-error', '', formInner);
  error.setAttribute('aria-live', 'polite');
  const row: HTMLDivElement = el('div', 'strip-form-row', formInner);
  const submit: HTMLButtonElement = el('button', 'lobby-link strip-create', row);
  submit.type = 'submit';
  submit.textContent = t(STRIP_TEXT.create);
  const choose: HTMLButtonElement = button(row, 'lobby-link', t(STRIP_TEXT.choose), (): void => {
    const picked: string | null = actions.suggest();
    if (picked === null) return;
    field.value = picked;
    retrigger(field, 'tick');
    showError(null);
    field.focus();
  });
  const cancel: HTMLButtonElement = button(row, 'lobby-link', t(STRIP_TEXT.cancel), (): void => close());

  const showError = (text: string | null): void => {
    if (text !== null) setText(error, text, false);
    setClass(error, STRIP.shownClass, text !== null);
  };

  function open(): void {
    if (spent) field.value = '';
    spent = false;
    fresh.classList.add(STRIP.openClass);
    form.inert = false;
    freshCard.button.setAttribute('aria-expanded', 'true');
    showError(null);
    actions.naming();
    field.focus({ preventScroll: true });
  }

  function close(): void {
    if (!fresh.classList.contains(STRIP.openClass)) return;
    fresh.classList.remove(STRIP.openClass);
    form.inert = true;
    freshCard.button.setAttribute('aria-expanded', 'false');
    showError(null);
  }

  form.addEventListener('transitionend', (event: TransitionEvent): void => {
    if (event.target !== form || event.propertyName !== 'grid-template-rows' || !fresh.classList.contains(STRIP.openClass)) return;
    fresh.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  const send = async (): Promise<void> => {
    creating = true;
    submit.disabled = true;
    const problem: string | null = await actions.create(field.value);
    creating = false;
    submit.disabled = busy;
    if (problem === null) {
      spent = true;
      close();
      return;
    }
    showError(problem);
    field.focus();
  };
  form.addEventListener('submit', (event: SubmitEvent): void => {
    event.preventDefault();
    if (!busy && !creating) void send();
  });
  field.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    close();
    freshCard.button.focus();
  });
  field.addEventListener('input', (): void => showError(null));

  const fill = (parts: CardParts, card: CardView): void => {
    setText(parts.name, card.name, false);
    setText(parts.detail, card.detail, true);
    setText(parts.note, card.note ?? '', false);
    setClass(parts.note, STRIP.shownClass, card.note !== null);
  };

  const arriving = (key: string): CardParts => {
    const made: HTMLButtonElement = button(list, `strip-card ${STRIP.arrivingClass}`, '', (): void => {
      if (picks && !made.classList.contains(STRIP.litClass)) actions.pick(key);
    });
    made.addEventListener('animationend', (event: AnimationEvent): void => {
      if (event.target === made) made.classList.remove(STRIP.arrivingClass);
    });
    return cardParts(made);
  };

  const draw = (next: readonly CardView[]): void => {
    const keep: Set<string> = new Set<string>(next.filter((card: CardView): boolean => card.kind === 'character').map((card: CardView): string => card.key));
    for (const [key, parts] of cards) {
      if (keep.has(key)) continue;
      cards.delete(key);
      parts.button.remove();
    }
    const order: HTMLElement[] = [];
    for (const card of next) {
      switch (card.kind) {
        case 'character': {
          const parts: CardParts = cards.get(card.key) ?? arriving(card.key);
          cards.set(card.key, parts);
          fill(parts, card);
          setClass(parts.button, STRIP.litClass, card.active);
          setAttr(parts.button, 'aria-current', String(card.active));
          order.push(parts.button);
          break;
        }
        case 'empty':
          fill(freshCard, card);
          setClass(fresh, STRIP.heldClass, !card.open);
          setAttr(freshCard.button, 'aria-disabled', String(!card.open));
          if (!card.open) close();
          order.push(fresh);
          break;
      }
    }
    if (!next.some((card: CardView): boolean => card.key === EMPTY_KEY)) {
      close();
      if (fresh.parentElement !== null) fresh.remove();
    }
    arrange(list, order);
  };

  return {
    root,
    render(next: readonly CardView[]): void {
      if (sameCards(drawn, next)) return;
      drawn = next;
      const standing: readonly HTMLElement[] = [...cards.values()].map((parts: CardParts): HTMLElement => parts.button);
      glideRows(list, fresh.isConnected ? [...standing, fresh] : standing, (): void => draw(next));
    },
    setBusy(next: boolean, pickable: boolean): void {
      busy = next;
      picks = pickable;
      root.classList.toggle('busy', !pickable);
      for (const control of [submit, choose, cancel]) control.disabled = next || (control === submit && creating);
      field.disabled = next;
    },
    close,
  };
}
