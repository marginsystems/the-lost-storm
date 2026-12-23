export interface FetchAheadDeps {
  readonly keep: (path: string) => Promise<void>;
  readonly thrifty: () => boolean;
}

export type AreaFiles = () => ReadonlySet<string>;

export type FetchAhead = (here: AreaFiles, near: readonly AreaFiles[], live: () => boolean) => Promise<void>;

export function createFetchAhead({ keep, thrifty }: FetchAheadDeps): FetchAhead {
  const kept: Set<string> = new Set<string>();
  const keepEach = async (paths: readonly string[], live: () => boolean, at: number = 0): Promise<boolean> => {
    const path: string | undefined = paths[at];
    if (path === undefined) return true;
    if (!live()) return false;
    try {
      await keep(path);
    } catch {
      return false;
    }
    kept.add(path);
    return keepEach(paths, live, at + 1);
  };
  return async (here: AreaFiles, near: readonly AreaFiles[], live: () => boolean): Promise<void> => {
    if (thrifty()) return;
    for (const path of here()) kept.add(path);
    const next = async (at: number): Promise<void> => {
      const area: AreaFiles | undefined = near[at];
      if (area === undefined) return;
      const missing: string[] = [...area()].filter((path: string): boolean => !kept.has(path));
      if (await keepEach(missing, live)) await next(at + 1);
    };
    await next(0);
  };
}
