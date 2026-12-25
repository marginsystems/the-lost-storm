export interface SharpShelf<T> {
  begin(): void;
  want(key: string): T | null;
  step(): void;
  clear(): void;
}

export function createSharpShelf<T>(limit: number, make: (key: string) => Promise<T | null>, ready: () => void): SharpShelf<T> {
  const kept: Map<string, T> = new Map<string, T>();
  const failed: Set<string> = new Set<string>();
  const shown: Set<string> = new Set<string>();
  const queue: Set<string> = new Set<string>();
  let making: string | null = null;
  let fresh: boolean = false;
  let era: number = 0;

  const keep = (key: string, made: T): void => {
    kept.set(key, made);
    fresh = true;
    for (const oldest of kept.keys()) {
      if (kept.size <= limit) return;
      kept.delete(oldest);
    }
  };
  const makeOne = async (key: string): Promise<void> => {
    const started: number = era;
    making = key;
    const made: T | null = await make(key).catch((): null => null);
    making = null;
    if (started !== era) return;
    if (made === null) failed.add(key);
    else keep(key, made);
    if (queue.size > 0 || !fresh) return;
    fresh = false;
    ready();
  };

  return {
    begin(): void {
      shown.clear();
      queue.clear();
    },
    want(key: string): T | null {
      const found: T | undefined = kept.get(key);
      if (!shown.has(key) && shown.size >= limit) return found ?? null;
      shown.add(key);
      if (found !== undefined) {
        kept.delete(key);
        kept.set(key, found);
        return found;
      }
      if (making !== key && !failed.has(key)) queue.add(key);
      return null;
    },
    step(): void {
      const [key] = queue;
      if (making !== null || key === undefined) return;
      queue.delete(key);
      void makeOne(key);
    },
    clear(): void {
      era += 1;
      kept.clear();
      failed.clear();
      shown.clear();
      queue.clear();
      fresh = false;
    },
  };
}
