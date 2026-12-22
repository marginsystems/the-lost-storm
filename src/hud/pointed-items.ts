export interface PointedItems {
  point(uids: readonly number[]): void;
  worn(uids: readonly number[]): void;
  has(uid: number): boolean;
  watch(listener: () => void): void;
}

export function createPointedItems(): PointedItems {
  const listeners: (() => void)[] = [];
  let pointed: ReadonlySet<number> = new Set<number>();
  const become = (uids: readonly number[]): void => {
    const next: ReadonlySet<number> = new Set<number>(uids);
    if (next.size === pointed.size && [...next].every((uid: number): boolean => pointed.has(uid))) return;
    pointed = next;
    for (const listener of listeners) listener();
  };
  return {
    point: become,
    worn(uids: readonly number[]): void {
      if (pointed.size > 0) become([...pointed].filter((uid: number): boolean => !uids.includes(uid)));
    },
    has: (uid: number): boolean => pointed.has(uid),
    watch(listener: () => void): void {
      listeners.push(listener);
    },
  };
}
