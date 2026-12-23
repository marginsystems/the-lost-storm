import { createLoadProgress } from './cover/load-progress.ts';
import type { LoadProgress } from './cover/load-progress.ts';

export const TITLE_LOAD = { settings: 0.04, save: 0.04, models: 0.74, scene: 0.18 } as const;

export const TITLE_PROGRESS = {
  expectedFiles: 100,
  doneClass: 'done',
} as const;

export type TitlePart = keyof typeof TITLE_LOAD;

export interface FileCounts {
  onProgress: (url: string, loaded: number, total: number) => void;
}

export interface ProgressLine {
  readonly classList: { add(token: string): void };
  readonly style: { setProperty(name: string, value: string): void };
  setAttribute(name: string, value: string): void;
}

export interface TitleProgressParts {
  readonly line: ProgressLine;
  readonly seal: (share: number) => void;
  readonly files: FileCounts;
}

export interface TitleProgress {
  report(part: TitlePart, done: number, total: number): void;
  finish(): void;
}

function quiet(): void {
  return undefined;
}

export function createTitleProgress(parts: TitleProgressParts): TitleProgress {
  const load: LoadProgress<TitlePart> = createLoadProgress(TITLE_LOAD);
  load.follow((share: number): void => {
    parts.line.style.setProperty('--share', share.toFixed(4));
    parts.line.setAttribute('aria-valuenow', String(Math.floor(share * 100)));
    parts.seal(share);
  });
  parts.files.onProgress = (_url: string, loaded: number, total: number): void => load.report('models', loaded, Math.max(total, TITLE_PROGRESS.expectedFiles));
  return {
    report: (part: TitlePart, done: number, total: number): void => load.report(part, done, total),
    finish(): void {
      parts.files.onProgress = quiet;
      (['settings', 'save', 'models', 'scene'] as const).forEach((part: TitlePart): void => load.report(part, 1, 1));
      parts.line.classList.add(TITLE_PROGRESS.doneClass);
    },
  };
}
