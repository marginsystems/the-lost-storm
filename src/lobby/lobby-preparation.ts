export interface LobbyPreparation {
  readonly current: Promise<void> | null;
  request(key: string, prepare: () => Promise<void>): Promise<void>;
  release(): void;
}

export function lobbyCovered(closed: boolean, held: boolean, undrawn: number): boolean {
  return closed && held && undrawn === 0;
}

export function createLobbyPreparation(): LobbyPreparation {
  let prepared: string | null = null;
  let current: Promise<void> | null = null;
  let generation: number = 0;
  return {
    get current(): Promise<void> | null {
      return current;
    },
    request(key: string, prepare: () => Promise<void>): Promise<void> {
      if (key === prepared && current !== null) return current;
      prepared = key;
      const visit: number = generation;
      const next: Promise<void> = (current ?? Promise.resolve()).then((): Promise<void> | undefined => visit === generation ? prepare() : undefined).catch((): void => {
        if (current === next) prepared = null;
      });
      current = next;
      return next;
    },
    release(): void {
      generation += 1;
      prepared = null;
      current = null;
    },
  };
}
