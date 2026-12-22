import type { PeekedCharacter } from './character-peek.ts';

export interface CharacterMove {
  readonly key: string | null;
  readonly peeked: PeekedCharacter | null;
  readonly go: () => Promise<boolean>;
}

export interface CharacterChangeParts {
  readonly begin: () => void;
  readonly light: (key: string) => void;
  readonly foresee: (peeked: PeekedCharacter) => void;
  readonly fade: (away: boolean) => void;
  readonly faded: () => Promise<void>;
  readonly preview: (peeked: PeekedCharacter) => void;
  readonly settle: () => void;
  readonly end: () => void;
}

export interface CharacterChange {
  readonly running: boolean;
  move(next: CharacterMove): Promise<void>;
}

export function createCharacterChange(parts: CharacterChangeParts): CharacterChange {
  let running: boolean = false;
  let latest: CharacterMove | null = null;
  let failed: CharacterMove | null = null;
  let last: Promise<void> = Promise.resolve();

  const answer = async (move: CharacterMove): Promise<void> => {
    if (move.key !== null) parts.light(move.key);
    if (move.peeked !== null) parts.foresee(move.peeked);
    parts.fade(true);
    await parts.faded();
    if (latest !== move || move.peeked === null || failed === move) return;
    parts.preview(move.peeked);
    parts.fade(false);
  };

  const run = async (move: CharacterMove, answered: Promise<void>): Promise<void> => {
    try {
      await move.go();
    } catch (error: unknown) {
      failed = move;
      throw error;
    } finally {
      await answered;
      if (latest === move) parts.settle();
    }
  };

  const take = async (move: CharacterMove, answered: Promise<void>, before: Promise<void> | null): Promise<void> => {
    if (before !== null) await before.catch((): void => undefined);
    if (latest !== move) return answered;
    try {
      await run(move, answered);
    } finally {
      if (latest === move) {
        running = false;
        parts.end();
      }
    }
  };

  return {
    get running(): boolean {
      return running;
    },
    async move(next: CharacterMove): Promise<void> {
      const before: Promise<void> | null = running ? last : null;
      latest = next;
      if (!running) {
        running = true;
        parts.begin();
      }
      last = take(next, answer(next), before);
      await last;
    },
  };
}
