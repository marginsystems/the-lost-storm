import type { SaveData } from '../../sim/save.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import type { SaveFold } from './purse-read.ts';

export type BackendState = 'offline' | 'cloud' | 'stopped' | 'signed-out';

export interface SaveOptions {
  readonly urgent: boolean;
}

export interface Backend {
  load(): Promise<SaveData | null>;
  save(save: SaveData, options?: SaveOptions): boolean;
  reset(): Promise<void>;
  flush(): void;
  leave(): void;
  close(): void;
  sync(): Promise<void>;
  settled(): boolean;
  account(): Promise<boolean>;
  onFold(listener: (fold: SaveFold) => void): void;
  state(): BackendState;
  subscribe(listener: (state: BackendState) => void): void;
  freshStart(): boolean;
  setAside(): boolean;
  stash(): readonly (ItemInstance | null)[] | null;
  gold(): number | null;
}

export interface KeyValueStore {
  read(key: string): string | null;
  write(key: string, value: string): boolean;
  remove(key: string): void;
}

export interface Logger {
  info(message: string): void;
  warn(message: string): void;
}

export interface Timers {
  after(ms: number, task: () => void): () => void;
}

export type Clock = () => number;
