import { button, node } from './view.ts';

export interface GearBrowser {
  readonly bar: HTMLElement;
  readonly filters: HTMLElement;
  readonly status: HTMLElement;
  readonly pages: HTMLElement;
  readonly grid: HTMLElement;
  readonly list: HTMLElement;
  readonly panel: HTMLElement;
  open(): void;
  closeFilters(): void;
  inspecting(): boolean;
  filterCount(count: number): void;
}

export function gearBrowser(root: HTMLElement, backLabel: string): GearBrowser {
  const bar: HTMLElement = node('div', '', 'tools');
  const filters: HTMLElement = node('div', '', 'refine');
  const meta: HTMLElement = node('div', '', 'meta');
  const status: HTMLElement = node('span');
  const pages: HTMLElement = node('div', '', 'pages');
  const grid: HTMLElement = node('div', '', 'split');
  const list: HTMLElement = node('div', '', 'catalog');
  const panel: HTMLElement = node('article');
  const mobile: MediaQueryList = window.matchMedia('(max-width: 760px)');
  let offset: number = 0;
  const toggle: HTMLButtonElement = button('Filters', (): void => {
    const expanded: boolean = filters.classList.toggle('expanded');
    toggle.setAttribute('aria-expanded', String(expanded));
  });
  function closeFilters(): void {
    filters.classList.remove('expanded');
    toggle.setAttribute('aria-expanded', 'false');
  }
  document.addEventListener('pointerdown', (event: PointerEvent): void => {
    if (event.target instanceof Node && !filters.contains(event.target) && !toggle.contains(event.target)) closeFilters();
  });
  document.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && filters.classList.contains('expanded')) {
      closeFilters();
      toggle.focus();
    }
  });
  filters.id = 'gear-filters';
  toggle.className = 'toggle';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', filters.id);
  const back: HTMLButtonElement = button(backLabel, (): void => {
    root.classList.remove('inspecting');
    if (root.dataset['page'] === 'armory') history.replaceState(null, '', location.pathname);
    list.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({ preventScroll: true });
    window.scrollTo(0, offset);
  });
  back.className = 'return';
  function open(): void {
    panel.scrollTop = 0;
    if (!mobile.matches) return;
    closeFilters();
    offset = window.scrollY;
    root.classList.add('inspecting');
    window.scrollTo(0, 0);
    back.focus({ preventScroll: true });
  }
  mobile.addEventListener('change', (): void => {
    closeFilters();
    root.classList.remove('inspecting');
  });
  status.setAttribute('role', 'status');
  bar.append(toggle);
  meta.append(status, pages);
  grid.append(list, panel);
  root.append(back, bar, filters, meta, grid);
  return {
    bar, filters, status, pages, grid, list, panel, open, closeFilters,
    inspecting: (): boolean => !mobile.matches || root.classList.contains('inspecting'),
    filterCount(count: number): void {
      toggle.textContent = count === 0 ? 'Filters' : `Filters (${count})`;
      if (root.dataset['page'] !== 'armory') return;
      const done: HTMLButtonElement = button('Done', (): void => {
        closeFilters();
        toggle.focus();
      });
      done.className = 'done';
      filters.append(done);
    },
  };
}
