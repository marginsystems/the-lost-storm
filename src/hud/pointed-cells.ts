import type { ItemInstance } from '../../sim/world/types.ts';
import { replay } from './dom.ts';
import type { FoundItem, PointedItems } from './pointed-items.ts';

export interface PointedCells {
  mark(): void;
  frame(): void;
  closed(): void;
}

export interface GuidedCell {
  readonly cell: HTMLElement;
  readonly current: ItemInstance | null;
}

export interface PointedCellsOptions {
  readonly pointed: PointedItems | undefined;
  readonly uids: () => readonly (number | null)[];
  readonly open: () => boolean;
  readonly light: (index: number, on: boolean) => void;
  readonly uncover: (index: number) => void;
  readonly bring: (index: number, already: boolean) => void;
  readonly greet: (index: number) => void;
}

export function createPointedCells(options: PointedCellsOptions): PointedCells {
  const { pointed } = options;
  let wasOpen: boolean = false;
  let brought: FoundItem | null = null;
  const mark = (): void => {
    for (const [index, uid] of options.uids().entries()) options.light(index, uid !== null && pointed?.has(uid) === true);
  };
  const frame = (): void => {
    const open: boolean = options.open();
    const already: boolean = open && wasOpen;
    wasOpen = open;
    if (!open || pointed === undefined) return;
    const found: FoundItem | null = pointed.found();
    if (found === null) brought = null;
    const uids: readonly (number | null)[] = options.uids();
    const at: number = found === null || found === brought ? -1 : uids.indexOf(found.uid);
    if (found !== null && at >= 0) {
      brought = found;
      pointed.reach(found.uid);
      options.uncover(at);
      options.bring(at, already);
      options.greet(at);
      return;
    }
    const first: number = already ? -1 : uids.findIndex((uid: number | null): boolean => uid !== null && pointed.has(uid));
    if (first >= 0) options.bring(first, false);
  };
  pointed?.watch((): void => {
    mark();
    frame();
  });
  return {
    mark,
    frame,
    closed(): void {
      wasOpen = false;
      brought = null;
      const found: FoundItem | null = pointed?.found() ?? null;
      if (found !== null && options.uids().includes(found.uid)) pointed?.leave(found.uid);
    },
  };
}

function bringInto(box: HTMLElement, cell: HTMLElement, smooth: boolean): void {
  const below: number = cell.getBoundingClientRect().top - box.getBoundingClientRect().top;
  if (below >= 0 && below + cell.offsetHeight <= box.clientHeight) return;
  const still: boolean = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  box.scrollTo({ top: box.scrollTop + below - (box.clientHeight - cell.offsetHeight) / 2, behavior: smooth && !still ? 'smooth' : 'auto' });
}

export function guideCells(panel: HTMLElement, box: HTMLElement, pointed: PointedItems | undefined, cells: readonly GuidedCell[], uncover: (cell: HTMLElement) => void): PointedCells {
  const withCell = (index: number, act: (cell: HTMLElement) => void): void => {
    const view: GuidedCell | undefined = cells[index];
    if (view !== undefined) act(view.cell);
  };
  return createPointedCells({
    pointed,
    uids: (): readonly (number | null)[] => cells.map((view: GuidedCell): number | null => view.current?.uid ?? null),
    open: (): boolean => panel.classList.contains('open'),
    light: (index: number, on: boolean): void => withCell(index, (cell: HTMLElement): void => void cell.classList.toggle('pointed', on)),
    uncover: (index: number): void => withCell(index, uncover),
    bring: (index: number, already: boolean): void => withCell(index, (cell: HTMLElement): void => bringInto(box, cell, already)),
    greet: (index: number): void => withCell(index, (cell: HTMLElement): void => replay(cell, 'found')),
  });
}
