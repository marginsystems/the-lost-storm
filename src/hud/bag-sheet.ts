import { el, replay, retrigger, setText } from './dom.ts';

export interface SheetAction {
  readonly name: string;
  readonly ask: string | null;
  readonly refusal: string | null;
  readonly run: () => void;
}

export interface SheetView {
  readonly key: string;
  readonly card: HTMLElement;
  readonly main: SheetAction | null;
  readonly other: SheetAction | null;
}

export interface BagSheet {
  show(view: SheetView, cell: HTMLElement): void;
  hide(): void;
  shown(): string | null;
}

export const BAG_SHEET = {
  open: 'open',
  picked: 'picked',
  turned: 'turned',
  short: 'short',
  height: '--sheet-height',
} as const;

interface SheetButton {
  set(action: SheetAction | null): void;
}

function sheetButton(parent: HTMLElement, className: string): SheetButton {
  const button: HTMLButtonElement = el('button', className, parent);
  button.type = 'button';
  let held: SheetAction | null = null;
  let asked: boolean = false;
  button.addEventListener('click', (): void => {
    if (held === null) return;
    if (held.refusal !== null) {
      retrigger(button, 'deny');
      setText(button, held.refusal, true);
      return;
    }
    if (asked || held.ask === null) {
      held.run();
      return;
    }
    asked = true;
    button.classList.add('asking');
    setText(button, held.ask, true);
  });
  return {
    set(action: SheetAction | null): void {
      held = action;
      asked = false;
      button.hidden = action === null;
      button.classList.remove('asking', 'deny');
      button.classList.toggle(BAG_SHEET.short, action !== null && action.refusal !== null);
      if (action !== null) button.textContent = action.name;
    },
  };
}

export function createBagSheet(panel: HTMLElement): BagSheet {
  const element: HTMLDivElement = el('div', 'bag-sheet', panel);
  const body: HTMLDivElement = el('div', 'bag-sheet-body', element);
  const row: HTMLDivElement = el('div', 'bag-sheet-actions', element);
  const main: SheetButton = sheetButton(row, 'bag-sheet-main');
  const other: SheetButton = sheetButton(row, 'bag-sheet-other');
  element.inert = true;
  let key: string | null = null;
  let cell: HTMLElement | null = null;
  const pick = (next: HTMLElement | null): void => {
    cell?.classList.remove(BAG_SHEET.picked);
    cell = next;
    cell?.classList.add(BAG_SHEET.picked);
  };
  element.addEventListener('transitionend', (event: TransitionEvent): void => {
    if (event.target === element && key === null) body.replaceChildren();
  });
  return {
    show(view: SheetView, from: HTMLElement): void {
      if (key !== null) replay(body, BAG_SHEET.turned);
      key = view.key;
      body.replaceChildren(view.card);
      main.set(view.main);
      other.set(view.other);
      element.inert = false;
      element.classList.add(BAG_SHEET.open);
      pick(from);
      from.style.setProperty(BAG_SHEET.height, `${element.offsetHeight}px`);
      from.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    },
    hide(): void {
      if (key === null) return;
      key = null;
      pick(null);
      element.inert = true;
      element.classList.remove(BAG_SHEET.open);
    },
    shown: (): string | null => key,
  };
}
