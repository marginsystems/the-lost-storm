export const VOICE_LINES = {
  fadeSeconds: 0.06,
  startSeconds: 4,
} as const;

export interface SpokenClip {
  level?(): number;
  progress?(): number;
  sample?(): SpeechSample;
  fadeOut(seconds: number): void;
  readonly spoken: Promise<void>;
  readonly ended: Promise<void>;
}

export interface VoiceLineDeps<T> {
  find(clipId: string): Promise<string | null>;
  load(path: string, signal: AbortSignal): Promise<T | null>;
  play(clip: T): SpokenClip;
  wait(seconds: number): Promise<void>;
}

export type VoiceKind = 'talk' | 'bark';

export interface SpeechSample {
  readonly progress: number;
  readonly level: number;
  readonly recording?: RecordingTime;
  readonly waiting?: true;
}

export interface RecordingTime {
  readonly elapsedMs: number;
  readonly leadMs: number;
  readonly durationMs: number;
  readonly version?: string;
}

const WAITING: SpeechSample = { progress: 0, level: 0, waiting: true };

export interface VoiceLines {
  say(speaker: string, clipId: string): Promise<void>;
  talk(speaker: string, clipId: string): Promise<void>;
  hush(): void;
  hushTalk(): void;
  speechLevel(id: string, kind: VoiceKind): number | null;
  speechSample(id: string, kind: VoiceKind, clipId: string): SpeechSample | null;
  speaking(): readonly string[];
  anySpeaking(): boolean;
}

interface Speaker {
  ticket: number;
  clipId: string;
  version: string | undefined;
  pending: AbortController | null;
  clip: SpokenClip | null;
  talking: boolean;
  kind: VoiceKind;
}

export function createVoiceLines<T>(deps: VoiceLineDeps<T>): VoiceLines {
  const speakers: Map<string, Speaker> = new Map<string, Speaker>();

  const speakerOf = (id: string): Speaker => {
    const known: Speaker | undefined = speakers.get(id);
    if (known !== undefined) return known;
    const fresh: Speaker = { ticket: 0, clipId: '', version: undefined, pending: null, clip: null, talking: false, kind: 'bark' };
    speakers.set(id, fresh);
    return fresh;
  };

  const release = async (speaker: Speaker, clip: SpokenClip): Promise<void> => {
    await clip.ended;
    if (speaker.clip !== clip) return;
    speaker.clip = null;
    speaker.talking = false;
  };

  const silence = (speaker: Speaker): void => {
    speaker.ticket += 1;
    speaker.pending?.abort();
    speaker.pending = null;
    const clip: SpokenClip | null = speaker.clip;
    speaker.clip = null;
    speaker.talking = false;
    clip?.fadeOut(VOICE_LINES.fadeSeconds);
  };

  const hushTalk = (): void => {
    for (const speaker of speakers.values()) {
      if (speaker.kind === 'talk') silence(speaker);
    }
  };

  const speak = async (id: string, clipId: string, kind: VoiceKind): Promise<void> => {
    if (kind === 'talk') hushTalk();
    const speaker: Speaker = speakerOf(id);
    silence(speaker);
    speaker.kind = kind;
    speaker.clipId = clipId;
    const ticket: number = speaker.ticket;
    const late: Promise<null> = deps.wait(VOICE_LINES.startSeconds).then((): null => null);
    const pending: AbortController = new AbortController();
    speaker.pending = pending;
    let loaded: T | null;
    try {
      const path: string | null = await Promise.race([deps.find(clipId), late]);
      if (path === null || ticket !== speaker.ticket) return;
      speaker.version = /\.([a-f0-9]{10})\.mp3$/u.exec(path)?.[1];
      loaded = await Promise.race([deps.load(path, pending.signal), late]);
    } finally {
      pending.abort();
      if (speaker.pending === pending) speaker.pending = null;
    }
    if (loaded === null || ticket !== speaker.ticket) return;
    const clip: SpokenClip = deps.play(loaded);
    speaker.clip = clip;
    speaker.talking = true;
    void release(speaker, clip);
    await Promise.race([clip.spoken, clip.ended]);
    if (speaker.clip === clip) speaker.talking = false;
  };

  return {
    say(id: string, clipId: string): Promise<void> {
      return speak(id, clipId, 'bark');
    },
    talk(id: string, clipId: string): Promise<void> {
      return speak(id, clipId, 'talk');
    },
    hushTalk,
    speechLevel(id: string, kind: VoiceKind): number | null {
      const speaker: Speaker | undefined = speakers.get(id);
      return speaker?.kind === kind && speaker.talking ? speaker.clip?.level?.() ?? null : null;
    },
    speechSample(id: string, kind: VoiceKind, clipId: string): SpeechSample | null {
      const speaker = speakers.get(id);
      if (speaker?.kind !== kind || speaker.clipId !== clipId) return null;
      if (speaker.pending !== null) return WAITING;
      if (!speaker.talking) return null;
      const clip = speaker.clip;
      if (clip?.sample !== undefined) {
        const sample = clip.sample();
        if (speaker.version === undefined || sample.recording === undefined) return sample;
        return { ...sample, recording: { ...sample.recording, version: speaker.version } };
      }
      if (clip?.progress === undefined || clip.level === undefined) return null;
      return { progress: clip.progress(), level: clip.level() };
    },
    hush(): void {
      for (const speaker of speakers.values()) silence(speaker);
    },
    speaking(): readonly string[] {
      return [...speakers.entries()].filter(([, speaker]: [string, Speaker]): boolean => speaker.talking).map(([id]: [string, Speaker]): string => id);
    },
    anySpeaking(): boolean {
      for (const speaker of speakers.values()) {
        if (speaker.talking) return true;
      }
      return false;
    },
  };
}
