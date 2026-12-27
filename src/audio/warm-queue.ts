import type { AssetManifest } from './manifest.ts';
import { warmPaths, warmPathsInterleaved, warmVoicePaths } from './warm.ts';

export interface WarmQueueOptions {
  readonly lanes: number;
  readonly ready?: () => boolean;
  readonly full: () => boolean;
  readonly load: (path: string) => Promise<unknown>;
}

export interface WarmQueue {
  resume(): void;
  main(paths: readonly string[]): void;
  first(paths: readonly string[]): void;
  readonly running: number;
}

export function createWarmQueue(options: WarmQueueOptions): WarmQueue {
  const urgent: string[] = [];
  let rest: readonly string[] = [];
  let next: number = 0;
  let running: number = 0;

  const restWaiting = (): boolean => next < rest.length && !options.full();

  const take = (): string | null => {
    if (options.ready?.() === false) return null;
    const first: string | undefined = urgent.shift();
    if (first !== undefined) return first;
    if (!restWaiting()) return null;
    const path: string | undefined = rest[next];
    next += 1;
    return path ?? null;
  };

  const lane = (): void => {
    const path: string | null = take();
    if (path === null) {
      running -= 1;
      return;
    }
    options.load(path).then(lane, lane);
  };

  const fill = (): void => {
    while (running < options.lanes && options.ready?.() !== false && (urgent.length > 0 || restWaiting())) {
      running += 1;
      lane();
    }
  };

  return {
    resume: fill,
    main(paths: readonly string[]): void {
      rest = paths;
      next = 0;
      fill();
    },
    first(paths: readonly string[]): void {
      for (const path of paths) {
        if (!urgent.includes(path)) urgent.push(path);
      }
      fill();
    },
    get running(): number {
      return running;
    },
  };
}

export interface AssetWarmerOptions<T> {
  readonly lanes: number;
  readonly ready?: () => boolean;
  readonly full: () => boolean;
  readonly manifest: () => AssetManifest | null;
  readonly load: (path: string) => Promise<T | null>;
  readonly voiceLoaded: (path: string) => void;
}

export interface AssetWarmer {
  warm(ids: readonly string[], voices: readonly string[]): void;
  first(ids: readonly string[]): void;
  voicesFirst(ids: readonly string[]): void;
  start(): void;
}

export function createAssetWarmer<T>(options: AssetWarmerOptions<T>): AssetWarmer {
  let ids: readonly string[] = [];
  let voices: readonly string[] = [];
  const voicePaths: Set<string> = new Set<string>();
  let firstIds: readonly string[] = [];
  let firstVoiceIds: readonly string[] = [];
  let started: boolean = false;
  const queue: WarmQueue = createWarmQueue({
    lanes: options.lanes,
    ready: (): boolean => options.ready?.() ?? true,
    full: options.full,
    load: (path: string): Promise<boolean> =>
      options.load(path).then((item: T | null): boolean => {
        if (item === null && options.ready?.() === false) queue.first([path]);
        if (item === null || !voicePaths.has(path)) return false;
        options.voiceLoaded(path);
        return true;
      }),
  });
  const start = (): void => {
    if (options.ready?.() === false) return;
    const manifest: AssetManifest | null = options.manifest();
    if (manifest === null) return;
    if (firstVoiceIds.length > 0) {
      const urgentVoices: readonly string[] = warmVoicePaths(firstVoiceIds, manifest);
      for (const path of urgentVoices) voicePaths.add(path);
      if (urgentVoices.length > 0) queue.first(urgentVoices);
      firstVoiceIds = [];
    }
    if (firstIds.length > 0) {
      queue.first(warmPathsInterleaved(firstIds, manifest));
      firstIds = [];
    }
    queue.resume();
    if (started) return;
    const voiceList: readonly string[] = warmVoicePaths(voices, manifest);
    const rest: readonly string[] = [...voiceList, ...warmPaths(ids, manifest)];
    if (rest.length === 0) return;
    started = true;
    for (const path of voiceList) voicePaths.add(path);
    queue.main(rest);
  };
  return {
    warm(nextIds: readonly string[], nextVoices: readonly string[]): void {
      ids = nextIds;
      voices = nextVoices;
      start();
    },
    first(more: readonly string[]): void {
      firstIds = [...new Set<string>([...firstIds, ...more])];
      start();
    },
    voicesFirst(more: readonly string[]): void {
      firstVoiceIds = [...new Set<string>([...firstVoiceIds, ...more])];
      start();
    },
    start,
  };
}
