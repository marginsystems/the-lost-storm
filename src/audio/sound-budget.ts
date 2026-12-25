import type { QualityName } from '../mobile/quality.ts';

export type SoundUse = 'effect' | 'loop';

export interface SoundBudget {
  readonly cacheBytes: number;
  readonly effectRate: number | null;
  readonly loopRate: number | null;
  readonly foldSeconds: number | null;
}

export interface Decoding {
  readonly sampleRate: number;
  decodeAudioData(bytes: ArrayBuffer): Promise<AudioBuffer>;
}

export interface SoundDecoderDeps {
  readonly budget: SoundBudget;
  readonly playing: Decoding;
  readonly atRate: (rate: number) => Decoding;
  readonly fold: (buffer: AudioBuffer) => Promise<AudioBuffer>;
}

export type SoundDecoder = (bytes: ArrayBuffer, use: SoundUse) => Promise<AudioBuffer>;

export const SOUND_BUDGETS: Readonly<Record<QualityName, SoundBudget>> = {
  desktop: { cacheBytes: 64 * 1024 * 1024, effectRate: null, loopRate: null, foldSeconds: null },
  mobile: { cacheBytes: 32 * 1024 * 1024, effectRate: 32_000, loopRate: 22_050, foldSeconds: 60 },
};

export const SOUND_FOLD = { gain: 1.17 } as const;

export function decodeRate(budget: SoundBudget, use: SoundUse, contextRate: number): number | null {
  const rate: number | null = use === 'loop' ? budget.loopRate : budget.effectRate;
  return rate === null || rate >= contextRate ? null : rate;
}

export function foldsToOne(budget: SoundBudget, use: SoundUse, buffer: Pick<AudioBuffer, 'duration' | 'numberOfChannels'>): boolean {
  return use === 'loop' && budget.foldSeconds !== null && buffer.numberOfChannels > 1 && buffer.duration > budget.foldSeconds;
}

export function offlineAt(rate: number): Decoding {
  return new OfflineAudioContext(1, 1, rate);
}

export async function foldOffline(buffer: AudioBuffer): Promise<AudioBuffer> {
  const context: OfflineAudioContext = new OfflineAudioContext(1, buffer.length, buffer.sampleRate);
  const source: AudioBufferSourceNode = context.createBufferSource();
  source.buffer = buffer;
  const gain: GainNode = context.createGain();
  gain.gain.value = SOUND_FOLD.gain;
  source.connect(gain);
  gain.connect(context.destination);
  source.start();
  return context.startRendering();
}

export function createSoundDecoder({ budget, playing, atRate, fold }: SoundDecoderDeps): SoundDecoder {
  const lower: Map<number, Decoding> = new Map<number, Decoding>();
  const decodingAt = (rate: number): Decoding => {
    const known: Decoding | undefined = lower.get(rate);
    if (known !== undefined) return known;
    let made: Decoding = playing;
    try {
      made = atRate(rate);
    } catch {
      made = playing;
    }
    lower.set(rate, made);
    return made;
  };
  const decodeLower = async (bytes: ArrayBuffer, decoding: Decoding): Promise<AudioBuffer> => {
    if (decoding === playing) return playing.decodeAudioData(bytes);
    const spare: ArrayBuffer = bytes.slice(0);
    try {
      return await decoding.decodeAudioData(bytes);
    } catch {
      return playing.decodeAudioData(spare);
    }
  };
  return async (bytes: ArrayBuffer, use: SoundUse): Promise<AudioBuffer> => {
    const rate: number | null = decodeRate(budget, use, playing.sampleRate);
    const buffer: AudioBuffer = rate === null ? await playing.decodeAudioData(bytes) : await decodeLower(bytes, decodingAt(rate));
    if (!foldsToOne(budget, use, buffer)) return buffer;
    try {
      return await fold(buffer);
    } catch {
      return buffer;
    }
  };
}
