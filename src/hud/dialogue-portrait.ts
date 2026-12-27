import type { NpcDef } from '../../sim/content/types.ts';
import { silentSpeech, speechPose, speechTrack, STILL_LIPS, type SpeechPose } from '../audio/speech-shapes.ts';
import { mutedPose, recordedPose, recordingOf } from '../audio/voice-animation.ts';
import type { SpeechSample, VoiceKind } from '../audio/voice-lines.ts';
import { warnInConsole } from '../backend/console-log.ts';
import type { StudioPreview } from '../render/item-thumbnails.ts';
import { el } from './dom.ts';

const PORTRAIT = {
  reduced: '(prefers-reduced-motion: reduce)',
  pixels: 400,
  maxStep: 0.1,
  compactPixels: 192,
} as const;

export type SpeakerCue = () => SpeechPose | number | null;

export interface SpeakerStudio {
  mount(speaker: NpcDef, mouth: SpeakerCue): Promise<StudioPreview | null>;
  sample(id: string, kind: VoiceKind, clipId: string): SpeechSample | null;
}

export interface DialoguePortrait {
  show(speaker: NpcDef | undefined, text: string, readingMs: number, clipId?: string): void;
  readonly update: (dt: number, resting?: boolean) => void;
  close(): void;
}

export function silentMouth(text: string, elapsedMs: number, readingMs: number): number {
  return silentSpeech(speechTrack(text, readingMs), elapsedMs).open;
}

type ReadPose = (sample: SpeechSample | null, elapsed: number) => SpeechPose | null;

export function readLine(text: string, readingMs: number, clipId: string = ''): ReadPose {
  const track = speechTrack(text, readingMs);
  const recording = recordingOf(clipId);
  let voiced = false;
  let waitingMs = 0;
  return (sample: SpeechSample | null, elapsed: number): SpeechPose | null => {
    if (sample?.waiting === true) {
      waitingMs = elapsed;
      return STILL_LIPS;
    }
    if (sample === null) {
      if (voiced) return STILL_LIPS;
      const time = Math.max(0, elapsed - waitingMs);
      return recording === null ? silentSpeech(track, time) : mutedPose(recording, time);
    }
    voiced = true;
    if (recording !== null && sample.recording !== undefined) {
      const pose = recordedPose(recording, sample.recording, sample.level);
      if (pose !== null) return pose;
    }
    return speechPose(track, sample);
  };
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
  let mouth: SpeechPose | null = null;
  let started: number = 0;
  let clipId: string = '';
  let read: ReadPose = readLine('', 0);
  let reset: boolean = false;

  const close = (): void => {
    ticket += 1;
    speaker = undefined;
    preview?.dispose();
    preview = null;
    painted = false;
    mouth = null;
    reset = false;
  };
  const fail = (error: unknown): void => {
    close();
    element.classList.remove('with-speaker');
    warnInConsole(`Speaker portrait unavailable: ${String(error)}`);
  };
  const mount = async (source: SpeakerStudio, who: NpcDef, request: number): Promise<void> => {
    try {
      const made: StudioPreview | null = await source.mount(who, (): SpeechPose | null => mouth);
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
    show(next: NpcDef | undefined, text: string, readingMs: number, id: string = ''): void {
      started = performance.now();
      clipId = id;
      read = readLine(text, readingMs, id);
      if (speaker === next && next !== undefined) {
        mouth = null;
        reset = painted;
        return;
      }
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
        const pose = still ? null : read(studio.sample(speaker.id, kind, clipId), performance.now() - started);
        if (preview === null) return;
        mouth = reset ? null : pose;
        reset = false;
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
