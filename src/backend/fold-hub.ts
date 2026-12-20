import { emptyFold } from './purse-read.ts';
import type { SaveFold } from './purse-read.ts';

export interface FoldHub {
  deliver(fold: SaveFold): void;
  onFold(listener: (fold: SaveFold) => void): void;
}

export function createFoldHub(): FoldHub {
  const listeners: ((fold: SaveFold) => void)[] = [];
  const held: SaveFold[] = [];
  return {
    deliver(fold: SaveFold): void {
      if (emptyFold(fold)) return;
      if (listeners.length === 0) held.push(fold);
      for (const listener of listeners) listener(fold);
    },
    onFold(listener: (fold: SaveFold) => void): void {
      listeners.push(listener);
      for (const fold of held.splice(0, held.length)) listener(fold);
    },
  };
}
