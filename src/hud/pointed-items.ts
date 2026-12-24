export interface FoundItem {
  readonly uid: number;
  readonly worn: boolean;
}

export interface PointedItems {
  point(uids: readonly number[]): void;
  find(uid: number, worn: boolean): void;
  found(): FoundItem | null;
  reached(): boolean;
  reach(uid: number): void;
  leave(uid: number): void;
  worn(uids: readonly number[]): void;
  has(uid: number): boolean;
  watch(listener: () => void): void;
}

export function createPointedItems(): PointedItems {
  const listeners: (() => void)[] = [];
  let pointed: ReadonlySet<number> = new Set<number>();
  let found: FoundItem | null = null;
  let reached: boolean = false;
  const become = (uids: readonly number[], next: FoundItem | null, near: boolean): void => {
    const same: boolean = uids.length === pointed.size && uids.every((uid: number): boolean => pointed.has(uid));
    if (same && next === found && near === reached) return;
    pointed = new Set<number>(uids);
    found = next;
    reached = near;
    for (const listener of listeners) listener();
  };
  return {
    point: (uids: readonly number[]): void => become([...new Set<number>(uids)], null, false),
    find: (uid: number, worn: boolean): void => become([...pointed], { uid, worn }, false),
    found: (): FoundItem | null => found,
    reached: (): boolean => reached,
    reach(uid: number): void {
      if (found?.uid === uid) become([...pointed], found, true);
    },
    leave(uid: number): void {
      if (reached && found?.uid === uid) become([...pointed], null, false);
    },
    worn(uids: readonly number[]): void {
      const moved: boolean = found !== null && found.worn !== uids.includes(found.uid);
      become([...pointed].filter((uid: number): boolean => !uids.includes(uid)), moved ? null : found, reached && !moved);
    },
    has: (uid: number): boolean => found?.uid === uid || (!reached && pointed.has(uid)),
    watch(listener: () => void): void {
      listeners.push(listener);
    },
  };
}
