import type { NpcDef } from '../../sim/content/types.ts';
import type { VoiceKind } from '../audio/voice-lines.ts';
import { warnInConsole } from '../backend/console-log.ts';
import type { StudioPreview } from '../render/item-thumbnails.ts';
import { el } from './dom.ts';

const PORTRAIT = {
  reduced: '(prefers-reduced-motion: reduce)',
  pixels: 400,
  maxStep: 0.1,
  compactPixels: 192,
  msPerBeat: 235,
  maxBeatChars: 4,
  lastPause: 0.2,
  sounds: [0.76, 0.51, 0.93, 0.62, 0.73, 0.49],
} as const;

export interface SpeakerStudio {
  mount(speaker: NpcDef, mouth: () => number): Promise<StudioPreview | null>;
  level(id: string, kind: VoiceKind): number | null;
}

export interface DialoguePortrait {
  show(speaker: NpcDef | undefined, text: string, readingMs: number): void;
  readonly update: (dt: number, resting?: boolean) => void;
  close(): void;
}

export function silentMouth(text: string, elapsedMs: number, readingMs: number): number {
  const duration: number = Math.min(readingMs * (1 - PORTRAIT.lastPause), Math.ceil(text.length / PORTRAIT.maxBeatChars) * PORTRAIT.msPerBeat);
  if (elapsedMs >= duration || elapsedMs <= 0) return 0;
  const progress: number = elapsedMs / duration;
  const letter: string = text.charAt(Math.floor(progress * text.length));
  if (/[.,!?;:…。，、！？]/u.test(letter)) return 0;
  const beat: number = progress * Math.max(1, Math.round(duration / PORTRAIT.msPerBeat));
  const weight: number = PORTRAIT.sounds[Math.floor(beat) % PORTRAIT.sounds.length] ?? PORTRAIT.sounds[0];
  return weight * Math.sin(Math.PI * beat) ** 2;
}

export function createDialoguePortrait(element: HTMLElement, studio: SpeakerStudio | undefined, kind: VoiceKind = 'talk'): DialoguePortrait {
  const frame: HTMLDivElement = el('div', 'dialogue-portrait', element);
  frame.setAttribute('aria-hidden', 'true');
  const canvas: HTMLCanvasElement = el('canvas', 'dialogue-face', frame);
  const reduced: MediaQueryList = window.matchMedia(PORTRAIT.reduced);
  const size: number = kind === 'talk' ? PORTRAIT.pixels : PORTRAIT.compactPixels;
  let speaker: NpcDef | undefined;
  let preview: StudioPreview | null = null;
  let ticket: number = 0;
  let painted: boolean = false;
  let held: boolean = false;
  let mouth: number = 0;
  let started: number = 0;
  let reading: number = 0;
  let line: string = '';
  let voiced: boolean = false;

  const close = (): void => {
    ticket += 1;
    speaker = undefined;
    preview?.dispose();
    preview = null;
    painted = false;
    mouth = 0;
  };
  const fail = (error: unknown): void => {
    close();
    element.classList.remove('with-speaker');
    warnInConsole(`Speaker portrait unavailable: ${String(error)}`);
  };
  const mount = async (source: SpeakerStudio, who: NpcDef, request: number): Promise<void> => {
    try {
      const made: StudioPreview | null = await source.mount(who, (): number => mouth);
      if (request !== ticket) {
        made?.dispose();
        return;
      }
      preview = made;
      if (made === null) element.classList.remove('with-speaker');
    } catch (error) {
      if (request === ticket) fail(error);
    }
  };

  return {
    show(next: NpcDef | undefined, text: string, readingMs: number): void {
      started = performance.now();
      reading = readingMs;
      line = text;
      voiced = false;
      if (speaker === next && next !== undefined) return;
      close();
      frame.classList.remove('ready');
      element.classList.toggle('with-speaker', next !== undefined && studio !== undefined);
      if (next === undefined || studio === undefined) return;
      speaker = next;
      void mount(studio, next, ticket);
    },
    update(dt: number, resting: boolean = false): void {
      if (studio === undefined || speaker === undefined) return;
      const still: boolean = resting || reduced.matches;
      if (painted && held && still) return;
      held = still;
      try {
        const level: number | null = studio.level(speaker.id, kind);
        voiced ||= level !== null;
        if (preview === null) return;
        mouth = still ? 0 : level ?? (voiced ? 0 : silentMouth(line, performance.now() - started, reading));
        if (!preview.draw(still ? 0 : Math.min(PORTRAIT.maxStep, dt), canvas, size, size)) {
          fail('no canvas');
          return;
        }
        if (painted) return;
        frame.classList.add('ready');
        painted = true;
      } catch (error) {
        fail(error);
      }
    },
    close,
  };
}
