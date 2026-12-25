import type { FrameSource } from '../bounded-wait.ts';
import { createBrowserFrames } from '../browser-timers.ts';

export type EntranceWrite = () => void;
export type EntranceRead = () => EntranceWrite;

export interface Entrances {
  add(read: EntranceRead): void;
  settle(): void;
}

export interface Entering {
  readonly classList: Pick<DOMTokenList, 'add' | 'contains'>;
  getBoundingClientRect(): unknown;
}

export function createEntrances(frames: FrameSource): Entrances {
  let waiting: EntranceRead[] = [];
  const settle = (): void => {
    if (waiting.length === 0) return;
    const reads: readonly EntranceRead[] = waiting;
    waiting = [];
    const writes: readonly EntranceWrite[] = reads.map((read: EntranceRead): EntranceWrite => read());
    for (const write of writes) write();
  };
  return {
    add(read: EntranceRead): void {
      waiting.push(read);
      if (waiting.length > 1) return;
      const arrived: readonly EntranceRead[] = waiting;
      frames.request((): void => {
        if (arrived === waiting) settle();
      });
    },
    settle,
  };
}

export const ENTRANCES: Entrances = createEntrances(createBrowserFrames());

export function enter(node: Entering, entrances: Entrances = ENTRANCES): void {
  entrances.add((): EntranceWrite => {
    node.getBoundingClientRect();
    return (): void => {
      if (!node.classList.contains('out')) node.classList.add('in');
    };
  });
}
