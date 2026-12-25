import type { EntranceWrite } from './entrances.ts';

export const QUEST_FOLD = {
  glanceSeconds: 0.25,
  leaveMs: 900,
} as const;

export interface Foldable {
  readonly offsetHeight: number;
  readonly style: { marginBottom: string; transition: string };
  getBoundingClientRect(): unknown;
}

export function wasSeen(playedSeconds: number): boolean {
  return Math.abs(playedSeconds) > QUEST_FOLD.glanceSeconds;
}

export function foldAway(block: Foldable): EntranceWrite {
  const height: number = block.offsetHeight;
  return (): void => {
    block.style.marginBottom = `${-height}px`;
  };
}

export function easeFrom(line: Foldable, before: number): void {
  const grown: number = line.offsetHeight - before;
  if (grown === 0) return;
  line.style.transition = 'none';
  line.style.marginBottom = `${-grown}px`;
  line.getBoundingClientRect();
  line.style.transition = '';
  line.style.marginBottom = '';
}
