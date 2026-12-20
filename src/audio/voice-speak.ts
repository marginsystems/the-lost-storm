import type { Graph } from './graph.ts';
import { spokenSeconds, VOICE_LEVEL, voiceGain } from './loudness.ts';
import type { VoiceMeasure } from './loudness.ts';
import type { SpokenClip } from './voice-lines.ts';

export const VOICE_SPEAK = {
  msPerSecond: 1000,
} as const;

export function speakClip(buffer: AudioBuffer, current: Graph, measure: VoiceMeasure, duck: (delta: number) => void): SpokenClip {
  const source: AudioBufferSourceNode = current.context.createBufferSource();
  source.buffer = buffer;
  const gain: GainNode = current.context.createGain();
  const targetGain: number = voiceGain(measure);
  const offset: number = measure.leadSeconds;
  if (offset > 0) {
    const now: number = current.context.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(targetGain, now + VOICE_LEVEL.attackSeconds);
  } else {
    gain.gain.value = targetGain;
  }
  source.connect(gain);
  gain.connect(current.voice);
  duck(1);
  let speech: (() => void) | null = null;
  let file: (() => void) | null = null;
  const spoken: Promise<void> = new Promise<void>((resolve: () => void): void => {
    speech = (): void => {
      speech = null;
      duck(-1);
      resolve();
    };
  });
  const ended: Promise<void> = new Promise<void>((resolve: () => void): void => {
    file = resolve;
  });
  const finishSpeech = (): void => {
    if (speech !== null) speech();
  };
  const lastSound: number = window.setTimeout(finishSpeech, spokenSeconds(measure) * VOICE_SPEAK.msPerSecond);
  source.addEventListener('ended', (): void => {
    window.clearTimeout(lastSound);
    source.disconnect();
    gain.disconnect();
    finishSpeech();
    if (file !== null) file();
  });
  source.start(0, offset);
  return {
    spoken,
    ended,
    fadeOut(seconds: number): void {
      window.clearTimeout(lastSound);
      finishSpeech();
      const now: number = current.context.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + seconds);
      try {
        source.stop(now + seconds);
      } catch {
        return;
      }
    },
  };
}
