import { button, node } from './view.ts';

export interface GearBrowser {
  readonly bar: HTMLElement;
  readonly filters: HTMLElement;
  readonly list: HTMLElement;
  readonly panel: HTMLElement;
  open(): void;
  inspecting(): boolean;
  say(text: string): void;
  top(): void;
}

export function gearBrowser(root: HTMLElement): GearBrowser {
  const bar: HTMLElement = root.querySelector<HTMLElement>('.bar') ?? node('header', '', 'bar');
  const filters: HTMLElement = node('div', '', 'filters');
  const grid: HTMLElement = node('div', '', 'split');
  const list: HTMLElement = node('div', '', 'catalog');
  const panel: HTMLElement = node('article');
  const status: HTMLElement = node('span', '', 'unseen');
  const phone: MediaQueryList = window.matchMedia('(max-width: 760px)');
  let offset: number = 0;
  const back: HTMLButtonElement = button('← Back', (): void => {
    root.classList.remove('inspecting');
    if (root.dataset['page'] === 'armory') history.replaceState(null, '', location.pathname);
    list.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({ preventScroll: true });
    window.scrollTo(0, offset);
  });
  back.className = 'return';
  phone.addEventListener('change', (): void => root.classList.remove('inspecting'));
  status.setAttribute('role', 'status');
  bar.append(filters);
  grid.append(list, panel);
  root.append(bar, back, grid, status);
  return {
    bar, filters, list, panel,
    open(): void {
      if (!phone.matches) return;
      offset = window.scrollY;
      root.classList.add('inspecting');
      window.scrollTo(0, 0);
      back.focus({ preventScroll: true });
    },
    inspecting: (): boolean => !phone.matches || root.classList.contains('inspecting'),
    say(text: string): void {
      status.textContent = text;
    },
    top(): void {
      list.scrollTop = 0;
      if (window.scrollY > 0) window.scrollTo(0, 0);
    },
  };
}
