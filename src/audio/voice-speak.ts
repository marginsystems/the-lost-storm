import type { Graph } from './graph.ts';
import { spokenSeconds, VOICE_LEVEL, voiceGain } from './loudness.ts';
import type { VoiceMeasure } from './loudness.ts';
import type { SpeechSample, SpokenClip } from './voice-lines.ts';

export const VOICE_SPEAK = {
  msPerSecond: 1000,
  windowSeconds: 0.04,
  floor: 0.006,
  open: 0.14,
  clockToleranceMs: 250,
  retryMs: 50,
} as const;

export function mouthLevel(samples: Float32Array, gain: number): number {
  if (samples.length === 0) return 0;
  let power: number = 0;
  for (const sample of samples) power += sample * sample;
  const level: number = gain * Math.sqrt(power / samples.length);
  return Math.sqrt(Math.max(0, Math.min(1, (level - VOICE_SPEAK.floor) / (VOICE_SPEAK.open - VOICE_SPEAK.floor))));
}

export function voiceProgress(measure: VoiceMeasure, elapsed: number): number {
  const span = Math.min(measure.seconds, measure.voicedSeconds) - measure.leadSeconds;
  return span > 0 ? Math.min(1, Math.max(0, elapsed / span)) : 1;
}

interface OutputClock {
  readonly currentTime: number;
  getOutputTimestamp?(): AudioTimestamp;
}

export function playoutTime(clock: OutputClock, performanceMs: number): number {
  const now = clock.currentTime;
  const stamp = clock.getOutputTimestamp?.();
  if (stamp?.contextTime === undefined || stamp.performanceTime === undefined || stamp.performanceTime <= 0) return now;
  const age = performanceMs - stamp.performanceTime;
  if (Math.abs(age) > VOICE_SPEAK.clockToleranceMs) return now;
  return Math.max(0, Math.min(now, stamp.contextTime + age / VOICE_SPEAK.msPerSecond));
}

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
  const starts: number = current.context.currentTime;
  const duration = spokenSeconds(measure);
  const elapsed = (): number => playoutTime(current.context, performance.now()) - starts;
  const checkEnd = (): void => {
    if (speech === null) return;
    const left = duration - elapsed();
    if (left <= 0) finishSpeech();
    else lastSound = window.setTimeout(checkEnd, Math.max(VOICE_SPEAK.retryMs, left * VOICE_SPEAK.msPerSecond));
  };
  let lastSound: number = window.setTimeout(checkEnd, duration * VOICE_SPEAK.msPerSecond);
  source.addEventListener('ended', (): void => {
    window.clearTimeout(lastSound);
    source.disconnect();
    gain.disconnect();
    finishSpeech();
    if (file !== null) file();
  });
  source.start(0, offset);
  let windowSamples: Float32Array<ArrayBuffer> | null = null;
  const levelAt = (time: number): number => {
    const position: number = Math.floor((time + offset) * buffer.sampleRate);
    if (time < 0 || position >= buffer.length || current.context.state !== 'running') return 0;
    windowSamples ??= new Float32Array(Math.ceil(buffer.sampleRate * VOICE_SPEAK.windowSeconds));
    if (position + windowSamples.length > buffer.length) windowSamples.fill(0);
    buffer.copyFromChannel(windowSamples, 0, position);
    return mouthLevel(windowSamples, targetGain);
  };
  return {
    spoken,
    ended,
    level: (): number => levelAt(elapsed()),
    sample(): SpeechSample {
      if (current.context.state !== 'running') return { progress: 0, level: 0, waiting: true };
      const play = elapsed();
      return {
        progress: voiceProgress(measure, play),
        level: levelAt(play),
        recording: { elapsedMs: play * VOICE_SPEAK.msPerSecond, leadMs: offset * VOICE_SPEAK.msPerSecond, durationMs: buffer.duration * VOICE_SPEAK.msPerSecond },
      };
    },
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
