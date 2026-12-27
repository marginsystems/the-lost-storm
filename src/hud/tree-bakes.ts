export const TREE_BAKES = { perFrame: 4 } as const;

export interface VisibleBakes {
  begin(): void;
  want(source: string): void;
  step(): void;
}

export function createVisibleBakes(bake: (source: string) => Promise<void>, redraw: () => void): VisibleBakes {
  const pending: Set<string> = new Set<string>();
  const failed: Set<string> = new Set<string>();
  let busy: boolean = false;

  const prepare = async (source: string): Promise<void> => {
    try {
      await bake(source);
    } catch {
      failed.add(source);
    }
  };
  const load = async (batch: readonly string[]): Promise<void> => {
    await Promise.all(batch.map(prepare));
    busy = false;
    let changed: boolean = false;
    for (const source of batch) {
      if (pending.delete(source) && !failed.has(source)) changed = true;
    }
    if (changed) redraw();
  };

  return {
    begin: (): void => pending.clear(),
    want(source: string): void {
      if (!failed.has(source)) pending.add(source);
    },
    step(): void {
      if (busy || pending.size === 0) return;
      const batch: string[] = [];
      for (const source of pending) {
        batch.push(source);
        if (batch.length === TREE_BAKES.perFrame) break;
      }
      busy = true;
      void load(batch);
    },
  };
}
