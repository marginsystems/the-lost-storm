export const SAVE_KEEPER = {
  everySeconds: 2,
} as const;

export interface SaveKeeperDeps {
  readonly save: (urgent: boolean) => boolean;
  readonly flush: () => void;
  readonly elsewhere: () => boolean;
}

export interface SaveKeeper {
  readonly held: boolean;
  readonly changed: () => void;
  readonly hurry: () => void;
  readonly hold: (held: boolean) => void;
  readonly forget: () => void;
  readonly persist: () => void;
  readonly saveNow: () => void;
  readonly frame: (dt: number) => void;
}

export function createSaveKeeper(deps: SaveKeeperDeps): SaveKeeper {
  let dirty: boolean = false;
  let urgent: boolean = false;
  let held: boolean = false;
  let sinceSave: number = 0;
  const persist = (): void => {
    if (deps.elsewhere() || (!dirty && !urgent) || held) return;
    dirty = !deps.save(urgent);
    urgent = false;
    sinceSave = 0;
  };
  return {
    get held(): boolean {
      return held;
    },
    changed: (): void => {
      dirty = true;
    },
    hurry: (): void => {
      urgent = true;
    },
    hold: (next: boolean): void => {
      held = next;
    },
    forget: (): void => {
      dirty = false;
      urgent = false;
    },
    persist,
    saveNow: (): void => {
      persist();
      deps.flush();
    },
    frame: (dt: number): void => {
      sinceSave += dt;
      if (urgent || sinceSave > SAVE_KEEPER.everySeconds) persist();
    },
  };
}
