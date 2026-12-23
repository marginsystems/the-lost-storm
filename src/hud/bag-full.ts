import { el, label, retrigger, setText } from './dom.ts';
import { key, t } from '../../sim/text/translate.ts';

export const BAG_FULL = {
  shownMs: 1900,
  rootClass: 'bag-full',
  shakeClass: 'shake',
  title: key('Inventory full'),
  line: key('Make room to pick this up'),
  tradeLine: key('Make room in your inventory first'),
} as const;

export interface BagFull {
  readonly element: HTMLElement;
  show(trading: boolean): void;
}

export function createBagFull(root: HTMLElement): BagFull {
  const element: HTMLDivElement = el('div', 'bag-full-warning', root);
  element.setAttribute('role', 'status');
  label('bag-full-title', t(BAG_FULL.title), element);
  const line: HTMLDivElement = label('bag-full-line', t(BAG_FULL.line), element);
  let timer: number | null = null;
  return {
    element,
    show(trading: boolean): void {
      setText(line, t(trading ? BAG_FULL.tradeLine : BAG_FULL.line), false);
      element.classList.add('on');
      root.classList.add(BAG_FULL.rootClass);
      retrigger(element, BAG_FULL.shakeClass);
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout((): void => {
        element.classList.remove('on');
        root.classList.remove(BAG_FULL.rootClass);
        timer = null;
      }, BAG_FULL.shownMs);
    },
  };
}
