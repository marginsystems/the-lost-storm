import type { BackendState } from './backend.ts';

export interface BackendStateCell {
  get(): BackendState;
  set(next: BackendState): void;
  pause(): void;
  subscribe(listener: (state: BackendState) => void): void;
}

export function createBackendState(): BackendStateCell {
  const listeners: ((state: BackendState) => void)[] = [];
  let state: BackendState = 'offline';
  let latched: boolean = false;
  const set = (next: BackendState): void => {
    if (state === next || state === 'signed-out' || (latched && next !== 'stopped' && next !== 'signed-out')) return;
    state = next;
    for (const listener of listeners) listener(next);
  };
  return {
    get: (): BackendState => state,
    set,
    pause(): void {
      set('stopped');
      latched = true;
    },
    subscribe(listener: (state: BackendState) => void): void {
      listeners.push(listener);
    },
  };
}
