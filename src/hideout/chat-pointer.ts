import { copyPlan, joinRows, keepsCopyChord } from './chat-select.ts';
import type { CopyPlan } from './chat-select.ts';
import { CHAT_WHEEL, homeStep, takesWheel, wheelPixels } from './chat-wheel.ts';
import type { HomeStep } from './chat-wheel.ts';

export const CHAT_POINTER = {
  selecting: 'selecting',
  textClass: 'chat-text',
  mainButton: 0,
} as const;

export interface ChatPointerOptions {
  readonly events: Window;
  readonly panel: HTMLElement;
  readonly scroller: HTMLElement;
  readonly list: HTMLElement;
  readonly shown: () => boolean;
  readonly typing: () => boolean;
  readonly copyOf: (row: Element) => string | null;
}

export interface ChatPointer {
  home(): void;
}

function selectedIn(list: HTMLElement): Range | null {
  const selection: Selection | null = document.getSelection();
  if (selection === null || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range: Range = selection.getRangeAt(0);
  return list.contains(range.commonAncestorContainer) ? range : null;
}

function withinText(range: Range): boolean {
  const common: Node = range.commonAncestorContainer;
  const element: Element | null = common instanceof Element ? common : common.parentElement;
  return element !== null && element.closest(`.${CHAT_POINTER.textClass}`) !== null;
}

export function wireChatPointer(options: ChatPointerOptions): ChatPointer {
  const { events, panel, scroller, list } = options;
  let x: number = Number.NaN;
  let y: number = Number.NaN;
  let homeTimer: number | null = null;

  const over = (): boolean => {
    const rect: DOMRect = scroller.getBoundingClientRect();
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  };
  const selecting = (): boolean => panel.classList.contains(CHAT_POINTER.selecting) || selectedIn(list) !== null;

  const goHome = (): void => {
    homeTimer = null;
    const step: HomeStep = homeStep({ away: scroller.scrollTop !== 0, typing: options.typing(), over: over(), selecting: selecting() });
    if (step === 'wait') schedule();
    if (step === 'home') scroller.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const schedule = (): void => {
    if (homeTimer !== null) events.clearTimeout(homeTimer);
    homeTimer = events.setTimeout(goHome, CHAT_WHEEL.homeMs);
  };

  events.addEventListener(
    'pointermove',
    (event: PointerEvent): void => {
      x = event.clientX;
      y = event.clientY;
    },
    { capture: true, passive: true },
  );
  events.addEventListener(
    'wheel',
    (event: WheelEvent): void => {
      x = event.clientX;
      y = event.clientY;
      const target: EventTarget | null = event.target;
      if (target instanceof Element && target.closest('.chat-language-menu')) return;
      const overChat: boolean = target instanceof HTMLCanvasElement || (target instanceof Node && panel.contains(target));
      if (!overChat || !over()) return;
      if (!takesWheel({ shown: options.shown(), inside: true, overChat, overflows: scroller.scrollHeight > scroller.clientHeight, zoom: event.ctrlKey })) return;
      event.preventDefault();
      event.stopPropagation();
      scroller.scrollBy({ top: wheelPixels(event.deltaY, event.deltaMode, scroller.clientHeight) });
      schedule();
    },
    { capture: true, passive: false },
  );
  scroller.addEventListener('scroll', schedule, { passive: true });

  list.addEventListener('pointerdown', (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse' || event.button !== CHAT_POINTER.mainButton) return;
    panel.classList.add(CHAT_POINTER.selecting);
  });
  const stopSelecting = (): void => {
    panel.classList.remove(CHAT_POINTER.selecting);
  };
  events.addEventListener('pointerup', stopSelecting, { capture: true });
  events.addEventListener('pointercancel', stopSelecting, { capture: true });

  list.addEventListener('copy', (event: ClipboardEvent): void => {
    const range: Range | null = selectedIn(list);
    if (range === null || event.clipboardData === null) return;
    const rows: readonly Element[] = [...list.children].filter((row: Element): boolean => range.intersectsNode(row));
    const plan: CopyPlan = copyPlan(rows.length, withinText(range));
    if (plan === 'none') return;
    const text: string = plan === 'part' ? range.cloneContents().textContent : joinRows(rows.map(options.copyOf));
    if (text === '') return;
    event.clipboardData.setData('text/plain', text);
    event.preventDefault();
  });

  events.addEventListener(
    'keydown',
    (event: KeyboardEvent): void => {
      if (keepsCopyChord({ code: event.code, ctrl: event.ctrlKey, meta: event.metaKey, selected: selectedIn(list) !== null })) event.stopPropagation();
    },
    { capture: true },
  );

  return {
    home(): void {
      if (homeTimer !== null) events.clearTimeout(homeTimer);
      homeTimer = null;
      scroller.scrollTo({ top: 0, behavior: 'smooth' });
    },
  };
}
